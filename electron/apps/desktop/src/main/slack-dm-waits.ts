import { randomUUID } from 'node:crypto';
import { atomicJson, readDocument } from '@brigadir/persistence';
import {
	isRecord,
	isSlackDmWait,
	slackDmConditionPrompt,
	slackDmMessage,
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
export type SlackDmWaitsDeps = {
	/** `<dataRoot>/slack/dm-waits.json`; `write` makes the folder. */
	file(write: boolean): Promise<string>;
	/** One Web API call with the bot token; a refusal throws its code, `network` — Slack did not answer. */
	api(method: string, body: Record<string, unknown>): Promise<Record<string, unknown>>;
	/** One request to the agent of «Slack: answers», else the Helper agent; `null` — none, or its window is spent. */
	helper(prompt: string, characterLimit: number): Promise<string | null>;
	/** Who runs the bot now: `Your member ID`, the bot user and the workspace of the last `auth.test`. */
	identity(): { by: string; bot: string | null; team: string | null };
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
	seenLimit = 300,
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

/**
 * spec/notifications-slack-notes-and-schedules#slack-dm-wait: the direct messages the bot waits a reply for. A wait lives in
 * `slack/dm-waits.json` (at most 20, 24 hours) and survives a restart. `claim` takes a reply before anything else reads
 * it; the answer on a condition goes out at most once — the wait is written as `replying` first — and the line for the
 * person in the thread of the request never carries the reply's text.
 */
export class SlackDmWaits {
	private waits: SlackDmWait[] = [];
	private timer: ReturnType<typeof setInterval> | null = null;
	/** Writes of the file, one after another: an older list never lands over a newer one. */
	private saving: Promise<void> = Promise.resolve();
	/** The replies of one DM are handled in order; another DM never waits for them. */
	private queues = new Map<string, Promise<void>>();
	/** The replies taken already (`channel/ts`): Slack delivers an event again when the ack was late. */
	private seen: string[] = [];
	/** Recipients a message is on its way to: their messages are held until the wait exists. */
	private holds = new Map<string, Hold>();
	/** A wait's last line in English without the mention: what the Slack agent is told; after a restart the stored line stands in. */
	private plain = new WeakMap<SlackDmWait, string>();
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
		} catch {
			// No file yet.
		}
		// The app stopped between the write and Slack's answer: the answer is not posted again, the person is told so.
		for (const wait of this.waits) if (wait.state === 'replying') wait.state = 'report';
		this.loadedYet = true;
		this.schedule();
	}
	/** Throws when the file could not be written: what depends on the write does not happen. */
	private async save() {
		const write = this.saving
			.catch(() => {})
			.then(async () => {
				await atomicJson(await this.deps.file(true), { schemaVersion: 1, waits: this.waits });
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
	/** The wait is run only by the person, the bot and the workspace that made it. */
	private same(wait: SlackDmWait) {
		const now = this.deps.identity();
		return wait.by === now.by && wait.bot === now.bot && wait.team === now.team;
	}
	private drop(wait: SlackDmWait) {
		this.waits = this.waits.filter((item) => item !== wait);
	}
	private live(wait: SlackDmWait) {
		return this.waits.includes(wait);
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
	/** A wait for the reply to a sent message; the same sent message is not added twice. */
	private async add(input: SlackDmWaitInput): Promise<SlackDmWaitAdded> {
		await this.loaded;
		if (
			this.waits.some((wait) => wait.dm.channel === input.dm.channel && wait.dm.ts === input.dm.ts)
		)
			return 'ok';
		const identity = this.deps.identity();
		if (!identity.bot || !identity.team || identity.by !== input.by) return 'unsaved';
		if (this.waits.filter((wait) => wait.state === 'open').length >= slackDmWaitLimit)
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
		const key = `${message.channel}/${message.ts}`;
		if (this.seen.includes(key)) return true;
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
		// A wait of another person, bot or workspace goes without a word; one past its deadline ends as a timeout, once.
		for (const wait of mine) {
			if (!this.same(wait)) {
				this.drop(wait);
				void this.save().catch(() => {});
			} else if (slackDmWaitOver(wait, now)) this.expire(wait);
		}
		const wait = slackDmWaitFor(this.waits, message, now);
		if (!wait || wait === 'ambiguous') return false;
		this.seen.push(key);
		if (this.seen.length > seenLimit) this.seen.splice(0, this.seen.length - seenLimit);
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
	/** The recipient answered. Without a condition the person is told; with one it is checked, and the answer goes out once. */
	private async replied(
		wait: SlackDmWait,
		message: SlackDmMessage,
		payload: Record<string, unknown>
	) {
		// An earlier reply of this DM ended the wait while this one stood in line: it is a message like any other.
		if (!this.live(wait) || wait.state !== 'open' || !this.same(wait)) {
			this.forget(payload, message);
			return;
		}
		if (!wait.then) {
			await this.finish(wait, slackDmWaitReply.replied(wait));
			return;
		}
		const checks = (wait.checks ?? 0) + 1,
			verdict = slackDmVerdict(
				await this.deps
					.helper(slackDmConditionPrompt(wait.then.if, message.text), 200)
					.catch(() => null)
			);
		// The check took time: the wait may have ended, or the person, the bot or the workspace changed meanwhile.
		if (!this.live(wait) || wait.state !== 'open') return;
		if (!this.same(wait)) {
			this.drop(wait);
			await this.save().catch(() => {});
			return;
		}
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
	/** A taken message that turned out to be no reply goes back to the usual handling. */
	private forget(payload: Record<string, unknown>, message: SlackDmMessage) {
		this.seen = this.seen.filter((key) => key !== `${message.channel}/${message.ts}`);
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
		if (!this.same(wait) || !this.deps.ready()) return;
		await this.post(wait, this.line(wait, text));
		this.deps.told?.(wait.origin.channel, wait.origin.ts, [slackLocalize(text, 'en')]);
	}
	/** The wait ends: its last line is written with it before it is posted, so a restart still tells the person. */
	private async finish(wait: SlackDmWait, text: string) {
		wait.state = 'report';
		wait.report = { text: this.line(wait, text), tries: 0 };
		this.plain.set(wait, slackLocalize(text, 'en'));
		await this.save().catch(() => {});
		await this.report(wait);
	}
	/**
	 * Posts the line and drops the wait. Posted again only after a refusal that passes (a rate limit, a server-side error
	 * code), at most five times; a lasting refusal ends it; a post Slack did not answer for is not repeated — the thread
	 * never gets the line twice.
	 */
	private async report(wait: SlackDmWait) {
		if (!this.live(wait) || !wait.report) return;
		if (!this.same(wait)) {
			this.drop(wait);
			await this.save().catch(() => {});
			return;
		}
		if (!this.deps.ready()) return;
		try {
			await this.post(wait, wait.report.text);
			this.deps.told?.(wait.origin.channel, wait.origin.ts, [
				this.plain.get(wait) ?? wait.report.text,
			]);
		} catch (error) {
			if (passing.has(code(error)) && wait.report.tries + 1 < slackDmReportTries) {
				wait.report.tries++;
				await this.save().catch(() => {});
				return;
			}
		}
		this.drop(wait);
		await this.save().catch(() => {});
	}
	// ---------- time ----------
	/** The deadline passed: the wait ends once, with its line. Marked at once, so no message matches it meanwhile. */
	private expire(wait: SlackDmWait) {
		if (wait.state !== 'open') return;
		const text = wait.checks ? slackDmWaitReply.timeoutUnmet(wait) : slackDmWaitReply.timeout(wait);
		wait.state = 'report';
		wait.report = { text: this.line(wait, text), tries: 0 };
		this.plain.set(wait, slackLocalize(text, 'en'));
		this.queue(wait.dm.channel, async () => {
			await this.save().catch(() => {});
			await this.report(wait);
		});
	}
	/** One pass: waits past their deadline end, lines Slack refused are posted again, waits of another person or bot go. */
	async poll(): Promise<void> {
		await this.loaded;
		const now = this.now();
		for (const wait of [...this.waits]) {
			if (wait.state === 'open') {
				if (!this.same(wait)) {
					this.drop(wait);
					await this.save().catch(() => {});
				} else if (slackDmWaitOver(wait, now)) this.expire(wait);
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
