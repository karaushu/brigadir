import { expect, it } from 'vitest';
import { hiddenTurnCalls } from './chat-calls';
import { hiddenCallCount } from './messages';
import type { EventRecord, SessionEvent } from './session';

const records = (
	[
		{ kind: 'turn.started', text: 'a' },
		{ kind: 'tool.changed', patch: { id: '1', title: 'ls', status: 'completed' } },
		{ kind: 'tool.changed', patch: { id: '2', title: 'test', status: 'in_progress' } },
		{ kind: 'tool.changed', patch: { id: '2', status: 'failed' } },
		{ kind: 'turn.completed', reason: 'end_turn' },
		{ kind: 'turn.started', text: 'b' },
		{ kind: 'tool.changed', patch: { id: '3', title: 'ls', status: 'completed' } },
	] as unknown as SessionEvent[]
).map((event, index): EventRecord => ({
	schemaVersion: 1,
	seq: index + 1,
	at: '2026-01-01T00:00:00.000Z',
	event,
}));

it('counts the calls one turn hides', () => {
	expect((['all', 'errors', 'none'] as const).map((c) => hiddenTurnCalls(records, 1, c))).toEqual([
		0, 1, 2,
	]);
	expect(hiddenTurnCalls(records, 6, 'errors')).toBe(1);
});
it('names the count in both languages', () => {
	expect([1, 2, 5, 31].map((count) => hiddenCallCount('uk', count))).toEqual([
		'сховано 1 виклик',
		'сховано 2 виклики',
		'сховано 5 викликів',
		'сховано 31 виклик',
	]);
	expect(hiddenCallCount('en', 1)).toBe('1 tool call hidden');
});
