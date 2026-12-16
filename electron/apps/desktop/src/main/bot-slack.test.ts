import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import {
	defaultSlackSettings,
	slackBotScopes,
	isBotAction,
	type QuickAskEvent,
	type BotSlackAction,
} from '@brigadir/core';
import { BotSlackConnection, taskSlackRoute } from './bot-slack';
import { BotStore } from './bots';
import { BotMemory, BrigadirMemory } from './brigadir-memory';
import { SlackApps } from './slack-apps';
import { SlackSessions, type SlackSessionDeps } from './slack-sessions';
import { Slack } from './slack';
import type { SocketLike } from './slack-socket';

class FakeSocket implements SocketLike {
	readyState = 1;
	onopen = null;
	onerror = null;
	onclose = null;
	onmessage: SocketLike['onmessage'] = null;
	closed = false;
	send() {}
	close() {
		this.closed = true;
	}
	emit(value: unknown) {
		this.onmessage?.({ data: JSON.stringify(value) });
	}
	mention(user: string, text: string) {
		this.emit({
			type: 'events_api',
			payload: {
				team_id: 'T01',
				event_id: user + text,
				event: {
					type: 'app_mention',
					channel: 'C01',
					user,
					text: '<@UBOT> ' + text,
					ts: '1780000000.000123',
				},
			},
		});
	}
}

vi.mock('node:fs/promises', async (original) => {
	const fs = await original<typeof import('node:fs/promises')>();
	return { ...fs, rm: vi.fn(fs.rm) };
});

const cleanup: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const clean of cleanup.splice(0)) await clean();
});

