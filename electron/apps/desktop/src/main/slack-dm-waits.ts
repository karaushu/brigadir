import { randomUUID } from 'node:crypto';
import { atomicJson, readDocument } from '@brigadir/persistence';
import {
	isRecord,
	isSlackDmWait,
	slackDmBringLimit,
	slackDmBroughtNote,
	slackDmConditionPrompt,
	slackDmMessage,
	slackDmQuote,
	slackDmReportTries,
	slackDmVerdict,
	slackDmWaitChecks,
	slackDmWaitFor,
	slackDmWaitLimit,
	slackDmWaitOver,
	slackDmWaitReply,
	slackLocalize,
	slackReply,
	type SlackDmMessage,
	type SlackDmWait,
} from '@brigadir/core';

/** What a new wait is made of; the store adds its id, the time, the bot and the workspace. */
export type SlackDmWaitInput = Pick<
	SlackDmWait,
	'to' | 'name' | 'dm' | 'origin' | 'by' | 'language' | 'then'
>;
/** `ok` — waiting; `full` — the 20 are taken; `unsaved` — the file could not be written, so nothing waits. */
export type SlackDmWaitAdded = 'ok' | 'full' | 'unsaved';
/** A message to a recipient on its way: `sent` — Slack accepted it, the wait begins; `failed` — it did not go, or nobody knows. */
export type SlackDmSending = {
	sent(input: SlackDmWaitInput): Promise<SlackDmWaitAdded>;
	failed(): void;
};
/** Who runs the bot: `Your member ID`, and the bot user and workspace `auth.test` confirmed for the token in use. */
export type SlackDmIdentity = { by: string; bot: string; team: string };
export type SlackDmWaitsDeps = {
	/** `<dataRoot>/slack/dm-waits.json`; `write` makes the folder. */
	file(write: boolean): Promise<string>;
	/** One Web API call with the bot token; a refusal throws its code, `network` — Slack did not answer. */
	api(method: string, body: Record<string, unknown>): Promise<Record<string, unknown>>;
	/** One request to the agent of «Slack: answers», else the Helper agent; `null` — none, or its window is spent. */
	helper(prompt: string, characterLimit: number): Promise<string | null>;
	/** `null` — not known now: no `auth.test` has confirmed the token in use yet (the app just started, the token was replaced). */
	identity(): SlackDmIdentity | null;
	/** A message event Slack authorized for the bot (its own DM), not one of the person's own conversations. */
	ours(payload: Record<string, unknown>): boolean;
	/** A message the store held or took and gives back: it is handled as any other message. */
	pass(payload: Record<string, unknown>): void;
	/** What the bot told the thread of the request, for the Slack agent's next message there. */
	told?(channel: string, ts: string, lines: string[]): void;
	/** Slack can take a message now (the module on, a token Slack accepted). */
	ready(): boolean;
	now?(): number;
	pollMs?: number;
	/** How long a reply is held while its message is still being sent; 20 s — longer than a call's own limit. */
	holdMs?: number;
};
export const slackDmWaitPollMs = 60_000;
const holdLimit = 20,
	/**
	 * Taken replies are remembered by id only, each for a day — far longer than Slack repeats an event: Slack's repeats and
	 * the thread history skip them. None leaves earlier: a new wait is made only while the list has room for every reply
	 * the open waits may still take (`slackDmWaitChecks` each).
	 */
	takenLimit = 5000,
	takenMs = 24 * 3_600_000,
	/** Refusals that pass: the line for the person is posted again after them. */
	passing = new Set([
		'http_429',
		'ratelimited',
		'rate_limited',
		'internal_error',
		'service_unavailable',
		'fatal_error',
		'request_timeout',
	]);
type Hold = {
	sends: number;
	payloads: Record<string, unknown>[];
	timer: ReturnType<typeof setTimeout>;
};
/** `at` — when the reply was taken. */
type Taken = { channel: string; ts: string; at: number };

