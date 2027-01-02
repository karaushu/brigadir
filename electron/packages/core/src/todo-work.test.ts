import { expect, it } from 'vitest';
import type { TaskPR } from './pr-stage';
import type { TodoItem, TodoList } from './todo';
import {
	completedPR,
	listTakeable,
	takeableTodos,
	taskPRClosed,
	todoProgress,
	todoReady,
	todoTakeable,
	todoWork,
} from './todo-work';
import type { AgentTask } from './workspace';

const todo = (id: string, extra: Partial<TodoItem> = {}): TodoItem => ({
	id: `item-${id}`,
	title: id,
	description: '',
	done: false,
	doneAt: null,
	open: false,
	createdAt: '2026-01-01T00:00:00.000Z',
	source: null,
	...extra,
});
const link = (id: string, extra = {}) => ({ task: { projectId: 'p', id, title: id, ...extra } });
const task = (id: string, status: AgentTask['status'], extra = {}) =>
	({ projectId: 'p', id, title: id, status, ...extra }) as AgentTask;
const ref = (number: number, state: 'OPEN' | 'CLOSED' | 'MERGED') => ({
	number,
	url: `https://github.com/o/r/pull/${number}`,
	title: '',
	state,
	head: 'h',
	base: 'main',
});
const facts = {
	tasks: [
		task('run', 'working'),
		task('turn', 'backlog'),
		task('ask', 'needs-you'),
		task('pr', 'done'),
		task('closed', 'done'),
		task('done', 'completed'),
	],
	prOf: (one: AgentTask) =>
		one.id === 'pr'
			? ({ number: 7, stage: 'ready' } as TaskPR)
			: one.id === 'done'
				? ({ number: 8, stage: 'merged' } as TaskPR)
				: null,
	waits: (one: AgentTask) => one.id === 'pr',
	closed: (one: AgentTask) => one.id === 'closed',
};
const list: Pick<TodoList, 'items' | 'takenAt'> = {
	items: [
		todo('a', link('run', { ready: true })),
		todo('b', link('turn')),
		todo('c', link('ask')),
		todo('d', link('pr')),
		todo('e', link('pr')),
		todo('f', { ...link('done'), done: true, doneBy: 'agent' }),
		todo('g', link('gone')),
		todo('h', link('closed')),
		todo('i'),
		todo('j', {
			...link('deleted', {
				settled: true,
				pr: { number: 9, url: ref(9, 'MERGED').url, merged: true },
			}),
			done: true,
		}),
	],
};
it('tells where each to-do of a list stands (spec/todo-and-slack-inbox#todo-progress)', () => {
	const progress = todoProgress(list, facts);
	expect([...progress.works.values()].map((work) => work.stand)).toEqual([
		'working',
		'working',
		'you',
		'you',
		'you',
		'done',
		'own',
		'own',
		'own',
		'done',
	]);
	expect(progress).toMatchObject({
		counts: { done: 2, you: 3, working: 2, own: 3 },
		total: 10,
		// Two to-dos of one task have one pull request.
		prs: 3,
		merged: 2,
	});
	expect(progress.works.get('item-a')!.ready).toBe(true);
	expect(progress.works.get('item-h')!.closed).toBe(true);
});
it('offers to take what no open task covers (spec/todo-and-slack-inbox#todo-take)', () => {
	expect(takeableTodos(list, facts).map((item) => item.title)).toEqual(['g', 'h', 'i']);
	expect(listTakeable({ items: [todo('a')] }, facts)).toBe(true);
	expect(listTakeable({ items: [todo('a', link('run'))] }, facts)).toBe(false);
	const taken = { takenAt: '2026-01-02T00:00:00.000Z' },
		added = todo('n', { createdAt: '2026-01-03T00:00:00.000Z' }),
		left = todo('a');
	expect(todoTakeable(added, taken, todoWork(added, facts))).toBe(true);
	// Left for the person on purpose.
	expect(todoTakeable(left, taken, todoWork(left, facts))).toBe(false);
	expect(listTakeable({ ...taken, items: [left] }, facts)).toBe(false);
	expect(listTakeable({ ...taken, items: [left, added] }, facts)).toBe(true);
});
it('knows a pull request closed without a merge, by the list first', () => {
	const closed = task('t', 'done', { pullRequests: { root: ref(1, 'OPEN') } });
	expect(taskPRClosed(closed, [])).toBe(false);
	expect(taskPRClosed(closed, [{ pr: { url: ref(1, 'OPEN').url, state: 'CLOSED' } }])).toBe(true);
	expect(taskPRClosed(task('t', 'done'), [])).toBe(false);
	expect(taskPRClosed(task('t', 'working', { pullRequests: { root: ref(1, 'CLOSED') } }), [])).toBe(
		false
	);
});
it('leaves the merged pull request on the to-do, else the last open one', () => {
	const refs = { a: ref(1, 'OPEN'), b: ref(2, 'OPEN') };
	expect(completedPR({ pullRequests: refs, mergedPR: refs.a.url })).toEqual({
		number: 1,
		url: refs.a.url,
		merged: true,
	});
	expect(completedPR({ pullRequests: refs })).toEqual({ number: 2, url: refs.b.url });
	expect(completedPR({ pullRequests: { a: ref(3, 'CLOSED') } })).toBeNull();
	expect(completedPR({})).toBeNull();
});
it('counts a to-do ready by its tick or by the pull request of the whole task', () => {
	const item = todo('a', link('x'));
	expect(todoReady(item, task('x', 'working'), null)).toBe(false);
	expect(todoReady(todo('a', link('x', { ready: true })), task('x', 'working'), null)).toBe(true);
	expect(todoReady(item, task('x', 'done'), { stage: 'checks' })).toBe(true);
	expect(todoReady(item, task('x', 'done'), { stage: 'draft' })).toBe(false);
	expect(todoReady(item, task('x', 'done'), null)).toBe(false);
});