async function fixture(known = true) {
	const root = await mkdtemp(join(tmpdir(), 'own-slack-'));
	const changed = () => {};
	const store = new BotStore({ root: join(root, 'bots'), changed });
	const byId = new Map<string, BotSlackConnection>();
	const apps = new SlackApps(
		() => 'en',
		(id) => byId.get(id)?.moduleChanged()
	);
	const info = vi.fn(() => {});
	const sealing = vi.fn(() => {});
	apps.register('brigadir', 'Brigadir');
	let enabled = true,
		token = '',
		answer = '',
		app = 'ASCOUT',
		scopes = slackBotScopes.join(',');
	const sockets: FakeSocket[] = [],
		posts: Record<string, string>[] = [];
	const vault = () => ({
		seal: (value: string) => {
			sealing();
			return Buffer.from('sealed:' + value);
		},
		open: (value: Buffer) => value.toString().slice(7),
	});
	const api: typeof fetch = async (url, options) => {
		const method = String(url).split('/').at(-1);
		const body = String(options?.body);
		if (method === 'bots.info') info();
		if (method === 'chat.postMessage' || method === 'chat.postEphemeral')
			posts.push(JSON.parse(body));
		const result =
			method === 'auth.test'
				? { user: 'scout', team_id: 'T01', team: 'acme', user_id: 'UBOT', bot_id: 'B1' }
				: method === 'bots.info'
					? { bot: { app_id: app } }
					: method === 'users.info'
						? { user: { id: new URLSearchParams(body).get('user'), team_id: 'T01' } }
						: method === 'apps.connections.open'
							? { url: 'wss://example.test/' }
							: {};
		return Response.json({ ok: true, ...result }, { headers: { 'x-oauth-scopes': scopes } });
	};
	const socket = () => {
		const ws = new FakeSocket();
		sockets.push(ws);
		queueMicrotask(() => ws.emit({ type: 'hello', connection_info: { app_id: app } }));
		return ws;
	};
	const projects = async () => [
		{ id: 'p', name: 'Choice', path: root },
		{ id: 'private', name: 'Private', path: '/other' },
	];
	const primary = new Slack({
		apps,
		dataRoot: async () => root,
		enabled: () => enabled,
		settings: () => ({ ...defaultSlackSettings, memberId: 'UOWNER' }),
		env: {},
		projects,
		vault,
		fetch: api,
		socket,
		changed,
		refused: changed,
	});
	const shared = new BrigadirMemory({ root: join(root, 'assistant'), changed });
	const listeners = new Map<string, (event: QuickAskEvent) => void>();
	const ask = vi.fn<SlackSessionDeps['ask']>(async (_key, { id }) => {
		listeners.get(id)?.({ id, kind: 'text', text: answer });
		listeners.get(id)?.({ id, kind: 'done', milliseconds: 1, stopped: false });
	});
	const start = vi.fn(async () => ({ projectId: 'p', id: 'task', title: 'Fix' }));
	const open = vi.fn();
	const connections: BotSlackConnection[] = [];
	cleanup.push(async () => {
		primary.dispose();
		for (const bot of connections) await bot.close();
		await rm(root, { force: true, recursive: true });
	});
	async function make(name = 'Scout') {
		const bot = await store.create({
			name,
			icon: null,
			template: 'blank',
			instructions: 'Look for regressions',
			slack: 'own',
			projects: ['p'],
			permissions: 'read',
			agent: { provider: 'codex', model: 'test-model', effort: null },
		});
		const memory = new BotMemory(
			shared,
			new BrigadirMemory({ root: join(root, 'bots', bot.id), shared, changed })
		);
		const connection = new BotSlackConnection(bot, {
			root: join(root, 'bots'),
			apps,
			store,
			changed,
			enabled: () => enabled,
			projects,
			vault,
			socket,
			fetch: api,
			open,
			clipboard: async () => token,
			locale: () => 'en',
			owner: (team) => (known && team === 'T01' ? 'UOWNER' : ''),
			sessions: () =>
				new SlackSessions({
					ask,
					followUp: async () => {},
					ensureMainTree: async () => {},
					close: changed,
					stop: async () => {},
					newId: () => String(Math.random()),
					listen: (id, listener) => {
						if (listener) listeners.set(id, listener);
						else listeners.delete(id);
					},
				}),
			memory: () => memory,
			choice: ({ agent }) => ({ provider: agent!.provider, model: agent!.model }),
			tasks: async () => [],
			status: async () => ({ ci: null, plan: null }),
			start,
			send: async () => 'sent',
		});
		connections.push(connection);
		const id = bot.id;
		byId.set(id, connection);
		const act = async (action: BotSlackAction['action'], member = 'UOWNER') => {
			const input: BotSlackAction =
				action === 'member' || action === 'add' || action === 'remove'
					? { kind: 'slack', id, action, member }
					: { kind: 'slack', id, action };
			await connection.act(input);
		};
		const prepare = async () => {
			await act('create');
			await act('installed');
			token = 'xoxb-1234567890-' + name;
			await act('bot');
		};
		const connect = async () => {
			await prepare();
			token = 'xapp-1-ASCOUT-12345678';
			await act('app');
		};
		const listening = async () => {
			await vi.waitFor(() => expect(connection.view().state).toBe('Listening'));
			return sockets.at(-1)!;
		};
		return { id, connection, act, prepare, connect, listening, memory };
	}
	return {
		root,
		apps,
		info,
		sealing,
		byId,
		token: (value: string) => (token = value),
		store,
		shared,
		primary,
		make,
		posts,
		ask,
		start,
		open,
		sockets,
		answer: (value: string) => (answer = value),
		app: (value: string) => (app = value),
		scopes: (value: string) => (scopes = value),
		enable: (value: boolean) => {
			enabled = value;
			connections.forEach((bot) => bot.moduleChanged());
		},
	};
}

