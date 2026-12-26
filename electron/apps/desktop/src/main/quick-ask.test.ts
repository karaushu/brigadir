import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { AgentTransport } from '@brigadir/transport';
import { expect, it, vi } from 'vitest';
import type { AgentEvent, QuickAskEvent } from '@brigadir/core';
import { SessionStore } from '@brigadir/persistence';
import { QuickAsks } from './quick-ask';

/** spec/notifications-slack-notes-and-schedules#slack-agent: the answer's messages stay apart in the stream, so `ACK: …` ends its own line. */
it('a new message or text after a tool call starts its own paragraph', () => {
	const sent: QuickAskEvent[] = [];
	const asks = new QuickAsks({
		send: (event: QuickAskEvent) => void sent.push(event),
	} as unknown as ConstructorParameters<typeof QuickAsks>[0]);
	const thread = {
		id: 'q',
		closed: false,
		answering: true,
		said: null,
		roots: ['/repo'],
		tools: new Map(),
		options: [],
	};
	const event = (value: AgentEvent) =>
		(asks as unknown as { event(thread: unknown, event: AgentEvent): void }).event(thread, value);
	const text = (messageId: string | null, value: string): AgentEvent => ({
		kind: 'message.delta',
		role: 'assistant',
		messageId,
		content: { kind: 'text', text: value },
	});
	const said = () =>
		sent
			.filter((item) => item.kind === 'text')
			.map((item) => (item.kind === 'text' ? item.text : ''))
			.join('');
	event(text('a', 'ACK: Looking '));
	event(text('a', 'it up.'));
	// The ACK line is complete the moment the agent turns to a tool, not when its answer starts.
	event({ kind: 'tool.changed', patch: { id: 't', title: 'Read', status: 'pending' } });
	expect(said()).toBe('ACK: Looking it up.\n\n');
	event({ kind: 'tool.changed', patch: { id: 't', status: 'completed' } });
	event(text('b', 'Found it.'));
	event(text('c', 'ACTION create_task {}'));
	event({
		kind: 'message.delta',
		role: 'thought',
		messageId: null,
		content: { kind: 'text', text: 'hm' },
	});
	event(text(null, 'Done.'));
	event(text(null, ' All of it.'));
	expect(said()).toBe(
		'ACK: Looking it up.\n\nFound it.\n\nACTION create_task {}\n\nDone. All of it.'
	);
});

it('applies bot grants to Slack code and task sessions even with an empty project list', async () => {
	const root = await mkdtemp(join(tmpdir(), 'bot-quick-'));
	const start = vi.spyOn(AgentTransport, 'start').mockResolvedValue({
		send: async () => {},
		close: () => {},
		forked: false,
	} as unknown as AgentTransport);
	const asks = new QuickAsks({
		dataDir: root,
		send: () => {},
		provider: () => 'codex',
	} as unknown as ConstructorParameters<typeof QuickAsks>[0]);
	try {
		for (const mode of ['aboutCode', 'aboutTask'] as const) {
			await asks.ask(
				{ projectId: 'p', id: 't' },
				{
					id: mode,
					language: 'en',
					question: 'Files?',
					selection: {
						path: '',
						start: 0,
						end: 0,
						side: 'new',
						text: '',
						around: { start: 0, text: '' },
					},
				},
				mode,
				null,
				{ empty: root, botProjects: async () => [] }
			);
			const [options] = start.mock.calls.at(-1)!;
			await expect(
				options.requestPermission!(
					{
						id: 'p',
						tool: { id: 't', category: 'execute', input: '{"command":"pwd"}' },
						options: [{ id: 'yes', kind: 'allow_once', name: 'Allow' }],
					},
					new AbortController().signal
				)
			).rejects.toThrow('no projects');
			expect(options.forkSessionId).toBeUndefined();
		}
		expect(start).toHaveBeenCalledTimes(2);
	} finally {
		start.mockRestore();
		asks.closeAll();
		await rm(root, { recursive: true, force: true });
	}
});

