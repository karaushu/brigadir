import { describe, expect, it } from 'vitest';
import type { AgentEvent } from './agent';
import { addTasksLabel, t } from './messages';
import {
	filterTerminalChats,
	isTerminalChatsAdd,
	terminalChatJournal,
	terminalChatWhen,
	type TerminalChat,
} from './terminal-chats';

const chat = (id: string, patch: Partial<TerminalChat> = {}): TerminalChat => ({
	provider: 'claude',
	id,
	title: id,
	folder: 'choice',
	branch: 'main',
	at: '2026-12-26T09:20:00.000Z',
	messages: 2,
	projectId: 'p1',
	...patch,
});
const said = (role: 'user' | 'assistant', messageId: string, text: string): AgentEvent => ({
	kind: 'message.delta',
	role,
	messageId,
	content: { kind: 'text', text },
});
const started = { kind: 'session.started', sessionId: 'copy' } as Extract<
	AgentEvent,
	{ kind: 'session.started' }
>;

describe('conversations from the terminal (spec/tasks#terminal-chats)', () => {
	it('filters by project and by every word of the search', () => {
		const chats = [
			chat('Slow report'),
			chat('Update deps', { folder: 'kit', branch: 'deps', projectId: null }),
		];
		const titles = (projectId: string | null, query: string) =>
			filterTerminalChats(chats, projectId, query).map((item) => item.title);
		expect(titles('p1', '')).toEqual(['Slow report']);
		expect(titles(null, '')).toHaveLength(2);
		expect(titles(null, 'KIT update')).toEqual(['Update deps']);
		expect(titles('p1', 'kit')).toEqual([]);
	});
	it('names the day, and the year only when it is another one', () => {
		const now = new Date(2026, 11, 26, 12).getTime(),
			at = (year: number, month: number, day: number) =>
				new Date(year, month, day, 11, 20).toISOString();
		expect(terminalChatWhen('uk', at(2026, 11, 26), now)).toMatch(/^сьогодні, .*11:20/);
		expect(terminalChatWhen('uk', at(2026, 11, 25), now)).toBe('вчора');
		expect(terminalChatWhen('uk', at(2026, 11, 23), now)).toBe('23 грудня');
		expect(terminalChatWhen('en', at(2025, 11, 23), now)).toBe('December 23, 2025');
	});
	it('makes a turn of each prompt, with the agent’s own moments', () => {
		const entries = terminalChatJournal(
			[
				said('user', 'u1', 'first '),
				said('user', 'u1', 'prompt'),
				said('assistant', 'a1', 'answer'),
				said('user', 'u2', 'second'),
			],
			started,
			new Map([
				['u1', '2026-12-26T07:00:00.000Z'],
				['a1', '2026-12-26T07:00:05.000Z'],
				['u2', '2026-12-26T08:00:00.000Z'],
			]),
			'2026-12-26T07:00:00.000Z'
		);
		expect(entries.map(({ event }) => event.kind)).toEqual([
			'session.started',
			'turn.started',
			'message.delta',
			'turn.completed',
			'turn.started',
			'turn.completed',
			'host.stopped',
		]);
		expect(entries[1]).toEqual({
			at: '2026-12-26T07:00:00.000Z',
			event: { kind: 'turn.started', text: 'first prompt' },
		});
		expect(entries[3]!.at).toBe('2026-12-26T07:00:05.000Z');
		expect(entries[4]!.at).toBe('2026-12-26T08:00:00.000Z');
	});
	it('keeps work before the first prompt as the agent’s own turn', () => {
		const [, first] = terminalChatJournal(
			[said('assistant', 'a1', 'hello')],
			started,
			new Map(),
			'2026-12-26T07:00:00.000Z'
		);
		expect(first!.event).toEqual({ kind: 'turn.started', text: '', origin: 'agent' });
	});
	it('accepts only references to conversations, never paths', () => {
		const ref = { provider: 'claude', id: 'bc2a0c85-03f1-47e4-a38a-830249491701' };
		expect(isTerminalChatsAdd([ref], null)).toBe(true);
		expect(isTerminalChatsAdd([], null)).toBe(false);
		expect(isTerminalChatsAdd([{ ...ref, id: '../../etc/passwd' }], null)).toBe(false);
		expect(isTerminalChatsAdd([{ ...ref, path: '/x' }], null)).toBe(false);
	});
	it('counts the tasks on the button in four Ukrainian forms', () => {
		expect([1, 2, 5, 21].map((n) => addTasksLabel('uk', n))).toEqual([
			'Додати 1 задачу',
			'Додати 2 задачі',
			'Додати 5 задач',
			'Додати 21 задачу',
		]);
		expect(t('en', 'All (conversations)')).toBe('All');
	});
});
