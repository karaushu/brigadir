import { watch, type FSWatcher } from 'node:fs';
import {
	autonomyAnswer,
	autonomyInProject,
	autonomyNeedsWorktree,
	autonomyTable,
	autonomyBrief,
	autonomyDecisionLimits,
	autonomyNotice,
	autonomyOf,
	autonomyView,
	decisionSummary,
	isAutonomyLevel,
	isAutonomyTable,
	isRecord,
	readStopList,
	withAutonomyDefaults,
	sameAutonomyView,
	stopListInTask,
	taskAutonomyLevel,
	type AgentTask,
	type AutonomyAnswerer,
	type AutonomyDecider,
	type AutonomyLevel,
	type AutonomyParts,
	type AutonomyPoint,
	type AutonomyRef,
	type AutonomyReturnReason,
	type AutonomyTable,
	type AutonomySettings,
	type AutonomyView,
	type SessionEvent,
	type TaskKey,
} from '@brigadir/core';
import { atomicJson, readDocument, safePath, type SessionStore } from '@brigadir/persistence';

/** The host reads Settings ▸ Autonomy from `settings.json`'s `settings` object, with the level of its project (spec/autonomy#project-level); a missing or broken file reads as the defaults. */
export async function readAutonomySettings(
	root: string,
	projectId?: string
): Promise<AutonomySettings> {
	try {
		const doc = await readDocument(await safePath(root, 'settings.json'));
		const settings = autonomyOf(doc.settings);
		return projectId ? autonomyInProject(settings, projectId) : settings;
	} catch {
		return autonomyOf(null);
	}
}
/** What the agent was told, as `autonomy.json` keeps it; a stop list of plain strings (before the `Ask` switch) reads with every switch on. */
const toldView = (value: unknown): AutonomyView | null => {
	if (
		!isRecord(value) ||
		!isAutonomyLevel(value.level) ||
		!isRecord(value.table) ||
		!Array.isArray(value.stopList)
	)
		return null;
	// A table told before a point existed keeps its rows; the new point reads as `you` (spec/autonomy#data).
	const table = isAutonomyTable(value.table)
		? value.table
		: withAutonomyDefaults({ custom: value.table }).custom;
	return table ? { level: value.level, table, stopList: readStopList(value.stopList) } : null;
};
const bounded = (value: unknown, limit: number): string | null =>
	typeof value === 'string' && value.trim().length > 0 && value.trim().length <= limit
		? value.trim()
		: null;

export type AutonomyDeps = {
	store: SessionStore;
	key: TaskKey;
	/** The data root that holds `settings.json`. */
	root: string;
	task(): AgentTask;
	setTask(task: AgentTask): void;
	/**
	 * spec/autonomy#levels: the agent has a level — the person's agent (solo, Auto or the root foreman) of a GUI task outside the main
	 * tree. Others (a CLI task, the main tree, a worker, a reviewer) run at Off: no brief line, no notice, no global entry in the journal.
	 */
	eligible: boolean;
	/** spec/autonomy#stop-guard: the stop list entries the person allowed for this task on a card. */
	granted(): ReadonlySet<string>;
	emit(event: SessionEvent): Promise<void>;
	stopping(): boolean;
};
/** spec/autonomy#decisions: a ref's id fits the journal's 200 characters (an agent's request id may be longer); the rest is cut. */
function journalRef(ref: AutonomyRef): AutonomyRef {
	return 'id' in ref && ref.id.length > 200 ? { ...ref, id: ref.id.slice(0, 200) } : ref;
}
/**
 * spec/autonomy#change: a task host's side of autonomy — the level the session starts with (its brief), the notice at the head of the
 * next prompt after a change (`autonomy.json` keeps what the agent was told, across a restart), the global level's entry in the journal
 * while the task follows it, the task's own level, and the agent's `record_decision`.
 */
