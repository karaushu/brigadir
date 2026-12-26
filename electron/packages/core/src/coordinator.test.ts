import { describe, expect, it } from 'vitest';
import type { PermissionRequest } from './agent';
import {
	brigadirChatPrompt,
	factsOrder,
	factsWithRest,
	isBrigadirChatRow,
	type BrigadirChatRow,
} from './brigadir-chat';
import {
	compactedSinceAnswer,
	coordinatorChatId,
	coordinatorHistory,
	coordinatorNow,
	decisionCard,
	isCoordinatorChat,
	settleDecision,
	type DecisionCard,
} from './coordinator';
import type { TaskPR } from './pr-stage';
import type { EventRecord, SessionEvent, UserQuestion } from './session';
import type { AgentTask } from './workspace';

const at = '2026-12-24T10:00:00.000Z';
const key = { projectId: 'p1', id: 't1' };
const question: UserQuestion = {
	id: 'q1',
	header: 'Storage',
	question: 'Where do we keep it?',
	options: [
		{ label: 'Files', description: '' },
		{ label: 'SQLite', description: '' },
	],
	allowsMultiple: false,
	allowsFreeText: true,
};
const plan: PermissionRequest = {
	id: 'r/1',
	tool: {
		id: 'x',
		title: 'Ready to code?',
		category: 'switch_mode',
		content: [{ kind: 'text', text: '# The plan' }],
	},
	options: [
		{ id: 'yes', name: 'Yes', kind: 'allow_once' },
		{ id: 'no', name: 'No', kind: 'reject_once' },
	],
};
const journal = (...events: SessionEvent[]): EventRecord[] =>
	events.map((event, index) => ({ schemaVersion: 1, seq: index + 1, at, event }));
const asked = { kind: 'question.requested', question } as const,
	planned = { kind: 'permission.requested', request: plan } as const;
const row = (seq: number, card: DecisionCard): BrigadirChatRow => ({ seq, at, kind: 'card', card });

describe('decision cards (spec/coordinator#coordinator-decisions)', () => {
	it('makes a card of an open question and of a plan, and of nothing else', () => {
		const q = decisionCard(key, 'Storage', 'q1', journal(asked))!;
		expect(q).toMatchObject({ id: 't1:1', ask: 'question', state: 'waiting', question });
		const p = decisionCard(key, 'Storage', 'r/1', journal(asked, planned))!;
		expect(p).toMatchObject({
			id: 't1:2',
			ask: 'plan',
			plan: '# The plan',
			approve: { optionId: 'yes', returnMode: null },
		});
		expect(isBrigadirChatRow(row(1, q))).toBe(true);
		expect(isBrigadirChatRow(row(1, p))).toBe(true);
		expect(isBrigadirChatRow(row(1, { ...p, state: 'gone' } as never))).toBe(false);
		const edit = { ...plan, tool: { id: 'x', title: 'Write', category: 'edit' as const } };
		expect(
			decisionCard(key, 'S', 'r/1', journal({ kind: 'permission.requested', request: edit }))
		).toBeNull();
		expect(
			decisionCard(
				key,
				'S',
				'q1',
				journal(asked, { kind: 'question.resolved', id: 'q1', answer: null })
			)
		).toBeNull();
	});
	it('settles from the journal of the task, wherever it was answered', () => {
		const q = decisionCard(key, 'S', 'q1', journal(asked))!;
		expect(settleDecision(q, journal(asked))).toBe(q);
		expect(
			settleDecision(
				q,
				journal(asked, {
					kind: 'question.resolved',
					id: 'q1',
					answer: { labels: ['Files'], text: 'in JSON' },
				})
			)
		).toMatchObject({ state: 'answered', reply: 'Files, in JSON' });
		expect(
			settleDecision(q, journal(asked, { kind: 'question.resolved', id: 'q1', answer: null }))
		).toMatchObject({ state: 'answered', reply: null });
		expect(settleDecision(q, null)).toMatchObject({ state: 'withdrawn' });
		const p = decisionCard(key, 'S', 'r/1', journal(planned))!,
			answered = (optionId: string | null) =>
				settleDecision(p, journal(planned, { kind: 'permission.resolved', id: 'r/1', optionId }));
		expect(answered('yes')).toMatchObject({ state: 'answered', approved: true });
		expect(answered('no')).toMatchObject({ state: 'answered', approved: false });
		expect(answered(null)).toMatchObject({ state: 'withdrawn' });
	});
	it('does not take the answer to an earlier request with the same id', () => {
		const records = journal(
				asked,
				{ kind: 'question.resolved', id: 'q1', answer: { labels: ['Files'], text: '' } },
				asked
			),
			card = decisionCard(key, 'S', 'q1', records)!;
		expect(card.id).toBe('t1:3');
		expect(settleDecision(card, records)).toBe(card);
	});
});

