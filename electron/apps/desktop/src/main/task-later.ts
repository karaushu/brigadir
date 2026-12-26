import { mkdir } from 'node:fs/promises';
import {
	isId,
	isRecord,
	isTaskLater,
	taskLaterOver,
	taskMergeOver,
	type AgentTask,
	type RepoPullRequests,
	type TaskKey,
	type TaskLater,
} from '@brigadir/core';
import { SessionStore, atomicJson, readDocument, safePath } from '@brigadir/persistence';

const file = 'task-later.json';
const name = (key: TaskKey) => `${key.projectId}/${key.id}`;
type Items = Record<string, TaskLater>;
const maxDelay = 3_600_000;
/**
 * spec/tasks#task-later: the tasks the person put off, in `task-later.json`. Main marks them in every workspace it hands out and drops the
 * mark for good when the task is back; `changed` tells the windows about a return that no other event announces.
 */
export class TaskLaterStore {
	private items: Promise<Items> | null = null;
	private tail: Promise<unknown> = Promise.resolve();
	private pending = 0;
	private timer: NodeJS.Timeout | null = null;
	constructor(
		private dataDir?: string,
		private changed: (projectId: string) => void = () => {},
		private now = () => Date.now()
	) {}
	get isSaving() {
		return this.pending > 0;
	}
	waitForWrites() {
		return this.tail;
	}
	private read(): Promise<Items> {
		return (this.items ??= SessionStore.at(this.dataDir)
			.then(async (store): Promise<Items> => {
				const { items } = await readDocument(await safePath(store.root, file));
				return isRecord(items)
					? Object.fromEntries(
							Object.entries(items).filter(
								(entry): entry is [string, TaskLater] =>
									entry[0].split('/').length === 2 &&
									entry[0].split('/').every(isId) &&
									isTaskLater(entry[1])
							)
						)
					: {};
			})
			// Nothing was put off yet, or the file does not read: every task stands where it belongs.
			.catch((): Items => ({})));
	}
	private update(change: (items: Items) => Items): Promise<void> {
		this.pending++;
		const work = this.tail
			.then(async () => {
				const before = await this.read(),
					next = change(before);
				if (next === before) return;
				const store = await SessionStore.at(this.dataDir);
				await mkdir(store.root, { recursive: true, mode: 0o700 });
				await atomicJson(await safePath(store.root, file), { schemaVersion: 1, items: next });
				this.items = Promise.resolve(next);
				this.schedule(next);
			})
			.finally(() => this.pending--);
		this.tail = work.catch(() => {});
		return work;
	}
	set(key: TaskKey, later: TaskLater): Promise<void> {
		return this.update((items) => ({ ...items, [name(key)]: later }));
	}
	/** `only`: the mark as it was read; one the person set meanwhile stays. */
	wake(key: TaskKey, only?: TaskLater): Promise<void> {
		return this.update((items) => {
			const id = name(key);
			if (!items[id] || (only && items[id] !== only)) return items;
			const { [id]: _over, ...rest } = items;
			return rest;
		});
	}
	/** The workspace with the tasks still put off marked. */
	async decorate<T extends { tasks: AgentTask[] }>(workspace: T): Promise<T> {
		const items = await this.read();
		if (!Object.keys(items).length) return workspace;
		this.schedule(items);
		const now = this.now();
		workspace.tasks = workspace.tasks.map((task) => {
			const later = items[name(task)];
			if (!later) return task;
			if (!taskLaterOver(task, later, workspace.tasks, now)) return { ...task, later };
			void this.wake(task, later).catch(() => {});
			return task;
		});
		return workspace;
	}
	/** spec/tasks#task-later `After the PR merge`: a project's pull requests were read. */
	async merged(
		projectId: string,
		tasks: readonly AgentTask[],
		repos: readonly RepoPullRequests[]
	): Promise<void> {
		const items = await this.read(),
			back = tasks.filter(
				(task) =>
					task.projectId === projectId &&
					items[name(task)]?.until === null &&
					taskMergeOver(task, repos)
			);
		for (const task of back) await this.wake(task);
		if (back.length) this.changed(projectId);
	}
	/** One timer to the nearest return, at most an hour ahead: a sleeping computer does not count its time. */
	private schedule(items: Items) {
		if (this.timer) clearTimeout(this.timer);
		this.timer = null;
		const next = Math.min(
			...Object.values(items).flatMap(({ until }) => (until ? [Date.parse(until)] : []))
		);
		if (!Number.isFinite(next)) return;
		this.timer = setTimeout(
			() => {
				this.timer = null;
				void this.due();
			},
			Math.min(maxDelay, Math.max(1000, next - this.now()))
		);
		this.timer.unref?.();
	}
	private async due() {
		const items = await this.read(),
			now = this.now();
		const projects = new Set(
			Object.entries(items)
				.filter(([, { until }]) => until !== null && Date.parse(until) <= now)
				.map(([id]) => id.split('/')[0]!)
		);
		// A deleted task has no reader to drop its mark: every mark that is over leaves here.
		await this.update((current) => {
			const left = Object.entries(current).filter(
				([, { until }]) => until === null || Date.parse(until) > now
			);
			return left.length === Object.keys(current).length ? current : Object.fromEntries(left);
		}).catch(() => {});
		if (projects.size) for (const project of projects) this.changed(project);
		else this.schedule(items);
	}
}
