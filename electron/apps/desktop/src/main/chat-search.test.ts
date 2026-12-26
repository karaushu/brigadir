import { appendFile, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ChatSearches } from './chat-search';

let root = '';
beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), 'brigadir-chats-'));
});
afterEach(() => rm(root, { recursive: true, force: true }));
let seq = 0;
const line = (event: unknown, at = '2026-01-01T10:00:00.000Z') =>
	JSON.stringify({ schemaVersion: 1, seq: ++seq, at, event }) + '\n';
const said = (text: string, patch: object = {}) => ({
	kind: 'message.delta',
	role: 'assistant',
	messageId: 'm',
	content: { type: 'text', text },
	...patch,
});
const searches = (...ids: string[]) =>
	new ChatSearches(
		async () => ids.map((id) => ({ projectId: 'p', id })),
		async (key) => join(root, key.id)
	);

describe('spec/search-menus-and-commands#search-chats', () => {
	it('finds what the person asked and what the agent answered, joined from its parts', async () => {
		await writeFile(
			join(root, 'a'),
			line({ kind: 'turn.started', text: 'Перевір платіж' }) +
				line(said('The refund web')) +
				line(said('hook\nis late'))
		);
		const search = searches('a', 'missing');
		expect(await search.search('платіж')).toMatchObject([{ taskId: 'a', count: 1 }]);
		expect(await search.search('webhook is')).toMatchObject([
			{ taskId: 'a', snippet: 'The refund webhook is late' },
		]);
	});
	it('leaves out thoughts, subagents, tools and broken lines', async () => {
		await writeFile(
			join(root, 'a'),
			line(said('secret plan', { role: 'thought' })) +
				line(said('secret worker', { subagentId: 's' })) +
				line({ kind: 'tool.changed', patch: { title: 'secret tool' } }) +
				'{"kind":"turn.started" secret\n'
		);
		expect(await searches('a').search('secret')).toEqual([]);
	});
	it('leaves out what the person went back over (spec/chat-turns-plans-and-questions#rewind)', async () => {
		const first = line({ kind: 'turn.started', text: 'keep invoice' }),
			second = line({ kind: 'turn.started', text: 'drop invoice' }),
			from = seq;
		await writeFile(
			join(root, 'a'),
			first +
				second +
				line(said('the invoice is gone')) +
				line({ kind: 'conversation.rewound', seq: from }) +
				line({ kind: 'turn.started', text: 'new words' })
		);
		const search = searches('a');
		expect(await search.search('invoice')).toMatchObject([{ taskId: 'a', count: 1 }]);
		expect(await search.search('gone')).toEqual([]);
		expect(await search.search('new words')).toMatchObject([{ count: 1 }]);
	});
	it('puts the newest message first and reads a chat again once it grew', async () => {
		await writeFile(join(root, 'a'), line(said('invoice'), '2026-01-01T10:00:00.000Z'));
		await writeFile(join(root, 'b'), line(said('invoice'), '2026-01-02T10:00:00.000Z'));
		const search = searches('a', 'b');
		expect((await search.search('invoice')).map((hit) => hit.taskId)).toEqual(['b', 'a']);
		await appendFile(
			join(root, 'a'),
			line({ kind: 'turn.started', text: 'invoice again' }, '2026-01-03T10:00:00.000Z')
		);
		expect(await search.search('invoice')).toMatchObject([
			{ taskId: 'a', count: 2 },
			{ taskId: 'b', count: 1 },
		]);
	});
	it('a newer query stops the one before it', async () => {
		await writeFile(join(root, 'a'), line(said('invoice refund')));
		const search = searches('a');
		const [first, second] = await Promise.all([search.search('invoice'), search.search('refund')]);
		expect(first).toEqual([]);
		expect(second).toHaveLength(1);
	});
});
