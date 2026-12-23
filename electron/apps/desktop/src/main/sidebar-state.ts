import { mkdir } from 'node:fs/promises';
import {
	isId,
	isRecord,
	isSidebarSelection,
	isTaskGrouping,
	isTaskSectionKey,
	taskSectionKey,
	type SidebarSelection,
	type TaskGrouping,
} from '@brigadir/core';
export { isSidebarSelection, type SidebarSelection };
import { SessionStore, readDocument, safePath, atomicJson } from '@brigadir/persistence';
type SidebarDocument = {
	collapsed: string[];
	archiveOpen: string[];
	crewCollapsed: string[];
	sectionsCollapsed: string[];
	grouping: TaskGrouping;
	selected: SidebarSelection | null;
};
const selection = (value: unknown): SidebarSelection | null => {
	if (value === undefined || value === null) return null;
	if (
		!isRecord(value) ||
		!(value.project === '*' || isId(value.project)) ||
		(value.task !== undefined && (!isId(value.task) || value.project === '*'))
	)
		throw new Error('Invalid sidebar state: selected');
	return value.task === undefined
		? { project: value.project as string }
		: { project: value.project as string, task: value.task as string };
};
const ids = (value: unknown, field: string) => {
	if (value === undefined) return [];
	if (!Array.isArray(value) || value.length > 10000 || !value.every(isId))
		throw new Error(`Invalid sidebar state: ${field}`);
	return [...new Set(value as string[])];
};
/** The folded sections; a file from before the sections kept only the projects with folded completed tasks. */
const sections = (doc: Record<string, unknown>): string[] => {
	if (doc.sectionsCollapsed === undefined)
		return ids(doc.completedCollapsed, 'completedCollapsed').map((id) =>
			taskSectionKey(id, 'completed')
		);
	const value = doc.sectionsCollapsed;
	if (!Array.isArray(value) || value.length > 10000 || !value.every(isTaskSectionKey))
		throw new Error('Invalid sidebar state: sectionsCollapsed');
	return [...new Set(value)];
};
/**
 * Only disclosure choices persist; filters stay transient and never hide work on a fresh launch.
 * `collapsed` — projects folded in the sidebar; `archiveOpen` — projects whose «Archive · N» section is open (spec/tasks#archive, closed by default);
 * `crewCollapsed` — foreman tasks whose crew card is folded (spec/sidebar#crew-collapse): the choice outlives opening, switching and relaunch;
 * `sectionsCollapsed` — folded sections of the Tasks list (spec/sidebar#task-sections); `grouping` — by project or together
 * (spec/sidebar#task-grouping);
 * `selected` — the project and task open last, reopened on the next launch (spec/sidebar#open-last).
 */