describe('the chat and its agent (spec/coordinator#coordinator-agent)', () => {
	it('has an id a chat may have, also for a project id that does not fit', () => {
		const hash = () => 'a'.repeat(64);
		expect(coordinatorChatId('p1', hash)).toBe('coordinator-p1');
		for (const id of ['My Project', 'x'.repeat(80)])
			expect(coordinatorChatId(id, hash)).toMatch(/^[a-z0-9-]{8,64}$/);
		expect(isCoordinatorChat('coordinator-p1')).toBe(true);
		expect(isCoordinatorChat('5d1c')).toBe(false);
		expect(isCoordinatorChat(null)).toBe(false);
	});
	it('tells a new session the end of the conversation and the decisions, within the limit', () => {
		const text = (seq: number, value: string): BrigadirChatRow => ({
			seq,
			at,
			kind: 'event',
			event: {
				kind: 'message.delta',
				role: 'assistant',
				messageId: null,
				content: { kind: 'text', text: value },
			},
		});
		const card = decisionCard(key, 'Storage', 'q1', journal(asked))!;
		const rows: BrigadirChatRow[] = [
			{ seq: 1, at, kind: 'prompt', text: 'How are things?' },
			text(2, 'Two tasks '),
			text(3, 'wait.'),
			row(4, card),
			row(5, { ...card, state: 'answered', reply: 'Files' } as DecisionCard),
		];
		expect(coordinatorHistory(rows)).toBe(
			'Person: How are things?\n\nYou: Two tasks wait.\n\nThe person answered the task «Storage»: Where do we keep it? — Files'
		);
		const long = Array.from({ length: 60 }, (_, index): BrigadirChatRow => ({
			seq: index + 1,
			at,
			kind: 'prompt',
			text: `${index} ${'x'.repeat(1400)}`,
		}));
		const history = coordinatorHistory(long);
		expect(history.length).toBeLessThanOrEqual(8100);
		expect(history).toContain('Person: 59 ');
	});
	it('knows a compaction that no answered message followed', () => {
		let seq = 0;
		const prompt = (): BrigadirChatRow => ({ seq: ++seq, at, kind: 'prompt', text: 'hi' }),
			event = (event: object) => ({ seq: ++seq, at, kind: 'event', event }) as BrigadirChatRow,
			answer = () =>
				event({
					kind: 'message.delta',
					role: 'assistant',
					messageId: null,
					content: { kind: 'text', text: 'ok' },
				}),
			compacted = () => event({ kind: 'context.compacted', before: 1, after: null });
		expect(compactedSinceAnswer([prompt(), answer()])).toBe(false);
		expect(compactedSinceAnswer([prompt(), compacted(), answer()])).toBe(true);
		// The message after it failed before the agent said anything.
		expect(compactedSinceAnswer([prompt(), compacted(), prompt()])).toBe(true);
		expect(compactedSinceAnswer([prompt(), compacted(), prompt(), answer()])).toBe(false);
	});
	it('lists open tasks first and says how many are left out', () => {
		const tasks = [
			...Array.from({ length: 50 }, (_, index) => ({ id: `c${index}`, done: true })),
			...Array.from({ length: 12 }, (_, index) => ({ id: `b${index}`, done: false })),
		];
		const listed = factsOrder(tasks, (task) => task.done).map((task) => task.id);
		expect(listed.slice(0, 12)).toEqual(tasks.slice(50).map((task) => task.id));
		expect(listed).toHaveLength(22);
		expect(factsWithRest(listed, tasks.length)).toContain('(40 more tasks are not listed.');
		expect(factsWithRest(['one'], 1)).toBe('one');
		const long = factsWithRest(Array(40).fill('x'.repeat(600)), 40);
		expect(long.length).toBeLessThan(12_000);
		expect(long).toContain('(21 more tasks are not listed.');
	});
	it('is told that it coordinates and never writes code', () => {
		const prompt = brigadirChatPrompt({
			text: 'hi',
			language: 'en',
			today: '2026-12-24',
			project: 'b2c',
			scoped: true,
			coordinator: { history: 'Person: earlier' },
			projects: [{ name: 'b2c', path: '/p/b2c' }],
			facts: '',
			settings: '',
			setups: '',
		});
		expect(prompt).toContain('You are the coordinator of the project b2c');
		expect(prompt).toContain('never merge');
		expect(prompt).toContain('Earlier in this chat:\nPerson: earlier');
	});
});

it('sorts the tasks by what they need (spec/coordinator#coordinator-now)', () => {
	const now = new Date(2026, 11, 24, 15).getTime(),
		task = (id: string, extra: Partial<AgentTask>): AgentTask => ({
			id,
			projectId: 'p1',
			title: id,
			status: 'done',
			...extra,
		});
	const tasks = [
		task('asks', { status: 'needs-you' }),
		task('ready', {}),
		task('works', { status: 'working' }),
		task('later', { status: 'backlog' }),
		task('today', { status: 'completed', completedAt: new Date(2026, 11, 24, 1).toISOString() }),
		task('before', { status: 'completed', completedAt: new Date(2026, 11, 23, 23).toISOString() }),
	];
	const parts = coordinatorNow(
		tasks,
		(item) => (item.id === 'ready' ? ({ stage: 'ready' } as TaskPR) : null),
		(item) => item.id === 'ready',
		now
	);
	const ids = Object.fromEntries(
		Object.entries(parts).map(([part, items]) => [part, items.map((item) => item.id).sort()])
	);
	expect(ids).toEqual({
		needsYou: ['asks', 'ready'],
		inProgress: ['works'],
		next: ['later'],
		completedToday: ['today'],
	});
});
