import { expect, it } from 'vitest';
import {
	chosenTasks,
	coordinatorWorkText,
	fileOverlaps,
	isOrderCard,
	isTasksCard,
	proposedAfter,
	waitsInCircle,
	type ProposedTask,
} from './coordinator-work';

const item = (title: string, extra: Partial<ProposedTask> = {}): ProposedTask => ({
	title,
	prompt: title,
	start: 'now',
	chosen: true,
	...extra,
});
it('takes the checked rows, and the first choice for an answer without them (spec/coordinator#propose-tasks)', () => {
	const items = [item('A'), item('B', { chosen: false }), item('C')];
	expect(chosenTasks({ items }, undefined)).toEqual([0, 2]);
	expect(chosenTasks({ items }, '1,7,x')).toEqual([1]);
	expect(chosenTasks({ items }, '')).toEqual([]);
});
it('passes the wait of a row that is not created on to the next one', () => {
	const items = [item('A'), item('B', { after: 0 }), item('C', { after: 1 })];
	expect(proposedAfter(items, 2, [0, 1, 2])).toBe(1);
	expect(proposedAfter(items, 2, [0, 2])).toBe(0);
	expect(proposedAfter(items, 2, [2])).toBeNull();
	const open = { id: 't', title: 'T' };
	expect(proposedAfter([item('A', { after: open }), item('B', { after: 0 })], 1, [1])).toEqual(
		open
	);
});
it('sees a circle of waiting tasks', () => {
	const tasks = [{ id: 'a', after: { id: 'b', title: '' } }, { id: 'b' }, { id: 'c' }];
	expect(waitsInCircle(tasks, 'b', 'a')).toBe(true);
	expect(waitsInCircle(tasks, 'c', 'a')).toBe(false);
	expect(waitsInCircle(tasks, 'a', 'a')).toBe(true);
});
it('finds the files two tasks change in their own copies, not in one folder (spec/coordinator#shared-files)', () => {
	const task = (id: string, files: string[], folder: string) => ({
		id,
		title: id.toUpperCase(),
		files,
		folders: { root: folder, 'packages/x': `${folder}/x` },
	});
	const a = task('a', ['root\0cart.ts', 'packages/x\0one.ts', 'root\0a.ts'], '/w/a'),
		b = task('b', ['packages/x\0one.ts', 'root\0cart.ts'], '/w/b'),
		c = task('c', ['root\0a.ts'], '/w/a');
	expect(fileOverlaps([a, b, c])).toEqual([
		{
			tasks: [
				{ id: 'a', title: 'A' },
				{ id: 'b', title: 'B' },
			],
			files: ['cart.ts', 'packages/x/one.ts'],
		},
	]);
	expect(
		coordinatorWorkText(fileOverlaps([a, b]), [
			{ title: 'N', status: 'backlog', after: { id: 'a', title: 'A' } },
			{ title: 'M', status: 'working', after: { id: 'a', title: 'A' } },
		])
	).toBe(
		'- «N» starts by itself after «A» is completed.\n- «A» and «B» change the same files: cart.ts, packages/x/one.ts.'
	);
});
it('refuses broken cards of a chat journal', () => {
	const tasks = { project: 'b2c', title: 'Split', state: 'proposed', items: [item('A')] };
	expect(isTasksCard(tasks)).toBe(true);
	expect(isTasksCard({ ...tasks, items: [item('A', { after: 0 })] })).toBe(false);
	expect(isTasksCard({ ...tasks, items: [] })).toBe(false);
	const order = {
		task: { projectId: 'p1', id: 't1' },
		at: '2026-01-01T00:00:00.000Z',
		title: 'A',
		reason: '',
		after: { id: 't2', title: 'B' },
		before: null,
		state: 'done',
	};
	expect(isOrderCard(order)).toBe(true);
	expect(isOrderCard({ ...order, after: {} })).toBe(false);
});
