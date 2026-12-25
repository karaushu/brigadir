import { describe, expect, it } from 'vitest';
import type { PullRequestSummary } from './pull-requests';
import { todoToday, todoChip, isTodoList, type TodoItem, type TodoList } from './todo';
import {
	isTodoEvent,
	todoEventOutcome,
	todoEventText,
	type TodoEvent,
	type TodoOutcome,
} from './todo-event';
import { isTodoOfferCall, offeredTodo, todoToolOffer } from './todo-offer';
import type { AgentTask } from './workspace';

const url = 'https://github.com/a/b/pull/7';
const task = (value: object = {}) =>
	({
		id: 't1',
		projectId: 'p1',
		title: 'Fix it',
		status: 'working',
		pullRequests: { root: { url, number: 7 } },
		...value,
	}) as unknown as AgentTask;
const pr = (state: string, checks = 'pass', at = url) =>
	({ url: at, number: 7, state, checks }) as unknown as PullRequestSummary;
const on = (event: TodoEvent['event'], target?: TodoEvent['target']): TodoEvent => ({
	event,
	project: 'p1',
	target: target ?? { kind: 'task', id: 't1', title: 'Fix it' },
});
const thePR = { kind: 'pr' as const, url, number: 7, title: 'Fix' };

describe('spec/todo-and-slack-inbox#todo-event', () => {
	it('ends the wait by what happened, or by what makes it impossible', () => {
		const cases: [TodoEvent, AgentTask[], PullRequestSummary[] | null, TodoOutcome | null][] = [
			[on('task-completed'), [task()], null, null],
			[on('task-completed'), [task({ status: 'completed' })], null, 'task-completed'],
			[on('task-completed'), [], null, 'task-gone'],
			[on('task-completed'), [task({ projectId: 'p2' })], null, 'task-gone'],
			[on('pr-merged'), [task()], null, null],
			[on('pr-merged'), [task()], [pr('OPEN')], null],
			[on('pr-merged'), [task()], [pr('MERGED')], 'pr-merged'],
			[on('pr-merged'), [task()], [pr('CLOSED')], 'pr-closed'],
			// The task has no pull request yet: it is waited for, until the task ends without one.
			[on('pr-merged'), [task({ pullRequests: undefined })], [pr('MERGED')], null],
			[on('pr-merged'), [task({ pullRequests: {}, status: 'completed' })], [], 'task-completed'],
			// One not on the list read is not judged.
			[on('pr-merged'), [task()], [], null],
			[on('pr-merged', thePR), [], [pr('MERGED')], 'pr-merged'],
			[on('ci-failed'), [task()], [pr('OPEN', 'pending')], null],
			[on('ci-failed'), [task()], [pr('OPEN', 'fail')], 'ci-failed'],
			[on('ci-failed'), [task()], [pr('MERGED', 'fail')], 'pr-merged'],
		];
		for (const [event, tasks, prs, outcome] of cases)
			expect(todoEventOutcome(event, tasks, prs), JSON.stringify([event, prs])).toBe(outcome);
	});
	it('several pull requests of a task are merged when none is open and one is merged', () => {
		const other = 'https://github.com/a/c/pull/9',
			two = task({ pullRequests: { root: { url }, lib: { url: other } } });
		expect(
			todoEventOutcome(on('pr-merged'), [two], [pr('MERGED'), pr('OPEN', 'pass', other)])
		).toBe(null);
		expect(
			todoEventOutcome(on('pr-merged'), [two], [pr('MERGED'), pr('CLOSED', 'pass', other)])
		).toBe('pr-merged');
	});
	it('refuses an event about nothing it can be about', () => {
		expect(isTodoEvent(on('pr-merged', thePR))).toBe(true);
		expect(isTodoEvent(on('task-completed', thePR))).toBe(false);
		expect(isTodoEvent({ ...on('pr-merged', { ...thePR, url: 'javascript:1' }) })).toBe(false);
		expect(isTodoEvent({ ...on('pr-merged'), outcome: 'soon' })).toBe(false);
	});
	it('names a pull request by its number', () => {
		expect(todoEventText('en', on('pr-merged', thePR))).toBe('When #7 is merged');
		expect(todoEventText('en', { ...on('pr-merged'), outcome: 'pr-merged' })).toBe('the PR merged');
	});
});