export class SidebarState {
	private tail: Promise<unknown> = Promise.resolve();
	private pending = 0;
	constructor(private dataDir?: string) {}
	get isSaving() {
		return this.pending > 0;
	}
	waitForWrites() {
		return this.tail;
	}
	private async document(): Promise<SidebarDocument> {
		const store = await SessionStore.at(this.dataDir);
		try {
			const doc = await readDocument(await safePath(store.root, 'sidebar.json'));
			return {
				collapsed: ids(doc.collapsed, 'collapsed'),
				archiveOpen: ids(doc.archiveOpen, 'archiveOpen'),
				crewCollapsed: ids(doc.crewCollapsed, 'crewCollapsed'),
				sectionsCollapsed: sections(doc),
				grouping: isTaskGrouping(doc.grouping) ? doc.grouping : 'project',
				selected: selection(doc.selected),
			};
		} catch (error) {
			if (isRecord(error) && error.code === 'ENOENT')
				return {
					collapsed: [],
					archiveOpen: [],
					crewCollapsed: [],
					sectionsCollapsed: [],
					grouping: 'project',
					selected: null,
				};
			throw error;
		}
	}
	private async write(store: SessionStore, doc: SidebarDocument) {
		await mkdir(store.root, { recursive: true, mode: 0o700 });
		await atomicJson(await safePath(store.root, 'sidebar.json'), {
			schemaVersion: 1,
			collapsed: doc.collapsed,
			...(doc.archiveOpen.length ? { archiveOpen: doc.archiveOpen } : {}),
			...(doc.crewCollapsed.length ? { crewCollapsed: doc.crewCollapsed } : {}),
			...(doc.sectionsCollapsed.length ? { sectionsCollapsed: doc.sectionsCollapsed } : {}),
			...(doc.grouping !== 'project' ? { grouping: doc.grouping } : {}),
			...(doc.selected ? { selected: doc.selected } : {}),
		});
	}
	async read(): Promise<string[]> {
		return (await this.document()).collapsed;
	}
	async readArchive(): Promise<string[]> {
		return (await this.document()).archiveOpen;
	}
	async readCrews(): Promise<string[]> {
		return (await this.document()).crewCollapsed;
	}
	async readSections(): Promise<string[]> {
		return (await this.document()).sectionsCollapsed;
	}
	async readGrouping(): Promise<TaskGrouping> {
		return (await this.document()).grouping;
	}
	async readSelection(): Promise<SidebarSelection | null> {
		return (await this.document()).selected;
	}
	private change(
		id: string,
		field: 'collapsed' | 'archiveOpen' | 'crewCollapsed',
		on: boolean
	): Promise<string[]> {
		if (!isId(id)) throw new Error(field === 'crewCollapsed' ? 'Invalid task' : 'Invalid project');
		this.pending++;
		const work = this.tail
			.catch(() => {})
			.then(async () => {
				const store = await SessionStore.at(this.dataDir);
				if (field !== 'crewCollapsed') await store.project(id);
				const doc = await this.document(),
					values = new Set(doc[field]);
				if (on) values.add(id);
				else values.delete(id);
				const next = { ...doc, [field]: [...values].sort() };
				await this.write(store, next);
				return next[field];
			})
			.finally(() => this.pending--);
		this.tail = work;
		return work;
	}
	/** The project and task open now; unchanged, nothing is written. */
	async select(value: SidebarSelection): Promise<void> {
		await this.update((doc) =>
			JSON.stringify(doc.selected) === JSON.stringify(value) ? null : { ...doc, selected: value }
		);
	}
	set(id: string, collapsed: boolean) {
		return this.change(id, 'collapsed', collapsed);
	}
	setArchive(id: string, open: boolean) {
		return this.change(id, 'archiveOpen', open);
	}
	setCrew(id: string, collapsed: boolean) {
		return this.change(id, 'crewCollapsed', collapsed);
	}
	/** One write after the others; `next` gives the changed document, or null when nothing changes. */
	private update(next: (doc: SidebarDocument) => SidebarDocument | null): Promise<SidebarDocument> {
		this.pending++;
		const work = this.tail
			.catch(() => {})
			.then(async () => {
				const store = await SessionStore.at(this.dataDir),
					doc = await this.document(),
					changed = next(doc);
				if (changed) await this.write(store, changed);
				return changed ?? doc;
			})
			.finally(() => this.pending--);
		this.tail = work;
		return work;
	}
	async setSection(key: string, collapsed: boolean): Promise<string[]> {
		if (!isTaskSectionKey(key)) throw new Error('Invalid section');
		const doc = await this.update((doc) => {
			const values = new Set(doc.sectionsCollapsed);
			if (collapsed) values.add(key);
			else values.delete(key);
			return { ...doc, sectionsCollapsed: [...values].sort() };
		});
		return doc.sectionsCollapsed;
	}
	async setGrouping(grouping: TaskGrouping): Promise<void> {
		if (!isTaskGrouping(grouping)) throw new Error('Invalid grouping');
		await this.update((doc) => (doc.grouping === grouping ? null : { ...doc, grouping }));
	}
}
