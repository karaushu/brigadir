import type { BotProjects } from './bot-tools';
import {
	MAIN_TREE_ID,
	slackAckOf,
	slackWithoutAck,
	type QuickAskChoice,
	type QuickAskEvent,
	type QuickAskRequest,
	type SlackLanguage,
	type TaskKey,
} from '@brigadir/core';
/**
 * spec/notifications-slack-notes-and-schedules#slack: the read-only side sessions that answer Slack — a question about a task (its agent,
 * spec/composer-steering-queue-and-ghost#quick-question `aboutTask`) or about a project's code (a new agent in the project's main tree, `aboutCode`). One session per Slack
 * thread lives ten minutes after its last answer: a follow-up mention in that thread goes to it; then it is closed.
 */
export type SlackSessionMode = 'aboutTask' | 'aboutCode';
export type SlackSideSession =
	{ mode: 'aboutCode'; projectId: string } | { mode: 'aboutTask'; task: TaskKey };
export type SlackSessionDeps = {
	ask(
		key: TaskKey,
		request: QuickAskRequest,
		mode: SlackSessionMode,
		thread: string | null,
		slack?: {
			projects?: SlackSessionProject[];
			botProjects?: BotProjects;
			roster?: string;
			facts?: string;
			bot?: string | null;
			intro?: string;
			empty?: string;
			memory?: { block: string; owner: boolean };
			owner?: boolean;
		}
	): Promise<void>;
	followUp(
		key: TaskKey,
		id: string,
		question: string,
		language: SlackLanguage,
		/** What Brigadir said running the session's last actions. */
		results?: string[],
		/** spec/settings-modules-and-onboarding#memory-sources: whether this message's author is the person. */
		owner?: boolean,
		roster?: string
	): Promise<void>;
	stop(id: string): Promise<void>;
	close(id: string): void;
	/** The events of one session id while a turn runs (`null` — no longer). */
	listen(id: string, listener: ((event: QuickAskEvent) => void) | null): void;
	/** The project's main tree exists before an `aboutCode` session opens it. */
	ensureMainTree(projectId: string): Promise<void>;
	newId(): string;
	now?(): number;
	/** One answer's limit: five minutes (a project question may run several gh calls). */
	answerMs?: number;
	/** How long a thread's session waits for a follow-up: ten minutes. */
	idleMs?: number;
};
export type SlackSessionAsk = {
	thread: { channel: string; ts: string };
	question: string;
	language: SlackLanguage;
	/** The agent (spec/appearance#evolution-redesign `slackCode`, else the app's default for code); empty — the task's own. */
	choice: QuickAskChoice;
	/** The Slack thread above the question as text, for a new session's prompt. */
	context?: string | null;
	/** spec/notifications-slack-notes-and-schedules#slack-agent: every project the agent may look in. */
	projects?: SlackSessionProject[];
	botProjects?: BotProjects;
	/** Brigadir's tasks as text, for a new session's prompt. */
	roster?: string;
	facts?: string;
	/** spec/notifications-slack-notes-and-schedules#slack-bot-name: the bot's name in Slack, for a new session's prompt. */
	bot?: string | null;
	intro?: string;
	empty?: string;
	/** spec/notifications-slack-notes-and-schedules#slack-agent: the agent's `ACK: …` line, as soon as it is written. */
	ack?(text: string): void;
	/** spec/settings-modules-and-onboarding#memory-recall: the `Memory` block for a new session; `owner` — the message is the person's. */
	memory?: { block: string; owner: boolean };
	/** spec/notifications-slack-notes-and-schedules#slack-dm: the message's author is the person, memory or not. */
	owner?: boolean;
};
export type SlackSessionProject = { name: string; path: string };
type Live = {
	roster?: string | undefined;
	id: string;
	key: TaskKey;
	mode: SlackSessionMode;
	at: number;
	busy: boolean;
	timer?: ReturnType<typeof setTimeout>;
	/** spec/notifications-slack-notes-and-schedules#slack-agent: what the bot said running its last actions, told with the next message. */
	results?: string[];
};
/** A follow-up the session no longer takes (closed by its own idle timer, or still answering): a new one asks instead. */
const gone = Symbol('gone');
const sameKey = (a: TaskKey, b: TaskKey) => a.projectId === b.projectId && a.id === b.id;

