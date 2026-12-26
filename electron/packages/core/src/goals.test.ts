import { expect, it } from 'vitest';
import {
	goalHolder,
	goalOverdue,
	goalReached,
	goalsText,
	isGoal,
	isGoalDate,
	type AgentTask,
	type Goal,
} from './index';

const goal = (open: string[], done: string[] = [], extra: Partial<Goal> = {}): Goal => ({
	id: 'g',
	project: 'p',
	title: 'Release',
	due: '2026-12-28',
	tasks: [
		...open.map((id) => ({ id, title: id, done: false })),
		...done.map((id) => ({ id, title: id, done: true })),
	],
	createdAt: '2026-12-01T00:00:00.000Z',
	closedAt: null,
	...extra,
});
const task = (id: string, after?: string): Pick<AgentTask, 'id' | 'status' | 'after'> => ({
	id,
	status: after ? 'backlog' : 'done',
	...(after ? { after: { id: after, title: after } } : {}),
});

it('names the task that holds the goal back (spec/coordinator#goals)', () => {
	const tasks = [task('a'), task('b', 'a'), task('c', 'b'), task('d'), task('x', 'd')];
	// Nothing waits for the person: the first of the longest chain.
	expect(goalHolder(goal(['a', 'b', 'c', 'd']), tasks, new Set())).toEqual({
		id: 'a',
		waits: false,
		blocks: 2,
	});
	// A task that waits for the person comes first, even when nothing starts after it.
	expect(goalHolder(goal(['a', 'b', 'd']), tasks, new Set(['d', 'x']))).toMatchObject({
		id: 'd',
		waits: true,
	});
	expect(goalHolder(goal(['d'], ['a']), tasks, new Set(['a']))).toBeNull();
	// A ring of waits ends.
	expect(goalHolder(goal(['a', 'b']), [task('a', 'b'), task('b', 'a')], new Set())).toBeNull();
});
it('is overdue only after its day and until it is reached (spec/coordinator#goals)', () => {
	expect(goalOverdue(goal(['a']), new Date(2026, 11, 28, 23, 59).getTime())).toBe(false);
	expect(goalOverdue(goal(['a']), new Date(2026, 11, 29).getTime())).toBe(true);
	expect(goalOverdue(goal([], ['a']), new Date(2027, 0, 1).getTime())).toBe(false);
	expect(goalReached(goal([]))).toBe(false);
});
it('checks a stored goal and says it to the agent (spec/coordinator#goals)', () => {
	expect(isGoal(goal(['a']))).toBe(true);
	expect(isGoal({ ...goal(['a']), due: 'soon' })).toBe(false);
	expect(isGoalDate('2026-02-30')).toBe(false);
	expect(goalsText([goal(['a'], ['b'])])).toBe(
		'- Goal «Release» (g), due 2026-12-28: 1 of 2 tasks completed. Left: «a».'
	);
});
