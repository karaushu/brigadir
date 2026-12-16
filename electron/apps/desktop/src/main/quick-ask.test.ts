import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { AgentTransport } from '@brigadir/transport';
import { expect, it, vi } from 'vitest';
import type { AgentEvent, QuickAskEvent } from '@brigadir/core';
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