it('routes @scout to its agent with its own scope, owner, permissions and layered memory', async () => {
	const f = await fixture(),
		scout = await f.make();
	await f.shared.save({ kind: 'fact', text: 'Shared brief' }, { kind: 'manual' });
	await f.shared.save(
		{ kind: 'fact', text: 'Other project', project: 'private' },
		{ kind: 'manual' }
	);
	await scout.memory.save({ kind: 'fact', text: 'Private brief' }, { kind: 'manual' });
	await scout.connect();
	expect(decodeURIComponent(f.open.mock.calls[0]![0])).toContain('"display_name":"Scout"');
	const socket = await scout.listening();
	socket.mention('UOTHER', 'status');
	await vi.waitFor(() => expect(f.posts).toHaveLength(1));
	expect(f.ask).not.toHaveBeenCalled();
	f.answer(
		'ACTION create_task {"projects":["Choice"],"title":"Fix","prompt":"Fix it"}\nACTION remember {"kind":"fact","text":"Remember this release"}'
	);
	socket.mention('UOWNER', 'check this');
	await vi.waitFor(() => expect(f.posts.some((post) => post.channel === 'UOWNER')).toBe(true));
	const [key, request, , , context] = f.ask.mock.calls[0]!;
	expect(key.projectId).toBe('p');
	expect(request).toMatchObject({ provider: 'codex', model: 'test-model', question: 'check this' });
	expect(context).toMatchObject({ bot: 'Scout', owner: true, projects: [{ name: 'Choice' }] });
	expect(context?.intro).toContain('Look for regressions');
	expect(await context?.botProjects?.()).toEqual([{ id: 'p', name: 'Choice', path: f.root }]);
	expect(context?.intro).toContain('create_task is not allowed');
	expect(context?.memory?.block).toContain('Private brief');
	expect(context?.memory?.block).toContain('Shared brief');
	expect(context?.memory?.block).not.toContain('Other project');
	expect(
		(await scout.memory.own.read()).entries.some((entry) => entry.text === 'Remember this release')
	).toBe(true);
	expect((await f.shared.read()).entries).toHaveLength(2);
	expect(f.start).not.toHaveBeenCalled();
	await scout.act('add', 'UOTHER');
	scout.connection.sync(await f.store.update(scout.id, { permissions: 'tasks' }));
	(await scout.listening()).mention('UOTHER', 'start it');
	await vi.waitFor(() => expect(f.start).toHaveBeenCalledTimes(1));
	expect(f.ask.mock.calls.at(-1)?.[4]?.owner).toBe(false);
	const origin = { appId: 'ASCOUT', teamId: 'T01' };
	expect(f.start).toHaveBeenCalledWith(
		expect.objectContaining({
			thread: expect.objectContaining({ own: { botId: scout.id, ...origin } }),
		}),
		expect.objectContaining({ id: scout.id })
	);
	expect(scout.connection.posting('p', origin).ask).toBe(true);
	expect(() => scout.connection.posting('private', origin)).toThrow();
	expect(() => scout.connection.posting('p', { ...origin, appId: 'AOTHER' })).toThrow();
});

it('refuses other bots even while paused and always gives Brigadir priority', async () => {
	const f = await fixture(),
		scout = await f.make();
	await scout.prepare();
	scout.connection.sync(await f.store.pause(scout.id, true));
	const docs = await f.make('Docs');
	await docs.prepare();
	expect(docs.connection.view()).toMatchObject({ issue: 'duplicate', conflict: 'Scout' });
	expect((await f.primary.setToken('xoxb-1234567890-rotated')).state).toBe('on');
	scout.connection.sync(await f.store.pause(scout.id, false));
	expect(scout.connection.view()).toMatchObject({ issue: 'duplicate', conflict: 'Brigadir' });
	f.app('ABRIGADIR');
	await f.primary.setToken('xoxb-1234567890-primary');
	await docs.act('bot');
	expect(docs.connection.view()).toMatchObject({ issue: 'duplicate', conflict: 'Brigadir' });
	await expect(stat(join(f.root, 'bots', docs.id, 'slack', 'token.json'))).rejects.toMatchObject({
		code: 'ENOENT',
	});
});