export class SlackSessions {
	private live = new Map<string, Live>();
	private generation = 0;
	private running = new Map<string, () => void>();
	constructor(private readonly deps: SlackSessionDeps) {}
	private now() {
		return this.deps.now?.() ?? Date.now();
	}
	private get idleMs() {
		return this.deps.idleMs ?? 600_000;
	}
	/** The thread's live session, if it has one that has not waited ten minutes yet. */
	session(channel: string, ts: string): SlackSideSession | null {
		const live = this.live.get(`${channel}/${ts}`);
		if (!live || this.now() - live.at > this.idleMs) return null;
		return live.mode === 'aboutCode'
			? { mode: 'aboutCode', projectId: live.key.projectId }
			: { mode: 'aboutTask', task: live.key };
	}
	/** A question about the project's code: the session lives in its main tree. */
	async askCode(projectId: string, input: SlackSessionAsk): Promise<string | null> {
		const generation = this.generation;
		if (!input.empty) await this.deps.ensureMainTree(projectId);
		if (generation !== this.generation) return null;
		return this.ask({ projectId, id: MAIN_TREE_ID }, 'aboutCode', input);
	}
	askTask(task: TaskKey, input: SlackSessionAsk): Promise<string | null> {
		return this.ask(task, 'aboutTask', input);
	}
	/** spec/notifications-slack-notes-and-schedules#slack-agent: the outcome of the agent's actions, for its next message in the thread. */
	actionResults(channel: string, ts: string, said: string[]) {
		const live = this.live.get(`${channel}/${ts}`);
		if (live) live.results = [...(live.results ?? []), ...said].slice(-20);
	}
	closeAll() {
		this.generation++;
		for (const name of [...this.live.keys()]) this.drop(name);
		for (const cancel of this.running.values()) cancel();
	}
	private async ask(
		key: TaskKey,
		mode: SlackSessionMode,
		input: SlackSessionAsk
	): Promise<string | null> {
		const name = `${input.thread.channel}/${input.thread.ts}`;
		let live = this.live.get(name);
		if (
			live &&
			!live.busy &&
			(this.now() - live.at > this.idleMs || !sameKey(live.key, key) || live.mode !== mode)
		) {
			this.drop(name);
			live = undefined;
		}
		if (live && !live.busy) {
			const entry = live,
				results = entry.results,
				roster = entry.roster === input.roster ? undefined : input.roster;
			entry.roster = input.roster;
			delete entry.results;
			const said = await this.turn(
				entry,
				() =>
					this.deps.followUp(
						key,
						entry.id,
						input.question,
						input.language,
						results,
						input.owner ?? input.memory?.owner,
						roster
					),
				input.ack
			);
			if (said !== gone) {
				if (said === null && this.live.get(name) === entry) this.drop(name);
				return said;
			}
			this.drop(name);
		}
		// A session busy with another question of this thread answers that one; this one gets its own, closed after it.
		const keep = !this.live.has(name),
			entry: Live = {
				roster: input.roster,
				id: this.deps.newId(),
				key,
				mode,
				at: this.now(),
				busy: false,
			};
		if (keep) this.live.set(name, entry);
		const request: QuickAskRequest = {
			...input.choice,
			id: entry.id,
			question: input.question,
			language: input.language,
			selection: {
				path: '',
				start: 0,
				end: 0,
				side: 'new',
				text: '',
				around: { start: 0, text: '' },
			},
		};
		const said = await this.turn(
			entry,
			() =>
				this.deps.ask(key, request, mode, input.context ?? null, {
					...(input.botProjects ? { botProjects: input.botProjects } : {}),
					...(input.projects ? { projects: input.projects } : {}),
					...(input.roster ? { roster: input.roster } : {}),
					...(input.facts ? { facts: input.facts } : {}),
					...(input.bot ? { bot: input.bot } : {}),
					...(input.intro ? { intro: input.intro } : {}),
					...(input.empty ? { empty: input.empty } : {}),
					...(input.memory ? { memory: input.memory } : {}),
					...(input.owner !== undefined ? { owner: input.owner } : {}),
				}),
			input.ack
		);

		const value = said === gone ? null : said;
		if (value === null || !keep) {
			if (this.live.get(name) === entry) this.drop(name);
			else this.deps.close(entry.id);
		}
		return value;
	}
	/** One turn: its text when it ends, `null` when it fails, what came by the limit when it takes too long. */
	private turn(
		entry: Live,
		start: () => Promise<void>,
		ack?: (text: string) => void
	): Promise<string | null | typeof gone> {
		clearTimeout(entry.timer);
		entry.busy = true;
		return new Promise((resolve) => {
			let text = '',
				ended = false,
				acked = !ack;
			const finish = (value: string | null | typeof gone) => {
				if (ended) return;
				ended = true;
				clearTimeout(limit);
				this.running.delete(entry.id);
				this.deps.listen(entry.id, null);
				entry.busy = false;
				entry.at = this.now();
				const name = [...this.live].find(([, item]) => item === entry)?.[0];
				if (name) entry.timer = setTimeout(() => this.drop(name), this.idleMs);
				resolve(value);
			};
			const limit = setTimeout(() => {
				void this.deps.stop(entry.id).catch(() => {});
				finish(slackWithoutAck(text).trim() || null);
			}, this.deps.answerMs ?? 300_000);
			this.running.set(entry.id, () => finish(null));
			this.deps.listen(entry.id, (event) => {
				if (event.kind === 'text') {
					text += event.text;
					// spec/notifications-slack-notes-and-schedules#slack-agent: «ACK: …» goes to Slack before the agent starts looking.
					const found = acked ? null : slackAckOf(text);
					if (found) {
						acked = true;
						text = found.rest;
						ack!(found.ack);
					}
				} else if (event.kind === 'done') finish(slackWithoutAck(text).trim() || null);
				else if (event.kind === 'failed') finish(null);
			});
			start().catch(() => finish(gone));
		});
	}
	private drop(name: string) {
		const live = this.live.get(name);
		if (!live) return;
		this.live.delete(name);
		clearTimeout(live.timer);
		this.deps.close(live.id);
	}
}
