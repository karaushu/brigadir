import { randomUUID } from 'node:crypto';
import {
	botLeave,
	dailyLimit,
	matterAsks,
	matterLimits,
	sameDay,
	sameMatter,
	type Bot,
	type BrigadirChatMeta,
	type Matter,
	type MatterAsk,
	type MatterCard,
	type MatterHold,
	type MatterOutcome,
	type RosterEntry,
	type TaskKey,
} from '@brigadir/core';

/** What a bot hands over (spec/bots#to-coordinator). */
export type Handover = {
	chat: string;
	title: string;
	text: string;
	why: string;
	project?: string;
	link?: string;
	source?: string;
	event?: string;
	external?: boolean;
};
export type MattersDeps = {
	chats: {
		coordinator(project: string): Promise<BrigadirChatMeta>;
		matters(): Promise<Matter[]>;
		postMatter(chat: string, card: MatterCard): Promise<void>;
		/** Runs the session that sorts the case out; `act` takes its decision. */
		sortOut(
			chat: string,
			card: MatterCard,
			act: (method: string, args: Record<string, unknown>) => Promise<string>,
			signal: AbortSignal
		): Promise<void>;
		taskFor(chat: string, ref: string): Promise<{ task: TaskKey; title: string }>;
		/** Gives the text to a bot, its answer comes to the chat; null — the bot is paused. */
		giveTo(chat: string, bot: RosterEntry, text: string): Promise<{ chat: string } | null>;
	};
	bot(id: string): Promise<Bot | null>;
	roster(): Promise<RosterEntry[]>;
	projects(): Promise<{ id: string; name: string }[]>;
	createTask(chat: string, ask: Extract<MatterAsk, { kind: 'task' }>): Promise<TaskKey>;
	sendToTask(task: TaskKey, text: string): Promise<string>;
	/** Why nothing can be sorted out now; null — it can. */
	hold(): Promise<'paused' | 'quota' | null>;
	/** The list or a card changed. */ changed(): void;
	/** A card began to ask the person. */ asks(matter: Matter): void;
	handed(bot: Bot, chat: string, card: MatterCard): Promise<void>;
	/** Settled: the bot's chat tells the outcome. */ settled(card: MatterCard): Promise<void>;
	now?(): number;
	/** How long one case may take. */ patienceMs?: number;
};
const hour = 3_600_000,
	attempts = 3;

/**
 * spec/coordinator#bot-matters: cases bots hand to coordinators — one card per case, one case at a time, the bot's daily limit, and what waits
 * for the person. The cards in the chats' journals are the only state, so a restart loses nothing.
 */