it('closes on pause, module off and deletion, restoring only a live verified bot', async () => {
	const f = await fixture(),
		scout = await f.make();
	await scout.connect();
	const first = await scout.listening();
	scout.connection.sync(await f.store.pause(scout.id, true));
	expect(first.closed).toBe(true);
	expect(scout.connection.view().state).toBe('Paused');
	scout.connection.sync(await f.store.pause(scout.id, false));
	const second = await scout.listening();
	f.enable(false);
	expect(second.closed).toBe(true);
	f.enable(true);
	const third = await scout.listening();
	await scout.connection.remove(async () => {});
	expect(() => f.apps.check('other', 'ASCOUT')).not.toThrow();
	expect(third.closed).toBe(true);
	await expect(stat(join(f.root, 'bots', scout.id))).rejects.toMatchObject({ code: 'ENOENT' });
});

it('keeps Brigadir’s token, name publication and workspace identity separate on disconnect', async () => {
	const f = await fixture(false);
	f.app('ABRIGADIR');
	await f.primary.setToken('xoxb-1234567890-primary');
	expect(f.primary.ownerFor('T01')).toBe('UOWNER');
	expect(f.primary.ownerFor('T02')).toBe('');
	const path = join(f.root, 'slack', 'token.json');
	const saved = await readFile(path, 'utf8');
	f.app('ASCOUT');
	const scout = await f.make();
	await scout.connect();
	expect((await f.store.get(scout.id)).slack.step).toBe('member');
	expect(f.sockets.every((socket) => socket.closed)).toBe(true);
	await scout.act('member');
	const socket = await scout.listening();
	const folder = join(f.root, 'bots', scout.id);
	expect(await readFile(join(folder, 'slack', 'token.json'), 'utf8')).not.toContain('xoxb-');
	expect(await readFile(join(folder, 'slack', 'app-token.json'), 'utf8')).not.toContain('xapp-');
	await expect(stat(join(folder, 'slack-bot.json'))).rejects.toMatchObject({ code: 'ENOENT' });
	await scout.act('disconnect');
	expect(socket.closed).toBe(true);
	expect((await f.store.get(scout.id)).slack).toEqual({ mode: 'own' });
	await expect(stat(join(folder, 'slack'))).rejects.toMatchObject({ code: 'ENOENT' });
	expect(await readFile(path, 'utf8')).toBe(saved);
	expect(f.primary.state().state).toBe('on');
});

it('checks scopes and the Socket Mode greeting before saving, and validates member IDs at IPC', async () => {
	const f = await fixture(),
		scout = await f.make();
	f.scopes('chat:write');
	await scout.prepare();
	expect(scout.connection.view().issue).toBe('permissions');
	f.scopes(slackBotScopes.join(','));
	await scout.act('bot');
	f.app('AOTHER');
	await scout.connect();
	expect(scout.connection.view().issue).toBe('app');
	expect(isBotAction({ kind: 'slack', id: scout.id, action: 'add', member: 'bad' })).toBe(false);
	expect(isBotAction({ kind: 'slack', id: scout.id, action: 'add', member: 'UOTHER' })).toBe(true);
});

it('asks the owner privately before a separate DM at tasks level and sends directly at post level', async () => {
	const f = await fixture(),
		scout = await f.make();
	await scout.connect();
	f.answer('ACTION dm {"to":"U3QA0001","text":"Build passed"}');
	scout.connection.sync(await f.store.update(scout.id, { permissions: 'tasks' }));
	const socket = await scout.listening();
	socket.mention('UOWNER', 'DM <@U3QA0001> Build passed');
	await vi.waitFor(() => expect(f.posts[0]?.channel).toBe('UOWNER'));
	const preview = JSON.parse(JSON.stringify(f.posts[0]));
	expect(f.posts.some((post) => post.channel === 'U3QA0001')).toBe(false);
	socket.emit({
		type: 'interactive',
		payload: {
			type: 'block_actions',
			user: { id: 'UOWNER' },
			channel: { id: 'D01' },
			actions: [preview.blocks[1].elements[0]],
		},
	});
	await vi.waitFor(() =>
		expect(f.posts.filter((post) => post.channel === 'U3QA0001')).toHaveLength(1)
	);
	scout.connection.sync(await f.store.update(scout.id, { permissions: 'post' }));
	(await scout.listening()).mention('UOWNER', 'DM <@U3QA0001> Build passed');
	await vi.waitFor(() =>
		expect(f.posts.filter((post) => post.channel === 'U3QA0001')).toHaveLength(2)
	);
});