export class AutonomyLife {
	private settings: AutonomySettings = autonomyOf(null);
	/** What the agent was told last: its brief, or the newest notice it took. null — unknown yet. */
	private told: AutonomyView | null = null;
	/** What the session brief states (built once when the host starts). */
	private briefView: AutonomyView | null = null;
	private watcher: FSWatcher | null = null;
	private timer: NodeJS.Timeout | null = null;
	private reading: Promise<void> = Promise.resolve();
	private setting: Promise<void> = Promise.resolve();
	/** A resumed session with nothing kept of what it was told, and no system prompt that carried the brief. */
	private unknown = false;
	/** spec/autonomy#change: who hears that the task's level or the table it reads changed (what waits moves). */
	private listeners = new Set<() => void>();
	constructor(private deps: AutonomyDeps) {}
	/** spec/autonomy#change: `listener` runs after each change of the table the task reads — its own level, the global one it follows, Custom's table. */
	onChange(listener: () => void) {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}
	private table(): AutonomyTable {
		return autonomyTable(this.level(), this.settings.custom);
	}
	private changed(before: AutonomyTable) {
		const now = this.table();
		if (
			Object.keys(now).some(
				(point) => now[point as AutonomyPoint] !== before[point as AutonomyPoint]
			)
		)
			for (const listener of this.listeners) listener();
	}
	/** spec/autonomy#points: who answers `point` of this task now; a task without a level of its own (a worker, a CLI task) asks the person. */
	current(point: AutonomyPoint): AutonomyAnswerer {
		return this.deps.eligible ? autonomyAnswer(point, this.deps.task(), this.settings) : 'you';
	}
	/** spec/autonomy#worktree: the task's level runs it in a worktree (Medium, Full, a Custom table where the agent opens the pull request). */
	needsWorktree(): boolean {
		return this.deps.eligible && autonomyNeedsWorktree(this.level(), this.settings.custom);
	}
	/** spec/autonomy#decisions: an answer autonomy gave instead of the person, with the level it was given at. */
	async decided(input: {
		point: AutonomyPoint;
		by: AutonomyDecider;
		summary: string;
		ref: AutonomyRef;
		parts?: AutonomyParts;
		handover?: boolean;
	}) {
		await this.deps.emit({
			kind: 'autonomy.decided',
			point: input.point,
			by: input.by,
			level: this.level(),
			summary: decisionSummary(input.summary),
			ref: journalRef(input.ref),
			...(input.parts ? { parts: input.parts } : {}),
			...(input.handover ? { handover: true as const } : {}),
		});
	}
	/** spec/autonomy#rows: a point the level gives away went to the person, and why. */
	async returned(point: AutonomyPoint, reason: AutonomyReturnReason, ref?: AutonomyRef) {
		await this.deps.emit({
			kind: 'autonomy.returned',
			point,
			reason,
			level: this.level(),
			...(ref ? { ref: journalRef(ref) } : {}),
		});
	}
	/**
	 * spec/autonomy#worktree: the task could not move into a worktree — it stays in place at Light, as its own level; the journal says why and
	 * the person hears of it (`needs-you`).
	 */
	lowerForWorktree() {
		const run = this.setting.then(async () => {
			if (!this.deps.eligible || !autonomyNeedsWorktree(this.level(), this.settings.custom)) return;
			const before = this.table();
			await this.deps.emit({
				kind: 'autonomy.level',
				level: 'light',
				by: 'host',
				scope: 'task',
				reason: 'no-worktree',
			});
			this.deps.setTask(await this.deps.store.updateTask(this.deps.key, { autonomy: 'light' }));
			this.changed(before);
		});
		this.setting = run.catch(() => {});
		return run;
	}
	async start() {
		this.settings = await readAutonomySettings(this.deps.root, this.deps.key.projectId);
		try {
			const doc = await readDocument(
				await safePath(await this.deps.store.taskDir(this.deps.key), 'autonomy.json')
			);
			const told = toldView(doc.told);
			if (told) this.told = told;
		} catch {
			/* No notice told yet. */
		}
		this.watch();
	}
	/** spec/autonomy#levels: the level the task runs at now. */
	level(): AutonomyLevel {
		return this.deps.eligible ? taskAutonomyLevel(this.deps.task(), this.settings) : 'off';
	}
	view(): AutonomyView {
		const view = autonomyView(
			this.deps.eligible ? this.deps.task() : { ...this.deps.task(), transport: 'terminal' },
			this.settings
		);
		return { ...view, stopList: stopListInTask(view.stopList, this.deps.granted()) };
	}
	/** spec/autonomy#points: who answers a point for this task now; a global change the watcher has not read yet counts. */
	async answer(point: AutonomyPoint): Promise<AutonomyAnswerer> {
		await this.refresh();
		return this.view().table[point];
	}
	/** spec/autonomy#change: the session brief states the level the session starts with. */
	brief(): string {
		if (!this.deps.eligible) return '';
		this.briefView = this.view();
		return autonomyBrief(this.briefView);
	}
	/**
	 * A session started. A fresh one gets the brief (in its system prompt, or with its first prompt). A resumed one knows what it was
	 * told before; with nothing kept, only a system prompt carried the brief — otherwise the level is unknown to it and the next prompt
	 * states it.
	 */
	async sessionStarted(fresh: boolean, briefInSystemPrompt: boolean) {
		if (!this.deps.eligible || !this.briefView) return;
		this.unknown = false;
		if (fresh || (!this.told && briefInSystemPrompt)) await this.keep(this.briefView);
		else if (!this.told) this.unknown = true;
	}
	/** spec/autonomy#change: the sentences for the head of the next prompt, when the level, the Custom table or the stop list changed. */
	async note(): Promise<{ text: string; view: AutonomyView } | null> {
		if (!this.deps.eligible || (!this.told && !this.unknown)) return null;
		// The prompt may start before the watcher's read: read the settings now, through the same queue.
		await this.refresh();
		const now = this.view();
		// A resumed session that never read its level: at Off nothing differs from a session without autonomy; above it, the brief's lines.
		if (!this.told) {
			if (now.level !== 'off') return { text: autonomyBrief(now), view: now };
			await this.keep(now);
			return null;
		}
		if (sameAutonomyView(this.told, now)) return null;
		const text = autonomyNotice(this.told, now);
		return text ? { text, view: now } : null;
	}
	/** The agent took the prompt that carried the notice. */
	async noted(view: AutonomyView) {
		await this.keep(view);
	}
	/** spec/autonomy#change: the person's choice of the task's own level; null — it follows the global one again. */
	setOwn(level: AutonomyLevel | null) {
		// One change at a time: the check, the journal and task.json go together, the journal first so a write that stops halfway
		// leaves an entry, never a silent level.
		const run = this.setting.then(async () => {
			const current = await this.deps.store.task(this.deps.key);
			if ((current.autonomy ?? null) === level) return;
			const before = this.table();
			await this.deps.emit({ kind: 'autonomy.level', level, by: 'person', scope: 'task' });
			this.deps.setTask(await this.deps.store.updateTask(this.deps.key, { autonomy: level }));
			this.changed(before);
		});
		this.setting = run.catch(() => {});
		return run;
	}
	/** spec/autonomy#decisions: `record_decision` — the agent's own decision, journaled with the level it was made at. */
	async record(params: unknown) {
		const input = isRecord(params) ? params : {},
			topic = bounded(input.topic, autonomyDecisionLimits.topic),
			decision = bounded(input.decision, autonomyDecisionLimits.decision),
			reason = bounded(input.reason, autonomyDecisionLimits.reason);
		if (!topic || !decision || !reason)
			throw new Error(
				`topic (up to ${autonomyDecisionLimits.topic} characters), decision (up to ${autonomyDecisionLimits.decision}) and reason (up to ${autonomyDecisionLimits.reason}) are required.`
			);
		// The level of the moment: a global change the watcher has not read yet counts.
		await this.refresh();
		await this.setting;
		await this.deps.emit({
			kind: 'autonomy.decided',
			point: null,
			by: 'agent',
			level: this.level(),
			summary: decisionSummary(topic),
			ref: { kind: 'decision', topic, decision, reason },
		});
		return { recorded: true };
	}
	close() {
		if (this.timer) clearTimeout(this.timer);
		this.timer = null;
		this.watcher?.close();
		this.watcher = null;
	}
	private async keep(view: AutonomyView) {
		this.told = view;
		await atomicJson(
			await safePath(await this.deps.store.taskDir(this.deps.key), 'autonomy.json'),
			{ schemaVersion: 1, told: view }
		);
	}
	/** spec/autonomy#change: a change of the global or the project's level reaches the task at once; one it follows gets the entry in its journal. */
	private async reload() {
		const before = this.settings,
			table = this.table();
		this.settings = await readAutonomySettings(this.deps.root, this.deps.key.projectId);
		if (
			this.deps.eligible &&
			!this.deps.stopping() &&
			before.level !== this.settings.level &&
			(this.deps.task().autonomy ?? null) === null
		)
			await this.deps.emit({
				kind: 'autonomy.level',
				level: this.settings.level,
				by: 'person',
				scope: 'global',
			});
		if (!this.deps.stopping()) this.changed(table);
	}
	private refresh() {
		this.reading = this.reading.then(() => this.reload()).catch(() => {});
		return this.reading;
	}
	/** Settings are written by an atomic rename, so the directory is watched, not the file. */
	private watch() {
		if (this.watcher) return;
		try {
			this.watcher = watch(this.deps.root, { persistent: false }, (_event, name) => {
				if (name !== 'settings.json') return;
				if (this.timer) clearTimeout(this.timer);
				this.timer = setTimeout(() => {
					this.timer = null;
					void this.refresh();
				}, 50);
				this.timer.unref();
			});
			this.watcher.on('error', () => {
				this.watcher?.close();
				this.watcher = null;
			});
		} catch {
			/* No watch: the level read at start holds until the host restarts. */
		}
	}
}
