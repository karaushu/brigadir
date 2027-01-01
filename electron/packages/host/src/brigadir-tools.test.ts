import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { defaultModules } from '@brigadir/core';
import {
	botChatInstructions,
	botChatTools,
	botDroppedTools,
	brigadirChatInstructions,
	brigadirChatServed,
	brigadirChatTools,
	brigadirOnlyTools,
	coordinatorTools,
	matterOnlyTools,
	matterTools,
	serveBrigadirChat,
	type McpCall,
} from './brigadir-tools';

const names = (served: ReturnType<typeof brigadirChatServed>) =>
	(served.list.tools as { name: string }[]).map((tool) => tool.name);

/** A socket as `mcp-relay` hands it over: lines in through the returned reader, lines out through write. */
function fakeSocket() {
	const socket = Object.assign(new EventEmitter(), {
		destroyed: false,
		writableLength: 0,
		sent: [] as Record<string, unknown>[],
		write(line: string) {
			for (const part of line.split('\n')) if (part) socket.sent.push(JSON.parse(part));
			return true;
		},
		destroy() {
			socket.destroyed = true;
		},
	});
	return socket;
}
async function session(drop?: readonly string[]) {
	const socket = fakeSocket();
	const call = vi.fn<McpCall>(async () => ({ ok: true }));
	const read = serveBrigadirChat(socket as never, call, undefined, drop);
	let next = 1;
	const request = async (method: string, params: unknown = {}) => {
		const id = next++;
		read(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
		await vi.waitFor(() => {
			if (!socket.sent.some((message) => message.id === id)) throw new Error('waiting');
		});
		return socket.sent.find((message) => message.id === id) as {
			result?: Record<string, unknown>;
			error?: unknown;
		};
	};
	return { request, call };
}

describe('Brigadir-only tools (spec/bots#agent)', () => {
	it('are the settings and setup tools, each one a tool of the Brigadir chat', () => {
		expect([...brigadirOnlyTools].sort()).toEqual(
			[
				'open_link',
				'secret_request',
				'bots_list',
				'bot_handoff',
				'settings_find',
				'settings_open',
				'settings_set',
				'setup_start',
			].sort()
		);
		const all = brigadirChatTools.map((tool) => tool.name);
		for (const name of brigadirOnlyTools) expect(all).toContain(name);
	});
	it('leave a bot chat’s list, which keeps the tools that act on work', () => {
		const brigadir = names(brigadirChatServed(defaultModules));
		const bot = names(brigadirChatServed(defaultModules, brigadirOnlyTools));
		for (const name of brigadirOnlyTools) {
			expect(brigadir).toContain(name);
			expect(bot).not.toContain(name);
		}
		for (const name of [
			'create_task',
			'send_to_task',
			'ask_task',
			'open_task',
			'note',
			'memory_save',
		])
			expect(bot).toContain(name);
		expect(bot).toEqual(brigadir.filter((name) => !brigadirOnlyTools.includes(name)));
	});
	it('keep the tools of a coordinator out of every other chat, with Brigadir’s own instructions', async () => {
		for (const name of coordinatorTools) {
			expect(names(brigadirChatServed(defaultModules, coordinatorTools))).not.toContain(name);
			expect(botDroppedTools).toContain(name);
		}
		const { request } = await session(coordinatorTools);
		const init = await request('initialize', { protocolVersion: '2025-06-18' });
		expect(init.result?.instructions).toBe(brigadirChatInstructions);
	});
	it('do not leak between cached lists: the drop is part of the cache key', () => {
		const bot = brigadirChatServed(defaultModules, brigadirOnlyTools);
		const plain = brigadirChatServed(defaultModules);
		expect(bot).not.toBe(plain);
		expect(names(brigadirChatServed(defaultModules))).toContain('settings_set');
		// The same drop in another order is the same list.
		expect(brigadirChatServed(defaultModules, [...brigadirOnlyTools].reverse())).toBe(bot);
		// A module switched off still takes its tools out of a bot's list.
		const noTodo = names(brigadirChatServed({ ...defaultModules, todo: false }, brigadirOnlyTools));
		expect(noTodo.some((name) => name.startsWith('todo_'))).toBe(false);
		expect(noTodo).not.toContain('settings_set');
	});
	it('are among the tools a bot chat drops, which leave it exactly the tools that act on work', () => {
		for (const name of brigadirOnlyTools) expect(botDroppedTools).toContain(name);
		for (const name of botChatTools) expect(botDroppedTools).not.toContain(name);
		expect([...botChatTools, ...botDroppedTools].sort()).toEqual(
			brigadirChatTools.map((tool) => tool.name).sort()
		);
		expect([...names(brigadirChatServed(defaultModules, botDroppedTools))].sort()).toEqual(
			[...botChatTools].sort()
		);
		for (const name of ['todo_add', 'todo_lists', 'settings_set'])
			expect(
				names(brigadirChatServed({ ...defaultModules, todo: true }, botDroppedTools))
			).not.toContain(name);
	});
	it('are not served to a bot chat over the socket, and its instructions are the bot’s', async () => {
		const { request, call } = await session(botDroppedTools);
		const init = await request('initialize', { protocolVersion: '2025-06-18' });
		expect(init.result?.instructions).toBe(botChatInstructions);
		const list = (await request('tools/list')).result as { tools: { name: string }[] };
		const served = list.tools.map((tool) => tool.name);
		expect(served).toContain('create_task');
		for (const name of brigadirOnlyTools) expect(served).not.toContain(name);
		const refused = (
			await request('tools/call', { name: 'settings_set', arguments: { key: 'x', value: 'y' } })
		).result as { isError?: boolean; content: { text: string }[] };
		expect(refused.isError).toBe(true);
		expect(refused.content[0]!.text).toContain('settings_set not found');
		expect(call).not.toHaveBeenCalled();
	});
	it('are served to Brigadir’s own chat as before', async () => {
		const { request } = await session();
		const init = await request('initialize', { protocolVersion: '2025-06-18' });
		expect(init.result?.instructions).toBe(brigadirChatInstructions);
		const list = (await request('tools/list')).result as { tools: { name: string }[] };
		const served = list.tools.map((tool) => tool.name);
		for (const name of brigadirOnlyTools) expect(served).toContain(name);
	});
});

it('offers only the joint card the current lead turn can publish', () => {
	expect(names(brigadirChatServed())).not.toContain('joint_plan');
	expect(names(brigadirChatServed(defaultModules, [], 'joint_plan'))).toContain('joint_plan');
	expect(names(brigadirChatServed(defaultModules, [], 'joint_summary'))).not.toContain(
		'joint_plan'
	);
	expect(names(brigadirChatServed(defaultModules, [], 'joint_summary'))).toContain('joint_summary');
	expect(names(brigadirChatServed())).not.toContain('joint_summary');
});

describe('cases for the coordinator (spec/bots#to-coordinator, spec/coordinator#bot-matters)', () => {
	it('gives a bot the hand-over and a case the tools that settle it, and nothing more', () => {
		expect(botChatTools).toContain('coordinator_handoff');
		expect(botChatTools).not.toContain('matter_close');
		expect(coordinatorTools).not.toContain('matter_close');
		expect([...matterTools].sort()).toEqual([
			'ask_task',
			'bot_handoff',
			'bots_list',
			'create_task',
			'matter_close',
			'memory_search',
			'send_to_task',
		]);
		const rest = names(brigadirChatServed(defaultModules, matterOnlyTools));
		for (const name of matterOnlyTools) expect(rest).not.toContain(name);
	});
});