it('resumes deferred setup and keeps the Slack handle through renames and mode changes', async () => {
	const f = await fixture(),
		scout = await f.make();
	await scout.act('create');
	await scout.act('approval');
	await scout.act('later');
	const saved = await f.store.get(scout.id);
	expect(saved.slack).toMatchObject({ step: 'approval', deferred: true });
	scout.connection.sync(saved);
	await scout.act('continue');
	await scout.act('check');
	await scout.connect();
	const socket = await scout.listening();
	scout.connection.sync(await f.store.update(scout.id, { slack: 'brigadir' }));
	expect(socket.closed).toBe(true);
	scout.connection.sync(await f.store.update(scout.id, { slack: 'own', name: 'Review' }));
	await scout.listening();
	expect((await f.store.get(scout.id)).slack).toMatchObject({
		handle: 'scout',
		team: 'acme',
		step: 'done',
	});
});

it.each(['setToken', 'connectBot'] as const)(
	'keeps Brigadir connected when bots.info fails during %s, then caches per token',
	async (method) => {
		const f = await fixture();
		f.info.mockImplementationOnce(() => {
			throw new Error('offline');
		});
		await f.primary[method]('xoxb-1234567890-primary');
		expect(f.primary.state().state).toBe('on');
		expect(f.info).toHaveBeenCalledTimes(1);
		expect(() => f.apps.check('other', 'ASCOUT')).not.toThrow();
		await f.primary.refresh();
		expect(() => f.apps.check('other', 'ASCOUT')).toThrow('Brigadir');
		await f.primary.refresh();
		expect(f.info).toHaveBeenCalledTimes(2);
		f.app('ANEW');
		await f.primary.setToken('xoxb-1234567890-next');
		await f.primary.refresh();
		expect(f.info).toHaveBeenCalledTimes(3);
		expect(() => f.apps.check('other', 'ANEW')).toThrow('Brigadir');
		expect(() => f.apps.check('other', 'ASCOUT')).not.toThrow();
	}
);

it('stops a conflicting live listener when Brigadir learns its app ID', async () => {
	const f = await fixture(),
		scout = await f.make();
	await scout.connect();
	const socket = await scout.listening();
	await f.primary.setToken('xoxb-1234567890-primary');
	expect(socket.closed).toBe(true);
	expect(scout.connection.view()).toMatchObject({ issue: 'duplicate', conflict: 'Brigadir' });
	expect((await f.primary.refresh()).state).toBe('on');
});

it('uses the host origin after the task is gone and never falls back from an unavailable own app', async () => {
	const f = await fixture();
	await f.primary.setToken('xoxb-1234567890-primary');
	const key = { projectId: 'p', id: 'deleted' };
	const route = taskSlackRoute(undefined, key.projectId, f.byId, f.primary, true);
	expect(route.ask).toBe(true);
	const target = { channel: 'C1234567' };
	expect((await route.connection.agentTarget(key, target)).channel).toBe(target.channel);
	expect((await route.connection.agentPost(key, { ...target, text: 'Done' })).posted).toBe(true);
	const origin = {
		channel: 'C01',
		ts: '1780000000.000123',
		permalink: null,
		own: { botId: 'missing', appId: 'ASCOUT', teamId: 'T01' },
	};
	expect(() => taskSlackRoute(origin, 'p', f.byId, f.primary, false)).toThrow('unavailable');
	expect(() => taskSlackRoute({}, 'p', f.byId, f.primary, false)).toThrow('Invalid');
});

