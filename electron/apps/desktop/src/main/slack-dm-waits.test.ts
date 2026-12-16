import { readFileSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SlackDmWait } from '@brigadir/core';
import { SlackDmWaits, type SlackDmIdentity, type SlackDmWaitInput } from './slack-dm-waits';

const roots: string[] = [];
const all: SlackDmWaits[] = [];
afterEach(async () => {
	await Promise.all(all.splice(0).map((item) => item.dispose()));
	await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

type Call = { method: string; body: Record<string, any> };
const hour = 3_600_000,
	start = Date.parse('2026-12-01T10:00:00Z'),
	/** Words only the recipient's reply holds: they must show up nowhere but in the helper's prompt. */
	secret = 'zx-secret-reply-words';
/** A refusal as `Slack.call` throws it: its code, `network` — Slack did not answer (or answered 429 / 5xx). */
const refusal = (code: string, network = false) =>
	Object.assign(new Error(code), network ? { network: true } : {});
function deferred<T>() {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>((done) => (resolve = done));
	return { promise, resolve };
}
const input = (extra: Partial<SlackDmWaitInput> = {}): SlackDmWaitInput => ({
	to: 'U6IE0001',
	name: 'Igor',
	dm: { channel: 'D0IGOR', ts: '1000.000100' },
	origin: { channel: 'C0DEPLOY', ts: '900.000100' },
	by: 'U1AB',
	language: 'en',
	...extra,
});
const then = { if: 'confirms that it works', reply: 'Thanks, Igor!' };
let events = 0;
/** A message of the recipient in the bot's DM, as Socket Mode delivers it. */
const reply = (extra: Record<string, unknown> = {}) => ({
	event_id: `Ev${++events}`,
	event: {
		type: 'message',
		channel_type: 'im',
		user: 'U6IE0001',
		channel: 'D0IGOR',
		ts: `2000.${String(++events).padStart(6, '0')}`,
		text: `yes, ${secret}`,
		...extra,
	},
});
const inThread = (extra: Record<string, unknown> = {}) =>
	reply({ thread_ts: '1000.000100', ...extra });

async function setup(options: { root?: string; holdMs?: number; gate?: Promise<void> } = {}) {
	const dir = options.root ?? (await mkdtemp(join(tmpdir(), 'brigadir-slack-dm-waits-')));
	if (!options.root) roots.push(dir);
	const file = join(dir, 'dm-waits.json');
	const state = {
		now: start,
		ready: true,
		/** `null` — no `auth.test` has confirmed the token in use. */
		identity: { by: 'U1AB', bot: 'UBOT', team: 'T0ACME' } as SlackDmIdentity | null,
		ours: true,
		/** The file cannot be written. */
		unwritable: false,
		/** Runs when a write of the file begins: what changes while it is written. */
		onWrite: null as (() => void) | null,
		helper: (async () => null) as (prompt: string) => Promise<string | null>,
		/** What Slack answers to a call; a throw is a refusal. */
		slack: ((call) => ({ ok: true, channel: call.body.channel, ts: '3000.000100' })) as (
			call: Call
		) => Record<string, unknown>,
	};
	const calls: Call[] = [],
		prompts: string[] = [],
		passed: Record<string, unknown>[] = [],
		told: { channel: string; ts: string; lines: string[] }[] = [];
	const waits = new SlackDmWaits({
		file: async (write) => {
			if (write) state.onWrite?.();
			if (write && state.unwritable) throw new Error('EACCES');
			// The read of the file at start takes as long as a test says.
			if (!write) await options.gate;
			return file;
		},
		api: async (method, body) => {
			const call = { method, body };
			calls.push(call);
			return state.slack(call);
		},
		helper: async (prompt) => {
			prompts.push(prompt);
			return state.helper(prompt);
		},
		identity: () => (state.identity ? { ...state.identity } : null),
		ours: () => state.ours,
		pass: (payload) => void passed.push(payload),
		told: (channel, ts, lines) => void told.push({ channel, ts, lines }),
		ready: () => state.ready,
		now: () => state.now,
		// The pass runs only when a test asks for it.
		pollMs: 3_600_000,
		...(options.holdMs ? { holdMs: options.holdMs } : {}),
	});
	all.push(waits);
	if (!options.gate) await waits.loaded;
	const inner = waits as unknown as { queues: Map<string, Promise<void>>; saving: Promise<void> };
	/** Everything a `claim` started has ended: the work of every DM and the file's write. */
	const drain = async () => {
		for (let round = 0; round < 50; round++) {
			await Promise.all([...inner.queues.values()]);
			await inner.saving.catch(() => {});
			await new Promise((resolve) => setImmediate(resolve));
			if (!inner.queues.size) return;
		}
		throw new Error('the waits never settled');
	};
	const posts = () => calls.filter((call) => call.method === 'chat.postMessage');
	return {
		dir,
		file,
		state,
		waits,
		calls,
		prompts,
		passed,
		told,
		drain,
		/** The lines the thread of the request got. */
		origin: () =>
			posts()
				.filter((call) => call.body.channel === 'C0DEPLOY')
				.map((call) => call.body.text as string),
		/** What the bot posted to a DM: only the answer on a condition may be there. */
		direct: () => posts().filter((call) => String(call.body.channel).startsWith('D')),
		saved: async () =>
			JSON.parse(await readFile(file, 'utf8')) as {
				schemaVersion: number;
				sealed: Record<string, string>;
				taken: { channel: string; ts: string }[];
				waits: SlackDmWait[];
			},
		raw: () => readFile(file, 'utf8'),
		/** The waits as the store holds them now: what a write that begins is about to put in the file. */
		peek: () => (waits as unknown as { waits: SlackDmWait[] }).waits,
		/** A wait for a sent message, as `dmSend` opens it. */
		open: (extra: Partial<SlackDmWaitInput> = {}) => {
			const wait = input(extra);
			return waits.sending(wait.to).sent(wait);
		},
	};
}
type Test = Awaited<ReturnType<typeof setup>>;
/** Nothing of the reply's text left the helper's prompt. */
async function expectNoLeak(test: Test) {
	expect(JSON.stringify(test.calls)).not.toContain(secret);
	expect(JSON.stringify(test.told)).not.toContain(secret);
	expect(await test.raw()).not.toContain(secret);
	expect(JSON.stringify(await test.waits.list())).not.toContain(secret);
}
const record = (extra: Partial<SlackDmWait> = {}): SlackDmWait => ({
	id: 'w1',
	to: 'U6IE0001',
	name: 'Igor',
	dm: { channel: 'D0IGOR', ts: '1000.000100' },
	origin: { channel: 'C0DEPLOY', ts: '900.000100' },
	by: 'U1AB',
	bot: 'UBOT',
	team: 'T0ACME',
	language: 'en',
	created: start,
	state: 'open',
	...extra,
});

describe('SlackDmWaits (spec/notifications-slack-notes-and-schedules#slack-dm-wait)', () => {
	describe('a new wait', () => {
		it('writes the wait to dm-waits.json with the bot and the workspace of that moment', async () => {
			const test = await setup();
			expect(await test.open({ then })).toBe('ok');
			const saved = await test.saved();
			expect(saved).toEqual({
				schemaVersion: 1,
				sealed: {},
				taken: [],
				waits: [
					{
						id: expect.stringMatching(/^[0-9a-f]{16}$/),
						to: 'U6IE0001',
						name: 'Igor',
						dm: { channel: 'D0IGOR', ts: '1000.000100' },
						origin: { channel: 'C0DEPLOY', ts: '900.000100' },
						by: 'U1AB',
						bot: 'UBOT',
						team: 'T0ACME',
						language: 'en',
						created: start,
						then,
						state: 'open',
					},
				],
			});
			expect(await test.waits.list()).toEqual(saved.waits);
			// Rule 10: sorted keys, 2-space indent.
			expect(await test.raw()).toMatch(
				/^\{\n {2}"schemaVersion": 1,\n {2}"sealed": \{\},\n {2}"taken": \[\],\n {2}"waits": \[/
			);
			// Opening a wait says nothing to anyone.
			expect(test.calls).toEqual([]);
		});

		it('keeps one wait for the same sent message', async () => {
			const test = await setup();
			expect(await test.open()).toBe('ok');
			expect(await test.open()).toBe('ok');
			expect((await test.saved()).waits).toHaveLength(1);
			expect(await test.waits.list()).toHaveLength(1);
		});

		it('refuses the 21st open wait', async () => {
			const test = await setup();
			for (let index = 0; index < 20; index++)
				expect(await test.open({ dm: { channel: 'D0IGOR', ts: `1000.0001${10 + index}` } })).toBe(
					'ok'
				);
			expect(await test.open({ dm: { channel: 'D0IGOR', ts: '1000.000900' } })).toBe('full');
			expect(
				await test.open({ to: 'U3QA0001', dm: { channel: 'D0OLIA', ts: '1000.000100' } })
			).toBe('full');
			expect(await test.waits.list()).toHaveLength(20);
			expect((await test.saved()).waits).toHaveLength(20);
		});

		it('keeps nothing in memory when the file cannot be written', async () => {
			const test = await setup();
			test.state.unwritable = true;
			expect(await test.open()).toBe('unsaved');
			expect(await test.waits.list()).toEqual([]);
			await expect(test.raw()).rejects.toThrow();
			// Nothing waits: the recipient's message is a message like any other.
			expect(test.waits.claim(inThread())).toBe(false);
			expect(test.waits.claim(reply())).toBe(false);
			await test.drain();
			expect(test.calls).toEqual([]);
		});

		it('opens no wait while the identity is not confirmed, for another person’s request or for the person’s own DM', async () => {
			const test = await setup();
			const known = test.state.identity;
			test.state.identity = null;
			expect(await test.open()).toBe('unsaved');
			test.state.identity = { by: 'U9ZZ', bot: 'UBOT', team: 'T0ACME' };
			expect(await test.open()).toBe('unsaved');
			// The person is never their own recipient.
			test.state.identity = known;
			expect(
				await test.open({ to: 'U1AB', name: 'Andy', dm: { channel: 'D0SELF', ts: '1000.000100' } })
			).toBe('unsaved');
			await expect(test.raw()).rejects.toThrow();
			expect(await test.waits.list()).toEqual([]);
			expect(test.waits.claim(reply())).toBe(false);
		});

		it('keeps two waits for two messages to one person from one thread, and ends only the one a thread reply means', async () => {
			const test = await setup();
			expect(await test.open()).toBe('ok');
			expect(await test.open({ dm: { channel: 'D0IGOR', ts: '1000.000200' } })).toBe('ok');
			expect(await test.waits.list()).toHaveLength(2);
			// A message of its own could answer either: it is not a reply, and both waits stay.
			expect(test.waits.claim(reply())).toBe(false);
			await test.drain();
			expect(test.calls).toEqual([]);
			expect((await test.waits.list()).map((wait) => wait.state)).toEqual(['open', 'open']);
			// A thread that is neither's.
			expect(test.waits.claim(reply({ thread_ts: '500.000100' }))).toBe(false);
			// In the first one's thread.
			expect(test.waits.claim(inThread())).toBe(true);
			await test.drain();
			expect(test.origin()).toEqual(['<@U1AB> 💬 *Igor replied* to the direct message']);
			expect((await test.saved()).waits.map((wait) => wait.dm.ts)).toEqual(['1000.000200']);
			// One open wait is left in the DM: now a message of its own is its reply.
			expect(test.waits.claim(reply())).toBe(true);
			await test.drain();
			expect(test.origin()).toHaveLength(2);
			expect((await test.saved()).waits).toEqual([]);
			expect(test.passed).toEqual([]);
		});
	});

	describe('a reply without a condition', () => {
		for (const [how, make] of [
			['in the thread of the sent message', inThread],
			['as a message of its own', reply],
		] as const)
			it(`tells the thread of the request once, ${how}, and never the reply’s text`, async () => {
				const test = await setup();
				await test.open();
				expect(test.waits.claim(make())).toBe(true);
				await test.drain();
				expect(test.calls).toEqual([
					{
						method: 'chat.postMessage',
						body: {
							channel: 'C0DEPLOY',
							thread_ts: '900.000100',
							text: '<@U1AB> 💬 *Igor replied* to the direct message',
							unfurl_links: false,
							unfurl_media: false,
						},
					},
				]);
				expect((await test.saved()).waits).toEqual([]);
				expect(await test.waits.list()).toEqual([]);
				// Nobody read the reply.
				expect(test.prompts).toEqual([]);
				// The Slack agent is told the line in English, without the mention.
				expect(test.told).toEqual([
					{
						channel: 'C0DEPLOY',
						ts: '900.000100',
						lines: ['💬 *Igor replied* to the direct message'],
					},
				]);
				await expectNoLeak(test);
				expect(test.passed).toEqual([]);
				// The wait is over: the next message is a message like any other.
				expect(test.waits.claim(make())).toBe(false);
			});

		it('takes a redelivered reply again and posts nothing more', async () => {
			const test = await setup();
			await test.open();
			const payload = inThread();
			expect(test.waits.claim(payload)).toBe(true);
			// Slack's ack was late: the same event again, before the work ended and after it.
			expect(test.waits.claim({ ...payload, event_id: 'EvAgain' })).toBe(true);
			await test.drain();
			expect(test.waits.claim(payload)).toBe(true);
			await test.drain();
			expect(test.origin()).toEqual(['<@U1AB> 💬 *Igor replied* to the direct message']);
			expect(test.passed).toEqual([]);
		});

		it('writes the line in the request’s language and mentions a recipient Slack gave no name for', async () => {
			const test = await setup();
			await test.open({ language: 'uk', name: 'Ігор' });
			await test.open({
				to: 'U3QA0001',
				name: '',
				dm: { channel: 'D0OLIA', ts: '1000.000100' },
			});
			expect(test.waits.claim(reply())).toBe(true);
			expect(test.waits.claim(reply({ user: 'U3QA0001', channel: 'D0OLIA' }))).toBe(true);
			await test.drain();
			expect(test.origin().sort()).toEqual([
				'<@U1AB> 💬 *<@U3QA0001> replied* to the direct message',
				'<@U1AB> 💬 *Ігор відповів(-ла)* на особисте повідомлення',
			]);
			// The thread reads the request's language with the mention; the agent is told in English without it.
			expect(test.told.map((item) => item.lines).sort()).toEqual([
				['💬 *<@U3QA0001> replied* to the direct message'],
				['💬 *Ігор replied* to the direct message'],
			]);
			expect(
				test.told.every((item) => item.channel === 'C0DEPLOY' && item.ts === '900.000100')
			).toBe(true);
		});

		it('takes a thread reply also sent to the DM (`thread_broadcast`) and a /me line as replies', async () => {
			const test = await setup();
			await test.open();
			await test.open({ dm: { channel: 'D0IGOR', ts: '1000.000200' } });
			expect(test.waits.claim(inThread({ subtype: 'thread_broadcast' }))).toBe(true);
			await test.drain();
			expect(test.origin()).toEqual(['<@U1AB> 💬 *Igor replied* to the direct message']);
			expect((await test.saved()).waits.map((wait) => wait.dm.ts)).toEqual(['1000.000200']);
			// One open wait is left: a /me line of its own is its reply.
			expect(test.waits.claim(reply({ subtype: 'me_message' }))).toBe(true);
			await test.drain();
			expect(test.origin()).toHaveLength(2);
			expect((await test.saved()).waits).toEqual([]);
			expect(test.passed).toEqual([]);
			await expectNoLeak(test);
		});

		it('takes no message of a bot, another person or another channel, no edit and no earlier message', async () => {
			const test = await setup();
			await test.open();
			expect(test.waits.claim(reply({ bot_id: 'B01' }))).toBe(false);
			expect(test.waits.claim(reply({ user: 'U3QA0001' }))).toBe(false);
			expect(test.waits.claim(reply({ user: 'U1AB' }))).toBe(false);
			expect(test.waits.claim(reply({ channel: 'D0OTHER' }))).toBe(false);
			expect(test.waits.claim(reply({ subtype: 'message_changed' }))).toBe(false);
			expect(test.waits.claim(reply({ subtype: 'message_deleted' }))).toBe(false);
			expect(test.waits.claim(reply({ ts: '999.000100' }))).toBe(false);
			expect(test.waits.claim({ event: { type: 'app_mention' } })).toBe(false);
			await test.drain();
			expect(test.calls).toEqual([]);
			expect(test.passed).toEqual([]);
			expect((await test.waits.list()).map((wait) => wait.state)).toEqual(['open']);
		});
	});

	describe('a reply with a condition', () => {
		it('answers the recipient once in the thread when the helper says YES, and tells the person', async () => {
			const test = await setup();
			await test.open({ then });
			test.state.helper = async () => 'YES';
			/** The file as it is when the answer goes out. */
			const at = { post: '' };
			test.state.slack = (call) => {
				if (call.body.channel === 'D0IGOR') at.post = readFileSync(test.file, 'utf8');
				return { ok: true, channel: call.body.channel, ts: '3000.000100' };
			};
			expect(test.waits.claim(inThread())).toBe(true);
			await test.drain();
			expect(test.calls.map((call) => call.body)).toEqual([
				{
					channel: 'D0IGOR',
					thread_ts: '1000.000100',
					text: 'Thanks, Igor!',
					unfurl_links: false,
					unfurl_media: false,
				},
				{
					channel: 'C0DEPLOY',
					thread_ts: '900.000100',
					text: '<@U1AB> 💬 *Igor replied* — ✅ the condition was met, the answer was sent',
					unfurl_links: false,
					unfurl_media: false,
				},
			]);
			// The one request to the helper holds the condition and the reply.
			expect(test.prompts).toHaveLength(1);
			expect(test.prompts[0]).toContain('confirms that it works');
			expect(test.prompts[0]).toContain(`yes, ${secret}`);
			// The state was written before the post: a crash here never posts the answer again.
			const written = JSON.parse(at.post) as { waits: SlackDmWait[] };
			expect(written.waits).toHaveLength(1);
			expect(written.waits[0]).toMatchObject({
				state: 'replying',
				report: {
					text: '<@U1AB> 💬 *Igor replied* — ⚠️ not sure the answer was delivered: Slack did not answer',
					tries: 0,
				},
			});
			expect(at.post).not.toContain(secret);
			expect(test.told).toEqual([
				{
					channel: 'C0DEPLOY',
					ts: '900.000100',
					lines: ['💬 *Igor replied* — ✅ the condition was met, the answer was sent'],
				},
			]);
			expect((await test.saved()).waits).toEqual([]);
			await expectNoLeak(test);
			// The answer went out: a second reply is a message like any other.
			expect(test.waits.claim(inThread())).toBe(false);
			expect(test.waits.claim(reply())).toBe(false);
			await test.waits.poll();
			expect(test.direct()).toHaveLength(1);
			expect(test.origin()).toHaveLength(1);
			expect(test.prompts).toHaveLength(1);
		});

		it('answers as a message of its own when the reply was one', async () => {
			const test = await setup();
			await test.open({ then });
			test.state.helper = async () => ' yes.';
			expect(test.waits.claim(reply())).toBe(true);
			await test.drain();
			expect(test.direct().map((call) => call.body)).toEqual([
				{ channel: 'D0IGOR', text: 'Thanks, Igor!', unfurl_links: false, unfurl_media: false },
			]);
			expect(test.origin()).toEqual([
				'<@U1AB> 💬 *Igor replied* — ✅ the condition was met, the answer was sent',
			]);
		});

		it('keeps waiting on NO: one «not met yet» line, later replies checked silently, the 10th ends it', async () => {
			const test = await setup();
			await test.open({ then });
			test.state.helper = async () => 'NO';
			expect(test.waits.claim(inThread())).toBe(true);
			await test.drain();
			const notYet = '<@U1AB> 💬 *Igor replied* — the condition is not met yet, still waiting';
			expect(test.origin()).toEqual([notYet]);
			expect(test.direct()).toEqual([]);
			expect((await test.saved()).waits).toMatchObject([{ state: 'open', told: true, checks: 1 }]);
			// What the Slack agent learns of it carries no mention and no reply.
			expect(test.told).toEqual([
				{
					channel: 'C0DEPLOY',
					ts: '900.000100',
					lines: ['💬 *Igor replied* — the condition is not met yet, still waiting'],
				},
			]);
			// The second NO says nothing more.
			expect(test.waits.claim(reply())).toBe(true);
			await test.drain();
			expect(test.origin()).toEqual([notYet]);
			expect((await test.saved()).waits).toMatchObject([{ state: 'open', checks: 2 }]);
			for (let index = 3; index <= 9; index++) {
				expect(test.waits.claim(index % 2 ? inThread() : reply())).toBe(true);
				await test.drain();
			}
			expect(test.origin()).toEqual([notYet]);
			expect((await test.saved()).waits).toMatchObject([{ state: 'open', checks: 9 }]);
			// The 10th.
			expect(test.waits.claim(reply())).toBe(true);
			await test.drain();
			expect(test.origin()).toEqual([
				notYet,
				'<@U1AB> 💬 *Igor replied* — the condition was not met after 10 replies, no longer waiting',
			]);
			expect(test.prompts).toHaveLength(10);
			expect(test.direct()).toEqual([]);
			expect((await test.saved()).waits).toEqual([]);
			await expectNoLeak(test);
			expect(test.waits.claim(reply())).toBe(false);
		});

		it('sends the answer when a later reply meets the condition', async () => {
			const test = await setup();
			await test.open({ then });
			test.state.helper = async () => 'NO';
			expect(test.waits.claim(reply())).toBe(true);
			await test.drain();
			test.state.helper = async () => 'YES';
			expect(test.waits.claim(inThread())).toBe(true);
			await test.drain();
			expect(test.direct().map((call) => call.body.text)).toEqual(['Thanks, Igor!']);
			expect(test.origin()).toEqual([
				'<@U1AB> 💬 *Igor replied* — the condition is not met yet, still waiting',
				'<@U1AB> 💬 *Igor replied* — ✅ the condition was met, the answer was sent',
			]);
			expect((await test.saved()).waits).toEqual([]);
		});

		for (const [what, answer] of [
			['no helper agent', async () => null],
			['another word', async () => 'It depends on what works means.'],
			['a sentence that holds both words', async () => 'YES or NO? NO'],
			['the word with a reason after it', async () => 'Yes, it works'],
			['a helper that fails', async () => Promise.reject(new Error('window spent'))],
		] as const)
			it(`ends the wait with «could not check» and sends nothing on ${what}`, async () => {
				const test = await setup();
				await test.open({ then });
				test.state.helper = answer;
				expect(test.waits.claim(inThread())).toBe(true);
				await test.drain();
				expect(test.direct()).toEqual([]);
				expect(test.origin()).toEqual([
					'<@U1AB> 💬 *Igor replied* — could not check the condition, nothing was sent',
				]);
				expect((await test.saved()).waits).toEqual([]);
				await expectNoLeak(test);
				expect(test.waits.claim(inThread())).toBe(false);
			});

		for (const [what, error, line] of [
			[
				'a rate limit',
				refusal('http_429', true),
				'the condition was met, but the answer was not sent: Slack is limiting the bot’s requests: try again later',
			],
			[
				'missing_scope',
				refusal('missing_scope'),
				'the condition was met, but the answer was not sent: the bot lacks the chat:write permission',
			],
			[
				'another code',
				refusal('channel_not_found'),
				'the condition was met, but the answer was not sent: channel_not_found',
			],
			[
				'no answer from Slack',
				refusal('unreachable', true),
				'⚠️ not sure the answer was delivered: Slack did not answer',
			],
			[
				'a server error',
				refusal('http_503', true),
				'⚠️ not sure the answer was delivered: Slack did not answer',
			],
		] as const)
			it(`never posts the answer again after ${what}`, async () => {
				const test = await setup();
				await test.open({ then });
				test.state.helper = async () => 'YES';
				test.state.slack = (call) => {
					if (call.body.channel === 'D0IGOR') throw error;
					return { ok: true, channel: call.body.channel, ts: '3000.000100' };
				};
				expect(test.waits.claim(inThread())).toBe(true);
				await test.drain();
				expect(test.direct()).toHaveLength(1);
				expect(test.origin()).toEqual([`<@U1AB> 💬 *Igor replied* — ${line}`]);
				expect(test.origin().join('\n')).not.toContain('the answer was sent');
				expect((await test.saved()).waits).toEqual([]);
				// Neither a later pass nor a later reply tries it again.
				await test.waits.poll();
				await test.waits.poll();
				expect(test.waits.claim(inThread())).toBe(false);
				await test.drain();
				expect(test.direct()).toHaveLength(1);
				expect(test.origin()).toHaveLength(1);
			});

		it('posts nothing to the recipient when the state cannot be written before the answer', async () => {
			const test = await setup();
			await test.open({ then });
			test.state.helper = async () => {
				// The disk goes away right before the write of `replying`.
				test.state.unwritable = true;
				return 'YES';
			};
			expect(test.waits.claim(inThread())).toBe(true);
			await test.drain();
			expect(test.direct()).toEqual([]);
			expect(test.origin()).toEqual([
				'<@U1AB> 💬 *Igor replied* — the state was not saved, nothing was sent to them',
			]);
			expect(await test.waits.list()).toEqual([]);
			await test.waits.poll();
			expect(test.direct()).toEqual([]);
			expect(test.origin()).toHaveLength(1);
			expect(JSON.stringify(test.calls)).not.toContain(secret);
		});
	});

	describe('a restart', () => {
		it('does not post the answer of a wait left as `replying`: the person gets its stored line', async () => {
			const root = await mkdtemp(join(tmpdir(), 'brigadir-slack-dm-waits-'));
			roots.push(root);
			const unsure =
				'<@U1AB> 💬 *Igor replied* — ⚠️ not sure the answer was delivered: Slack did not answer';
			await writeFile(
				join(root, 'dm-waits.json'),
				JSON.stringify({
					schemaVersion: 1,
					waits: [record({ then, state: 'replying', report: { text: unsure, tries: 0 } })],
				})
			);
			const test = await setup({ root });
			test.state.helper = async () => 'YES';
			expect(await test.waits.list()).toMatchObject([{ id: 'w1', state: 'report' }]);
			// It takes no reply any more.
			expect(test.waits.claim(inThread())).toBe(false);
			await test.waits.poll();
			expect(test.origin()).toEqual([unsure]);
			// No text in memory after a restart: the stored line stands in for what the agent is told.
			expect(test.told).toEqual([{ channel: 'C0DEPLOY', ts: '900.000100', lines: [unsure] }]);
			expect(test.direct()).toEqual([]);
			expect(test.prompts).toEqual([]);
			expect((await test.saved()).waits).toEqual([]);
			await test.waits.poll();
			expect(test.origin()).toHaveLength(1);
		});

		it('posts the line of a wait left as `report`, and keeps an open wait waiting', async () => {
			const root = await mkdtemp(join(tmpdir(), 'brigadir-slack-dm-waits-'));
			roots.push(root);
			const line = '<@U1AB> 💬 *Igor replied* to the direct message';
			await writeFile(
				join(root, 'dm-waits.json'),
				JSON.stringify({
					schemaVersion: 1,
					waits: [
						record({ state: 'report', report: { text: line, tries: 2 } }),
						record({
							id: 'w2',
							to: 'U3QA0001',
							name: 'Olia',
							dm: { channel: 'D0OLIA', ts: '1000.000100' },
						}),
						// A broken record is not a wait.
						{ ...record({ id: 'w3' }), state: 'report' },
						{ id: 'w4' },
					],
				})
			);
			const test = await setup({ root });
			expect((await test.waits.list()).map((wait) => [wait.id, wait.state])).toEqual([
				['w1', 'report'],
				['w2', 'open'],
			]);
			await test.waits.poll();
			expect(test.origin()).toEqual([line]);
			expect(test.direct()).toEqual([]);
			expect((await test.saved()).waits.map((wait) => wait.id)).toEqual(['w2']);
			// The open one survived the restart and takes its reply.
			expect(test.waits.claim(reply({ user: 'U3QA0001', channel: 'D0OLIA' }))).toBe(true);
			await test.drain();
			expect(test.origin()).toEqual([line, '<@U1AB> 💬 *Olia replied* to the direct message']);
		});

		it('takes no reply before the file is read, and takes it after', async () => {
			const root = await mkdtemp(join(tmpdir(), 'brigadir-slack-dm-waits-'));
			roots.push(root);
			await writeFile(
				join(root, 'dm-waits.json'),
				JSON.stringify({ schemaVersion: 1, waits: [record()] })
			);
			const gate = deferred<void>();
			const test = await setup({ root, gate: gate.promise });
			const early = inThread();
			expect(test.waits.claim(early)).toBe(false);
			expect(test.waits.claim(reply())).toBe(false);
			gate.resolve();
			await test.waits.loaded;
			expect(await test.waits.list()).toMatchObject([{ id: 'w1', state: 'open' }]);
			expect(test.calls).toEqual([]);
			expect(test.passed).toEqual([]);
			// The wait was not spent on the early message: the same one is its reply once the file is read.
			expect(test.waits.claim(early)).toBe(true);
			await test.drain();
			expect(test.origin()).toEqual(['<@U1AB> 💬 *Igor replied* to the direct message']);
		});

		it('starts empty without a file or with a broken one', async () => {
			const test = await setup();
			expect(await test.waits.list()).toEqual([]);
			expect(test.waits.claim(reply())).toBe(false);
			const root = await mkdtemp(join(tmpdir(), 'brigadir-slack-dm-waits-'));
			roots.push(root);
			await writeFile(join(root, 'dm-waits.json'), '{ not json');
			const broken = await setup({ root });
			expect(await broken.waits.list()).toEqual([]);
			expect(await broken.open()).toBe('ok');
		});
	});

	describe('the line for the person', () => {
		const line = '<@U1AB> 💬 *Igor replied* to the direct message';
		for (const error of [refusal('http_429', true), refusal('ratelimited')])
			it(`is posted again on later passes after ${error.message}, five times at most`, async () => {
				const test = await setup();
				await test.open();
				test.state.slack = () => {
					throw error;
				};
				expect(test.waits.claim(inThread())).toBe(true);
				await test.drain();
				expect(test.origin()).toEqual([line]);
				// Written with the wait: a restart would still tell the person.
				const kept = (await test.saved()).waits;
				expect(kept).toMatchObject([{ state: 'report' }]);
				// The refusal passes: the mark of a begun post is cleared, so the line is posted again.
				expect(kept[0]!.report).toEqual({ text: line, tries: 1 });
				// Once per pass.
				for (let posted = 2; posted <= 4; posted++) {
					await test.waits.poll();
					expect(test.origin()).toHaveLength(posted);
					expect(await test.waits.list()).toHaveLength(1);
				}
				await test.waits.poll();
				expect(test.origin()).toHaveLength(5);
				expect((await test.saved()).waits).toEqual([]);
				await test.waits.poll();
				await test.waits.poll();
				expect(test.origin()).toHaveLength(5);
				expect(test.told).toEqual([]);
				// A wait in its last line takes no reply.
				expect(test.waits.claim(inThread())).toBe(false);
			});

		it('reaches the thread once Slack takes it, and is not posted after that', async () => {
			const test = await setup();
			await test.open();
			let refused = 2;
			test.state.slack = (call) => {
				if (refused-- > 0) throw refusal('internal_error');
				return { ok: true, channel: call.body.channel, ts: '3000.000100' };
			};
			expect(test.waits.claim(inThread())).toBe(true);
			await test.drain();
			await test.waits.poll();
			expect(await test.waits.list()).toHaveLength(1);
			await test.waits.poll();
			expect(test.origin()).toEqual([line, line, line]);
			expect((await test.saved()).waits).toEqual([]);
			expect(test.told).toHaveLength(1);
			await test.waits.poll();
			expect(test.origin()).toHaveLength(3);
		});

		for (const [what, error] of [
			['a post Slack did not answer for', refusal('unreachable', true)],
			['a lasting refusal', refusal('channel_not_found')],
		] as const)
			it(`is not repeated after ${what}`, async () => {
				const test = await setup();
				await test.open();
				test.state.slack = () => {
					throw error;
				};
				expect(test.waits.claim(inThread())).toBe(true);
				await test.drain();
				expect(test.origin()).toEqual([line]);
				expect(await test.waits.list()).toEqual([]);
				expect((await test.saved()).waits).toEqual([]);
				await test.waits.poll();
				await test.waits.poll();
				expect(test.origin()).toHaveLength(1);
			});

		it('waits until Slack can take a message', async () => {
			const test = await setup();
			await test.open();
			test.state.ready = false;
			expect(test.waits.claim(inThread())).toBe(true);
			await test.drain();
			await test.waits.poll();
			expect(test.calls).toEqual([]);
			expect((await test.saved()).waits).toMatchObject([
				{ state: 'report', report: { text: line, tries: 0 } },
			]);
			test.state.ready = true;
			await test.waits.poll();
			expect(test.origin()).toEqual([line]);
			expect((await test.saved()).waits).toEqual([]);
			await test.waits.poll();
			expect(test.origin()).toHaveLength(1);
		});
	});

	describe('the timeout', () => {
		const none = '<@U1AB> ⌛ *No reply from Igor* in 24 h';
		it('tells the person once after 24 hours and removes the wait', async () => {
			const test = await setup();
			await test.open();
			test.state.now = start + 24 * hour - 1;
			await test.waits.poll();
			expect(test.calls).toEqual([]);
			expect(await test.waits.list()).toHaveLength(1);
			test.state.now = start + 24 * hour;
			await test.waits.poll();
			expect(test.calls.map((call) => call.body)).toEqual([
				{
					channel: 'C0DEPLOY',
					thread_ts: '900.000100',
					text: none,
					unfurl_links: false,
					unfurl_media: false,
				},
			]);
			expect(test.told).toEqual([
				{ channel: 'C0DEPLOY', ts: '900.000100', lines: ['⌛ *No reply from Igor* in 24 h'] },
			]);
			expect((await test.saved()).waits).toEqual([]);
			await test.waits.poll();
			expect(test.origin()).toHaveLength(1);
			expect(test.told).toHaveLength(1);
			// A message after the deadline is not a reply.
			expect(test.waits.claim(inThread())).toBe(false);
		});

		it('says the condition was not met when replies came but none met it', async () => {
			const test = await setup();
			await test.open({ then, language: 'uk', name: 'Ігор' });
			test.state.helper = async () => 'NO';
			expect(test.waits.claim(inThread())).toBe(true);
			await test.drain();
			test.state.now = start + 25 * hour;
			await test.waits.poll();
			expect(test.origin()).toEqual([
				'<@U1AB> 💬 *Ігор відповів(-ла)* — умову ще не виконано, чекаю далі',
				'<@U1AB> ⌛ *Ігор відповів(-ла), але умову не виконано* за 24 год',
			]);
			expect(test.told.map((item) => item.lines)).toEqual([
				['💬 *Ігор replied* — the condition is not met yet, still waiting'],
				['⌛ *Ігор replied, but the condition was not met* in 24 h'],
			]);
			expect(test.direct()).toEqual([]);
			expect((await test.saved()).waits).toEqual([]);
		});

		it('ends a wait a message finds past its deadline before any pass: no reply, no answer, one line', async () => {
			const test = await setup();
			await test.open({ then });
			test.state.helper = async () => 'YES';
			test.state.now = start + 24 * hour + 1;
			expect(test.waits.claim(inThread())).toBe(false);
			expect(test.waits.claim(reply())).toBe(false);
			await test.drain();
			await test.waits.poll();
			await test.waits.poll();
			expect(test.origin()).toEqual([none]);
			expect(test.direct()).toEqual([]);
			expect(test.prompts).toEqual([]);
			expect(test.passed).toEqual([]);
			expect((await test.saved()).waits).toEqual([]);
		});

		it('ends only the wait whose time is up', async () => {
			const test = await setup();
			await test.open();
			test.state.now = start + 2 * hour;
			await test.open({ dm: { channel: 'D0IGOR', ts: '1500.000100' } });
			test.state.now = start + 24 * hour;
			await test.waits.poll();
			expect(test.origin()).toEqual([none]);
			expect((await test.saved()).waits.map((wait) => wait.dm.ts)).toEqual(['1500.000100']);
			// The DM has one open wait again: a message of its own is its reply.
			expect(test.waits.claim(reply())).toBe(true);
			await test.drain();
			expect(test.origin()).toEqual([none, '<@U1AB> 💬 *Igor replied* to the direct message']);
		});
	});

	describe('a reply that comes before Slack answers the post', () => {
		it('is held and matched once the wait exists', async () => {
			const test = await setup();
			const sending = test.waits.sending('U6IE0001');
			const quick = reply();
			expect(test.waits.claim(quick)).toBe(true);
			await test.drain();
			expect(test.calls).toEqual([]);
			expect(test.passed).toEqual([]);
			expect(await sending.sent(input())).toBe('ok');
			await test.drain();
			expect(test.origin()).toEqual(['<@U1AB> 💬 *Igor replied* to the direct message']);
			expect(test.passed).toEqual([]);
			expect((await test.saved()).waits).toEqual([]);
		});

		it('is handled as before when the message was refused or its delivery is unknown', async () => {
			const test = await setup();
			const sending = test.waits.sending('U6IE0001');
			const first = reply(),
				second = inThread();
			expect(test.waits.claim(first)).toBe(true);
			expect(test.waits.claim(second)).toBe(true);
			expect(test.passed).toEqual([]);
			sending.failed();
			expect(test.passed).toEqual([first, second]);
			// Ending it twice gives nothing back twice.
			sending.failed();
			expect(test.passed).toHaveLength(2);
			await test.drain();
			expect(test.calls).toEqual([]);
			// Nothing is held any more.
			expect(test.waits.claim(reply())).toBe(false);
		});

		it('is handled as before when the wait was not saved', async () => {
			const test = await setup();
			const sending = test.waits.sending('U6IE0001');
			const quick = reply();
			expect(test.waits.claim(quick)).toBe(true);
			test.state.unwritable = true;
			expect(await sending.sent(input())).toBe('unsaved');
			await test.drain();
			expect(test.passed).toEqual([quick]);
			expect(test.calls).toEqual([]);
		});

		it('is handled as before when the hold runs out, and the wait still begins', async () => {
			const test = await setup({ holdMs: 15 });
			const sending = test.waits.sending('U6IE0001');
			const quick = reply();
			expect(test.waits.claim(quick)).toBe(true);
			await vi.waitFor(() => expect(test.passed).toEqual([quick]));
			// The hold is over: the next message is not held.
			expect(test.waits.claim(reply())).toBe(false);
			expect(await sending.sent(input())).toBe('ok');
			await test.drain();
			expect(test.passed).toEqual([quick]);
			expect(test.calls).toEqual([]);
			expect(await test.waits.list()).toHaveLength(1);
		});

		it('holds only the recipient’s messages in the bot’s own DM', async () => {
			const test = await setup();
			const sending = test.waits.sending('U6IE0001');
			// Another person.
			expect(test.waits.claim(reply({ user: 'U3QA0001', channel: 'D0OLIA' }))).toBe(false);
			// Not a DM.
			expect(test.waits.claim(reply({ channel_type: 'channel', channel: 'C0DEPLOY' }))).toBe(false);
			// A DM Slack authorized only for the person: one of their own conversations.
			test.state.ours = false;
			expect(test.waits.claim(reply())).toBe(false);
			test.state.ours = true;
			// An edit is no new message.
			expect(test.waits.claim(reply({ subtype: 'message_changed' }))).toBe(false);
			sending.failed();
			expect(test.passed).toEqual([]);
		});

		it('holds 20 messages at most', async () => {
			const test = await setup();
			const sending = test.waits.sending('U6IE0001');
			for (let index = 0; index < 20; index++) expect(test.waits.claim(reply())).toBe(true);
			expect(test.waits.claim(reply())).toBe(false);
			sending.failed();
			expect(test.passed).toHaveLength(20);
		});

		it('keeps holding until every message on its way to the person has ended', async () => {
			const test = await setup();
			const one = test.waits.sending('U6IE0001'),
				two = test.waits.sending('U6IE0001');
			const quick = inThread();
			expect(test.waits.claim(quick)).toBe(true);
			one.failed();
			expect(test.passed).toEqual([]);
			expect(test.waits.claim(reply({ thread_ts: '500.000100' }))).toBe(true);
			expect(await two.sent(input())).toBe('ok');
			await test.drain();
			// The reply in the sent message's thread is matched; the one in another thread is handled as before.
			expect(test.origin()).toEqual(['<@U1AB> 💬 *Igor replied* to the direct message']);
			expect(test.passed).toHaveLength(1);
			expect(test.passed[0]).toMatchObject({ event: { thread_ts: '500.000100' } });
		});

		it('gives the held messages back when the store is disposed', async () => {
			const test = await setup();
			test.waits.sending('U6IE0001');
			const quick = reply();
			expect(test.waits.claim(quick)).toBe(true);
			await test.waits.dispose();
			expect(test.passed).toEqual([quick]);
		});
	});

	describe('one conversation at a time', () => {
		it('holds back only the DM whose condition is being checked', async () => {
			const test = await setup();
			await test.open({ then });
			await test.open({
				to: 'U3QA0001',
				name: 'Olia',
				dm: { channel: 'D0OLIA', ts: '1000.000100' },
			});
			const verdict = deferred<string | null>();
			test.state.helper = () => verdict.promise;
			expect(test.waits.claim(inThread())).toBe(true);
			await vi.waitFor(() => expect(test.prompts).toHaveLength(1));
			// Any other message is decided at once.
			expect(test.waits.claim(reply({ user: 'U2CD', channel: 'D0OTHER' }))).toBe(false);
			expect(
				test.waits.claim(reply({ channel_type: 'channel', channel: 'C0DEPLOY', user: 'U2CD' }))
			).toBe(false);
			// A reply in another DM with its own wait is handled to the end meanwhile.
			expect(test.waits.claim(reply({ user: 'U3QA0001', channel: 'D0OLIA' }))).toBe(true);
			await vi.waitFor(() =>
				expect(test.origin()).toEqual(['<@U1AB> 💬 *Olia replied* to the direct message'])
			);
			await vi.waitFor(async () =>
				expect((await test.saved()).waits.map((wait) => wait.to)).toEqual(['U6IE0001'])
			);
			// A second reply of the same DM stands in line behind the check.
			expect(test.waits.claim(reply({ text: 'and one more' }))).toBe(true);
			expect(test.prompts).toHaveLength(1);
			expect(test.direct()).toEqual([]);
			test.state.helper = async () => 'YES';
			verdict.resolve('NO');
			await test.drain();
			expect(test.prompts).toHaveLength(2);
			expect(test.prompts[1]).toContain('and one more');
			expect(test.origin()).toEqual([
				'<@U1AB> 💬 *Olia replied* to the direct message',
				'<@U1AB> 💬 *Igor replied* — the condition is not met yet, still waiting',
				'<@U1AB> 💬 *Igor replied* — ✅ the condition was met, the answer was sent',
			]);
			expect(test.direct().map((call) => call.body.text)).toEqual(['Thanks, Igor!']);
			expect(test.passed).toEqual([]);
		});

		it('hands a reply back when an earlier one of the same DM ended the wait', async () => {
			const test = await setup();
			await test.open({ then });
			const verdict = deferred<string | null>();
			test.state.helper = () => verdict.promise;
			expect(test.waits.claim(inThread())).toBe(true);
			const late = reply({ text: 'second' });
			expect(test.waits.claim(late)).toBe(true);
			expect(test.waits.taken('D0IGOR', late.event.ts)).toBe(true);
			verdict.resolve('YES');
			await test.drain();
			expect(test.direct()).toHaveLength(1);
			expect(test.prompts).toHaveLength(1);
			// It is a message like any other, once: it is no taken reply any more, in memory and in the file.
			expect(test.passed).toEqual([late]);
			expect(test.waits.taken('D0IGOR', late.event.ts)).toBe(false);
			expect((await test.saved()).taken.map((item) => item.ts)).not.toContain(late.event.ts);
			expect((await test.saved()).taken).toHaveLength(1);
			expect(test.waits.claim(late)).toBe(false);
			// A new store over the same file does not hold it either.
			await test.waits.dispose();
			const again = await setup({ root: test.dir });
			expect(again.waits.taken('D0IGOR', late.event.ts)).toBe(false);
			expect(again.waits.taken('D0IGOR', (await again.saved()).taken[0]!.ts)).toBe(true);
		});
	});

	describe('the same person, bot and workspace', () => {
		for (const [what, identity] of [
			['member ID', { by: 'U9ZZ', bot: 'UBOT', team: 'T0ACME' }],
			['bot user', { by: 'U1AB', bot: 'UOTHER', team: 'T0ACME' }],
			['workspace', { by: 'U1AB', bot: 'UBOT', team: 'T1OTHER' }],
		] as const) {
			it(`drops a wait without a word when the ${what} changed before the reply`, async () => {
				const test = await setup();
				await test.open({ then });
				test.state.helper = async () => 'YES';
				test.state.identity = { ...identity };
				expect(test.waits.claim(inThread())).toBe(false);
				await test.drain();
				expect(test.calls).toEqual([]);
				expect(test.prompts).toEqual([]);
				expect(test.passed).toEqual([]);
				expect(await test.waits.list()).toEqual([]);
				expect((await test.saved()).waits).toEqual([]);
				// Not with the old credentials back either: the wait is gone.
				test.state.identity = { by: 'U1AB', bot: 'UBOT', team: 'T0ACME' };
				expect(test.waits.claim(inThread())).toBe(false);
			});

			it(`sends nothing when the ${what} changes while the condition is checked`, async () => {
				const test = await setup();
				await test.open({ then });
				test.state.helper = async () => {
					test.state.identity = { ...identity };
					return 'YES';
				};
				expect(test.waits.claim(inThread())).toBe(true);
				await test.drain();
				expect(test.prompts).toHaveLength(1);
				expect(test.calls).toEqual([]);
				expect(await test.waits.list()).toEqual([]);
				expect((await test.saved()).waits).toEqual([]);
				await test.waits.poll();
				expect(test.calls).toEqual([]);
			});
		}

		it('drops a wait of another person on a pass, also one with only its line left, and never times it out', async () => {
			const test = await setup();
			await test.open();
			await test.open({
				to: 'U3QA0001',
				name: 'Olia',
				dm: { channel: 'D0OLIA', ts: '1000.000100' },
			});
			test.state.ready = false;
			expect(test.waits.claim(reply({ user: 'U3QA0001', channel: 'D0OLIA' }))).toBe(true);
			await test.drain();
			expect((await test.waits.list()).map((wait) => wait.state)).toEqual(['open', 'report']);
			test.state.ready = true;
			test.state.identity = { by: 'U1AB', bot: 'UBOT', team: 'T1OTHER' };
			test.state.now = start + 30 * hour;
			await test.waits.poll();
			expect(test.calls).toEqual([]);
			expect(await test.waits.list()).toEqual([]);
			expect((await test.saved()).waits).toEqual([]);
		});
	});

	describe('the replies taken, by id', () => {
		it('remembers a taken reply in memory and in the file, never its text, and across a restart', async () => {
			const test = await setup();
			await test.open();
			await test.open({ dm: { channel: 'D0IGOR', ts: '1000.000200' } });
			const own = reply(),
				foreign = reply({ user: 'U3QA0001', channel: 'D0OLIA' }),
				mine = inThread();
			// Ambiguous, and another person's: not taken.
			expect(test.waits.claim(own)).toBe(false);
			expect(test.waits.claim(foreign)).toBe(false);
			expect(test.waits.claim(mine)).toBe(true);
			expect(test.waits.taken('D0IGOR', mine.event.ts)).toBe(true);
			expect(test.waits.taken('D0IGOR', own.event.ts)).toBe(false);
			expect(test.waits.taken('D0OLIA', foreign.event.ts)).toBe(false);
			// The id is the channel and the time together.
			expect(test.waits.taken('D0OLIA', mine.event.ts)).toBe(false);
			expect(test.waits.taken('D0IGOR', '1000.000100')).toBe(false);
			await test.drain();
			expect((await test.saved()).taken).toEqual([{ channel: 'D0IGOR', ts: mine.event.ts }]);
			await expectNoLeak(test);

			await test.waits.dispose();
			const again = await setup({ root: test.dir });
			expect(again.waits.taken('D0IGOR', mine.event.ts)).toBe(true);
			expect(again.waits.taken('D0IGOR', own.event.ts)).toBe(false);
			// Slack delivers it again after the restart: still taken, nothing more is said.
			expect(again.waits.claim(mine)).toBe(true);
			await again.drain();
			expect(again.calls).toEqual([]);
			expect(again.passed).toEqual([]);
			// The other wait survived and keeps the list when it writes.
			expect(again.waits.claim(reply())).toBe(true);
			await again.drain();
			expect((await again.saved()).taken).toHaveLength(2);
			expect((await again.saved()).taken[0]).toEqual({ channel: 'D0IGOR', ts: mine.event.ts });
		});

		it('keeps the newest 500 ids of a file and nothing but the id', async () => {
			const root = await mkdtemp(join(tmpdir(), 'brigadir-slack-dm-waits-'));
			roots.push(root);
			await writeFile(
				join(root, 'dm-waits.json'),
				JSON.stringify({
					schemaVersion: 1,
					taken: [
						'D0X/1.0',
						{ channel: 1, ts: '5.0' },
						{ channel: 'D0X' },
						...Array.from({ length: 600 }, (_, index) => ({
							channel: 'D0X',
							ts: `${index}.0`,
							text: secret,
						})),
					],
					waits: [],
				})
			);
			const test = await setup({ root });
			expect(test.waits.taken('D0X', '0.0')).toBe(false);
			expect(test.waits.taken('D0X', '99.0')).toBe(false);
			expect(test.waits.taken('D0X', '100.0')).toBe(true);
			expect(test.waits.taken('D0X', '599.0')).toBe(true);
			// A broken entry is no id.
			expect(test.waits.taken('D0X', '1.0')).toBe(false);
			// The next write keeps the ids alone.
			expect(await test.open()).toBe('ok');
			const saved = await test.saved();
			expect(saved.taken).toHaveLength(500);
			expect(saved.taken[0]).toEqual({ channel: 'D0X', ts: '100.0' });
			expect(await test.raw()).not.toContain(secret);
		});
	});

	describe('an identity auth.test has not confirmed', () => {
		it('removes nothing and posts nothing on a pass, and goes on once the identity is known', async () => {
			const test = await setup();
			await test.open({ then });
			await test.open({
				to: 'U3QA0001',
				name: 'Olia',
				dm: { channel: 'D0OLIA', ts: '1000.000100' },
			});
			// Olia's wait has only its line left.
			test.state.ready = false;
			expect(test.waits.claim(reply({ user: 'U3QA0001', channel: 'D0OLIA' }))).toBe(true);
			await test.drain();
			test.state.ready = true;
			const known = test.state.identity;
			test.state.identity = null;
			test.state.helper = async () => 'YES';
			await test.waits.poll();
			// No new wait, and a reply is not taken: the wait stays.
			expect(await test.open({ dm: { channel: 'D0IGOR', ts: '1000.000900' } })).toBe('unsaved');
			const early = inThread();
			expect(test.waits.claim(early)).toBe(false);
			expect(test.waits.taken('D0IGOR', early.event.ts)).toBe(false);
			// Past the deadline too.
			test.state.now = start + 25 * hour;
			await test.waits.poll();
			await test.waits.poll();
			expect(test.waits.claim(inThread())).toBe(false);
			await test.drain();
			expect(test.calls).toEqual([]);
			expect(test.prompts).toEqual([]);
			expect(test.passed).toEqual([]);
			expect((await test.waits.list()).map((wait) => [wait.to, wait.state])).toEqual([
				['U6IE0001', 'open'],
				['U3QA0001', 'report'],
			]);
			expect((await test.saved()).waits.map((wait) => wait.state)).toEqual(['open', 'report']);

			test.state.identity = known;
			await test.waits.poll();
			expect(test.origin().sort()).toEqual([
				'<@U1AB> ⌛ *No reply from Igor* in 24 h',
				'<@U1AB> 💬 *Olia replied* to the direct message',
			]);
			expect(test.direct()).toEqual([]);
			expect((await test.saved()).waits).toEqual([]);
		});

		it('takes the reply once the identity is confirmed again', async () => {
			const test = await setup();
			await test.open();
			const known = test.state.identity;
			test.state.identity = null;
			const payload = inThread();
			expect(test.waits.claim(payload)).toBe(false);
			await test.drain();
			expect((await test.waits.list()).map((wait) => wait.state)).toEqual(['open']);
			test.state.identity = known;
			expect(test.waits.claim(payload)).toBe(true);
			await test.drain();
			expect(test.origin()).toEqual(['<@U1AB> 💬 *Igor replied* to the direct message']);
		});

		it('sends no answer and drops the wait when the identity turns another bot’s while `replying` is written', async () => {
			const test = await setup();
			await test.open({ then });
			const known = test.state.identity;
			test.state.helper = async () => 'YES';
			test.state.onWrite = () => {
				if (test.peek()[0]?.state === 'replying')
					test.state.identity = { by: 'U1AB', bot: 'UOTHER', team: 'T0ACME' };
			};
			expect(test.waits.claim(inThread())).toBe(true);
			await test.drain();
			expect(test.prompts).toHaveLength(1);
			expect(test.calls).toEqual([]);
			expect(await test.waits.list()).toEqual([]);
			expect((await test.saved()).waits).toEqual([]);
			// Not later either, with the first identity back.
			test.state.onWrite = null;
			test.state.identity = known;
			await test.waits.poll();
			await test.waits.poll();
			expect(test.calls).toEqual([]);
		});

		it('sends no answer when the identity turns unknown while `replying` is written, and tells the person once it is known', async () => {
			const test = await setup();
			await test.open({ then });
			const known = test.state.identity,
				line =
					'<@U1AB> 💬 *Igor replied* — the condition was met, but the answer was not sent: Slack had not confirmed the bot at that moment';
			test.state.helper = async () => 'YES';
			test.state.onWrite = () => {
				if (test.peek()[0]?.state === 'replying') test.state.identity = null;
			};
			expect(test.waits.claim(inThread())).toBe(true);
			await test.drain();
			await test.waits.poll();
			expect(test.prompts).toHaveLength(1);
			expect(test.calls).toEqual([]);
			// Kept with its line, in the file too.
			expect((await test.saved()).waits).toMatchObject([
				{ state: 'report', report: { text: line, tries: 0 } },
			]);
			test.state.onWrite = null;
			test.state.identity = known;
			await test.waits.poll();
			expect(test.origin()).toEqual([line]);
			expect(test.direct()).toEqual([]);
			expect((await test.saved()).waits).toEqual([]);
			await test.waits.poll();
			expect(test.calls).toHaveLength(1);
			await expectNoLeak(test);
		});

		it('posts no line and drops the wait when the identity turns another bot’s while the post is written', async () => {
			const test = await setup();
			await test.open();
			test.state.onWrite = () => {
				// The write that marks the post as begun.
				if (test.peek()[0]?.report?.posting)
					test.state.identity = { by: 'U1AB', bot: 'UOTHER', team: 'T0ACME' };
			};
			expect(test.waits.claim(inThread())).toBe(true);
			await test.drain();
			expect(test.calls).toEqual([]);
			expect(test.told).toEqual([]);
			expect(await test.waits.list()).toEqual([]);
			expect((await test.saved()).waits).toEqual([]);
			await test.waits.poll();
			expect(test.calls).toEqual([]);
		});

		it('keeps the line when the identity turns unknown while the post is written, and posts it once it is known', async () => {
			const test = await setup();
			await test.open();
			const line = '<@U1AB> 💬 *Igor replied* to the direct message';
			test.state.onWrite = () => {
				if (test.peek()[0]?.report?.posting) test.state.identity = null;
			};
			expect(test.waits.claim(inThread())).toBe(true);
			await test.drain();
			await test.waits.poll();
			expect(test.calls).toEqual([]);
			expect((await test.waits.list()).map((wait) => [wait.state, wait.report?.text])).toEqual([
				['report', line],
			]);
			// The file does not say the post has begun: a restart would still post the line.
			const kept = (await test.saved()).waits;
			expect(kept).toHaveLength(1);
			expect(kept[0]!.report).toEqual({ text: line, tries: 0 });
			await test.waits.dispose();
			test.state.onWrite = null;
			const again = await setup({ root: test.dir });
			await again.waits.poll();
			expect(again.origin()).toEqual([line]);
			expect((await again.saved()).waits).toEqual([]);
			await again.waits.poll();
			expect(again.origin()).toHaveLength(1);
		});
	});

	describe('a post that has begun (`report.posting`)', () => {
		const line = '<@U1AB> 💬 *Igor replied* to the direct message';
		it('is written to the file before the line goes out', async () => {
			const test = await setup();
			await test.open();
			const at = { post: '' };
			test.state.slack = (call) => {
				if (call.body.channel === 'C0DEPLOY') at.post = readFileSync(test.file, 'utf8');
				return { ok: true, channel: call.body.channel, ts: '3000.000100' };
			};
			expect(test.waits.claim(inThread())).toBe(true);
			await test.drain();
			const written = JSON.parse(at.post) as { waits: SlackDmWait[] };
			expect(written.waits).toHaveLength(1);
			expect(written.waits[0]).toMatchObject({
				state: 'report',
				report: { text: line, tries: 0, posting: true },
			});
			expect(at.post).not.toContain(secret);
			expect((await test.saved()).waits).toEqual([]);
		});

		it('is not made again after a restart: the wait is gone and nothing is posted', async () => {
			const root = await mkdtemp(join(tmpdir(), 'brigadir-slack-dm-waits-'));
			roots.push(root);
			await writeFile(
				join(root, 'dm-waits.json'),
				JSON.stringify({
					schemaVersion: 1,
					taken: [],
					waits: [
						record({ state: 'report', report: { text: line, tries: 0, posting: true } }),
						record({
							id: 'w2',
							to: 'U3QA0001',
							name: 'Olia',
							dm: { channel: 'D0OLIA', ts: '1000.000100' },
							state: 'report',
							report: { text: '<@U1AB> 💬 *Olia replied* to the direct message', tries: 1 },
						}),
					],
				})
			);
			const test = await setup({ root });
			expect((await test.waits.list()).map((wait) => wait.id)).toEqual(['w2']);
			await test.waits.poll();
			await test.waits.poll();
			// Only the line whose post had not begun.
			expect(test.origin()).toEqual(['<@U1AB> 💬 *Olia replied* to the direct message']);
			expect((await test.saved()).waits).toEqual([]);
		});

		it('posts nothing when its write fails, and tries again on a later pass', async () => {
			const test = await setup();
			await test.open();
			test.state.onWrite = () => {
				// The wait's last line is written; the mark of the post is not.
				if (test.peek()[0]?.report?.posting) test.state.unwritable = true;
			};
			expect(test.waits.claim(inThread())).toBe(true);
			await test.drain();
			expect(test.calls).toEqual([]);
			expect((await test.waits.list()).map((wait) => wait.report)).toEqual([
				{ text: line, tries: 0 },
			]);
			await test.waits.poll();
			expect(test.calls).toEqual([]);
			test.state.onWrite = null;
			test.state.unwritable = false;
			await test.waits.poll();
			expect(test.origin()).toEqual([line]);
			expect((await test.saved()).waits).toEqual([]);
			await test.waits.poll();
			expect(test.origin()).toHaveLength(1);
		});
	});

	describe('a reply taken in time, still being checked at the deadline', () => {
		for (const [answer, lines, answers] of [
			[
				'YES',
				['<@U1AB> 💬 *Igor replied* — ✅ the condition was met, the answer was sent'],
				['Thanks, Igor!'],
			],
			[
				'NO',
				[
					'<@U1AB> 💬 *Igor replied* — the condition is not met yet, still waiting',
					'<@U1AB> ⌛ *Igor replied, but the condition was not met* in 24 h',
				],
				[],
			],
			[null, ['<@U1AB> 💬 *Igor replied* — could not check the condition, nothing was sent'], []],
		] as const)
			it(`is handled before the timeout: the helper says ${answer}`, async () => {
				const test = await setup();
				await test.open({ then });
				const verdict = deferred<string | null>();
				test.state.helper = () => verdict.promise;
				test.state.now = start + 24 * hour - 1;
				expect(test.waits.claim(inThread())).toBe(true);
				await vi.waitFor(() => expect(test.prompts).toHaveLength(1));
				// The deadline passes while the helper thinks; the pass runs twice.
				test.state.now = start + 25 * hour;
				const passes = [test.waits.poll(), test.waits.poll()];
				// A message after the deadline is not a reply, whatever the helper would say of it.
				expect(test.waits.claim(inThread({ text: 'late' }))).toBe(false);
				expect(test.waits.claim(reply({ text: 'late' }))).toBe(false);
				expect(test.calls).toEqual([]);
				verdict.resolve(answer);
				await Promise.all(passes);
				await test.drain();
				await test.waits.poll();
				await test.waits.poll();
				expect(test.origin()).toEqual(lines);
				expect(test.direct().map((call) => call.body.text)).toEqual(answers);
				expect(test.prompts).toHaveLength(1);
				expect(test.passed).toEqual([]);
				expect((await test.saved()).waits).toEqual([]);
				expect(test.waits.claim(inThread())).toBe(false);
			});
	});

	describe('a taken reply’s id on disk', () => {
		it('is in the file before the helper reads the reply', async () => {
			const test = await setup();
			await test.open({ then });
			const payload = inThread();
			const at = { check: '' };
			test.state.helper = async () => {
				at.check = readFileSync(test.file, 'utf8');
				return 'NO';
			};
			expect(test.waits.claim(payload)).toBe(true);
			await test.drain();
			expect(test.prompts).toHaveLength(1);
			const written = JSON.parse(at.check) as { taken: unknown[]; waits: SlackDmWait[] };
			expect(written.taken).toEqual([{ channel: 'D0IGOR', ts: payload.event.ts }]);
			expect(written.waits).toMatchObject([{ state: 'open' }]);
			expect(at.check).not.toContain(secret);
		});

		it('is written at once for a reply without a condition too', async () => {
			const test = await setup();
			await test.open();
			const payload = inThread();
			const at = { post: '' };
			test.state.slack = (call) => {
				at.post = readFileSync(test.file, 'utf8');
				return { ok: true, channel: call.body.channel, ts: '3000.000100' };
			};
			expect(test.waits.claim(payload)).toBe(true);
			await test.drain();
			expect((JSON.parse(at.post) as { taken: unknown[] }).taken).toEqual([
				{ channel: 'D0IGOR', ts: payload.event.ts },
			]);
		});

		it('keeps the reply from the helper when it cannot be written: «could not check», nothing to the recipient', async () => {
			const test = await setup();
			await test.open({ then });
			test.state.helper = async () => 'YES';
			// The file cannot be written while the wait is open; its last line can.
			test.state.onWrite = () => {
				if (test.peek()[0]?.state === 'open') throw new Error('EACCES');
			};
			expect(test.waits.claim(inThread())).toBe(true);
			await test.drain();
			expect(test.prompts).toEqual([]);
			expect(test.direct()).toEqual([]);
			expect(test.origin()).toEqual([
				'<@U1AB> 💬 *Igor replied* — could not check the condition, nothing was sent',
			]);
			expect(await test.waits.list()).toEqual([]);
			expect(JSON.stringify(test.calls)).not.toContain(secret);
		});

		it('seals a DM up to the newest id that left the 500, persisted and read back', async () => {
			const root = await mkdtemp(join(tmpdir(), 'brigadir-slack-dm-waits-'));
			roots.push(root);
			await writeFile(
				join(root, 'dm-waits.json'),
				JSON.stringify({
					schemaVersion: 1,
					sealed: {},
					taken: [
						{ channel: 'D0IGOR', ts: '1500.000100' },
						{ channel: 'D0IGOR', ts: '1200.000100' },
						...Array.from({ length: 498 }, (_, index) => ({
							channel: 'D0X',
							ts: `${index + 1}.0`,
						})),
					],
					waits: [record(), record({ id: 'w2', dm: { channel: 'D0IGOR', ts: '1000.000200' } })],
				})
			);
			const test = await setup({ root });
			// Nothing is sealed while every id is in the list.
			expect(test.waits.taken('D0IGOR', '1500.000100')).toBe(true);
			expect(test.waits.taken('D0IGOR', '1400.000100')).toBe(false);
			const first = inThread(),
				second = reply({ thread_ts: '1000.000200' });
			expect(test.waits.claim(first)).toBe(true);
			await test.drain();
			expect((await test.saved()).sealed).toEqual({ D0IGOR: '1500.000100' });
			expect(test.waits.claim(second)).toBe(true);
			await test.drain();
			const answers = (store: SlackDmWaits) => [
				// Up to the sealed time, whatever the message.
				store.taken('D0IGOR', '1500.000100'),
				store.taken('D0IGOR', '1200.000100'),
				store.taken('D0IGOR', '1400.000100'),
				store.taken('D0IGOR', '1.000100'),
				// The two just taken are in the list.
				store.taken('D0IGOR', first.event.ts),
				store.taken('D0IGOR', second.event.ts),
				// Later ones of that channel, and other channels.
				store.taken('D0IGOR', '1500.000200'),
				store.taken('D0IGOR', '2999.000100'),
				store.taken('D0OLIA', '1.000100'),
				store.taken('D0X', '0.5'),
				store.taken('D0X', '3.0'),
			];
			const expected = [true, true, true, true, true, true, false, false, false, false, true];
			expect(answers(test.waits)).toEqual(expected);
			const saved = await test.saved();
			// The older id that left after it does not lower the seal.
			expect(saved.sealed).toEqual({ D0IGOR: '1500.000100' });
			expect(saved.taken).toHaveLength(500);
			expect(saved.taken.slice(-2)).toEqual([
				{ channel: 'D0IGOR', ts: first.event.ts },
				{ channel: 'D0IGOR', ts: second.event.ts },
			]);
			await test.waits.dispose();
			const again = await setup({ root });
			expect(answers(again.waits)).toEqual(expected);
		});
	});
});
