import {
	decisionCard,
	settleDecision,
	type BrigadirChatMeta,
	type DecisionCard,
	type EventRecord,
	type TaskKey,
} from '@brigadir/core';

export type CoordinatorDeps = {
	chats: {
		coordinator(project: string): Promise<BrigadirChatMeta>;
		coordinators(): Promise<BrigadirChatMeta[]>;
		decisions(chat: string): Promise<DecisionCard[]>;
		postDecision(chat: string, card: DecisionCard): Promise<void>;
	};
	/** The live requests that wait for the person: the task, its title and the request's id. */
	pending(): { task: TaskKey; title: string; request: string }[];
	/** The task's journal; null — the task is gone. */
	records(task: TaskKey): Promise<readonly EventRecord[] | null>;
};
/**
 * spec/coordinator#coordinator-decisions: keeps the decision cards of the coordinators' chats in step with what the tasks ask. It reads the
 * tasks' journals, so an answer given anywhere, also while the app was closed, settles the card.
 */
export class Coordinators {
	private runs = new Map<string, Promise<void>>();
	private again = new Set<string>();
	private timer: NodeJS.Timeout | null = null;
	constructor(
		private deps: CoordinatorDeps,
		private debounceMs = 150
	) {}
	/** The view of a project opened. */
	async open(project: string): Promise<BrigadirChatMeta> {
		const chat = await this.deps.chats.coordinator(project);
		void this.sync(chat).catch(() => {});
		return chat;
	}
	/** The live requests changed: every coordinator made so far looks again, once after a short quiet. */
	changed() {
		if (this.timer) return;
		this.timer = setTimeout(() => {
			this.timer = null;
			void this.deps.chats
				.coordinators()
				.then((chats) => Promise.all(chats.map((chat) => this.sync(chat))))
				.catch(() => {});
		}, this.debounceMs);
		this.timer.unref?.();
	}
	/** One pass at a time per chat; a change during a pass asks for one more. */
	sync(chat: BrigadirChatMeta): Promise<void> {
		const running = this.runs.get(chat.id);
		if (running) {
			this.again.add(chat.id);
			return running;
		}
		const run = (async () => {
			do {
				this.again.delete(chat.id);
				await this.pass(chat);
			} while (this.again.has(chat.id));
		})().finally(() => this.runs.delete(chat.id));
		this.runs.set(chat.id, run);
		return run;
	}
	private async pass(chat: BrigadirChatMeta) {
		const cards = await this.deps.chats.decisions(chat.id),
			known = new Set(cards.map((card) => card.id)),
			journals = new Map<string, Promise<readonly EventRecord[] | null>>(),
			records = (task: TaskKey) => {
				const read = journals.get(task.id) ?? this.deps.records(task);
				journals.set(task.id, read);
				return read;
			};
		for (const card of cards) {
			if (card.state !== 'waiting') continue;
			const next = settleDecision(card, await records(card.task));
			if (next !== card) await this.deps.chats.postDecision(chat.id, next);
		}
		for (const { task, title, request } of this.deps.pending()) {
			if (task.projectId !== chat.project) continue;
			const card = decisionCard(task, title, request, (await records(task)) ?? []);
			if (card && !known.has(card.id)) await this.deps.chats.postDecision(chat.id, card);
		}
	}
}
