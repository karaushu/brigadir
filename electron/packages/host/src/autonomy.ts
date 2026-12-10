import { watch, type FSWatcher } from 'node:fs';
import {
	autonomyBrief,
	autonomyDecisionLimits,
	autonomyNotice,
	autonomyOf,
	autonomyView,
	decisionSummary,
	isAutonomyLevel,
	isAutonomyTable,
	isRecord,
	isStopList,
	sameAutonomyView,
	taskAutonomyLevel,
	type AgentTask,
	type AutonomyLevel,
	type AutonomySettings,
	type AutonomyView,
	type SessionEvent,
	type TaskKey,
} from '@brigadir/core';
import { atomicJson, readDocument, safePath, type SessionStore } from '@brigadir/persistence';

/** The host reads Settings ▸ Autonomy from `settings.json`'s `settings` object; a missing or broken file reads as the defaults. */
export async function readAutonomySettings(root: string): Promise<AutonomySettings> {
	try {
		const doc = await readDocument(await safePath(root, 'settings.json'));
		return autonomyOf(doc.settings);
	} catch {
		return autonomyOf(null);
	}
}
const isView = (value: unknown): value is AutonomyView =>
	isRecord(value) &&
	isAutonomyLevel(value.level) &&
	isAutonomyTable(value.table) &&
	isStopList(value.stopList);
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
	emit(event: SessionEvent): Promise<void>;
	stopping(): boolean;
};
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
	constructor(private deps: AutonomyDeps) {}
	async start() {
		this.settings = await readAutonomySettings(this.deps.root);
		try {
			const doc = await readDocument(
				await safePath(await this.deps.store.taskDir(this.deps.key), 'autonomy.json')
			);
			if (isView(doc.told)) this.told = doc.told;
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
		return autonomyView(
			this.deps.eligible ? this.deps.task() : { ...this.deps.task(), transport: 'terminal' },
			this.settings
		);
	}
	/** spec/autonomy#change: the session brief states the level the session starts with. */
	brief(): string {
		if (!this.deps.eligible) return '';
		this.briefView = this.view();
		return autonomyBrief(this.briefView);
	}
	/** A session started: a fresh one read the brief; a resumed one knows what it was told before (or the brief, when nothing was kept). */
	async sessionStarted(fresh: boolean) {
		if (!this.deps.eligible || !this.briefView) return;
		if (fresh || !this.told) await this.keep(this.briefView);
	}
	/** spec/autonomy#change: the sentences for the head of the next prompt, when the level, the Custom table or the stop list changed. */
	async note(): Promise<{ text: string; view: AutonomyView } | null> {
		if (!this.deps.eligible || !this.told) return null;
		// The prompt may start before the watcher's read: read the settings now, through the same queue.
		await this.refresh();
		const now = this.view();
		if (sameAutonomyView(this.told, now)) return null;
		const text = autonomyNotice(this.told, now);
		return text ? { text, view: now } : null;
	}
	/** The agent took the prompt that carried the notice. */
	async noted(view: AutonomyView) {
		await this.keep(view);
	}
	/** spec/autonomy#change: the person's choice of the task's own level; null — it follows the global one again. */
	async setOwn(level: AutonomyLevel | null) {
		if ((this.deps.task().autonomy ?? null) === level) return;
		this.deps.setTask(await this.deps.store.updateTask(this.deps.key, { autonomy: level }));
		await this.deps.emit({ kind: 'autonomy.level', level, by: 'person', scope: 'task' });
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
	/** spec/autonomy#change: a change of the global level reaches the task at once; one it follows gets the entry in its journal. */
	private async reload() {
		const before = this.settings;
		this.settings = await readAutonomySettings(this.deps.root);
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