it('retains the claim throughout a failed deletion and restores listening', async () => {
	const f = await fixture(),
		scout = await f.make();
	await scout.connect();
	const socket = await scout.listening();
	const order = vi
		.spyOn(f.store as unknown as { writeOrder(order: string[]): Promise<void> }, 'writeOrder')
		.mockRejectedValueOnce(new Error('order failed'));
	await expect(
		scout.connection.remove(async () => {
			expect(socket.closed).toBe(true);
			expect(() => f.apps.check('other', 'ASCOUT')).toThrow('Scout');
		})
	).rejects.toThrow('order failed');
	order.mockRestore();
	expect((await f.store.get(scout.id)).slack.appId).toBe('ASCOUT');
	expect(() => f.apps.check('other', 'ASCOUT')).toThrow('Scout');
	expect(await scout.listening()).not.toBe(socket);
});

it.each(['bot', 'app'] as const)(
	'rolls back a sealed %s token if setup is replaced during the write',
	async (step) => {
		const f = await fixture(),
			scout = await f.make();
		if (step === 'bot') {
			await scout.act('create');
			await scout.act('installed');
			f.token('xoxb-1234567890-Scout');
		} else {
			await scout.prepare();
			f.token('xapp-1-ASCOUT-12345678');
		}
		const bot = await f.store.get(scout.id);
		f.sealing.mockImplementationOnce(() =>
			scout.connection.sync(
				step === 'bot'
					? { ...bot, paused: true }
					: { ...bot, slack: { ...bot.slack, mode: 'brigadir' } }
			)
		);
		await scout.act(step);
		const path = join(
			f.root,
			'bots',
			scout.id,
			'slack',
			step === 'bot' ? 'token.json' : 'app-token.json'
		);
		await expect(stat(path)).rejects.toMatchObject({ code: 'ENOENT' });
		expect((await f.store.get(scout.id)).slack.step).toBe(step);
		if (step === 'bot') expect(() => f.apps.check('other', 'ASCOUT')).not.toThrow();
		scout.connection.sync(bot);
		expect(scout.connection.view().state).not.toBe('Listening');
	}
);

it('rejects a saved token when the persisted app identity is missing or different', async () => {
	const f = await fixture(),
		scout = await f.make();
	await scout.connect();
	await scout.listening();
	const bot = await f.store.get(scout.id);
	scout.connection.sync({ ...bot, slack: { ...bot.slack, appId: 'AOTHER' } });
	await vi.waitFor(() => expect(scout.connection.view().replace).toBe('bot'));
	expect(f.sockets.every((socket) => socket.closed)).toBe(true);
});

it('rolls back a token and its reservation when the identity cannot be saved', async () => {
	const f = await fixture(),
		scout = await f.make();
	await scout.act('create');
	await scout.act('installed');
	f.token('xoxb-1234567890-Scout');
	vi.spyOn(f.store, 'saveSlack').mockRejectedValueOnce(new Error('disk full'));
	await scout.act('bot');
	expect(scout.connection.view().issue).toBe('failed');
	expect(() => f.apps.check('other', 'ASCOUT')).not.toThrow();
	await expect(stat(join(f.root, 'bots', scout.id, 'slack', 'token.json'))).rejects.toMatchObject({
		code: 'ENOENT',
	});
	expect((await f.store.get(scout.id)).slack.appId).toBeUndefined();
});

it('restores a partially removed bot and its original app after rm fails', async () => {
	const f = await fixture(),
		scout = await f.make();
	await scout.connect();
	const socket = await scout.listening();
	const folder = join(f.root, 'bots', scout.id);
	const fs = await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises');
	const original = await readFile(join(folder, 'slack', 'token.json'), 'utf8');
	vi.mocked(rm).mockImplementationOnce(async () => {
		await fs.rm(join(folder, 'slack'), { recursive: true, force: true });
		await fs.rm(join(folder, 'bot.json'));
		throw new Error('removal failed');
	});
	await expect(scout.connection.remove(async () => {})).rejects.toThrow('removal failed');
	expect(await readFile(join(folder, 'slack', 'token.json'), 'utf8')).toBe(original);
	expect(() => f.apps.check('other', 'ASCOUT')).toThrow('Scout');
	expect(await scout.listening()).not.toBe(socket);
});