const now = new Date(2026, 11, 24, 12).getTime();
const at = (days: number, hour: number) => new Date(2026, 11, 24 + days, hour).toISOString();
const item = (id: string, value: Partial<TodoItem> = {}): TodoItem => ({
	id: `item-${id.padEnd(4, '0')}`,
	title: id,
	description: '',
	done: false,
	doneAt: null,
	open: false,
	createdAt: at(-9, 1),
	source: null,
	...value,
});
const remind = (when: string, firedAt: string | null = null) => ({
	remind: { at: when, timeZone: 'Europe/Kyiv', repeat: null, firedAt },
});
const list = (id: string, items: TodoItem[]): TodoList => ({
	id: `todo-${id}`,
	name: id,
	project: null,
	createdAt: at(-9, 1),
	updatedAt: at(-9, 1),
	items,
});
describe('spec/todo-and-slack-inbox#todo-today', () => {
	it('puts the open to-dos of all lists by when they come', () => {
		const lists = [
			list('aaaa', [
				item('late', remind(at(0, 20))),
				item('week', remind(at(7, 23))),
				item('later', remind(at(8, 0))),
				item('plain'),
				item('done', { ...remind(at(0, 9), at(0, 9)), done: true, doneAt: at(0, 9) }),
			]),
			list('bbbb', [
				item('soon', remind(at(0, 13))),
				item('due', remind(at(-3, 9), at(-3, 9))),
				item('waits', { on: on('pr-merged') }),
			]),
		];
		const today = todoToday(lists, now),
			names = (part: keyof typeof today) => today[part].map((entry) => entry.item.title);
		expect(lists.every(isTodoList)).toBe(true);
		expect(names('due')).toEqual(['due']);
		expect(names('today')).toEqual(['soon', 'late']);
		expect(names('soon')).toEqual(['week']);
		expect(names('waiting')).toEqual(['waits']);
	});
	it('the chip says what is waited for, then why it is due', () => {
		expect(todoChip('en', item('a', { on: on('ci-failed', thePR) }), now)).toMatchObject({
			text: 'When CI fails · #7',
			due: false,
		});
		expect(
			todoChip(
				'en',
				item('a', {
					on: { ...on('ci-failed', thePR), outcome: 'ci-failed' },
					...remind(at(0, 9), at(0, 9)),
				}),
				now
			)
		).toMatchObject({ text: 'Due · CI failed · #7', due: true });
		expect(todoChip('en', item('a'), now)).toBeNull();
	});
});

describe('spec/todo-and-slack-inbox#todo-offer', () => {
	const call = (args: object, status = 'completed') =>
		({
			id: 'call-1',
			status,
			name: 'mcp__brigadir__todo_suggest',
			input: JSON.stringify(args),
		}) as never;
	const projects = [{ id: 'p2', name: 'Shop' }];
	it('is read from the finished call, in the project named or the chat’s own', () => {
		const offer = todoToolOffer(call({ title: ' Call Olena ' }), 'task/p1/t1', projects, 'p1');
		expect(offer).toEqual({
			key: 'task/p1/t1/call-1',
			title: 'Call Olena',
			description: '',
			project: 'p1',
		});
		expect(todoToolOffer(call({ title: 'x', project: 'shop' }), 's', projects, 'p1')?.project).toBe(
			'p2'
		);
		expect(
			todoToolOffer(call({ title: 'x', project: 'none' }), 's', projects, 'p1')?.project
		).toBeNull();
		expect(isTodoOfferCall(call({ title: 'x' }, 'failed'))).toBe(false);
		expect(todoToolOffer(call({ title: '' }), 's', projects, null)).toBeNull();
	});
	it('finds the to-do made from it', () => {
		const lists = [list('aaaa', [item('a'), item('b', { offer: 'k' })])];
		expect(offeredTodo(lists, 'k')?.item.title).toBe('b');
		expect(offeredTodo(lists, 'z')).toBeNull();
	});
});