/**
 * spec/notifications-slack-notes-and-schedules#slack-dm-wait: the direct messages the bot waits a reply for. A wait lives in
 * `slack/dm-waits.json` (at most 20, 24 hours) and survives a restart. `claim` takes a reply before anything else reads
 * it, and its text is brought to the person; the answer on a condition goes out at most once — the wait is written as
 * `replying` first.
 */
export class SlackDmWaits {
	private waits: SlackDmWait[] = [];
	/** The replies taken (`channel` and `ts`, never a text): Slack delivers an event again, and a thread's history holds them. */
	private takenIds: Taken[] = [];
	/**
	 * Per DM channel, the `ts` of the newest taken reply that left `takenIds`: everything of that channel up to it stays out
	 * of a thread's history too, so a reply is protected however many came after it.
	 */
	private sealed: Record<string, string> = {};
	private timer: ReturnType<typeof setInterval> | null = null;
	/** Writes of the file, one after another: an older list never lands over a newer one. */
	private saving: Promise<void> = Promise.resolve();
	/** The replies of one DM are handled in order; another DM never waits for them. */
	private queues = new Map<string, Promise<void>>();
	/** Recipients a message is on its way to: their messages are held until the wait exists. */
	private holds = new Map<string, Hold>();
	/** A wait's last line in English without the mention: what the Slack agent is told; after a restart the stored line stands in. */
	private plain = new WeakMap<SlackDmWait, string>();
	/** Waits past their deadline whose end stands in their DM's line: no new message matches them. */
	private expiring = new Set<SlackDmWait>();
	private loadedYet = false;
	readonly loaded: Promise<void>;
	constructor(private readonly deps: SlackDmWaitsDeps) {
		this.loaded = this.load();
	}
	private now() {
		return this.deps.now?.() ?? Date.now();
	}
	private async load() {
		try {
			const value = await readDocument(await this.deps.file(false));
			if (isRecord(value) && Array.isArray(value.waits))
				this.waits = value.waits.filter(isSlackDmWait).slice(0, slackDmWaitLimit * 2);
			if (isRecord(value) && Array.isArray(value.taken))
				this.takenIds = value.taken
					.filter(
						(item): item is Taken =>
							isRecord(item) && typeof item.channel === 'string' && typeof item.ts === 'string'
					)
					.map(({ channel, ts, at }) => ({
						channel,
						ts,
						at: typeof at === 'number' && Number.isFinite(at) ? at : this.now(),
					}));
			if (isRecord(value) && isRecord(value.sealed))
				for (const [channel, ts] of Object.entries(value.sealed))
					if (typeof ts === 'string' && Number.isFinite(Number(ts))) this.sealed[channel] = ts;
			this.trim();
		} catch {
			// No file yet.
		}
		// The app stopped between the write and Slack's answer: the answer is not posted again, the person is told so.
		for (const wait of this.waits) if (wait.state === 'replying') wait.state = 'report';
		// A line whose post had begun may have reached the thread: it is not posted a second time.
		this.waits = this.waits.filter((wait) => !wait.report?.posting);
		this.loadedYet = true;
		this.schedule();
	}
	/** Throws when the file could not be written: what depends on the write does not happen. */
	private async save() {
		const write = this.saving
			.catch(() => {})
			.then(async () => {
				await atomicJson(await this.deps.file(true), {
					schemaVersion: 1,
					sealed: this.sealed,
					taken: this.takenIds,
					waits: this.waits,
				});
			});
		this.saving = write;
		try {
			await write;
		} finally {
			this.schedule();
		}
	}
	private schedule() {
		if (this.waits.length && !this.timer) {
			this.timer = setInterval(
				() => void this.poll().catch(() => {}),
				this.deps.pollMs ?? slackDmWaitPollMs
			);
			this.timer.unref?.();
		} else if (!this.waits.length && this.timer) {
			clearInterval(this.timer);
			this.timer = null;
		}
	}
	async list(): Promise<SlackDmWait[]> {
		await this.loaded;
		return this.waits.map((wait) => ({ ...wait }));
	}
	/**
	 * Whether the wait may be run now: `same` — by the person, the bot and the workspace that made it; `other` — one of
	 * them is confirmed to differ: the wait goes; `unknown` — the bot's identity is not confirmed now: nothing is done yet.
	 */
	private whose(wait: SlackDmWait): 'same' | 'other' | 'unknown' {
		const now = this.deps.identity();
		if (!now) return 'unknown';
		return wait.by === now.by && wait.bot === now.bot && wait.team === now.team ? 'same' : 'other';
	}
	private drop(wait: SlackDmWait) {
		this.waits = this.waits.filter((item) => item !== wait);
		this.expiring.delete(wait);
	}
	private live(wait: SlackDmWait) {
		return this.waits.includes(wait);
	}
	/**
	 * spec/notifications-slack-notes-and-schedules#slack-dm-wait: this message was taken as a reply. Whoever reads a DM thread's history
	 * leaves it out, also after a restart: a taken reply reaches no agent later either.
	 */
	taken(channel: string, ts: string): boolean {
		const sealed = this.sealed[channel];
		return this.tookIt(channel, ts) || (sealed !== undefined && Number(ts) <= Number(sealed));
	}
	/** Whether the file is read: until then nothing can be matched or left out, so messages wait for it. */
	get ready(): boolean {
		return this.loadedYet;
	}
	private tookIt(channel: string, ts: string) {
		return this.takenIds.some((item) => item.channel === channel && item.ts === ts);
	}
	/** The list keeps the ids of the last day; one that leaves it seals its channel up to its `ts`. */
	private trim() {
		const from = this.now() - takenMs,
			kept = this.takenIds.filter((item) => item.at >= from);
		for (const old of this.takenIds)
			if (!kept.includes(old) && !(Number(this.sealed[old.channel]) >= Number(old.ts)))
				this.sealed[old.channel] = old.ts;
		this.takenIds = kept;
	}
	// ---------- a new wait ----------
	/**
	 * A message with `wait` is about to be sent to `to`: a reply may come before Slack answers the post, so the recipient's
	 * messages in the bot's DM are held until `sent` or `failed`, and at most `holdMs`.
	 */
	sending(to: string): SlackDmSending {
		let hold = this.holds.get(to);
		if (!hold) {
			hold = {
				sends: 0,
				payloads: [],
				timer: setTimeout(() => this.release(to, true), this.deps.holdMs ?? 20_000),
			};
			hold.timer.unref?.();
			this.holds.set(to, hold);
		}
		hold.sends++;
		let ended = false;
		const end = () => {
			if (ended) return;
			ended = true;
			this.release(to, false);
		};
		return {
			sent: async (input) => {
				const added = await this.add(input).catch((): SlackDmWaitAdded => 'unsaved');
				end();
				return added;
			},
			failed: end,
		};
	}
	/** The held messages are matched again — with the new wait, when there is one — and the rest are handled as before. */
	private release(to: string, all: boolean) {
		const hold = this.holds.get(to);
		if (!hold) return;
		if (!all && --hold.sends > 0) return;
		clearTimeout(hold.timer);
		this.holds.delete(to);
		for (const payload of hold.payloads) if (!this.claim(payload)) this.deps.pass(payload);
	}
	/** A wait for the reply to a sent message; the same sent message is not added twice. Never one for the person's own DM. */
	private async add(input: SlackDmWaitInput): Promise<SlackDmWaitAdded> {
		await this.loaded;
		if (
			this.waits.some((wait) => wait.dm.channel === input.dm.channel && wait.dm.ts === input.dm.ts)
		)
			return 'ok';
		const identity = this.deps.identity();
		if (!identity || identity.by !== input.by || input.to === input.by) return 'unsaved';
		const open = this.waits.filter((wait) => wait.state === 'open');
		this.trim();
		// Room is kept for every reply the open waits and this one may still take — the replies left to bring without a
		// condition, the checks left with one: a taken id never has to leave within its day.
		const room = (wait: Pick<SlackDmWait, 'then' | 'checks' | 'brought'>) =>
			wait.then
				? Math.max(1, slackDmWaitChecks - (wait.checks ?? 0))
				: Math.max(1, slackDmBringLimit - (wait.brought?.count ?? 0));
		if (
			open.length >= slackDmWaitLimit ||
			this.takenIds.length + open.reduce((sum, wait) => sum + room(wait), 0) + room(input) >
				takenLimit
		)
			return 'full';
		const wait: SlackDmWait = {
			id: randomUUID().replace(/-/g, '').slice(0, 16),
			to: input.to,
			name: input.name,
			dm: { ...input.dm },
			origin: { ...input.origin },
			by: input.by,
			bot: identity.bot,
			team: identity.team,
			language: input.language,
			created: this.now(),
			...(input.then ? { then: { ...input.then } } : {}),
			state: 'open',
		};
		this.waits.push(wait);
		try {
			await this.save();
		} catch {
			this.drop(wait);
			return 'unsaved';
		}
		return 'ok';
	}
	// ---------- a reply ----------
	/**
	 * A `message` event before anything else reads it. `true` — it is a reply the store takes (or holds): it goes neither to
	 * the Slack section nor to the Slack agent. Decided at once from what is in memory; the work runs after.
	 */
	claim(payload: Record<string, unknown>): boolean {
		if (!this.loadedYet) return false;
		const message = slackDmMessage(payload);
		if (!message) return false;
		// Slack's repeat of a reply taken already: only that very message, never the channel's seal.
		if (this.tookIt(message.channel, message.ts)) return true;
		const hold = this.holds.get(message.user);
		if (hold && message.im && this.deps.ours(payload) && hold.payloads.length < holdLimit) {
			hold.payloads.push(payload);
			return true;
		}
		const mine = this.waits.filter(
			(wait) =>
				wait.state === 'open' && wait.dm.channel === message.channel && wait.to === message.user
		);
		if (!mine.length) return false;
		const now = this.now();
		// A wait confirmed to be another person's, bot's or workspace's goes without a word; one past its deadline ends as
		// a timeout, once. While the bot's identity is not confirmed nothing is a reply yet.
		for (const wait of mine) {
			const whose = this.whose(wait);
			if (whose === 'unknown') return false;
			if (whose === 'other') {
				this.drop(wait);
				void this.save().catch(() => {});
			} else if (slackDmWaitOver(wait, now)) this.expire(wait);
		}
		const wait = slackDmWaitFor(
			this.waits.filter((item) => !this.expiring.has(item)),
			message,
			now
		);
		if (!wait || wait === 'ambiguous') return false;
		this.takenIds.push({ channel: message.channel, ts: message.ts, at: now });
		this.trim();
		// Written at once: the reply stays out of a thread's history also when the app stops before it is handled.
		void this.save().catch(() => {});
		this.queue(message.channel, () => this.replied(wait, message, payload));
		return true;
	}
	private queue(channel: string, work: () => Promise<void>) {
		const next = (this.queues.get(channel) ?? Promise.resolve()).then(work).catch(() => {});
		this.queues.set(channel, next);
		void next.then(() => {
			if (this.queues.get(channel) === next) this.queues.delete(channel);
		});
	}
	/**
	 * The recipient answered: the reply is brought to the person. Without a condition the wait takes more replies for a
	 * while; with one each is checked, and the answer goes out once.
	 */
	private async replied(
		wait: SlackDmWait,
		message: SlackDmMessage,
		payload: Record<string, unknown>
	) {
		// An earlier reply of this DM ended the wait while this one stood in line: it is a message like any other.
		if (!this.live(wait) || wait.state !== 'open' || this.whose(wait) === 'other') {
			await this.forget(payload, message);
			return;
		}
		if (!wait.then) {
			const whose = this.whose(wait);
			if (whose === 'other') {
				this.drop(wait);
				await this.save().catch(() => {});
			} else if (whose === 'unknown')
				await this.finish(wait, slackDmWaitReply.notBrought(wait, slackDmWaitReply.unconfirmed));
			else await this.bring(wait, message);
			return;
		}
		if (await this.stopped(wait)) return;
		// The reply's id is on disk before its text leaves this machine: no later history holds what the helper read.
		try {
			await this.save();
		} catch {
			await this.finish(wait, slackDmWaitReply.unchecked(wait));
			return;
		}
		// The write took time: the text leaves this machine only for a wait still open and still the same person's,
		// bot's and workspace's.
		if (!this.live(wait) || wait.state !== 'open' || (await this.stopped(wait))) return;
		await this.bring(wait, message);
		if (!this.live(wait) || wait.state !== 'open' || (await this.stopped(wait))) return;
		const checks = (wait.checks ?? 0) + 1,
			verdict = slackDmVerdict(
				await this.deps
					.helper(slackDmConditionPrompt(wait.then.if, message.text), 200)
					.catch(() => null)
			);
		// The check took time: the wait may have ended, or the person, the bot or the workspace changed meanwhile.
		if (!this.live(wait) || wait.state !== 'open' || (await this.stopped(wait))) return;
		if (verdict === null) {
			await this.finish(wait, slackDmWaitReply.unchecked(wait));
			return;
		}
		if (!verdict) {
			wait.checks = checks;
			if (checks >= slackDmWaitChecks) {
				await this.finish(wait, slackDmWaitReply.checksOver(wait));
				return;
			}
			const first = !wait.told;
			wait.told = true;
			await this.save().catch(() => {});
			if (first) await this.tell(wait, slackDmWaitReply.notYet(wait)).catch(() => {});
			return;
		}
		// The state first, then the post: after a crash here the answer is never posted a second time.
		wait.state = 'replying';
		wait.report = { text: this.line(wait, slackDmWaitReply.unsure(wait)), tries: 0 };
		try {
			await this.save();
		} catch {
			this.drop(wait);
			await this.tell(wait, slackDmWaitReply.stateLost(wait)).catch(() => {});
			return;
		}
		// The write took time too: the answer goes out only with the person, the bot and the token of the request. A wait
		// confirmed to be another's goes; with the bot not confirmed now the answer is not posted and the person is told so
		// once Slack confirms the bot again.
		const whose = this.whose(wait);
		if (whose === 'other') {
			this.drop(wait);
			await this.save().catch(() => {});
			return;
		}
		if (whose === 'unknown') {
			await this.finish(wait, slackDmWaitReply.notSent(wait, slackDmWaitReply.unconfirmed));
			return;
		}
		let outcome: string;
		try {
			await this.deps.api('chat.postMessage', {
				channel: wait.dm.channel,
				...(message.threadTs !== null ? { thread_ts: wait.dm.ts } : {}),
				text: wait.then.reply,
				unfurl_links: false,
				unfurl_media: false,
			});
			outcome = slackDmWaitReply.met(wait);
		} catch (error) {
			outcome = unknown(error)
				? slackDmWaitReply.unsure(wait)
				: slackDmWaitReply.notSent(wait, slackDmRefusal(error, slackReply.dmNoWrite));
		}
		await this.finish(wait, outcome);
	}
	/**
	 * spec/notifications-slack-notes-and-schedules#slack-dm-wait: the reply's text goes to the person — in the thread of the
	 * request when it is their DM with the bot, else to that DM with a line in the thread — and to the Slack agent of that
	 * thread. It is posted once, from memory: the text is never written to disk.
	 */
	private async bring(wait: SlackDmWait, message: SlackDmMessage) {
		wait.brought = { count: (wait.brought?.count ?? 0) + 1, at: wait.brought?.at ?? this.now() };
		await this.save().catch(() => {});
		const quote = slackDmQuote(message),
			// The person's DM with the bot: a Slack DM channel's ID starts with D.
			mine = wait.origin.channel.startsWith('D'),
			name = wait.name || wait.to;
		this.deps.told?.(wait.origin.channel, wait.origin.ts, [
			slackDmBroughtNote(name, quote) +
				(mine ? '' : '\n(This thread is a channel: do not quote the reply here.)'),
		]);
		if (this.whose(wait) !== 'same') return;
		// Slack cannot take a message now: the text is not kept, so the person learns a reply came; a wait without a
		// condition ends with that line.
		if (!this.deps.ready()) {
			if (!wait.then)
				await this.finish(wait, slackDmWaitReply.notBrought(wait, slackDmWaitReply.notReady));
			return;
		}
		try {
			if (mine)
				await this.post(wait, `${this.line(wait, slackDmWaitReply.brought(wait))}\n${quote}`);
			else {
				await this.deps.api('chat.postMessage', {
					channel: wait.by,
					text: `${slackLocalize(slackDmWaitReply.broughtDm(wait), wait.language)}\n${quote}`,
					unfurl_links: false,
					unfurl_media: false,
				});
				await this.post(wait, this.line(wait, slackDmWaitReply.broughtElsewhere(wait))).catch(
					() => {}
				);
			}
		} catch (error) {
			// Slack did not answer: the reply may be there; it is not posted again.
			if (!unknown(error))
				await this.tell(
					wait,
					slackDmWaitReply.notBrought(wait, slackDmRefusal(error, slackReply.dmNoWrite))
				).catch(() => {});
		}
	}
	/**
	 * A taken reply cannot be checked on now: `true` — its handling ends here. A wait confirmed to be another's goes
	 * without a word. With the bot not confirmed the reply is not lost: the wait ends as «could not check the condition»,
	 * and the person is told once Slack confirms the bot — never «no reply».
	 */
	private async stopped(wait: SlackDmWait) {
		const whose = this.whose(wait);
		if (whose === 'same') return false;
		if (whose === 'other') {
			this.drop(wait);
			await this.save().catch(() => {});
		} else await this.finish(wait, slackDmWaitReply.unchecked(wait));
		return true;
	}
	/** `true` — the wait is still the same person's, bot's and workspace's; one confirmed to differ goes without a word. */
	private async still(wait: SlackDmWait) {
		const whose = this.whose(wait);
		if (whose === 'other') {
			this.drop(wait);
			await this.save().catch(() => {});
		}
		return whose === 'same';
	}
	/** A taken message that turned out to be no reply goes back to the usual handling; the file forgets its id too. */
	private async forget(payload: Record<string, unknown>, message: SlackDmMessage) {
		this.takenIds = this.takenIds.filter(
			(item) => item.channel !== message.channel || item.ts !== message.ts
		);
		await this.save().catch(() => {});
		this.deps.pass(payload);
	}
	// ---------- the line for the person ----------
	private line(wait: SlackDmWait, text: string) {
		return slackLocalize(slackDmWaitReply.forPerson(wait, text), wait.language);
	}
	private post(wait: SlackDmWait, text: string) {
		return this.deps.api('chat.postMessage', {
			channel: wait.origin.channel,
			thread_ts: wait.origin.ts,
			text,
			unfurl_links: false,
			unfurl_media: false,
		});
	}
	/** A line while the wait goes on: posted once, never repeated. */
	private async tell(wait: SlackDmWait, text: string) {
		if (this.whose(wait) !== 'same' || !this.deps.ready()) return;
		await this.post(wait, this.line(wait, text));
		this.deps.told?.(wait.origin.channel, wait.origin.ts, [slackLocalize(text, 'en')]);
	}
	/** The wait ends: its last line is written with it before it is posted, so a restart still tells the person. */
	private async finish(wait: SlackDmWait, text: string) {
		wait.state = 'report';
		wait.report = { text: this.line(wait, text), tries: 0 };
		this.plain.set(wait, slackLocalize(text, 'en'));
		this.expiring.delete(wait);
		await this.save().catch(() => {});
		await this.report(wait);
	}
	/**
	 * Posts the line and drops the wait. The attempt is written first (`posting`): a line whose post had begun is never
	 * posted again after a restart. It goes back in line only after a refusal that passes (a rate limit, a server-side
	 * error code), at most five times; a lasting refusal ends it; a post Slack did not answer for is not repeated.
	 */
	private async report(wait: SlackDmWait) {
		if (!this.live(wait) || !wait.report) return;
		if (!(await this.still(wait)) || !this.deps.ready()) return;
		wait.report.posting = true;
		try {
			await this.save();
		} catch {
			// Not written: a post now could be repeated after a restart. The next pass tries again.
			delete wait.report.posting;
			return;
		}
		// The write took time: the line goes out only with the person, the bot and the token of the request.
		const whose = this.whose(wait);
		if (whose !== 'same') {
			// Not posted: the file says so again, and the line waits until Slack confirms the bot; another's wait goes.
			delete wait.report.posting;
			if (whose === 'other') this.drop(wait);
			await this.save().catch(() => {});
			return;
		}
		try {
			await this.post(wait, wait.report.text);
			this.deps.told?.(wait.origin.channel, wait.origin.ts, [
				this.plain.get(wait) ?? wait.report.text,
			]);
		} catch (error) {
			if (passing.has(code(error)) && wait.report.tries + 1 < slackDmReportTries) {
				wait.report.tries++;
				delete wait.report.posting;
				await this.save().catch(() => {});
				return;
			}
		}
		this.drop(wait);
		await this.save().catch(() => {});
	}
	// ---------- time ----------
	/**
	 * The deadline passed: no new message matches the wait from now, and its end stands in its DM's line — after the
	 * replies taken in time, so a reply still being checked is not answered with «no reply».
	 */
	private expire(wait: SlackDmWait) {
		if (wait.state !== 'open' || this.expiring.has(wait)) return;
		this.expiring.add(wait);
		this.queue(wait.dm.channel, async () => {
			if (!this.live(wait) || wait.state !== 'open') return;
			// Without a condition a wait that brought a reply ends without a line.
			if (!wait.then && wait.brought) {
				this.drop(wait);
				await this.save().catch(() => {});
				return;
			}
			await this.finish(
				wait,
				wait.checks ? slackDmWaitReply.timeoutUnmet(wait) : slackDmWaitReply.timeout(wait)
			);
		});
	}
	/**
	 * One pass: waits past their deadline end, lines Slack refused are posted again, waits confirmed to be another
	 * person's or bot's go. While the bot's identity is not confirmed (no `auth.test` yet) everything stays as it is.
	 */
	async poll(): Promise<void> {
		await this.loaded;
		const now = this.now();
		for (const wait of [...this.waits]) {
			const whose = this.whose(wait);
			if (whose === 'unknown') continue;
			if (whose === 'other') {
				this.drop(wait);
				await this.save().catch(() => {});
			} else if (wait.state === 'open') {
				if (slackDmWaitOver(wait, now)) this.expire(wait);
			} else if (wait.state === 'report') this.queue(wait.dm.channel, () => this.report(wait));
		}
		await Promise.all([...this.queues.values()]);
	}
	/** Stops the timers; resolves when the work in flight and its write have ended. Held messages go back to the usual handling. */
	async dispose(): Promise<void> {
		if (this.timer) clearInterval(this.timer);
		this.timer = null;
		for (const to of [...this.holds.keys()]) this.release(to, true);
		await Promise.all([...this.queues.values()]);
		await this.saving.catch(() => {});
	}
}
function code(error: unknown) {
	return error instanceof Error ? error.message : String(error);
}
/** Slack did not answer the call (a timeout, a network or server error): nobody knows whether it went through. A rate limit is a refusal. */
function unknown(error: unknown) {
	return (error as { network?: unknown } | null)?.network === true && code(error) !== 'http_429';
}
/** spec/notifications-slack-notes-and-schedules#slack-dm: why Slack refused a call of a direct message; `scope` — what its `missing_scope` means. */
export function slackDmRefusal(error: unknown, scope: string) {
	const reason = code(error);
	return reason === 'missing_scope'
		? scope
		: reason === 'http_429'
			? slackReply.dmRateLimited
			: reason;
}
