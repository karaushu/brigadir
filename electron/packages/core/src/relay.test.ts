import { expect, it } from 'vitest';
import {
	isRelayHandoff,
	isRelayPoint,
	lastWords,
	relayJournal,
	type EventRecord,
	type SessionEvent,
} from './index';
it('reassembles streamed words and retains the original goal when a long journal is reduced', () => {
	const events: SessionEvent[] = [{ kind: 'turn.started', text: 'Keep the original objective' }];
	for (const text of ['A streamed ', 'answer split ', 'across chunks.'])
		events.push({
			kind: 'message.delta',
			role: 'assistant',
			messageId: null,
			content: { kind: 'text', text },
		});
	events.push({ kind: 'turn.completed', reason: 'end_turn' });
	const records = (): EventRecord[] =>
		events.map((event, i) => ({ schemaVersion: 1, seq: i + 1, at: '2026-09-21T10:00:00Z', event }));
	expect(relayJournal(records())).toContain('Assistant: A streamed answer split across chunks.');
	for (let i = 0; i < 1000; i++) {
		events.push({ kind: 'turn.started', text: `Request ${i}: ${'x'.repeat(1000)}` });
		events.push({
			kind: 'message.delta',
			role: 'assistant',
			messageId: null,
			content: { kind: 'text', text: `Result ${i}: ${'y'.repeat(1000)}` },
		});
	}
	const text = relayJournal(records());
	expect(text.length).toBeLessThan(52500);
	expect(text).toContain('Original request: Keep the original objective');
	expect(text).toContain('Result 999');
	expect(text).not.toContain('Result 1:');
});
// spec/bots#follow-through
it('takes the last message of the last turn, without subagents, in one line', () => {
	const say = (messageId: string, text: string, more = {}): SessionEvent => ({
		kind: 'message.delta',
		role: 'assistant',
		messageId,
		content: { kind: 'text', text },
		...more,
	});
	const of = (events: SessionEvent[], max?: number) =>
		lastWords(
			events.map((event, i) => ({ schemaVersion: 1, seq: i + 1, at: '', event })),
			max
		);
	const turn: SessionEvent = { kind: 'turn.started', text: 'go' },
		end: SessionEvent = { kind: 'turn.completed', reason: 'end_turn' };
	const said = [turn, say('a', 'Looking.'), say('b', 'Fixed\n\nthe '), say('b', 'test.')];
	expect(of([...said, say('c', 'sub', { subagentId: 's' }), end])).toBe('Fixed the test.');
	expect(of([...said, end], 6)).toBe('Fixed…');
	expect(of([...said, end, turn, end])).toBe('');
});
// spec/tasks#relay-message
it('takes a handoff from a message only with repos inside the folder and whole object ids', () => {
	const id = '3f2b0c1e-6d7a-4c1b-9a57-0c8d1f2e3a4b',
		repo = { path: 'kit', head: 'a'.repeat(40), tree: 'b'.repeat(40) },
		handoff = (repos: unknown[], more = {}) => ({
			sourceId: id,
			attachmentIds: [],
			files: [],
			from: { seq: 7, provider: 'claude', fork: null, repos, ...more },
		});
	expect(isRelayHandoff(handoff([repo, { ...repo, path: '' }]))).toBe(true);
	expect(isRelayHandoff(handoff([], { fork: { sessionId: 's', cursorId: 'c' } }))).toBe(true);
	expect(isRelayHandoff(handoff([{ ...repo, path: '../kit' }]))).toBe(false);
	expect(isRelayHandoff(handoff([{ ...repo, tree: '--source' }]))).toBe(false);
	expect(isRelayHandoff(handoff([], { fork: { sessionId: 's' } }))).toBe(false);
	expect(isRelayPoint({ seq: 7, files: true })).toBe(true);
	expect(isRelayPoint({ seq: 0, files: true })).toBe(false);
	expect(isRelayPoint({ seq: 7 })).toBe(false);
});
