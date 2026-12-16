import type { Dispatcher } from './bot-dispatch';
import { watchFixture } from './watch-fixture';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	defaultSlackSettings,
	botRoster,
	brigadirBot,
	type Bot,
	slackLocalize,
	type SlackAnswer,
	type SlackNotice,
	type SlackSettings,
	type SlackTaskInfo,
} from '@brigadir/core';
import { Slack, type SlackDeps } from './slack';
import type { SlackAnswerResult, SlackSendResult } from './slack-answers';
import type { SlackReviewInput, SlackReviewResult, SlackTaskInput } from './slack-mentions';
import type { SocketLike } from './slack-socket';
import { SlackSessions } from './slack-sessions';
import { BrigadirMemory } from './brigadir-memory';

const botToken = 'xoxb-1234567890-abcdefghij',
	appToken = 'xapp-1-A0123-4567-abcdef';
const roots: string[] = [];
const slacks: Slack[] = [];
const sides: SlackSessions[] = [];
afterEach(async () => {
	memoryStore = null;
	handoffs = undefined;
	reviewResult = null;
	for (const slack of slacks.splice(0)) slack.dispose();
	for (const side of sides.splice(0)) side.closeAll();
	await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

class FakeSocket implements SocketLike {
	readyState = 1;
	sent: unknown[] = [];
	closed = false;
	onopen: SocketLike['onopen'] = null;
	onmessage: SocketLike['onmessage'] = null;
	onclose: SocketLike['onclose'] = null;
	onerror: SocketLike['onerror'] = null;
	constructor(readonly url: string) {}
	send(data: string) {
		this.sent.push(JSON.parse(data));
	}
	close() {
		this.closed = true;
	}
	emit(value: unknown) {
		this.onmessage?.({ data: JSON.stringify(value) });
	}
}

const thread = '1793354520.000100',
	mentionTs = '1793354600.000200',
	permalink = 'https://acme.slack.com/archives/C0DEPLOY/p1793354520000100';
function mention(user: string, text: string, extra: Record<string, unknown> = {}) {
	return {
		envelope_id: `env-${Math.random()}`,
		type: 'events_api',
		payload: {
			event_id: `Ev${Math.random()}`,
			event: {
				type: 'app_mention',
				user,
				channel: 'C0DEPLOY',
				ts: mentionTs,
				thread_ts: thread,
				text: `<@UBOT> ${text}`,
				...extra,
			},
		},
	};
}

/** spec/settings-modules-and-onboarding#brigadir-memory: the memory the bot writes to, when a test gives one. */
let handoffs: Dispatcher | undefined;
let memoryStore: BrigadirMemory | null = null;
/** spec/notifications-slack-notes-and-schedules#slack-agent: what `review_pr` finds, when a test gives Brigadir the review. */
let reviewResult: ((input: SlackReviewInput) => SlackReviewResult) | null = null;
let agentReply: (task: { projectId: string; id: string }, question: string) => string | null = () =>
	null;
let helperReply: (prompt: string) => string | null = () => null;
let codeReply: (question: string) => string = () => '';
/** While set, the Slack agent is silent after its `ACK: …` line (or before any word) until the test lets it answer. */
let codeHold: Promise<void> | null = null;
function hold() {
	let release = () => {};
	codeHold = new Promise<void>((resolve) => (release = resolve));
	return () => {
		codeHold = null;
		release();
	};
}
async function setup(
	mentions: Partial<SlackSettings['mentions']> = {},
	extra: Partial<SlackDeps> = {}
) {
	const root = await mkdtemp(join(tmpdir(), 'brigadir-slack-mentions-'));
	roots.push(root);
	const calls: { method: string; body: Record<string, any>; auth: string }[] = [];
	const sockets: FakeSocket[] = [];
	const created: SlackTaskInput[] = [];
	const reviewed: SlackReviewInput[] = [];
	const review = reviewResult;
	const outcomes: string[][] = [];
	const notes: { project: string | null; text: string }[] = [];
	// spec/notifications-slack-notes-and-schedules#slack-note: the notes `append` can find, and what was added to them.
	const noteList: { id: string; title: string; project: string | null }[] = [];
	const appended: { id: string; addition: string }[] = [];
	const projectList = [{ id: 'p', name: 'business', path: root }];
	let notesOn = true;
	const tasks: SlackTaskInfo[] = [];
	const sent: { task: { projectId: string; id: string }; text: string }[] = [];
	const answers: SlackAnswer[] = [];
	/** What Slack answers to a method instead of the fake's own reply: a refusal a test sets. */
	const slackSays: Record<
		string,
		Record<string, unknown> | ((body: Record<string, any>) => Record<string, unknown>)
	> = {};
	// spec/notifications-slack-notes-and-schedules#slack: the side sessions over a fake QuickAsks — what opened, what followed up, what closed.
	const quick = {
		threads: [] as (string | null)[],
		asks: [] as {
			key: { projectId: string; id: string };
			mode: string;
			question: string;
			id: string;
		}[],
		follows: [] as { id: string; question: string }[],
		/** What each new session got besides the question: Brigadir's tasks and the projects. */
		contexts: [] as {
			facts?: string;
			projects?: { name: string; path: string }[];
			memory?: { block: string; owner: boolean };
			owner?: boolean;
		}[],
		/** spec/notifications-slack-notes-and-schedules#slack-dm: whether each follow-up's author was the person, as the session was told. */
		followOwners: [] as (boolean | undefined)[],
		closed: [] as string[],
		trees: [] as string[],
		clock: 0,
	};
	const listeners = new Map<string, (event: any) => void>();
	const answer = (id: string, question: string) => {
		const text = codeReply(question),
			say = (part: string) => listeners.get(id)?.({ id, kind: 'text', text: part }),
			done = () => listeners.get(id)?.({ id, kind: 'done', milliseconds: 1, stopped: false });
		if (!codeHold) {
			say(text);
			done();
			return;
		}
		const cut = text.startsWith('ACK:') ? text.indexOf('\n') + 1 : 0;
		if (cut) say(text.slice(0, cut));
		void codeHold.then(() => {
			say(text.slice(cut));
			done();
		});
	};
	let sessionIds = 0;
	const side = new SlackSessions({
		ask: async (key, request, mode, _thread, context) => {
			quick.threads.push(_thread);
			quick.asks.push({ key, mode, question: request.question, id: request.id });
			quick.contexts.push(context ?? {});
			answer(request.id, request.question);
		},
		followUp: async (_key, id, question, _language, _results, owner) => {
			if (quick.closed.includes(id)) throw new Error('This quick question is closed');
			quick.follows.push({ id, question });
			quick.followOwners.push(owner);
			answer(id, question);
		},
		stop: async () => {},
		close: (id) => quick.closed.push(id),
		listen: (id, listener) => {
			if (listener) listeners.set(id, listener);
			else listeners.delete(id);
		},
		ensureMainTree: async (projectId) => {
			quick.trees.push(projectId);
		},
		newId: () => `s${++sessionIds}`,
		now: () => quick.clock,
	});
	sides.push(side);
	const results: { send: SlackSendResult; answer: SlackAnswerResult } = {
		send: 'sent',
		answer: 'answered',
	};
	const settings: SlackSettings = {
		...defaultSlackSettings,
		// «Task done» is off by default; these tests post it.
		events: { ...defaultSlackSettings.events, taskDone: true },
		memberId: 'U1AB',
		projects: { p: { channel: 'C0DEPLOY', mention: '' } },
		mentions: { ...defaultSlackSettings.mentions, on: true, people: ['U2CD'], ...mentions },
	};
	const engine = watchFixture(root);
	const slack = new Slack({
		watchEngine: async () => engine,
		dataRoot: async () => root,
		vault: () => ({ seal: (text) => Buffer.from(`v:${text}`), open: (b) => b.toString().slice(2) }),
		env: { SLACK_CI_BOT_TOKEN: botToken },
		projects: async () => projectList,
		settings: () => settings,
		enabled: () => true,
		changed: () => {},
		refused: () => {},
		retryMs: 60_000,
		backoff: () => 10,
		socket: (url) => {
			const socket = new FakeSocket(url);
			sockets.push(socket);
			return socket;
		},
		brigadir: {
			dispatcher: () => handoffs,
			notesOn: () => notesOn,
			helper: async (prompt: string) => helperReply(prompt),
			askAgent: async (task, question) => agentReply(task, question),
			askCode: (projectId, question, language, thread, agent) =>
				side.askCode(projectId ?? 'p', {
					thread,
					question,
					language,
					choice: {},
					context: thread.context,
					...(agent?.roster ? { roster: agent.roster } : {}),
					...(agent?.facts ? { facts: agent.facts } : {}),
					...(agent?.ack ? { ack: agent.ack } : {}),
					...(agent?.memory ? { memory: agent.memory } : {}),
					...(agent?.owner !== undefined ? { owner: agent.owner } : {}),
				}),
			sideSession: (channel, ts) => side.session(channel, ts),
			actionResults: (_channel, _ts, said) => void outcomes.push(said),
			createTask: async (input) => {
				created.push(input);
				return { projectId: input.projectId, id: 't9', title: input.title };
			},
			tasks: async () => tasks,
			status: async () => ({ plan: { done: 1, total: 3, current: 'Write tests' }, ci: null }),
			createNote: async (project, text) => {
				notes.push({ project, text });
			},
			notes: async () => noteList,
			appendNote: async (id, addition) => {
				appended.push({ id, addition });
			},
			sendToTask: async (task, text) => {
				sent.push({ task, text });
				return results.send;
			},
			answer: async (answer) => {
				answers.push(answer);
				return results.answer;
			},
			...(memoryStore ? { memory: memoryStore } : {}),
			...(review
				? {
						reviewPullRequest: async (input: SlackReviewInput) => {
							reviewed.push(input);
							return review(input);
						},
					}
				: {}),
		},
		fetch: (async (url: string, init: RequestInit) => {
			const method = url.split('/').pop()!,
				type = (init.headers as Record<string, string>)['content-type'] ?? '';
			const body = type.startsWith('application/json')
				? JSON.parse(String(init.body))
				: Object.fromEntries(new URLSearchParams(String(init.body)));
			calls.push({
				method,
				body,
				auth: (init.headers as Record<string, string>).authorization ?? '',
			});
			const says = slackSays[method];
			const reply =
				(typeof says === 'function' ? says(body) : says) ??
				(method === 'auth.test'
					? { ok: true, user: 'dev_ci_bot', user_id: 'UBOT', team: 'acme-team', team_id: 'T1' }
					: method === 'apps.connections.open'
						? { ok: true, url: `wss://wss.slack.test/link/?n=${calls.length}` }
						: method === 'conversations.replies'
							? {
									ok: true,
									messages: [
										{ user: 'U2CD', ts: thread, text: 'Phone field drops the plus' },
										{ user: 'U2CD', ts: mentionTs, text: 'the mention itself' },
									],
								}
							: method === 'chat.getPermalink'
								? { ok: true, permalink }
								: method === 'conversations.info'
									? { ok: false, error: 'missing_scope' }
									: { ok: true, channel: 'C0DEPLOY', ts: `${calls.length}.0` });
			// A reply with `__status` is an HTTP answer of that status: 429 is a rate limit, 5xx a server error.
			const status = (reply as { __status?: unknown }).__status;
			return new Response(
				JSON.stringify(reply),
				typeof status === 'number' ? { status } : undefined
			);
		}) as typeof fetch,
		...extra,
	});
	slacks.push(slack);
	const settle = () => new Promise((resolve) => setTimeout(resolve, 60));
	return {
		engine,
		root,
		slack,
		calls,
		sockets,
		created,
		reviewed,
		outcomes,
		notes,
		noteList,
		appended,
		projectList,
		tasks,
		sent,
		answers,
		results,
		settings,
		settle,
		quick,
		notesOff: () => (notesOn = false),
		slackSays,
		posts: () => calls.filter((call) => call.method === 'chat.postMessage'),
		/** spec/notifications-slack-notes-and-schedules#slack-working: every working line the bot set, in order. */
		statuses: () =>
			calls
				.filter((call) => call.method === 'assistant.threads.setStatus')
				.map((call) => call.body),
	};
}
async function listening(extra: Partial<SlackDeps> = {}) {
	const test = await setup({}, extra);
	expect((await test.slack.refresh()).listen).toEqual({ state: 'no-token' });
	await test.slack.setAppToken(appToken);
	await test.settle();
	expect(test.sockets).toHaveLength(1);
	test.sockets[0]!.emit({ type: 'hello', num_connections: 1 });
	expect(test.slack.state().listen).toEqual({ state: 'on' });
	return test;
}

it('opens Socket Mode with the app token, sealed apart, and reconnects when Slack asks', async () => {
	const { slack, root, calls, sockets, settle, settings } = await listening();
	const opens = calls.filter((call) => call.method === 'apps.connections.open');
	expect(opens.map((call) => call.auth)).toEqual([`Bearer ${appToken}`, `Bearer ${appToken}`]);
	const sealed = JSON.parse(await readFile(join(root, 'slack', 'app-token.json'), 'utf8'));
	expect(Buffer.from(sealed.sealed, 'base64').toString()).toBe(`v:${appToken}`);
	expect(JSON.stringify(slack.state())).not.toContain('xapp-');
	sockets[0]!.emit({ type: 'disconnect', reason: 'refresh_requested' });
	await settle();
	expect(sockets[0]!.closed).toBe(true);
	expect(sockets).toHaveLength(2);
	// The switch off stops listening.
	settings.mentions = { ...settings.mentions, on: false };
	expect((await slack.listen()).listen).toEqual({ state: 'off' });
	expect(sockets[1]!.closed).toBe(true);
});

it('carries a mention to the agent and makes the task it asks for, with the thread as its context', async () => {
	const { sockets, created, outcomes, posts, settle, slack, quick } = await listening();
	codeReply = () =>
		'Ставлю задачу.\nACTION create_task {"project": "business", "title": "Fix phone validation", "prompt": "Fix the phone validation on signup"}';
	const envelope = mention('U2CD', 'fix the phone validation on signup');
	try {
		sockets[0]!.emit(envelope);
		expect(sockets[0]!.sent).toEqual([{ envelope_id: envelope.envelope_id }]);
		await settle();
		// The bot only carries: the message goes to the agent as is.
		expect(quick.asks.map((item) => [item.mode, item.question])).toEqual([
			['aboutCode', 'fix the phone validation on signup'],
		]);
		expect(created).toEqual([
			{
				projectId: 'p',
				title: 'Fix phone validation',
				prompt: 'Fix the phone validation on signup',
				context: 'U2CD · 2026-10-30 10:02 UTC\nPhone field drops the plus',
				start: true,
				thread: { channel: 'C0DEPLOY', ts: thread, permalink },
				alsoProjects: [],
			},
		]);
		expect(
			posts()
				.map((post) => post.body.text)
				.slice(-2)
		).toEqual(['Ставлю задачу.', '🆕 *Task created* — business\n📋 Task: Fix phone validation']);
		// The agent's next message learns what its action did.
		expect(outcomes).toEqual([['🆕 *Task created* — business\n📋 Task: Fix phone validation']]);
		// The same envelope again (a late ack) is not a second task.
		sockets[0]!.emit(envelope);
		await settle();
		expect(created).toHaveLength(1);
	} finally {
		codeReply = () => '';
	}
	// The task's own events answer in the thread it came from.
	slack.post(
		{
			kind: 'taskDone',
			repo: 'business',
			branch: 'b',
			task: { projectId: 'p', id: 't9', title: 'x' },
			summary: null,
		} as SlackNotice,
		'p'
	);
	await settle();
	expect(posts().at(-1)?.body).toMatchObject({ channel: 'C0DEPLOY', thread_ts: thread });
});

it('refuses someone not on the list with an ephemeral message', async () => {
	const { sockets, created, calls, settle } = await listening();
	sockets[0]!.emit(mention('U9ZZ', 'fix the phone validation'));
	await settle();
	expect(created).toEqual([]);
	expect(
		calls.filter((call) => call.method === 'chat.postEphemeral').map((call) => call.body)
	).toEqual([
		{
			channel: 'C0DEPLOY',
			user: 'U9ZZ',
			thread_ts: thread,
			text: 'Only the people in Brigadir’s Slack settings can create tasks.',
		},
	]);
});

it('gives the agent Brigadir’s tasks and saves a note when it asks, behind the Notes module', async () => {
	const { sockets, tasks, posts, calls, notes, notesOff, settle, quick } = await listening();
	tasks.push({
		projectId: 'p',
		id: 'a',
		title: 'Phone validation',
		status: 'working',
		branch: 'claude/phone',
		prs: [],
		updatedAt: null,
	});
	codeReply = (question) =>
		question.includes('запиши')
			? 'ACTION note {"kind": "thread"}'
			: '⚙️ Phone validation — в роботі';
	try {
		sockets[0]!.emit(mention('U1AB', 'what is the status of phone validation?'));
		await settle();
		expect(quick.contexts[0]!.facts).toContain(
			'- task a "Phone validation" (project business); state Working; board column In progress; branch claude/phone; plan 1 of 3'
		);
		expect(posts().at(-1)?.body.text).toBe('⚙️ Phone validation — в роботі');
		sockets[0]!.emit(mention('U1AB', 'запиши тред'));
		await settle();
		expect(notes).toHaveLength(1);
		expect(notes[0]!.project).toBe('p');
		expect(notes[0]!.text).toContain(`From Slack: [#C0DEPLOY thread](${permalink})`);
		expect(notes[0]!.text).toContain('Phone field drops the plus');
		expect(posts().at(-1)?.body.text).toBe(
			'📝 *Нотатку збережено* — business\n🗒️ Нотатка: Phone field drops the plus'
		);
		notesOff();
		sockets[0]!.emit(mention('U1AB', 'запиши тред'));
		await settle();
		expect(calls.filter((call) => call.method === 'chat.postEphemeral').at(-1)?.body.text).toBe(
			'Нотатки вимкнені в Бригадирі.'
		);
	} finally {
		codeReply = () => '';
	}
});

/** A task's thread, as a posted event starts it: the first event of the task is a message, its `ts` the thread. */
async function taskThread(test: Awaited<ReturnType<typeof listening>>, notice?: SlackNotice) {
	test.slack.post(
		notice ?? {
			kind: 'taskDone',
			repo: 'business',
			branch: 'b',
			task: { projectId: 'p', id: 't9', title: 'Phone validation' },
			summary: null,
		},
		'p'
	);
	await test.settle();
	const post = test.posts().at(-1)!;
	return { post, ts: `${test.calls.indexOf(post) + 1}.0` };
}
function threadReply(
	user: string,
	threadTs: string,
	text: string,
	extra: Record<string, unknown> = {}
) {
	return {
		envelope_id: `env-${Math.random()}`,
		type: 'events_api',
		payload: {
			event_id: `Ev${Math.random()}`,
			event: {
				type: 'message',
				user,
				channel: 'C0DEPLOY',
				ts: `${threadTs}9`,
				thread_ts: threadTs,
				text,
				...extra,
			},
		},
	};
}
function click(
	user: string,
	message: { ts: string; text: string },
	button: any,
	threadTs?: string
) {
	return {
		envelope_id: `env-${Math.random()}`,
		type: 'interactive',
		payload: {
			type: 'block_actions',
			user: { id: user },
			channel: { id: 'C0DEPLOY' },
			container: {
				channel_id: 'C0DEPLOY',
				message_ts: message.ts,
				...(threadTs ? { thread_ts: threadTs } : {}),
			},
			message: { text: message.text },
			actions: [{ action_id: button.action_id, value: button.value }],
		},
	};
}
const ephemerals = (test: Awaited<ReturnType<typeof listening>>) =>
	test.calls.filter((call) => call.method === 'chat.postEphemeral').map((call) => call.body);

it('sends a listed person’s reply in a task’s thread to its agent and says nothing in Slack', async () => {
	const test = await listening();
	const { ts } = await taskThread(test);
	const before = test.calls.length;
	test.sockets[0]!.emit(threadReply('U2CD', ts, 'use <https://e164.test|E.164> please'));
	await test.settle();
	expect(test.sent).toEqual([
		{
			task: { projectId: 'p', id: 't9' },
			text: "A reply from @U2CD in this task's Slack thread:\n\nuse E.164 (https://e164.test) please",
		},
	]);
	// spec/notifications-slack-notes-and-schedules#slack-replies: a reply passed on gets no reaction and no message.
	expect(
		test.calls
			.slice(before)
			.map((call) => call.method)
			.filter((method) =>
				['reactions.add', 'chat.postMessage', 'chat.postEphemeral'].includes(method)
			)
	).toEqual([]);
	// The bot's own, an edit, a mention of the bot (the mentions answer it) and a thread that is no task's are not sent.
	for (const envelope of [
		threadReply('U2CD', ts, 'bot says', { bot_id: 'B1' }),
		threadReply('U2CD', ts, 'edited', { subtype: 'message_changed' }),
		threadReply('U2CD', ts, '<@UBOT> what state?'),
		threadReply('U2CD', '1700000000.000001', 'elsewhere'),
	])
		test.sockets[0]!.emit(envelope);
	await test.settle();
	expect(test.sent).toHaveLength(1);
});

it('refuses a reply from someone not on the list and says when the task is gone', async () => {
	const test = await listening();
	const { ts } = await taskThread(test);
	test.sockets[0]!.emit(threadReply('U9ZZ', ts, 'do it differently'));
	await test.settle();
	expect(test.sent).toEqual([]);
	expect(ephemerals(test).at(-1)).toMatchObject({
		user: 'U9ZZ',
		thread_ts: ts,
		text: 'Only the people in Brigadir’s Slack settings can talk to the agent here.',
	});
	test.results.send = 'gone';
	test.sockets[0]!.emit(threadReply('U1AB', ts, 'still there?'));
	await test.settle();
	expect(ephemerals(test).at(-1)).toMatchObject({ user: 'U1AB', text: 'The task is gone.' });
});

it('answers a permission from its button once, then says it was answered in Brigadir', async () => {
	const test = await listening();
	const { post, ts } = await taskThread(test, {
		kind: 'needsYou',
		repo: 'business',
		branch: 'b',
		task: { projectId: 'p', id: 't9', title: 'Phone validation' },
		reason: 'A permission to answer',
		ask: {
			kind: 'permission',
			request: 'perm-1',
			tool: 'Run pnpm test',
			options: ['allow', 'deny'],
		},
	});
	const [allow] = post.body.blocks[1].elements;
	expect(post.body.blocks[1].elements.map((item: any) => item.text.text)).toEqual([
		'Allow',
		'Deny',
	]);
	const message = { ts, text: post.body.text };
	// Someone not on the list cannot answer.
	test.sockets[0]!.emit(click('U9ZZ', message, allow));
	await test.settle();
	expect(test.answers).toEqual([]);
	expect(ephemerals(test).at(-1)?.user).toBe('U9ZZ');
	test.sockets[0]!.emit(click('U2CD', message, allow));
	await test.settle();
	expect(test.answers).toEqual([
		{ kind: 'permission', task: { projectId: 'p', id: 't9' }, request: 'perm-1', option: 'allow' },
	]);
	const update = test.calls.filter((call) => call.method === 'chat.update').at(-1)!.body;
	expect(update).toMatchObject({ channel: 'C0DEPLOY', ts, text: post.body.text });
	expect(update.blocks.at(-1)).toEqual({
		type: 'context',
		elements: [{ type: 'mrkdwn', text: '✅ Allowed by <@U2CD>' }],
	});
	// The same request answered in Brigadir first: the buttons go and the thread hears why.
	test.results.answer = 'already';
	test.sockets[0]!.emit(click('U1AB', message, allow));
	await test.settle();
	expect(test.answers).toHaveLength(2);
	expect(test.posts().at(-1)?.body).toMatchObject({
		thread_ts: ts,
		text: '🙅 *Answered in Brigadir already*',
	});
});

it('posts a schedule’s «Ask» with Run now · Skip and answers the click', async () => {
	const test = await listening();
	const { post, ts } = await taskThread(test, {
		kind: 'scheduleAsk',
		projectId: 'p',
		scheduleId: 's_1',
		schedule: 'Nightly deps',
		project: 'business',
		count: 2,
	});
	expect(post.body.thread_ts).toBeUndefined();
	const [run] = post.body.blocks[1].elements;
	expect(post.body.blocks[1].elements.map((item: any) => item.text.text)).toEqual([
		'Run now',
		'Skip',
	]);
	test.sockets[0]!.emit(click('U1AB', { ts, text: post.body.text }, run));
	await test.settle();
	expect(test.answers).toEqual([
		{ kind: 'schedule', projectId: 'p', schedule: 's_1', option: 'run' },
	]);
	expect(
		test.calls
			.filter((call) => call.method === 'chat.update')
			.at(-1)!
			.body.blocks.at(-1).elements[0].text
	).toBe('▶️ Run now by <@U1AB>');
});

it('takes a message in the bot’s DM as a mention — Slack sends no app_mention there — and starts in the project it names', async () => {
	const { sockets, posts, settle, quick } = await listening();
	codeReply = () => 'У business зараз у роботі Phone validation.';
	try {
		sockets[0]!.emit({
			envelope_id: 'env-dm',
			type: 'events_api',
			payload: {
				event_id: 'EvDM',
				event: {
					type: 'message',
					channel_type: 'im',
					user: 'U1AB',
					channel: 'D0DEV',
					ts: mentionTs,
					text: 'що зараз у роботі в business?',
				},
			},
		});
		await settle();
	} finally {
		codeReply = () => '';
	}
	expect(quick.asks[0]!.key).toEqual({ projectId: 'p', id: 'main-tree' });
	expect(posts().at(-1)?.body).toMatchObject({
		channel: 'D0DEV',
		text: 'У business зараз у роботі Phone validation.',
	});
});

it('asks a task’s agent when the Slack agent says so, and cuts the code out of its answer', async () => {
	const { sockets, tasks, posts, statuses, settle } = await listening();
	tasks.push({
		projectId: 'p',
		id: 'a',
		title: 'Phone validation',
		status: 'working',
		branch: 'claude/phone',
		prs: [],
		updatedAt: null,
	});
	const asked: string[] = [];
	let shown: unknown[] = [];
	codeReply = () => 'ACTION ask_task {"task": "a", "question": "чому так довго?"}';
	agentReply = (task, question) => {
		asked.push(`${task.id}: ${question}`);
		shown = statuses().map((status) => status.status);
		return 'Чекаємо на E.164.\n```ts\nconst secret = 1;\n```';
	};
	try {
		sockets[0]!.emit(mention('U1AB', 'чому phone validation так довго?'));
		await settle();
	} finally {
		codeReply = () => '';
		agentReply = () => null;
	}
	expect(asked).toEqual(['a: чому так довго?']);
	// spec/notifications-slack-notes-and-schedules#slack-working: the wait is the working line under the thread, set before the task's
	// agent is asked — after the Slack agent's own line, cleared because it said nothing itself.
	expect(shown).toEqual(['працює…', '', 'питає агента задачі «Phone validation»…']);
	expect(statuses().map((status) => [status.channel_id, status.thread_ts])).toEqual(
		shown.map(() => ['C0DEPLOY', thread])
	);
	// No «⏳ Asking…» message: the answer is the only one.
	expect(posts().map((post) => post.body.text)).toEqual(['Чекаємо на E.164.\n_(code omitted)_']);
});

it('posts «⏳ Asking the agent…» as a message when Slack refuses the working line', async () => {
	const { sockets, tasks, posts, slackSays, settle } = await listening();
	slackSays['assistant.threads.setStatus'] = {
		ok: false,
		error: 'method_not_supported_for_channel_type',
	};
	tasks.push({
		projectId: 'p',
		id: 'a',
		title: 'Phone validation',
		status: 'working',
		branch: 'claude/phone',
		prs: [],
		updatedAt: null,
	});
	let before: unknown[] = [];
	codeReply = () => 'ACTION ask_task {"task": "a", "question": "чому так довго?"}';
	agentReply = () => {
		before = posts().map((post) => post.body.text);
		return 'Чекаємо на E.164.';
	};
	try {
		sockets[0]!.emit(mention('U1AB', 'чому phone validation так довго?'));
		await settle();
	} finally {
		codeReply = () => '';
		agentReply = () => null;
	}
	// The wait is said before the task's agent is asked, then its answer.
	expect(before).toEqual(['⏳ Питаю агента задачі «Phone validation»…']);
	expect(posts().map((post) => post.body.text)).toEqual([
		'⏳ Питаю агента задачі «Phone validation»…',
		'Чекаємо на E.164.',
	]);
});

it('watches a PR’s CI and merge from the task’s thread, asks what to watch when unclear, and stops — each as the agent asks', async () => {
	const read: string[] = [];
	const test = await listening({
		watching: {
			pr: async (pr) => {
				read.push(`${pr.taskId}/${pr.scopeId}#${pr.number}`);
				return {
					state: 'OPEN',
					repo: 'business',
					head: 'claude/phone',
					base: 'main',
					url: 'https://github.com/acme/business/pull/12',
					headSha: 'abc1234',
					mergeSha: null,
				};
			},
			runs: async () => [],
			run: async () => {
				throw new Error('no run');
			},
			bells: async () => [],
			bell: async () => {},
			task: async () => ({ status: 'working', repo: 'business', branch: 'claude/phone' }),
		},
	});
	const { sockets, tasks, posts, settle, root } = test;
	codeReply = (question) =>
		question === 'fix the phone field'
			? 'ACTION create_task {"project": "business", "title": "fix the phone field"}'
			: question.startsWith('Напиши')
				? 'ACTION watch {"kinds": ["ci", "merged"]}'
				: question === 'let me know when it happens'
					? 'ACTION watch {"kinds": []}'
					: question.includes('#77')
						? 'ACTION watch {"kinds": ["merged"]}'
						: 'ACTION unwatch {}';
	sockets[0]!.emit(mention('U1AB', 'fix the phone field'));
	await settle();
	tasks.push({
		projectId: 'p',
		id: 't9',
		title: 'fix the phone field',
		status: 'working',
		branch: 'claude/phone',
		prs: [
			{
				number: 11,
				url: 'https://github.com/acme/business/pull/11',
				state: 'MERGED',
				scopeId: 's',
			},
			{
				number: 12,
				url: 'https://github.com/acme/business/pull/12',
				state: 'OPEN',
				scopeId: 's',
			},
		],
		updatedAt: null,
	});
	sockets[0]!.emit(
		mention('U2CD', 'Напиши мені тут, коли CI цієї піарки пройде або коли піарка буде змержена')
	);
	await settle();
	expect(posts().at(-1)!.body).toMatchObject({ channel: 'C0DEPLOY', thread_ts: thread });
	expect(posts().at(-1)!.body.text).toBe(
		[
			'👀 *Стежу* — напишу тут, коли:',
			'• 🧪 CI завершиться — <https://github.com/acme/business/pull/12|#12>',
			'• 🔀 PR змержать — <https://github.com/acme/business/pull/12|#12>',
		].join('\n')
	);
	const file = { watches: await test.engine.slackWatches('brigadir') };
	expect(
		file.watches.map((watch: any) => [watch.kind, watch.by, watch.ts, watch.pr.number])
	).toEqual([
		['ci', 'U2CD', thread, 12],
		['pr-merged', 'U2CD', thread, 12],
	]);
	// The new watches look at once: the PR is read once for both.
	expect(read).toEqual(['t9/s#12']);

	sockets[0]!.emit(mention('U1AB', 'let me know when it happens'));
	await settle();
	const ask = posts().at(-1)!.body;
	expect(ask.blocks[1].elements.map((item: any) => item.text.text)).toEqual([
		'CI finishes',
		'PR is merged',
		'Task is done',
	]);
	const click = ask.blocks[1].elements[2];
	sockets[0]!.emit({
		envelope_id: 'env-watch',
		type: 'interactive',
		payload: {
			type: 'block_actions',
			user: { id: 'U1AB' },
			channel: { id: 'C0DEPLOY' },
			container: { channel_id: 'C0DEPLOY', message_ts: '9.0', thread_ts: thread },
			message: { text: ask.text },
			actions: [{ action_id: click.action_id, value: click.value }],
		},
	});
	await settle();
	expect(posts().at(-1)!.body.text).toBe(
		'👀 *Watching* — I’ll write here when:\n• 🏁 Task is done — fix the phone field'
	);

	sockets[0]!.emit(mention('U1AB', 'let me know when #77 is merged', { thread_ts: undefined }));
	await settle();
	expect(posts().at(-1)!.body.text).toBe('🔎 *No PR #77 on Brigadir’s tasks*');

	sockets[0]!.emit(mention('U2CD', 'не стеж більше'));
	await settle();
	expect(posts().at(-1)!.body.text).toBe('🛑 *Більше не стежу* · 3');
	expect(await test.engine.slackWatches('brigadir')).toEqual([]);
	codeReply = () => '';
});

it('keeps one agent session per thread for ten minutes: a mention or a plain reply continues it', async () => {
	const { sockets, posts, settle, quick } = await listening();
	codeReply = (question) =>
		question.includes('авторизація')
			? 'Сесію перевіряє `verifyToken` у src/auth/session.ts.\n```ts\nconst key = 1;\n```'
			: `answer: ${question}`;
	try {
		sockets[0]!.emit(mention('U1AB', 'як у business працює авторизація?'));
		await settle();
		expect(quick.trees).toEqual(['p']);
		expect(quick.asks).toEqual([
			{
				key: { projectId: 'p', id: 'main-tree' },
				mode: 'aboutCode',
				question: 'як у business працює авторизація?',
				id: 's1',
			},
		]);
		let texts = posts().map((post) => post.body.text);
		expect(texts.at(-1)).toBe(
			'Сесію перевіряє `verifyToken` у src/auth/session.ts.\n_(code omitted)_'
		);
		// A mention in the same thread within ten minutes goes to the same session.
		quick.clock += 9 * 60_000;
		sockets[0]!.emit(mention('U1AB', 'а де перевіряється токен?'));
		await settle();
		// So does a plain reply, without the mention: «перевір».
		sockets[0]!.emit(threadReply('U1AB', thread, 'перевір'));
		await settle();
		expect(quick.follows).toEqual([
			{ id: 's1', question: 'а де перевіряється токен?' },
			{ id: 's1', question: 'перевір' },
		]);
		expect(quick.asks).toHaveLength(1);
		texts = posts().map((post) => post.body.text);
		expect(texts.at(-1)).toBe('answer: перевір');
		// Ten idle minutes later the thread’s session is closed: the next message opens a new one.
		quick.clock += 11 * 60_000;
		sockets[0]!.emit(mention('U1AB', 'where is the Stripe webhook handled?'));
		await settle();
		expect(quick.closed).toContain('s1');
		expect(quick.asks.map((item) => item.id)).toEqual(['s1', 's2']);
	} finally {
		codeReply = () => '';
	}
});

it('shows the agent’s «going to look» in the working line, then posts its answer (spec/notifications-slack-notes-and-schedules#slack-agent)', async () => {
	const { sockets, posts, statuses, settle, quick, settings } = await listening();
	// No channel project: the agent starts in the first project and works it out.
	settings.projects = {};
	codeReply = () =>
		'ACK: Пішов дивитись, що зарелізили сьогодні\nСьогодні в production пішли #1171 і #1216 (деплой о 14:02).';
	try {
		sockets[0]!.emit(
			mention('U1AB', 'что по админке залили сегодня в прод?', { channel: 'C0OTHER' })
		);
		await settle();
	} finally {
		codeReply = () => '';
	}
	expect(quick.asks[0]!.key).toEqual({ projectId: 'p', id: 'main-tree' });
	// The mention is a reply in a thread: the line stands under the thread's root, in the request's language.
	expect(statuses()).toEqual([
		{ channel_id: 'C0OTHER', thread_ts: thread, status: 'працює…' },
		{
			channel_id: 'C0OTHER',
			thread_ts: thread,
			status: 'працює: пішов дивитись, що зарелізили сьогодні',
		},
	]);
	// The ACK is no message of its own: only the answer is posted.
	const texts = posts().map((post) => post.body.text);
	expect(texts).toEqual(['Сьогодні в production пішли #1171 і #1216 (деплой о 14:02).']);
	expect(texts.join('\n')).not.toContain('Який проєкт');
});

it('sets «is working…» under a top-level mention as soon as it reaches the agent (spec/notifications-slack-notes-and-schedules#slack-working)', async () => {
	const { sockets, posts, statuses, settle, quick } = await listening();
	codeReply = () => 'Phone validation is in progress.';
	const answerNow = hold();
	try {
		sockets[0]!.emit(mention('U1AB', 'what is in progress in business?', { thread_ts: undefined }));
		await settle();
		// The agent has the message and has said nothing yet: the line is already there, under the mention itself.
		expect(quick.asks).toHaveLength(1);
		expect(statuses()).toEqual([
			{ channel_id: 'C0DEPLOY', thread_ts: mentionTs, status: 'is working…' },
		]);
		expect(posts()).toEqual([]);
		answerNow();
		await settle();
	} finally {
		answerNow();
		codeReply = () => '';
	}
	// The answer is a message (it takes the line away): no empty status after it.
	expect(posts().map((post) => post.body)).toMatchObject([
		{ channel: 'C0DEPLOY', thread_ts: mentionTs, text: 'Phone validation is in progress.' },
	]);
	expect(statuses()).toHaveLength(1);
});

it('sets the working line again while the agent is silent, and no more after the answer', async () => {
	const { sockets, posts, statuses, settle } = await listening({ workingEveryMs: 20 });
	codeReply = () => 'ACK: Looking at today’s deploys\nTwo deploys went out today.';
	const answerNow = hold();
	try {
		sockets[0]!.emit(mention('U1AB', 'what went to production today?'));
		await settle();
		await settle();
		const silent = statuses().map((status) => status.status);
		expect(silent.slice(0, 2)).toEqual(['is working…', 'is working: looking at today’s deploys']);
		// Slack drops a line after two minutes of silence: the one that stands is sent again and again.
		expect(silent.length).toBeGreaterThanOrEqual(4);
		expect([...new Set(silent.slice(2))]).toEqual(['is working: looking at today’s deploys']);
		expect(posts()).toEqual([]);
		answerNow();
		await settle();
	} finally {
		answerNow();
		codeReply = () => '';
	}
	expect(posts().map((post) => post.body.text)).toEqual(['Two deploys went out today.']);
	const answered = statuses().length;
	await settle();
	expect(statuses()).toHaveLength(answered);
});

it.each(['method_not_supported_for_channel_type', 'missing_scope'])(
	'posts the «going to look» as a message when Slack refuses the working line (%s), and does not ask again for that request',
	async (error) => {
		const { sockets, slack, slackSays, posts, statuses, settle } = await listening({
			workingEveryMs: 20,
		});
		const state = slack.state().state;
		slackSays['assistant.threads.setStatus'] = { ok: false, error };
		codeReply = () =>
			'ACK: Пішов дивитись, що зарелізили сьогодні\nСьогодні в production пішли #1171 і #1216.';
		const answerNow = hold();
		try {
			sockets[0]!.emit(mention('U1AB', 'що залили сьогодні в прод?'));
			await settle();
			// Nothing is said before the ACK; the ACK is a message, as it was without the line.
			expect(posts().map((post) => post.body.text)).toEqual([
				'⏳ Пішов дивитись, що зарелізили сьогодні',
			]);
			answerNow();
			await settle();
			expect(posts().map((post) => post.body.text)).toEqual([
				'⏳ Пішов дивитись, що зарелізили сьогодні',
				'Сьогодні в production пішли #1171 і #1216.',
			]);
			// One refusal is enough: neither the ACK nor the timer of the silent agent tried the line again.
			expect(statuses()).toHaveLength(1);
			// A refused line is not a dead token: the bot stays as it was and keeps listening.
			expect(slack.state().state).toBe(state);
			expect(slack.state().state).not.toBe('token');
			expect(slack.state().listen).toEqual({ state: 'on' });
			// The refusal holds for that request only: the next one asks Slack again.
			delete slackSays['assistant.threads.setStatus'];
			codeReply = () => 'Більше нічого.';
			sockets[0]!.emit(mention('U1AB', 'а ще щось?'));
			await settle();
			expect(statuses().length).toBeGreaterThan(1);
			expect(statuses().at(-1)?.status).toBe('працює…');
		} finally {
			answerNow();
			codeReply = () => '';
		}
	}
);

it('clears the working line when the agent answers with actions only (spec/notifications-slack-notes-and-schedules#slack-working)', async () => {
	const { sockets, tasks, calls, sent, settle } = await listening();
	tasks.push({
		projectId: 'p',
		id: 'b',
		title: 'Signup button',
		status: 'done',
		branch: 'claude/button',
		prs: [],
		updatedAt: null,
	});
	codeReply = () =>
		'ACTION send_to_task {"task": "b", "text": "Make the signup button blue, as asked in Slack."}';
	try {
		sockets[0]!.emit(mention('U1AB', 'зроби кнопку реєстрації синьою'));
		await settle();
	} finally {
		codeReply = () => '';
	}
	expect(sent).toHaveLength(1);
	// No answer of the agent's own takes the line away: an empty status does, before the action says what it did.
	const said = calls.flatMap((call) =>
		call.method === 'assistant.threads.setStatus'
			? [{ status: call.body.status }]
			: call.method === 'chat.postMessage'
				? [call.body.text]
				: []
	);
	expect(said).toEqual([
		{ status: 'працює…' },
		{ status: '' },
		'📨 *Передав агенту задачі* «Signup button»',
	]);
});

it('hands a change to the agent of the task that covers it', async () => {
	const { sockets, tasks, posts, sent, settle } = await listening();
	tasks.push({
		projectId: 'p',
		id: 'b',
		title: 'Signup button',
		status: 'done',
		branch: 'claude/button',
		prs: [],
		updatedAt: null,
	});
	codeReply = () =>
		'ACTION send_to_task {"task": "b", "text": "Make the signup button blue, as asked in Slack."}';
	try {
		sockets[0]!.emit(mention('U1AB', 'зроби кнопку реєстрації синьою'));
		await settle();
	} finally {
		codeReply = () => '';
	}
	expect(sent).toEqual([
		{
			task: { projectId: 'p', id: 'b' },
			text: "A reply from @U1AB in this task's Slack thread:\n\nMake the signup button blue, as asked in Slack.",
		},
	]);
	expect(posts().at(-1)?.body.text).toBe('📨 *Передав агенту задачі* «Signup button»');
});

// spec/notifications-slack-notes-and-schedules#slack-agent-post.
function agentFetch(
	calls: { method: string; body: Record<string, any> }[],
	post: (body: Record<string, any>) => Record<string, unknown>
) {
	return (async (url: string, init: RequestInit) => {
		const method = url.split('/').pop()!,
			type = (init.headers as Record<string, string>)['content-type'] ?? '';
		const body = type.startsWith('application/json')
			? JSON.parse(String(init.body))
			: Object.fromEntries(new URLSearchParams(String(init.body)));
		calls.push({ method, body });
		const reply =
			method === 'auth.test'
				? { ok: true, user: 'brigadir_bot', user_id: 'UBOT', team: 'acme-team' }
				: method === 'users.info'
					? { ok: true, user: { real_name: 'Brigadir', profile: { display_name: '' } } }
					: method === 'conversations.list'
						? { ok: true, channels: [{ id: 'G0AIDEV', name: 'ai-dev' }] }
						: method === 'conversations.info'
							? { ok: true, channel: { name: 'ai-dev' } }
							: method === 'chat.getPermalink'
								? { ok: true, permalink: 'https://acme.slack.com/archives/G0AIDEV/p1' }
								: method === 'chat.postMessage'
									? post(body)
									: { ok: true };
		return new Response(JSON.stringify(reply));
	}) as typeof fetch;
}

it('posts an agent’s message as the bot to a channel by name, and says how to invite the bot when it is not there', async () => {
	const calls: { method: string; body: Record<string, any> }[] = [];
	let inChannel = false;
	const { slack } = await setup(
		{},
		{
			fetch: agentFetch(calls, (body) =>
				inChannel
					? { ok: true, channel: body.channel, ts: '1793884455.669649' }
					: { ok: false, error: 'channel_not_found' }
			),
		}
	);
	await slack.refresh();
	const task = { projectId: 'p', id: 't1' };
	expect(await slack.agentTarget(task, { channel: '#ai-dev' })).toEqual({
		bot: 'Brigadir',
		label: '#ai-dev',
		channel: 'G0AIDEV',
		threadTs: null,
	});
	expect(await slack.agentPost(task, { channel: '#ai-dev', text: 'на stage' })).toEqual({
		posted: false,
		reason:
			'The bot @Brigadir is not in #ai-dev. Ask the person to run /invite @Brigadir in that channel, then call slack_post again.',
	});
	inChannel = true;
	expect(await slack.agentPost(task, { channel: '#ai-dev', text: 'на stage' })).toEqual({
		posted: true,
		channel: 'G0AIDEV',
		ts: '1793884455.669649',
		permalink: 'https://acme.slack.com/archives/G0AIDEV/p1',
	});
	expect(calls.filter((call) => call.method === 'chat.postMessage').at(-1)!.body).toMatchObject({
		channel: 'G0AIDEV',
		text: 'на stage',
	});
	// A reply under a message by its link; a task without a Slack thread needs a channel.
	await slack.agentPost(task, {
		thread: 'https://acme.slack.com/archives/G0AIDEV/p1793884455669649',
		text: 'ще',
	});
	expect(calls.filter((call) => call.method === 'chat.postMessage').at(-1)!.body).toMatchObject({
		channel: 'G0AIDEV',
		thread_ts: '1793884455.669649',
	});
	await expect(slack.agentPost(task, { text: 'x' })).rejects.toThrow(
		'This task has no Slack thread: name a channel.'
	);
});

it('makes one task across the projects the agent names; their folders join it', async () => {
	const test = await listening({
		projects: async () => [
			{ id: 'p', name: 'business', path: '/w/business' },
			{ id: 'adm', name: 'admin', path: '/w/admin' },
			{ id: 'cho', name: 'choice', path: '/w/chooice.app' },
		],
	});
	codeReply = () =>
		'ACTION create_task {"projects": ["admin", "chooice.app"], "title": "Сховати треди", "prompt": "Hide chat threads"}';
	try {
		test.sockets[0]!.emit(mention('U1AB', 'зробіть задачу'));
		await test.settle();
	} finally {
		codeReply = () => '';
	}
	expect(test.created).toHaveLength(1);
	expect(test.created[0]).toMatchObject({
		projectId: 'adm',
		alsoProjects: ['cho'],
		title: 'Сховати треди',
		prompt: 'Hide chat threads',
	});
	expect(test.posts().at(-1)?.body.text).toBe(
		'🆕 *Задачу створено* — admin + choice\n📋 Задача: Сховати треди'
	);
});

/** Presses the button with this label in the bot's last message with buttons. */
function press(test: Awaited<ReturnType<typeof listening>>, label: string, user = 'U1AB') {
	const ask = test
		.posts()
		.filter((post) => post.body.blocks?.length)
		.at(-1)!.body;
	const button = ask.blocks[1].elements.find((item: any) => item.text.text === label);
	expect(button, label).toBeTruthy();
	test.sockets[0]!.emit(click(user, { ts: '9.0', text: ask.text }, button, thread));
	return test.settle();
}
const buttonLabels = (test: Awaited<ReturnType<typeof listening>>) =>
	test
		.posts()
		.at(-1)!
		.body.blocks[1].elements.map((item: any) => item.text.text);

it('saves the person’s own words as a note, titled as asked, in the channel’s project or a named one', async () => {
	const test = await listening();
	const { sockets, notes, posts, settle, projectList } = test;
	projectList.push({ id: 'p2', name: 'admin', path: test.root });
	codeReply = (question) =>
		question.includes('Olha')
			? 'Зберігаю.\nACTION note {"kind": "text", "text": "deploy after 6 pm, ask olha first", "title": "Deploy window"}'
			: question.includes('admin')
				? 'ACTION note {"kind": "text", "text": "Кнопка «Далі» сіра", "project": "Admin"}'
				: question.includes('shop')
					? 'ACTION note {"kind": "text", "text": "x", "project": "shop"}'
					: 'ACTION note {"kind": "text", "text": "Buy milk tomorrow", "title": "Milk"}';
	try {
		sockets[0]!.emit(mention('U1AB', 'save a note: Deploy after 6 pm,\nask Olha first'));
		await settle();
		expect(notes).toEqual([
			{
				project: 'p',
				text: `# Deploy window\n\nFrom Slack: [#C0DEPLOY thread](${permalink})\n\nDeploy after 6 pm,\nask Olha first\n`,
			},
		]);
		expect(posts().at(-1)?.body.text).toBe('📝 *Note saved* — business\n🗒️ Note: Deploy window');

		// A project other than the channel's; no title asked for — the words' first line.
		sockets[0]!.emit(mention('U1AB', 'запиши в admin: Кнопка «Далі» сіра'));
		await settle();
		expect(notes[1]!.project).toBe('p2');
		expect(notes[1]!.text).toMatch(/^# Кнопка «Далі» сіра\n/);
		expect(posts().at(-1)?.body.text).toBe(
			'📝 *Нотатку збережено* — admin\n🗒️ Нотатка: Кнопка «Далі» сіра'
		);

		// An unknown project is asked back with the list; nothing is saved.
		sockets[0]!.emit(mention('U1AB', 'note in shop: x'));
		await settle();
		expect(notes).toHaveLength(2);
		expect(posts().at(-1)?.body.text).toBe(
			'🤔 *No project shop in Brigadir*\nProjects: business, admin'
		);

		// The words are kept as written, indentation included.
		codeReply = () =>
			'ACTION note {"kind": "text", "text": "- ship\\n - tell support", "title": "Release"}';
		sockets[0]!.emit(mention('U1AB', 'save a note:\n- ship\n    - tell support'));
		await settle();
		expect(notes[2]!.text).toContain('\n\n- ship\n    - tell support\n');
		notes.pop();

		// An `in <project>:` prefix that names no project is asked back, never the channel's project.
		codeReply = () => 'ACTION note {"kind": "text", "text": "x"}';
		sockets[0]!.emit(mention('U1AB', 'in shop: save a note: x'));
		await settle();
		expect(notes).toHaveLength(2);
		expect(posts().at(-1)?.body.text).toBe(
			'🤔 *No project shop in Brigadir*\nProjects: business, admin'
		);
		codeReply = () => 'ACTION note {"kind": "text", "text": "Buy milk tomorrow", "title": "Milk"}';

		// Words the person did not write are not saved.
		sockets[0]!.emit(mention('U1AB', 'save something about groceries'));
		await settle();
		expect(notes).toHaveLength(2);
		expect(posts().at(-1)?.body.text).toBe(
			'🤔 *The note’s text is not in the message* — write it after the mention.'
		);
	} finally {
		codeReply = () => '';
	}
});

it('asks which project when a name means several, and saves where the person pressed', async () => {
	const test = await listening();
	test.projectList.push(
		{ id: 'w', name: 'admin', path: `${test.root}/admin-web` },
		{ id: 'a', name: 'Admin', path: `${test.root}/admin-api` }
	);
	codeReply = () => 'ACTION note {"kind": "text", "text": "rotate keys", "project": "admin"}';
	try {
		test.sockets[0]!.emit(mention('U1AB', 'note for admin: rotate keys'));
		await test.settle();
		expect(test.posts().at(-1)!.body.text).toBe(
			'🤔 *Several projects match admin* — admin (admin-web) · Admin (admin-api). Which project?'
		);
		// The same name in an `in <project>:` prefix is asked too, not taken as the first project of that name.
		codeReply = () => 'ACTION note {"kind": "text", "text": "rotate keys"}';
		test.sockets[0]!.emit(mention('U1AB', 'in admin: note rotate keys'));
		await test.settle();
		expect(test.posts().at(-1)!.body.text).toBe(
			'🤔 *Several projects match admin* — admin (admin-web) · Admin (admin-api). Which project?'
		);
		expect(buttonLabels(test)).toEqual(['admin · admin-web', 'Admin · admin-api']);
		expect(test.notes).toEqual([]);
		await press(test, 'Admin · admin-api');
		expect(test.notes.map((note) => note.project)).toEqual(['a']);
		expect(test.posts().at(-1)!.body.text).toBe('📝 *Note saved* — Admin\n🗒️ Note: rotate keys');
	} finally {
		codeReply = () => '';
	}
});

it('adds to the one note the name means, asks among several, and offers to create one when none', async () => {
	const test = await listening();
	const { sockets, notes, noteList, appended, posts, settle, projectList } = test;
	projectList.push({ id: 'p2', name: 'admin', path: test.root });
	noteList.push(
		{ id: 'n1', title: 'Release plan', project: 'p' },
		{ id: 'n2', title: 'Release checklist', project: null },
		{ id: 'n3', title: 'Release checklist', project: 'p2' }
	);
	codeReply = (question) =>
		question.includes('plan')
			? 'ACTION note {"kind": "text", "text": "freeze at noon", "append": "release plan"}'
			: question.includes('checklist in admin')
				? 'ACTION note {"kind": "text", "text": "smoke on staging", "append": "Release checklist", "project": "admin"}'
				: question.includes('checklist')
					? 'ACTION note {"kind": "text", "text": "tag the build", "append": "Release checklist"}'
					: 'ACTION note {"kind": "text", "text": "ask design", "append": "Ideas"}';
	try {
		sockets[0]!.emit(mention('U1AB', 'add to the note release plan: freeze at noon'));
		await settle();
		expect(appended).toEqual([
			{
				id: 'n1',
				addition: `From Slack: [#C0DEPLOY thread](${permalink})\n\nfreeze at noon\n`,
			},
		]);
		expect(posts().at(-1)?.body.text).toBe(
			'📝 *Added to the note* — business\n🗒️ Note: Release plan'
		);

		// Several notes match: one line with the candidates and a button each; nothing is added until one is pressed.
		sockets[0]!.emit(mention('U1AB', 'add to release checklist: tag the build'));
		await settle();
		expect(posts().at(-1)?.body.text).toBe(
			'🤔 *Several notes match «Release checklist»* — Release checklist (No project) · Release checklist (admin). Which note?'
		);
		expect(buttonLabels(test)).toEqual([
			'Release checklist · No project',
			'Release checklist · admin',
		]);
		expect(appended).toHaveLength(1);
		await press(test, 'Release checklist · No project');
		expect(appended.at(-1)).toMatchObject({ id: 'n2' });
		expect(appended.at(-1)!.addition).toContain('tag the build');
		expect(posts().at(-1)?.body.text).toBe(
			'📝 *Added to the note* — No project\n🗒️ Note: Release checklist'
		);

		// A named project narrows the notes to its own.
		sockets[0]!.emit(mention('U1AB', 'add to the release checklist in admin: smoke on staging'));
		await settle();
		expect(appended.at(-1)).toMatchObject({ id: 'n3' });

		// No note: said so, with `Create note`; nothing is guessed.
		sockets[0]!.emit(mention('U1AB', 'add to Ideas: ask design'));
		await settle();
		expect(posts().at(-1)?.body.text).toBe('🔎 *No note «Ideas»* — create one?');
		expect(buttonLabels(test)).toEqual(['Create note']);
		expect(notes).toEqual([]);
		await press(test, 'Create note');
		expect(notes).toEqual([
			{
				project: 'p',
				text: `# Ideas\n\nFrom Slack: [#C0DEPLOY thread](${permalink})\n\nask design\n`,
			},
		]);
		expect(posts().at(-1)?.body.text).toBe('📝 *Note saved* — business\n🗒️ Note: Ideas');
		expect(appended).toHaveLength(3);
	} finally {
		codeReply = () => '';
	}
});

it('keeps the new note forms behind the Notes module and the allow-list', async () => {
	const test = await listening();
	const { sockets, notes, appended, noteList, settle, quick } = test;
	noteList.push({ id: 'n1', title: 'Release plan', project: 'p' });
	codeReply = (question) =>
		question.includes('plan')
			? 'ACTION note {"kind": "text", "text": "freeze", "append": "Release plan"}'
			: 'ACTION note {"kind": "text", "text": "buy milk"}';
	try {
		// Someone not on the list never reaches the agent.
		sockets[0]!.emit(mention('U9ZZ', 'save a note: buy milk'));
		await settle();
		expect(quick.asks).toEqual([]);
		expect(ephemerals(test).at(-1)).toMatchObject({
			user: 'U9ZZ',
			text: 'Only the people in Brigadir’s Slack settings can create tasks.',
		});
		test.notesOff();
		sockets[0]!.emit(mention('U1AB', 'save a note: buy milk'));
		await settle();
		sockets[0]!.emit(mention('U1AB', 'add to Release plan: freeze'));
		await settle();
		expect(notes).toEqual([]);
		expect(appended).toEqual([]);
		expect(ephemerals(test).slice(-2)).toEqual([
			expect.objectContaining({ user: 'U1AB', text: 'Notes are off in Brigadir.' }),
			expect.objectContaining({ user: 'U1AB', text: 'Notes are off in Brigadir.' }),
		]);
	} finally {
		codeReply = () => '';
	}
});

// spec/settings-modules-and-onboarding#memory-sources: only the person's own Slack messages write memory; the bot tells them in their DM.
async function withMemory() {
	const root = await mkdtemp(join(tmpdir(), 'brigadir-slack-memory-'));
	roots.push(root);
	memoryStore = new BrigadirMemory({ root, changed: () => {} });
	const memory = memoryStore;
	const test = await listening();
	const dms = () => test.posts().filter((call) => call.body.channel === test.settings.memberId);
	const blocksOf = (body: Record<string, any>): any[] =>
		typeof body.blocks === 'string' ? JSON.parse(body.blocks) : body.blocks;
	return { ...test, memory, dms, blocksOf };
}

it('keeps a fact from the person’s own message and tells them in their DM with Undo (spec/settings-modules-and-onboarding#memory-notices)', async () => {
	const test = await withMemory();
	codeReply = () =>
		[
			'Добре.',
			'ACTION remember {"kind": "person", "text": "Olia leads QA", "person": {"name": "Olia", "slackId": "U3QA"}}',
			'ACTION remember {"kind": "person", "text": "Petro does releases", "person": {"name": "Petro", "slackId": "U7PE"}}',
		].join('\n');
	try {
		test.sockets[0]!.emit(mention('U1AB', 'remember: <@U3QA> Olia leads QA, Petro does releases'));
		await test.settle();
	} finally {
		codeReply = () => '';
	}
	// The agent got the Memory block and knew the message was the person's.
	expect(test.quick.contexts.at(-1)?.memory).toEqual({ block: '', owner: true });
	const entries = (await test.memory.read()).entries;
	expect(entries.map((entry) => [entry.text, entry.person])).toEqual([
		['Olia leads QA', { name: 'Olia', slackId: 'U3QA' }],
		// A member ID the message does not hold is not taken from the agent; `users.list` found no one by the name.
		['Petro does releases', { name: 'Petro' }],
	]);
	expect(entries[0]!.source).toMatchObject({ kind: 'slack', permalink });
	// The thread hears only the agent's words; the facts go to the person's DM.
	expect(
		test
			.posts()
			.filter((call) => call.body.channel === 'C0DEPLOY')
			.map((call) => call.body.text)
	).not.toContain('🧠 *Remembered*\n• Olia leads QA\n• Petro does releases');
	const dm = test.dms();
	expect(dm).toHaveLength(1);
	expect(dm[0]!.body.text).toBe('🧠 *Remembered*\n• Olia leads QA\n• Petro does releases');
	const blocks = test.blocksOf(dm[0]!.body);
	expect(blocks[1].accessory).toMatchObject({
		action_id: 'brigadir_memory:0',
		value: JSON.stringify({ id: entries[0]!.id, text: 'Olia leads QA' }),
	});
	expect(test.outcomes.at(-1)).toEqual([
		'(remembered in Brigadir memory: Olia leads QA; the person was told in their DM)',
		'(remembered in Brigadir memory: Petro does releases; the person was told in their DM)',
	]);

	// Undo in the DM: the fact leaves memory and the message strikes it through.
	const undo = (user: string, block: number) => ({
		envelope_id: `env-${Math.random()}`,
		type: 'interactive',
		payload: {
			type: 'block_actions',
			user: { id: user },
			channel: { id: 'D0DM' },
			container: { channel_id: 'D0DM', message_ts: '1793354700.000300' },
			message: { text: dm[0]!.body.text, blocks },
			actions: [
				{
					action_id: blocks[block].accessory.action_id,
					block_id: blocks[block].block_id,
					value: blocks[block].accessory.value,
				},
			],
		},
	});
	test.sockets[0]!.emit(undo('U2CD', 1));
	await test.settle();
	expect((await test.memory.read()).entries[0]!.undone).toBeUndefined();
	expect(ephemerals(test).at(-1)).toMatchObject({
		user: 'U2CD',
		text: 'Only the people in Brigadir’s Slack settings can create tasks.',
	});
	test.sockets[0]!.emit(undo('U1AB', 1));
	await test.settle();
	expect((await test.memory.read()).entries[0]!.undone).toEqual({
		text: 'Olia leads QA',
		removed: true,
	});
	const update = test.calls.filter((call) => call.method === 'chat.update').at(-1)!;
	expect(update.body).toMatchObject({ channel: 'D0DM', ts: '1793354700.000300' });
	const struck = test.blocksOf(update.body);
	expect(struck[1]).toEqual({
		type: 'section',
		block_id: 'memory_0',
		text: { type: 'mrkdwn', text: '• ~Olia leads QA~ · _Undone_' },
	});
	expect(struck[2]).toEqual(blocks[2]);
	// A second Undo finds the fact gone and says so to the person alone.
	test.sockets[0]!.emit(undo('U1AB', 1));
	await test.settle();
	expect(ephemerals(test).at(-1)).toMatchObject({ user: 'U1AB', text: 'This fact is gone.' });
	// Undo after the fact changed since is refused.
	await test.memory.update(entries[1]!.id, 'Petro and Ira do releases');
	test.sockets[0]!.emit(undo('U1AB', 2));
	await test.settle();
	expect(ephemerals(test).at(-1)).toMatchObject({
		text: 'The fact changed since. Undo is off.',
	});
	expect((await test.memory.read()).entries[1]!.text).toBe('Petro and Ira do releases');
});

it('writes no memory from someone else’s message, remember or forget alike (spec/settings-modules-and-onboarding#memory-sources)', async () => {
	const test = await withMemory();
	const kept = await test.memory.save(
		{ kind: 'fact', text: 'Deploys on Fridays' },
		{ kind: 'manual' }
	);
	codeReply = () =>
		[
			'Ок.',
			'ACTION remember {"kind": "fact", "text": "Petro is on vacation"}',
			`ACTION forget {"id": "${kept.entry.id}"}`,
		].join('\n');
	try {
		test.sockets[0]!.emit(mention('U2CD', 'remember that Petro is on vacation'));
		await test.settle();
	} finally {
		codeReply = () => '';
	}
	expect(test.quick.contexts.at(-1)?.memory).toEqual({
		block: `- [${kept.entry.id}] (fact) Deploys on Fridays`,
		owner: false,
	});
	expect((await test.memory.read()).entries.map((entry) => entry.text)).toEqual([
		'Deploys on Fridays',
	]);
	expect(test.dms()).toEqual([]);
	expect(test.outcomes.at(-1)).toEqual([
		'(memory is written only from the person’s own messages: nothing was kept)',
		'(memory is written only from the person’s own messages: nothing was kept)',
	]);

	// The person's own forget does work.
	codeReply = () => `ACTION forget {"id": "${kept.entry.id}"}`;
	try {
		test.sockets[0]!.emit(
			mention('U1AB', 'forget the Friday deploys', {
				ts: '1793354800.000400',
				thread_ts: '1793354800.000400',
			})
		);
		await test.settle();
	} finally {
		codeReply = () => '';
	}
	expect((await test.memory.read()).entries).toEqual([]);
	expect(test.outcomes.at(-1)).toEqual([`(forgot the fact ${kept.entry.id})`]);
	expect(test.dms()).toEqual([]);
});

describe('ACTION review_pr (spec/notifications-slack-notes-and-schedules#slack-agent)', () => {
	const pr = 'https://github.com/acme/business/pull/42';
	/** The tasks whose later events answer in a Slack thread, as the bot saved them. */
	async function threads(root: string): Promise<Record<string, { channel: string; ts: string }>> {
		try {
			return JSON.parse(await readFile(join(root, 'slack', 'threads.json'), 'utf8')).threads;
		} catch {
			return {};
		}
	}
	async function reviewing(
		result: SlackReviewResult,
		request = 'review this PR, check the migrations',
		start: 'start' | 'ask' = 'start'
	) {
		reviewResult = () => result;
		const test = await listening();
		test.settings.mentions = { ...test.settings.mentions, start };
		codeReply = () => `ACTION review_pr {"url": "${pr}", "notes": "check the migrations"}`;
		try {
			test.sockets[0]!.emit(mention('U2CD', request));
			await test.settle();
		} finally {
			codeReply = () => '';
		}
		return { ...test, replies: () => test.posts().map((post) => post.body.text) };
	}
	it('starts the review with the link, the notes, the thread and Start from the settings, never create_task', async () => {
		const test = await reviewing({
			kind: 'created',
			projectId: 'p',
			id: 't5',
			title: 'Review #42',
			project: 'business',
		});
		expect(test.reviewed).toEqual([
			{
				url: pr,
				notes: 'check the migrations',
				context: 'U2CD · 2026-10-30 10:02 UTC\nPhone field drops the plus',
				start: true,
				thread: { channel: 'C0DEPLOY', ts: thread, permalink },
			},
		]);
		expect(test.created).toEqual([]);
		expect(test.replies().at(-1)).toBe('🆕 *Task created* — business\n📋 Task: Review #42');
		expect(test.outcomes).toEqual([['🆕 *Task created* — business\n📋 Task: Review #42']]);
		// The review task's later events answer in this thread.
		expect((await threads(test.root))['p/t5']).toEqual({ channel: 'C0DEPLOY', ts: thread });
	});
	it('waits for approval in Brigadir when new tasks ask first', async () => {
		const test = await reviewing(
			{ kind: 'created', projectId: 'p', id: 't6', title: 'Review #42', project: 'business' },
			'review this PR, check the migrations',
			'ask'
		);
		expect(test.reviewed.map((input) => input.start)).toEqual([false]);
		expect(test.replies().at(-1)).toBe(
			'⏳ *Waiting for approval in Brigadir* — business\n📋 Task: Review #42'
		);
		expect((await threads(test.root))['p/t6']).toEqual({ channel: 'C0DEPLOY', ts: thread });
	});
	it('names the live review task of the PR and does not take its thread', async () => {
		const test = await reviewing({
			kind: 'live',
			projectId: 'p',
			id: 't4',
			title: 'Review #42',
			project: 'business',
		});
		expect(test.reviewed).toHaveLength(1);
		expect(test.replies().at(-1)).toBe('🔎 *Already under review* — business\n📋 Task: Review #42');
		expect((await threads(test.root))['p/t4']).toBeUndefined();
	});
	it('says no project has the PR’s repository', async () => {
		const test = await reviewing({ kind: 'no-repository', repository: 'acme/business' });
		expect(test.replies().at(-1)).toBe('🤔 *No project with acme/business in Brigadir*');
		expect(test.created).toEqual([]);
	});
	it('answers a Ukrainian request in Ukrainian', async () => {
		const request = 'глянь цю піарку, перевір міграції';
		expect(
			(
				await reviewing(
					{ kind: 'created', projectId: 'p', id: 't5', title: 'Review #42', project: 'business' },
					request
				)
			)
				.replies()
				.at(-1)
		).toBe('🆕 *Задачу створено* — business\n📋 Задача: Review #42');
		expect(
			(
				await reviewing(
					{ kind: 'created', projectId: 'p', id: 't6', title: 'Review #42', project: 'business' },
					request,
					'ask'
				)
			)
				.replies()
				.at(-1)
		).toBe('⏳ *Чекає погодження в Бригадирі* — business\n📋 Задача: Review #42');
		expect(
			(
				await reviewing(
					{ kind: 'live', projectId: 'p', id: 't4', title: 'Review #42', project: 'business' },
					request
				)
			)
				.replies()
				.at(-1)
		).toBe('🔎 *Уже на рев’ю* — business\n📋 Задача: Review #42');
		expect(
			(await reviewing({ kind: 'no-repository', repository: 'acme/business' }, request))
				.replies()
				.at(-1)
		).toBe('🤔 *Немає проєкту з acme/business у Бригадирі*');
	});
});

describe('ACTION dm (spec/notifications-slack-notes-and-schedules#slack-dm)', () => {
	type Test = Awaited<ReturnType<typeof listening>>;
	// Two Igors in different fields: one only by the real name, one only by the display name.
	const eremenko = { id: 'U6IE0001', name: 'ieremenko', real_name: 'Igor Eremenko' },
		igor = { id: 'U5IG0001', name: 'ihor.k', profile: { display_name: 'Igor' } },
		olia = { id: 'U3QA0001', name: 'olia', real_name: 'Olia Bondar' },
		petro = { id: 'U7PE0001', name: 'petro', real_name: 'Petro' };
	const hello =
			'ACTION dm {"to": ["Ігор", "Игорь", "Ihor", "Igor"], "text": "Hello from Brigadir"}',
		ownerOnly = 'Only the person who owns Brigadir can send direct messages from the bot.';
	/** Everything the bot posted outside the channel: the direct messages. */
	const dms = (test: Test) => test.posts().filter((post) => post.body.channel !== 'C0DEPLOY');
	const said = (test: Test) =>
		test
			.posts()
			.filter((post) => post.body.channel === 'C0DEPLOY')
			.map((post) => post.body.text);
	const count = (test: Test, method: string) =>
		test.calls.filter((call) => call.method === method).length;
	/** The `users.info` checks of the people a message mentions; the bot's lookup of its own name is not one. */
	const checks = (test: Test) =>
		test.calls
			.filter((call) => call.method === 'users.info' && call.body.user !== 'UBOT')
			.map((call) => call.body);
	/** What the agent learns, names as Slack shows them. */
	const outcome = (lines: string[] | undefined) =>
		(lines ?? []).map((line) => slackLocalize(line, 'en'));
	/** One message to the bot, and what the agent answers to it. */
	async function ask(
		test: Test,
		user: string,
		text: string,
		answer: string,
		extra: Record<string, unknown> = {}
	) {
		codeReply = () => answer;
		try {
			test.sockets[0]!.emit(mention(user, text, extra));
			await test.settle();
		} finally {
			codeReply = () => '';
		}
	}
	const ok = (body: Record<string, any>) => ({ ok: true, channel: body.channel, ts: '5.0' });

	it('writes to the one person a name means, as the bot, and reports in the thread', async () => {
		const test = await listening();
		test.slackSays['users.list'] = {
			ok: true,
			members: [
				olia,
				eremenko,
				// Never a match: the bot itself, another bot, a deleted account.
				{ id: 'UBOT', name: 'igor', real_name: 'Igor' },
				{ id: 'U9BT0001', name: 'igor.bot', real_name: 'Igor', is_bot: true },
				{ id: 'U9DL0001', name: 'igor.old', real_name: 'Igor', deleted: true },
			],
		};
		await ask(test, 'U1AB', 'DM Igor hello from yourself', `Writing to Igor.\n${hello}`);
		expect(dms(test)).toHaveLength(1);
		// The bot token, the member ID as the channel, no thread.
		expect(dms(test)[0]).toEqual({
			method: 'chat.postMessage',
			auth: `Bearer ${botToken}`,
			body: {
				channel: 'U6IE0001',
				text: 'Hello from Brigadir',
				unfurl_links: false,
				unfurl_media: false,
			},
		});
		expect(said(test).slice(-2)).toEqual(['Writing to Igor.', '✉️ *Message sent* — Igor Eremenko']);
		expect(test.posts().at(-1)?.body).toMatchObject({ channel: 'C0DEPLOY', thread_ts: thread });
		expect(test.outcomes.map(outcome)).toEqual([
			['✉️ *Message sent* — Igor Eremenko', '(the direct message to Igor Eremenko was sent)'],
		]);
		// One page of the directory was enough; a name asks for no `users.info`.
		expect(
			test.calls.filter((call) => call.method === 'users.list').map((call) => call.body)
		).toEqual([{ limit: '1000' }]);
		expect(checks(test)).toEqual([]);
		// The agent knew the message was the person's, with no memory in Brigadir.
		expect(test.quick.contexts.at(-1)).toMatchObject({ owner: true });
		expect(test.quick.contexts.at(-1)?.memory).toBeUndefined();
	});

	it('writes to the person the message mentions after one users.info, the directory unread', async () => {
		const test = await listening();
		test.slackSays['users.info'] = { ok: true, user: olia };
		await ask(
			test,
			'U1AB',
			'DM <@U3QA0001> that the build is ready',
			'ACTION dm {"to": "<@U3QA0001>", "text": "<!channel> The build is ready @here"}'
		);
		expect(dms(test).map((post) => [post.auth, post.body.channel, post.body.text])).toEqual([
			[`Bearer ${botToken}`, 'U3QA0001', 'The build is ready'],
		]);
		// The name, not a mention.
		expect(said(test).at(-1)).toBe('✉️ *Message sent* — Olia Bondar');
		expect(test.outcomes.map(outcome)).toEqual([
			['✉️ *Message sent* — Olia Bondar', '(the direct message to Olia Bondar was sent)'],
		]);
		expect(count(test, 'users.list')).toBe(0);
		expect(checks(test)).toEqual([{ user: 'U3QA0001' }]);
	});

	it('skips the check Slack refuses for a mentioned person, and refuses a mentioned bot', async () => {
		const test = await listening();
		test.slackSays['users.info'] = { ok: false, error: 'missing_scope' };
		await ask(
			test,
			'U1AB',
			'DM <@U3QA0001> that the build is ready',
			'ACTION dm {"to": "U3QA0001", "text": "The build is ready"}'
		);
		expect(dms(test).map((post) => post.body.channel)).toEqual(['U3QA0001']);
		// Slack gave no name: the mention stands for it.
		expect(said(test).at(-1)).toBe('✉️ *Message sent* — <@U3QA0001>');
		test.slackSays['users.info'] = {
			ok: true,
			user: { id: 'U9BT0001', name: 'deploybot', is_bot: true },
		};
		await ask(
			test,
			'U1AB',
			'DM <@U9BT0001> hello',
			'ACTION dm {"to": "<@U9BT0001>", "text": "hello"}',
			{ ts: '1793354900.000500', thread_ts: '1793354900.000500' }
		);
		expect(dms(test)).toHaveLength(1);
		expect(said(test).at(-1)).toBe('⛔ *Could not do it* — a direct message goes only to a person');
		expect(count(test, 'users.list')).toBe(0);
	});

	it('refuses anyone but the person with an ephemeral message, also later in the person’s own thread', async () => {
		const test = await listening();
		test.slackSays['users.list'] = { ok: true, members: [eremenko] };
		await ask(test, 'U1AB', 'DM Igor hello from yourself', hello);
		expect(dms(test)).toHaveLength(1);
		expect(test.quick.contexts).toHaveLength(1);
		expect(test.quick.contexts[0]).toMatchObject({ owner: true });
		expect(test.quick.contexts[0]!.memory).toBeUndefined();
		// Another listed person writes in the same thread: the same session is told the author changed.
		await ask(test, 'U2CD', 'and DM Igor hello from me too', hello);
		expect(test.quick.asks).toHaveLength(1);
		expect(test.quick.followOwners).toEqual([false]);
		expect(dms(test)).toHaveLength(1);
		expect(ephemerals(test)).toEqual([
			{ channel: 'C0DEPLOY', user: 'U2CD', thread_ts: thread, text: ownerOnly },
		]);
		expect(said(test).filter((text) => text.includes('Message sent'))).toHaveLength(1);
		expect(test.outcomes.at(-1)).toEqual([ownerOnly]);
		// Nobody was looked up for them.
		expect(count(test, 'users.list')).toBe(1);
		// The person again: the session hears it is theirs.
		await ask(test, 'U1AB', 'DM Igor hello once more', hello);
		expect(test.quick.followOwners).toEqual([false, true]);
		expect(dms(test)).toHaveLength(2);
	});

	it('tells a new session the author is not the person, and refuses in the request’s language', async () => {
		const test = await listening();
		test.slackSays['users.list'] = { ok: true, members: [eremenko] };
		await ask(test, 'U2CD', 'напиши Ігорю в особисті привіт від себе', hello);
		expect(test.quick.contexts.at(-1)).toMatchObject({ owner: false });
		expect(dms(test)).toEqual([]);
		expect(count(test, 'users.list')).toBe(0);
		expect(ephemerals(test).at(-1)).toMatchObject({
			user: 'U2CD',
			text: 'Особисті повідомлення від бота може надсилати лише власник Бригадира.',
		});
		// The person's own Ukrainian request is reported in Ukrainian.
		await ask(test, 'U1AB', 'напиши Ігорю в особисті привіт від себе', hello, {
			ts: '1793354900.000500',
			thread_ts: '1793354900.000500',
		});
		expect(dms(test).map((post) => post.body.channel)).toEqual(['U6IE0001']);
		expect(said(test).at(-1)).toBe('✉️ *Повідомлення надіслано* — Igor Eremenko');
		await ask(
			test,
			'U1AB',
			'напиши Василю в особисті привіт',
			'ACTION dm {"to": ["Василь", "Vasyl"], "text": "Привіт"}',
			{ ts: '1793355000.000600', thread_ts: '1793355000.000600' }
		);
		expect(said(test).at(-1)).toBe('🔎 *Немає людини на імʼя «Василь» у Slack*');
		expect(dms(test)).toHaveLength(1);
	});

	it('sends nothing for an example in an explanation or for a message that only mentions the bot', async () => {
		const test = await listening();
		test.slackSays['users.list'] = { ok: true, members: [eremenko] };
		const line = 'ACTION dm {"to": "Igor", "text": "hi"}';
		await ask(
			test,
			'U1AB',
			'how do you send direct messages?',
			`I end my answer with a line like\n\`${line}\`\nand Brigadir sends it.`
		);
		await ask(test, 'U1AB', 'show me the command', `${line}\nThat line sends it.`);
		await ask(test, 'U1AB', 'and as code?', `Here:\n\`\`\`\n${line}\n\`\`\``);
		expect(dms(test)).toEqual([]);
		expect(count(test, 'users.list')).toBe(0);
		// No command was read, so the agent is told of no outcome.
		expect(test.outcomes).toEqual([]);
		expect(said(test).join('\n')).not.toContain('Message sent');

		// A bare mention under someone else's words: the agent reads the thread, and the thread is no reason for a DM.
		await ask(test, 'U1AB', '', line);
		expect(test.quick.follows.at(-1)?.question).toBe(
			'(The message only mentions you: read the thread above it.)'
		);
		expect(dms(test)).toEqual([]);
		expect(count(test, 'users.list')).toBe(0);
		expect(test.outcomes).toEqual([
			['(a direct message needs the person’s own words in this message: nothing was sent)'],
		]);
		expect(said(test).join('\n')).not.toContain('Message sent');
	});

	it('never writes to a member ID the person’s own message does not hold', async () => {
		const test = await listening();
		test.slackSays['users.info'] = { ok: true, user: petro };
		test.slackSays['users.list'] = { ok: true, members: [eremenko, petro, olia] };
		const whom = '🤔 *Whom should I write?* Mention the person or write their name.';
		// An ID from the thread or memory, the message names nobody.
		await ask(
			test,
			'U1AB',
			'DM the release manager that we ship today',
			'ACTION dm {"to": "U7PE0001", "text": "We ship today"}'
		);
		expect(dms(test)).toEqual([]);
		expect(said(test).at(-1)).toBe(whom);
		// The message mentions one person, the agent names another.
		await ask(
			test,
			'U1AB',
			'DM <@U3QA0001> that we ship today',
			'ACTION dm {"to": "<@U7PE0001>", "text": "We ship today"}'
		);
		expect(dms(test)).toEqual([]);
		expect(said(test).at(-1)).toBe(whom);
		expect(checks(test)).toEqual([]);
		expect(count(test, 'users.list')).toBe(0);
		// A foreign ID beside a name: the ID is dropped and the name is looked up.
		await ask(
			test,
			'U1AB',
			'DM Igor that we ship today',
			'ACTION dm {"to": ["U7PE0001", "Igor"], "text": "We ship today"}'
		);
		expect(dms(test).map((post) => post.body.channel)).toEqual(['U6IE0001']);
		expect(checks(test)).toEqual([]);
		expect(test.calls.some((call) => call.body.channel === 'U7PE0001')).toBe(false);
	});

	it('asks which person when several match, and sends only after the person’s own choice', async () => {
		const test = await listening();
		test.slackSays['users.list'] = { ok: true, members: [eremenko, olia, igor] };
		await ask(
			test,
			'U1AB',
			'DM Igor hello from yourself',
			'ACTION dm {"to": ["Игорь", "Igor"], "text": "Hello from Brigadir"}'
		);
		const question = '🤔 *Several people match «Игорь»* — Igor · Igor Eremenko. Which person?',
			labels = ['Igor · @ihor.k', 'Igor Eremenko · @ieremenko'];
		expect(test.posts().at(-1)?.body).toMatchObject({
			channel: 'C0DEPLOY',
			thread_ts: thread,
			text: question,
		});
		// The exact match first.
		expect(buttonLabels(test)).toEqual(labels);
		expect(
			test
				.posts()
				.at(-1)!
				.body.blocks[1].elements.map((item: any) => item.action_id)
		).toEqual(['brigadir_dm:0', 'brigadir_dm:1']);
		expect(dms(test)).toEqual([]);
		expect(test.outcomes.map(outcome)).toEqual([
			[`${question} (asked them with buttons: ${labels.join(' · ')})`],
		]);

		// Someone else on the list presses: refused to them alone, nothing sent, the choice stays.
		await press(test, labels[1]!, 'U2CD');
		expect(ephemerals(test)).toEqual([
			{ channel: 'C0DEPLOY', user: 'U2CD', thread_ts: thread, text: ownerOnly },
		]);
		expect(dms(test)).toEqual([]);
		expect(test.calls.filter((call) => call.method === 'chat.update')).toEqual([]);
		expect(test.outcomes).toHaveLength(1);

		// The person presses the same button.
		await press(test, labels[1]!);
		expect(dms(test).map((post) => [post.auth, post.body.channel, post.body.text])).toEqual([
			[`Bearer ${botToken}`, 'U6IE0001', 'Hello from Brigadir'],
		]);
		expect(test.posts().at(-1)?.body).toMatchObject({
			channel: 'C0DEPLOY',
			thread_ts: thread,
			text: '✉️ *Message sent* — Igor Eremenko',
		});
		// The choice's outcome reaches the agent on its own, without the lines it already has.
		expect(test.outcomes.map(outcome)).toEqual([
			[`${question} (asked them with buttons: ${labels.join(' · ')})`],
			['✉️ *Message sent* — Igor Eremenko', '(the direct message to Igor Eremenko was sent)'],
		]);
		// The directory was read once, for the question; the choice reads nothing.
		expect(count(test, 'users.list')).toBe(1);
		expect(checks(test)).toEqual([]);

		// The answered choice is gone: a second press sends nothing.
		await press(test, labels[0]!);
		expect(dms(test)).toHaveLength(1);
		expect(ephemerals(test).at(-1)).toMatchObject({
			user: 'U1AB',
			text: 'This choice has expired. Mention the bot again.',
		});
		expect(test.outcomes).toHaveLength(2);
	});

	it('says when nobody has the name, and finds a person on a later page of users.list', async () => {
		const test = await listening();
		test.slackSays['users.list'] = (body) =>
			body.cursor === 'page-2'
				? { ok: true, members: [eremenko], response_metadata: { next_cursor: '' } }
				: { ok: true, members: [olia, petro], response_metadata: { next_cursor: 'page-2' } };
		await ask(
			test,
			'U1AB',
			'DM Vasyl hello',
			'ACTION dm {"to": ["Василь", "Vasyl"], "text": "hi"}'
		);
		expect(said(test).at(-1)).toBe('🔎 *No one named «Василь» in Slack*');
		expect(dms(test)).toEqual([]);
		expect(test.outcomes.map(outcome)).toEqual([['🔎 *No one named «Василь» in Slack*']]);
		const pages = () =>
			test.calls.filter((call) => call.method === 'users.list').map((call) => call.body);
		expect(pages()).toEqual([{ limit: '1000' }, { limit: '1000', cursor: 'page-2' }]);

		await ask(test, 'U1AB', 'DM Igor hello', hello);
		expect(dms(test).map((post) => post.body.channel)).toEqual(['U6IE0001']);
		expect(said(test).at(-1)).toBe('✉️ *Message sent* — Igor Eremenko');
		// The directory is kept for one answer only: the next request walks it again.
		expect(pages()).toHaveLength(4);
	});

	it('walks the directory once for every dm and remember of one answer', async () => {
		const test = await withMemory();
		test.slackSays['users.list'] = { ok: true, members: [eremenko, petro, olia] };
		await ask(
			test,
			'U1AB',
			'remember that Petro does releases, and DM Igor and Olia hello from yourself',
			[
				'Ок.',
				'ACTION remember {"kind": "person", "text": "Petro does releases", "person": {"name": "Petro"}}',
				'ACTION dm {"to": "Igor", "text": "Hello"}',
				'ACTION dm {"to": ["Оля", "Olia"], "text": "Hello"}',
			].join('\n')
		);
		expect(count(test, 'users.list')).toBe(1);
		expect(checks(test)).toEqual([]);
		// The same walk named the person of the fact.
		expect((await test.memory.read()).entries.map((entry) => entry.person)).toEqual([
			{ name: 'Petro', slackId: 'U7PE0001' },
		]);
		expect(
			dms(test)
				.filter((post) => post.body.channel !== test.settings.memberId)
				.map((post) => [post.body.channel, post.body.text])
		).toEqual([
			['U6IE0001', 'Hello'],
			['U3QA0001', 'Hello'],
		]);
		expect(outcome(test.outcomes.at(-1))).toEqual([
			'(remembered in Brigadir memory: Petro does releases; the person was told in their DM)',
			'✉️ *Message sent* — Igor Eremenko',
			'(the direct message to Igor Eremenko was sent)',
			'✉️ *Message sent* — Olia Bondar',
			'(the direct message to Olia Bondar was sent)',
		]);
	});

	it('names the permission the bot lacks: users:read for the directory, chat:write for the message', async () => {
		const test = await listening();
		test.slackSays['users.list'] = { ok: false, error: 'missing_scope' };
		await ask(test, 'U1AB', 'DM Igor hello from yourself', hello);
		const noRead =
			'⛔ *Could not do it* — the bot lacks the users:read permission: mention the person with @';
		expect(said(test).at(-1)).toBe(noRead);
		expect(dms(test)).toEqual([]);
		expect(test.outcomes.map(outcome)).toEqual([[noRead]]);

		test.slackSays['users.list'] = { ok: true, members: [eremenko] };
		test.slackSays['chat.postMessage'] = (body) =>
			body.channel === 'U6IE0001' ? { ok: false, error: 'missing_scope' } : ok(body);
		await ask(test, 'U1AB', 'DM Igor hello from yourself', hello, {
			ts: '1793354900.000500',
			thread_ts: '1793354900.000500',
		});
		const noWrite = '⛔ *Could not do it* — the bot lacks the chat:write permission';
		expect(said(test).at(-1)).toBe(noWrite);
		// Asked once, not again.
		expect(dms(test)).toHaveLength(1);
		expect(said(test).join('\n')).not.toContain('Message sent');
		expect(outcome(test.outcomes.at(-1))).toEqual([
			noWrite,
			'(the direct message to Igor Eremenko was not sent)',
		]);
	});

	it('keeps a sent message sent when Slack refuses the report in the thread', async () => {
		const test = await listening();
		test.slackSays['users.list'] = { ok: true, members: [eremenko] };
		test.slackSays['chat.postMessage'] = (body) =>
			body.channel === 'C0DEPLOY' && String(body.text).includes('Message sent')
				? { ok: false, error: 'channel_not_found' }
				: ok(body);
		await ask(test, 'U1AB', 'DM Igor hello from yourself', hello);
		expect(dms(test).map((post) => [post.body.channel, post.body.text])).toEqual([
			['U6IE0001', 'Hello from Brigadir'],
		]);
		// No «Could not do it» follows a message that went out.
		expect(
			test.calls.filter((call) => String(call.body.text ?? '').includes('Could not do it'))
		).toEqual([]);
		expect(test.outcomes.map(outcome)).toEqual([
			[
				'✉️ *Message sent* — Igor Eremenko',
				'(the direct message to Igor Eremenko was sent; the report in the thread failed: channel_not_found)',
			],
		]);
	});

	it('does not call a message failed when Slack did not answer for it', async () => {
		const test = await listening();
		test.slackSays['users.list'] = { ok: true, members: [eremenko] };
		test.slackSays['chat.postMessage'] = (body) => {
			if (body.channel === 'U6IE0001') throw new Error('socket hang up');
			return ok(body);
		};
		await ask(test, 'U1AB', 'DM Igor hello from yourself', hello);
		const unsure = '⚠️ *Not sure the message was delivered* — Slack did not answer.';
		expect(said(test).at(-1)).toBe(unsure);
		// One attempt, never repeated by the bot itself.
		expect(dms(test)).toHaveLength(1);
		expect(
			test.calls.filter((call) => /Could not do it|Message sent/.test(String(call.body.text ?? '')))
		).toEqual([]);
		expect(test.outcomes.map(outcome)).toEqual([
			[
				unsure,
				'(the delivery of the direct message to Igor Eremenko is unknown: do not send it again unless the person asks again)',
			],
		]);
	});

	const other = (n: number) => {
		const ts = `17933${55000 + n * 100}.000${n}00`;
		return { ts, thread_ts: ts };
	};
	const tooMany =
		'⛔ *Could not do it* — the workspace has too many people to find one by name: mention the person with @';

	it('gives no answer by name, to dm or remember, when the directory has more pages than the walk reads', async () => {
		const test = await withMemory();
		// One Igor and Petro on the first page; Slack still has more after the tenth.
		test.slackSays['users.list'] = (body) => {
			const page = body.cursor ? Number(String(body.cursor).slice(1)) : 0;
			return {
				ok: true,
				members: page === 0 ? [eremenko, petro] : [],
				response_metadata: { next_cursor: `c${page + 1}` },
			};
		};
		await ask(
			test,
			'U1AB',
			'remember that Petro does releases, and DM Igor hello from yourself',
			[
				'ACTION remember {"kind": "person", "text": "Petro does releases", "person": {"name": "Petro"}}',
				hello,
			].join('\n')
		);
		expect(
			test.calls.filter((call) => call.method === 'users.list').map((call) => call.body.cursor)
		).toEqual([undefined, 'c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8', 'c9']);
		expect(dms(test).filter((post) => post.body.channel !== test.settings.memberId)).toEqual([]);
		expect(said(test).at(-1)).toBe(tooMany);
		expect(said(test).join('\n')).not.toContain('Message sent');
		// The fact is kept, without a member ID a partial directory cannot vouch for.
		expect((await test.memory.read()).entries.map((entry) => entry.person)).toEqual([
			{ name: 'Petro' },
		]);
		expect(outcome(test.outcomes.at(-1))).toEqual([
			'(remembered in Brigadir memory: Petro does releases; the person was told in their DM)',
			tooMany,
		]);
	});

	it('takes a mentioned member ID without a digit as an ID: one users.info, the directory unread', async () => {
		const test = await listening();
		test.slackSays['users.info'] = {
			ok: true,
			user: { id: 'UABCDEFGH', name: 'anna', real_name: 'Anna Koval' },
		};
		await ask(
			test,
			'U1AB',
			'DM <@UABCDEFGH> hi from yourself',
			'ACTION dm {"to": "UABCDEFGH", "text": "hi"}'
		);
		expect(checks(test)).toEqual([{ user: 'UABCDEFGH' }]);
		expect(dms(test).map((post) => [post.body.channel, post.body.text])).toEqual([
			['UABCDEFGH', 'hi'],
		]);
		expect(said(test).at(-1)).toBe('✉️ *Message sent* — Anna Koval');
		await ask(
			test,
			'U1AB',
			'DM <@UABCDEFGH> hi again',
			'ACTION dm {"to": "<@UABCDEFGH>", "text": "hi again"}',
			other(1)
		);
		expect(checks(test)).toEqual([{ user: 'UABCDEFGH' }, { user: 'UABCDEFGH' }]);
		expect(dms(test).map((post) => [post.body.channel, post.body.text])).toEqual([
			['UABCDEFGH', 'hi'],
			['UABCDEFGH', 'hi again'],
		]);
		expect(count(test, 'users.list')).toBe(0);
	});

	it.each([
		['1.', 'U3QA0001', 'Olia Bondar'],
		['2.', 'U7PE0001', 'Petro'],
	])(
		'asks which of several mentioned people one dm line means: button %s writes to that mention, checked only then',
		async (label, id, name) => {
			const test = await listening();
			test.slackSays['users.info'] = (body) => ({
				ok: true,
				user: body.user === 'U7PE0001' ? petro : olia,
			});
			await ask(
				test,
				'U1AB',
				'DM <@U3QA0001> and <@U7PE0001> hello from yourself',
				'ACTION dm {"to": ["U3QA0001", "<@U7PE0001>"], "text": "Hello"}'
			);
			// The mentions are numbered as the message holds them; a button carries its mention's number.
			const question = '🤔 *Which person?* — 1. <@U3QA0001> · 2. <@U7PE0001>';
			expect(test.posts().at(-1)?.body).toMatchObject({
				channel: 'C0DEPLOY',
				thread_ts: thread,
				text: question,
			});
			expect(buttonLabels(test)).toEqual(['1.', '2.']);
			expect(
				test
					.posts()
					.at(-1)!
					.body.blocks[1].elements.map((item: any) => item.action_id)
			).toEqual(['brigadir_dm:0', 'brigadir_dm:1']);
			// Nobody is looked up or written to before the choice.
			expect(checks(test)).toEqual([]);
			expect(dms(test)).toEqual([]);
			expect(test.outcomes.map(outcome)).toEqual([
				[`${question} (asked them with buttons: 1. · 2.)`],
			]);

			// Someone else on the list presses: refused to them alone, nobody checked, the choice stays.
			await press(test, label, 'U2CD');
			expect(ephemerals(test)).toEqual([
				{ channel: 'C0DEPLOY', user: 'U2CD', thread_ts: thread, text: ownerOnly },
			]);
			expect(checks(test)).toEqual([]);
			expect(dms(test)).toEqual([]);
			expect(test.calls.filter((call) => call.method === 'chat.update')).toEqual([]);
			expect(test.outcomes).toHaveLength(1);

			// The person presses: that mention, one check, one message.
			await press(test, label);
			expect(checks(test)).toEqual([{ user: id }]);
			expect(dms(test).map((post) => [post.auth, post.body.channel, post.body.text])).toEqual([
				[`Bearer ${botToken}`, id, 'Hello'],
			]);
			expect(said(test).at(-1)).toBe(`✉️ *Message sent* — ${name}`);
			expect(test.outcomes.map(outcome).at(-1)).toEqual([
				`✉️ *Message sent* — ${name}`,
				`(the direct message to ${name} was sent)`,
			]);
			expect(test.outcomes).toHaveLength(2);
			expect(count(test, 'users.list')).toBe(0);

			// The answered choice is gone: the other button sends nothing and checks nobody.
			await press(test, label === '1.' ? '2.' : '1.');
			expect(dms(test)).toHaveLength(1);
			expect(checks(test)).toHaveLength(1);
			expect(ephemerals(test).at(-1)).toMatchObject({
				user: 'U1AB',
				text: 'This choice has expired. Mention the bot again.',
			});
		}
	);

	it('checks a mentioned person once for every dm line of one answer', async () => {
		const test = await listening();
		test.slackSays['users.info'] = { ok: true, user: olia };
		await ask(
			test,
			'U1AB',
			'DM <@U3QA0001> hello, and then that the build is ready',
			[
				'ACTION dm {"to": "U3QA0001", "text": "Hello"}',
				'ACTION dm {"to": "<@U3QA0001>", "text": "The build is ready"}',
			].join('\n')
		);
		expect(checks(test)).toEqual([{ user: 'U3QA0001' }]);
		expect(dms(test).map((post) => [post.body.channel, post.body.text])).toEqual([
			['U3QA0001', 'Hello'],
			['U3QA0001', 'The build is ready'],
		]);
		expect(count(test, 'users.list')).toBe(0);
	});

	it('sends nothing when the check of a mentioned person is refused for another reason than the permission', async () => {
		const test = await listening();
		const to = 'ACTION dm {"to": "U3QA0001", "text": "The build is ready"}',
			unchecked = '(the person could not be checked: the direct message was not sent)';
		test.slackSays['users.info'] = { ok: false, error: 'ratelimited' };
		await ask(test, 'U1AB', 'DM <@U3QA0001> that the build is ready', to);
		expect(dms(test)).toEqual([]);
		expect(said(test).at(-1)).toBe('⛔ *Could not do it* — ratelimited');
		expect(test.outcomes.map(outcome).at(-1)).toEqual([
			'⛔ *Could not do it* — ratelimited',
			unchecked,
		]);
		// A rate limit by HTTP status is named as one.
		test.slackSays['users.info'] = { __status: 429 };
		await ask(test, 'U1AB', 'DM <@U3QA0001> that the build is ready', to, other(1));
		const limited = '⛔ *Could not do it* — Slack is limiting the bot’s requests: try again later';
		expect(dms(test)).toEqual([]);
		expect(said(test).at(-1)).toBe(limited);
		expect(test.outcomes.map(outcome).at(-1)).toEqual([limited, unchecked]);
		// Slack did not answer the check at all.
		test.slackSays['users.info'] = () => {
			throw new Error('socket hang up');
		};
		await ask(test, 'U1AB', 'DM <@U3QA0001> that the build is ready', to, other(2));
		expect(dms(test)).toEqual([]);
		expect(said(test).at(-1)).toContain('⛔ *Could not do it* — ');
		expect(said(test).join('\n')).not.toContain('Message sent');
		// Only the missing permission lets the message go unchecked.
		test.slackSays['users.info'] = { ok: false, error: 'missing_scope' };
		await ask(test, 'U1AB', 'DM <@U3QA0001> that the build is ready', to, other(3));
		expect(dms(test).map((post) => post.body.channel)).toEqual(['U3QA0001']);
		expect(count(test, 'users.list')).toBe(0);
	});

	it('calls a rate-limited message refused, and a server error an unknown delivery', async () => {
		const test = await listening();
		test.slackSays['users.list'] = { ok: true, members: [eremenko] };
		let status = 429;
		test.slackSays['chat.postMessage'] = (body) =>
			body.channel === 'U6IE0001' ? { __status: status } : ok(body);
		await ask(test, 'U1AB', 'DM Igor hello from yourself', hello);
		const limited = '⛔ *Could not do it* — Slack is limiting the bot’s requests: try again later';
		expect(said(test).at(-1)).toBe(limited);
		expect(dms(test)).toHaveLength(1);
		expect(said(test).join('\n')).not.toMatch(/Not sure the message was delivered|Message sent/);
		expect(test.outcomes.map(outcome)).toEqual([
			[limited, '(the direct message to Igor Eremenko was not sent)'],
		]);

		status = 503;
		await ask(test, 'U1AB', 'DM Igor hello from yourself', hello, other(1));
		const unsure = '⚠️ *Not sure the message was delivered* — Slack did not answer.';
		expect(said(test).at(-1)).toBe(unsure);
		expect(dms(test)).toHaveLength(2);
		expect(outcome(test.outcomes.at(-1))).toEqual([
			unsure,
			'(the delivery of the direct message to Igor Eremenko is unknown: do not send it again unless the person asks again)',
		]);
		expect(said(test).join('\n')).not.toContain('Message sent');
	});

	it('names a rate limit of the directory', async () => {
		const test = await listening();
		test.slackSays['users.list'] = { __status: 429 };
		await ask(test, 'U1AB', 'DM Igor hello from yourself', hello);
		expect(said(test).at(-1)).toBe(
			'⛔ *Could not do it* — Slack is limiting the bot’s requests: try again later'
		);
		expect(dms(test)).toEqual([]);
	});

	it('says so when nothing is left of the message, and stays silent for a bare mention', async () => {
		const test = await listening();
		test.slackSays['users.list'] = { ok: true, members: [eremenko] };
		const empty = 'ACTION dm {"to": "Igor", "text": "@here"}';
		await ask(test, 'U1AB', 'DM Igor a ping for everyone here', empty);
		const nothing = '⛔ *Could not do it* — nothing is left of the message to send';
		expect(said(test).at(-1)).toBe(nothing);
		expect(dms(test)).toEqual([]);
		expect(test.outcomes.map(outcome)).toEqual([[nothing]]);
		await ask(test, 'U1AB', 'напиши Ігорю в особисті, щоб усі побачили', empty, other(1));
		expect(said(test).at(-1)).toBe(
			'⛔ *Не вийшло* — від повідомлення нічого не лишилося для надсилання'
		);
		await ask(
			test,
			'U1AB',
			'DM Igor the snippet',
			'ACTION dm {"to": "Igor", "text": "<!channel> <!everyone>"}',
			other(2)
		);
		expect(said(test).at(-1)).toBe(nothing);
		expect(dms(test)).toEqual([]);
		// Nobody is looked up for a message that cannot be sent.
		expect(count(test, 'users.list')).toBe(0);

		// A message that only mentions the bot: nothing sent and nothing said, whatever the text is.
		for (const line of [empty, hello]) {
			const before = test.posts().length,
				whispers = ephemerals(test).length;
			await ask(test, 'U1AB', '', line, other(3));
			expect(test.posts()).toHaveLength(before);
			expect(ephemerals(test)).toHaveLength(whispers);
			expect(test.outcomes.at(-1)).toEqual([
				'(a direct message needs the person’s own words in this message: nothing was sent)',
			]);
		}
		expect(count(test, 'users.list')).toBe(0);
	});
});

it('acknowledges but skips mentions, DMs and button events while paused and drops in-flight actions', async () => {
	const test = await withMemory();
	const socket = test.sockets[0]!;
	const kept = await test.memory.save({ kind: 'fact', text: 'Keep me' }, { kind: 'manual' });
	codeReply = () =>
		[
			'Done',
			'ACTION remember {"kind":"fact","text":"New fact"}',
			`ACTION forget {"id":"${kept.entry.id}"}`,
		].join('\n');
	const release = hold();
	try {
		socket.emit(mention('U1AB', 'change memory'));
		await test.settle();
		expect(test.quick.asks).toHaveLength(1);
		test.slack.setBotPaused(true);
		socket.emit(mention('U1AB', 'remember this'));
		socket.emit(
			mention('U1AB', 'forget it', {
				type: 'message',
				channel_type: 'im',
				channel: 'D1',
				thread_ts: undefined,
			})
		);
		socket.emit({
			type: 'interactive',
			envelope_id: 'button',
			payload: { type: 'block_actions', actions: [] },
		});
		release();
		await test.settle();
		expect(socket.sent).toHaveLength(4);
		expect(test.quick.asks).toHaveLength(1);
		expect(test.quick.follows).toEqual([]);
		expect(test.posts()).toEqual([]);
		expect((await test.memory.read()).entries).toEqual([kept.entry]);
		test.slack.setBotPaused(false);
		codeReply = () => 'Back';
		socket.emit(mention('U1AB', 'hello', { thread_ts: undefined }));
		await test.settle();
		expect(test.posts().at(-1)?.body.text).toBe('Back');
	} finally {
		release();
		codeReply = () => '';
	}
});
it('gates triggers by Slack access and lets a matching trigger consume the mention before the agent', async () => {
	const seen: string[] = [];
	const test = await listening({
		trigger: async (s) => {
			seen.push(s.user);
			return s.text.includes('trigger');
		},
	});
	const socket = test.sockets[0]!;
	socket.emit(mention('UDENIED', 'trigger'));
	socket.emit(mention('U2CD', 'trigger'));
	await test.settle();
	expect(seen).toEqual(['U2CD']);
	expect(test.quick.asks).toHaveLength(0);
	socket.emit(mention('U2CD', 'ask agent'));
	await test.settle();
	expect(test.quick.asks).toHaveLength(1);
});

it('routes task thread steering before a matching Slack trigger', async () => {
	const seen: string[] = [];
	const test = await listening({
		trigger: (s) => {
			seen.push(s.key);
			return true;
		},
	});
	const { ts } = await taskThread(test);
	test.sockets[0]!.emit(threadReply('U2CD', ts, 'use the other branch'));
	await test.settle();
	expect(test.sent).toHaveLength(1);
	expect(seen).toEqual([]);
});

it('offers Slack names for channel, member and custom reaction pickers', async () => {
	const test = await listening();
	test.slackSays['users.list'] = {
		ok: true,
		members: [
			{ id: 'U1', name: 'user', profile: { display_name: 'Olena' } },
			{ id: 'UBOT', name: 'bot', is_bot: true },
		],
	};
	test.slackSays['conversations.list'] = { ok: true, channels: [{ id: 'C1', name: 'team' }] };
	test.slackSays['emoji.list'] = { ok: true, emoji: { shipit: 'url' } };
	expect(await test.slack.triggerDirectory()).toEqual({
		people: [{ value: 'U1', label: '@Olena' }],
		channels: [{ value: 'C1', label: '#team' }],
		emoji: ['shipit'],
	});
});

it('returns a handed-off answer via Brigadir in the same allowed Slack thread even with an own app', async () => {
	const bot: Bot = {
		...brigadirBot(null),
		id: 'scout',
		name: 'Scout',
		instructions: 'reviews PRs',
		slack: { mode: 'own' },
		icon: { kind: 'lucide', name: 'telescope', color: 'blue', by: 'person' },
	};
	const calls: unknown[] = [];
	handoffs = {
		list: async () => botRoster([{ bot, activity: [], chats: [], archived: [] }], [], []),
		prepare: async (id, text, from) => {
			calls.push({ id, text, from });
			return { bot, chat: 'c', run: async () => 'Looks good.' };
		},
	};
	const test = await listening();
	codeReply = () => 'ACTION bot_handoff {"bot":"Scout","text":"Review #418","origin":"slack"}';
	try {
		test.sockets[0]!.emit(mention('U3XX', 'Scout review #418'));
		await test.settle();
		expect(calls).toEqual([]);
		test.sockets[0]!.emit(mention('U2CD', 'Scout review #418'));
		await test.settle();
		expect(calls).toMatchObject([
			{
				id: 'scout',
				text: 'Review #418',
				from: { slack: permalink, thread, requester: 'U2CD', channel: 'C0DEPLOY' },
			},
		]);
		expect(test.posts().map((p) => p.body)).toMatchObject([
			{ thread_ts: thread, text: 'Passed to Scout — reviews PRs.' },
			{
				channel: 'C0DEPLOY',
				thread_ts: thread,
				username: 'Scout',
				icon_emoji: ':telescope:',
				text: 'Scout · via Brigadir\nLooks good.',
			},
		]);
		expect(test.posts()[1]!.auth).toBe('Bearer ' + botToken);
	} finally {
		codeReply = () => '';
	}
});

it('posts a localized stopped notice with an owner action in the original thread', async () => {
	const test = await listening();
	await test.slack.stoppedHandoff(
		{ channel: 'C0DEPLOY', thread, requester: 'U2CD', language: 'en' },
		{ ...brigadirBot(null), name: 'Scout', id: 'scout' },
		'chat-1234'
	);
	const notice = test.posts()[0]!.body;
	expect(notice).toMatchObject({
		text: 'Scout stopped before answering.',
		thread_ts: thread,
		channel: 'C0DEPLOY',
	});
	expect(notice.blocks[1].elements[0]).toMatchObject({
		text: { text: 'Open Scout’s chat' },
		value: 'scout:chat-1234',
	});
});
it.each([false, true])(
	'routes a signed question to its requester, including 24 h expiry (%s)',
	async (expire) => {
		const bot: Bot = {
			...brigadirBot(null),
			id: 'scout',
			name: 'Scout',
			instructions: 'Review PRs',
		};
		const received: unknown[] = [];
		handoffs = {
			list: async () => botRoster([{ bot, activity: [], chats: [], archived: [] }], [], []),
			prepare: async (_, text) => ({
				bot,
				chat: 'c',
				run: async (tools) => {
					received.push(text);
					const answer = await tools.ask('Which?\n1. A\n2. B', new AbortController().signal);
					received.push(answer);
					if (answer) await tools.proposed?.();
					return 'Result xoxb-1234567890 ok';
				},
			}),
		};
		const test = await listening();
		codeReply = () =>
			'ACTION bot_handoff {"bot":"Scout","text":"Review xoxb-1234567890 now","origin":"slack"}';
		try {
			test.slackSays['conversations.replies'] = {
				ok: true,
				messages: [{ user: 'U2CD', ts: thread, text: 'Before token=12345678 after' }],
			};
			vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
			test.sockets[0]!.emit(mention('U2CD', 'Scout review xoxb-1234567890 now'));
			await vi.advanceTimersByTimeAsync(100);
			expect(test.quick.asks[0]?.question).toContain('xoxb-1234567890');
			expect(test.quick.threads[0]).toContain('Before token=12345678 after');
			expect(test.posts()[1]?.body).toMatchObject({
				text: 'Scout · via Brigadir\nWhich?\n1. A\n2. B',
				thread_ts: thread,
				username: 'Scout',
			});
			const reply = (user: string, ts: string, text: string, thread_ts = thread) =>
				test.sockets[0]!.emit(mention(user, text, { type: 'message', ts, text, thread_ts }));
			reply('U1AB', '1793354701.000100', 'wrong person');
			reply('U2CD', '1793354702.000100', 'wrong thread', 'other');
			await vi.advanceTimersByTimeAsync(100);
			expect(received).toEqual(['Review [redacted] now']);
			if (expire) await vi.advanceTimersByTimeAsync(86400000);
			else reply('U2CD', '1793354703.000100', 'B');
			await vi.advanceTimersByTimeAsync(100);
			expect(received[1]).toBe(expire ? null : 'B');
			expect(
				test
					.posts()
					.slice(2)
					.map((p) => p.body.text)
			).toEqual(
				expire
					? ['No answer — the request is closed.']
					: [
							'Scout proposed a task; it waits for approval in Brigadir.',
							'Scout · via Brigadir\nResult [redacted] ok',
						]
			);
		} finally {
			codeReply = () => '';
			vi.useRealTimers();
		}
	}
);

it('routes joint requests only through Brigadir and signs the result in the authorized thread', async () => {
	const test = await listening();
	const slackJoint = vi.fn(
		async (
			text: string,
			origin: Extract<import('@brigadir/core').HandoffOrigin, { channel: string }>
		) => {
			await test.slack.jointReply(origin, 'Brigadir + Scout', 'Changes @here xoxb-1234567890');
			return true;
		}
	);
	handoffs = {
		list: async () => [],
		prepare: async () => null,
		joint: {
			people: async () => [],
			get: async () => brigadirBot(null),
			stopped: async () => {},
			chats: () => ({ slackJoint, speak: async () => '' }),
			deliver: async () => {},
		},
	};
	test.sockets[0]!.emit(mention('U3XX', '@Scout check'));
	await test.settle();
	expect(slackJoint).not.toHaveBeenCalled();
	test.sockets[0]!.emit(mention('U2CD', 'Scout, check'));
	await test.settle();
	expect(slackJoint).toHaveBeenCalledTimes(1);
	expect(test.posts().map((p) => p.body)).toMatchObject([
		{
			channel: 'C0DEPLOY',
			thread_ts: thread,
			username: 'Brigadir + Scout',
			text: expect.stringContaining('Brigadir + Scout · via Brigadir\nChanges'),
		},
	]);
	expect(test.posts()[0]!.body.text).not.toMatch(/xoxb|@here/);
});

it('links a stopped joint exchange to the lead chat in the authorized thread', async () => {
	const test = await listening();
	const origin = { channel: 'C0DEPLOY', thread, requester: 'U2CD', language: 'en' as const };
	await test.slack.stoppedJoint({ ...origin, requester: 'U3XX' }, 'Brigadir + Scout', 'chat-1234');
	await test.slack.stoppedJoint(origin, 'Brigadir + Scout', 'chat-1234');
	expect(test.posts()).toHaveLength(1);
	const notice = test.posts()[0]!.body;
	expect(notice).toMatchObject({
		channel: 'C0DEPLOY',
		thread_ts: thread,
		text: 'Brigadir + Scout stopped before a summary.',
	});
	expect(notice.blocks[1].elements[0]).toMatchObject({
		value: 'brigadir:chat-1234',
		text: { text: 'Open chat' },
	});
});