export class Matters {
	private all: Promise<Map<string, Matter>> | null = null;
	private running: Promise<void> | null = null;
	private again = false;
	private answering = new Set<string>();
	/** One handover at a time, so two bots with the same case meet on one card. */
	private line: Promise<unknown> = Promise.resolve();
	constructor(private deps: MattersDeps) {}
	private now() {
		return this.deps.now?.() ?? Date.now();
	}
	private stamp() {
		return new Date(this.now()).toISOString();
	}
	private cards() {
		return (this.all ??= this.deps.chats
			.matters()
			.then((found) => new Map(found.map((matter) => [matter.card.id, matter])))
			.catch((error: unknown) => {
				this.all = null;
				throw error;
			}));
	}
	async list(): Promise<Matter[]> {
		return [...(await this.cards()).values()];
	}
	private async post(chat: string, card: MatterCard): Promise<Matter> {
		const matter = { chat, card };
		await this.deps.chats.postMatter(chat, card);
		(await this.cards()).set(card.id, matter);
		this.deps.changed();
		return matter;
	}
	/** The card as it is now: an answer may have come while the coordinator thought. */
	private async current(id: string) {
		return (await this.cards()).get(id);
	}
	/** spec/bots#daily-limits: the bot's cases let in today. */
	async today(bot: string): Promise<number> {
		const now = this.now();
		return (await this.list()).filter(({ card }) => card.bot === bot && sameDay(card.counted, now))
			.length;
	}
	private async room(bot: Bot) {
		const limit = dailyLimit(bot, 'hands');
		return limit === null || (await this.today(bot.id)) < limit;
	}
	/** What the bot is told. */
	take(bot: Bot, input: Handover): Promise<string> {
		const work = this.line.then(() => this.accept(bot, input));
		this.line = work.catch(() => {});
		return work;
	}
	private async accept(bot: Bot, input: Handover): Promise<string> {
		if (botLeave(bot, 'hand') === 'never')
			throw new Error('This bot may not hand work to the coordinator. Ask the person.');
		const title = input.title.replace(/\s+/g, ' ').trim().slice(0, matterLimits.title),
			text = input.text.trim().slice(0, matterLimits.text),
			why = input.why.trim().slice(0, matterLimits.why);
		if (!title || !text || !why) throw new Error('title, text and why are required.');
		const own = (await this.deps.projects()).filter((item) => bot.projects.includes(item.id)),
			named = input.project?.trim().toLowerCase(),
			project = named
				? own.find((item) => item.id === input.project || item.name.toLowerCase() === named)
				: own.length === 1
					? own[0]
					: undefined;
		if (named && !project)
			throw new Error(
				`${input.project} is not one of your projects: ${own.map((item) => item.name).join(', ') || 'you have none'}. Leave project out when you do not know it.`
			);
		const scope = project?.id ?? '*',
			link =
				input.link && /^https:\/\/\S+$/.test(input.link) ? input.link.slice(0, 1000) : undefined,
			at = this.stamp();
		const same = sameMatter(
			await this.list(),
			{ scope, title, ...(link ? { link } : {}), ...(input.event ? { event: input.event } : {}) },
			this.now()
		);
		if (same) {
			const { card } = same;
			if (card.bot !== bot.id && !card.also?.some((item) => item.bot === bot.id))
				await this.post(same.chat, {
					...card,
					...(input.external ? { external: true as const } : {}),
					also: [
						...(card.also ?? []),
						{ bot: bot.id, name: bot.name, at, text: text.slice(0, matterLimits.why) },
					].slice(0, matterLimits.also),
				});
			return 'The coordinator already has this case. Do not hand it over again.';
		}
		const { id: chat } = await this.deps.chats.coordinator(scope),
			room = await this.room(bot);
		const card: MatterCard = {
			type: 'matter',
			id: randomUUID(),
			at,
			scope,
			bot: bot.id,
			name: bot.name,
			chat: input.chat,
			title,
			text,
			why,
			...(input.source ? { source: input.source.slice(0, 200) } : {}),
			...(link ? { link } : {}),
			...(input.event ? { event: input.event } : {}),
			...(input.external ? { external: true as const } : {}),
			state: 'waiting',
			...(room ? { counted: at } : { hold: 'limit' as const }),
		};
		await this.post(chat, card);
		await this.deps.handed(bot, chat, card).catch(() => {});
		void this.kick();
		return room
			? 'Handed over. The coordinator decides what happens next. Do not act on this case yourself.'
			: 'Handed over. Today’s limit is reached, so the coordinator takes it tomorrow. Do not act on this case yourself.';
	}
	/** Sorts out what can be sorted out now; also asked for by a timer and when Brigadir resumes. */
	kick(): Promise<void> {
		if (this.running) {
			this.again = true;
			return this.running;
		}
		this.running = (async () => {
			do {
				this.again = false;
				await this.pass();
			} while (this.again);
		})()
			.catch(() => console.warn('Could not sort out a case from a bot'))
			.finally(() => {
				this.running = null;
			});
		return this.running;
	}
	private async pass() {
		for (const { card: seen } of await this.list()) {
			const matter = await this.current(seen.id);
			if (!matter || matter.card.state !== 'waiting') continue;
			let { card } = matter;
			if (
				card.hold === 'failed' &&
				((card.tries ?? 0) >= attempts || this.now() - Date.parse(card.tried ?? card.at) < hour)
			)
				continue;
			const bot = await this.deps.bot(card.bot);
			if (card.hold === 'limit') {
				if (bot && !(await this.room(bot))) continue;
				card = released(card);
				card.counted = this.stamp();
			}
			const hold = await this.deps.hold();
			if (hold) {
				if (matter.card.hold !== hold) await this.post(matter.chat, { ...card, hold });
				continue;
			}
			await this.sortOut(matter.chat, card);
		}
	}
	private async sortOut(chat: string, waiting: MatterCard) {
		await this.post(chat, released(waiting));
		const { id } = waiting,
			signal = AbortSignal.timeout(this.deps.patienceMs ?? 300_000);
		let decided = false;
		try {
			await this.deps.chats.sortOut(
				chat,
				(await this.current(id))!.card,
				async (method, args) => {
					if (decided) throw new Error('This case is already settled. End the turn.');
					const now = await this.current(id);
					if (now?.card.state !== 'waiting') throw new Error('The person closed this case.');
					// A second call while the first one runs must not settle it twice; a call that failed may be made again.
					decided = true;
					try {
						return await this.decide(now, method, args);
					} catch (error) {
						decided = false;
						throw error;
					}
				},
				signal
			);
		} catch {
			// What it decided before it broke off stands.
		}
		const now = await this.current(id);
		if (now?.card.state !== 'waiting') return;
		const hold: MatterHold = (await this.deps.hold()) ?? 'failed';
		await this.post(chat, {
			...now.card,
			hold,
			...(hold === 'failed' ? { tries: (now.card.tries ?? 0) + 1, tried: this.stamp() } : {}),
		});
	}
	private async decide(matter: Matter, method: string, args: Record<string, unknown>) {
		const { chat, card } = matter,
			str = (name: string) => (typeof args[name] === 'string' ? args[name].trim() : ''),
			note = str('reason').slice(0, matterLimits.note),
			told = note ? { note } : {};
		if (method === 'matter_close') {
			await this.settle(matter, { kind: 'closed' }, told);
			return 'Closed. End the turn.';
		}
		const ask = await this.wanted(matter, method, args, str);
		if (!matterAsks((await this.current(card.id))!.card, ask, await this.deps.bot(card.bot))) {
			await this.settle(matter, await this.perform(chat, ask), told);
			return 'Done. End the turn.';
		}
		// Another bot may have joined the card meanwhile.
		const now = (await this.current(card.id))!.card;
		this.deps.asks(
			await this.post(chat, { ...now, ...told, state: 'asks', ask, decided: this.stamp() })
		);
		return 'The person decides on the card. End the turn.';
	}
	private async wanted(
		{ chat, card }: Matter,
		method: string,
		args: Record<string, unknown>,
		str: (name: string) => string
	): Promise<MatterAsk> {
		const text = str('text');
		if (method === 'send_to_task') {
			if (!text) throw new Error('text is required.');
			return { kind: 'send', ...(await this.deps.chats.taskFor(chat, str('task'))), text };
		}
		if (method === 'bot_handoff') {
			const names = (Array.isArray(args.bot) ? args.bot : [args.bot]).filter(
					(name) => typeof name === 'string'
				),
				target =
					names.length === 1
						? (await this.deps.roster()).find(
								(bot) => bot.id === names[0] || bot.name.toLowerCase() === names[0]!.toLowerCase()
							)
						: undefined;
			if (!target || !text) throw new Error('Name one bot of the list and give it the text.');
			if (target.id === card.bot || card.also?.some((item) => item.bot === target.id))
				throw new Error(`${target.name} handed this case over. Choose something else.`);
			if (target.state === 'paused') throw new Error(`${target.name} is paused.`);
			return { kind: 'bot', bot: target.id, name: target.name, text };
		}
		if (method !== 'create_task') throw new Error(`Unknown tool ${method}`);
		const projects = await this.deps.projects(),
			names = (Array.isArray(args.projects) ? args.projects : []).filter(
				(name) => typeof name === 'string'
			),
			found = names.map((name) =>
				projects.find(
					(item) => item.id === name || item.name.toLowerCase() === name.trim().toLowerCase()
				)
			),
			ids = [...new Set(found.flatMap((item) => (item ? [item.id] : [])))];
		if (!ids.length || found.some((item) => !item))
			throw new Error(`Name the projects: ${projects.map((item) => item.name).join(', ')}.`);
		if (card.scope !== '*' && ids[0] !== card.scope)
			throw new Error('The first project is the one this case is in.');
		const title = str('title').slice(0, 80),
			prompt = str('prompt');
		if (!title || !prompt) throw new Error('title and prompt are required.');
		return { kind: 'task', projects: ids, title, prompt };
	}
	private async perform(chat: string, ask: MatterAsk): Promise<MatterOutcome> {
		if (ask.kind === 'task')
			return { kind: 'task', task: await this.deps.createTask(chat, ask), title: ask.title };
		if (ask.kind === 'send') {
			const result = await this.deps.sendToTask(ask.task, ask.text);
			if (result !== 'sent') throw new Error(result);
			return { kind: 'sent', task: ask.task, title: ask.title };
		}
		const target = (await this.deps.roster()).find((bot) => bot.id === ask.bot),
			given = target && (await this.deps.chats.giveTo(chat, target, ask.text));
		if (!given) throw new Error(`${ask.name} is paused.`);
		return { kind: 'bot', bot: ask.bot, name: ask.name, chat: given.chat };
	}
	private async settle(
		{ chat, card: { id } }: Matter,
		outcome: MatterOutcome,
		more: Pick<MatterCard, 'note' | 'answered'>
	) {
		const card: MatterCard = {
			...released((await this.current(id))!.card),
			...more,
			state: 'done',
			outcome,
			decided: this.stamp(),
		};
		delete card.ask;
		await this.post(chat, card);
		await this.deps.settled(card).catch(() => {});
	}
	/** The person's answer; false — the card is not there or waits for nothing. An action that failed leaves the card as it was. */
	async answer(chat: string, id: string, action: string): Promise<boolean> {
		const matter = await this.current(id);
		if (!matter || matter.chat !== chat || matter.card.state === 'done') return false;
		if ((action !== 'start' && action !== 'decline') || this.answering.has(id)) return false;
		this.answering.add(id);
		try {
			const { card } = matter;
			if (action === 'decline') await this.settle(matter, { kind: 'declined' }, { answered: true });
			else if (card.ask)
				await this.settle(matter, await this.perform(chat, card.ask), { answered: true });
			else {
				const open = released(card);
				delete open.tries;
				delete open.tried;
				await this.post(chat, { ...open, counted: card.counted ?? this.stamp() });
				void this.kick();
			}
			return true;
		} finally {
			this.answering.delete(id);
		}
	}
}
function released(card: MatterCard): MatterCard {
	const open = { ...card };
	delete open.hold;
	return open;
}