it('forwards installation progress and the adapter cause to Slack side sessions', async () => {
	const root = await mkdtemp(join(tmpdir(), 'quick-start-'));
	const events: QuickAskEvent[] = [];
	const asks = new QuickAsks({
		dataDir: root,
		provider: () => 'claude',
		send: (event: QuickAskEvent) => events.push(event),
	} as unknown as ConstructorParameters<typeof QuickAsks>[0]);
	const start = vi
		.spyOn(AgentTransport, 'start')
		.mockImplementation(async ({ onEvent, provider }) => {
			await onEvent({ kind: 'session.installing', provider, active: true });
			await onEvent({ kind: 'session.installing', provider, active: false });
			throw Object.assign(new Error('Internal error'), {
				data: { details: 'spawn Unknown system error -88' },
			});
		});
	try {
		await asks.ask(
			{ projectId: 'p', id: 't' },
			{
				id: 'q',
				language: 'en',
				question: 'What changed?',
				selection: {
					path: '',
					start: 0,
					end: 0,
					side: 'new',
					text: '',
					around: { start: 0, text: '' },
				},
			},
			'aboutCode',
			null,
			{ empty: root, intro: 'Read only' }
		);
		expect(events).toMatchObject([
			{ kind: 'session.installing', provider: 'claude', active: true },
			{ kind: 'session.installing', provider: 'claude', active: false },
			{ kind: 'failed', message: 'Internal error: spawn Unknown system error -88' },
		]);
	} finally {
		start.mockRestore();
		asks.closeAll();
		await rm(root, { recursive: true, force: true });
	}
});

/** spec/composer-steering-queue-and-ghost#task-question */
it('asks about the whole task in a fork that may read but not write, and hands over the conversation without one', async () => {
	const root = await mkdtemp(join(tmpdir(), 'quick-task-')),
		key = { projectId: 'p', id: 't' },
		records = [
			{ kind: 'session.started', sessionId: 'S', options: [], modes: [] },
			{ kind: 'turn.started', text: 'Add refunds' },
		].map((event, index) => ({
			schemaVersion: 1,
			seq: index + 1,
			at: new Date(0).toISOString(),
			event,
		}));
	const store = {
		root,
		task: async () => ({ ...key, title: 'Refunds', provider: 'claude' }),
		releasedWorktree: async () => null,
		projectForTask: async () => ({ path: root, name: 'p' }),
	};
	vi.spyOn(SessionStore, 'at').mockResolvedValue(store as unknown as SessionStore);
	const prompts: string[] = [];
	let forked = true;
	const start = vi.spyOn(AgentTransport, 'start').mockImplementation(
		async () =>
			({
				send: async (command: { kind: string; text?: string }) => {
					if (command.kind === 'prompt') prompts.push(command.text!);
				},
				close: () => {},
				forked,
			}) as unknown as AgentTransport
	);
	const commands = vi.fn(),
		sent: QuickAskEvent[] = [];
	const asks = new QuickAsks({
		dataDir: root,
		send: (event: QuickAskEvent) => void sent.push(event),
		provider: () => 'claude',
		read: async () => ({ records }),
		command: commands,
		scopes: async () => [],
	} as unknown as ConstructorParameters<typeof QuickAsks>[0]);
	try {
		await asks.askTask(key, { id: 'a', question: 'Why?', quote: 'the limit', language: 'en' });
		const [options] = start.mock.calls.at(-1)!;
		expect(options.forkSessionId).toBe('S');
		expect(prompts[0]).toContain('the limit');
		expect(prompts[0]).not.toContain('Add refunds');
		const ask = (tool: object) =>
			options.requestPermission!(
				{
					id: 'r',
					tool: { id: 'x', ...tool } as never,
					options: [
						{ id: 'yes', kind: 'allow_once', name: 'Allow' },
						{ id: 'no', kind: 'reject_once', name: 'Deny' },
					],
				},
				new AbortController().signal
			);
		expect(await ask({ category: 'read', name: 'Read' })).toBe('yes');
		expect(await ask({ category: 'edit', name: 'Edit' })).toBe('no');
		await asks.followUp(key, 'a', 'And then?');
		expect(prompts[1]).toContain('Question: And then?');
		forked = false;
		await asks.askTask(key, { id: 'b', question: 'Why?', quote: null, language: 'en' });
		expect(prompts[2]).toContain('Add refunds');
		// It only answers: no checkpoints, no journal row.
		expect(commands).not.toHaveBeenCalled();
		expect(sent.filter((event) => event.kind === 'done')).toHaveLength(3);
	} finally {
		vi.restoreAllMocks();
		asks.closeAll();
		await rm(root, { recursive: true, force: true });
	}
});
