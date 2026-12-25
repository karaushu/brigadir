import { expect, it } from 'vitest';
import type { ProposedTask } from '@brigadir/core';
import { createProposed } from './proposed-tasks';

const items: ProposedTask[] = [
	{ title: 'A', prompt: 'a', start: 'now', chosen: true },
	{ title: 'B', prompt: 'b', start: 'backlog', after: 0, chosen: true },
	{ title: 'C', prompt: 'c', start: 'backlog', after: 1, chosen: true },
];

it('creates only the chosen tasks and passes on what an unchosen one waited for', async () => {
	const asked: unknown[] = [];
	const made = await createProposed(items, [0, 2], 'shop', async ({ title, start, after }) => {
		asked.push([title, start, after?.id ?? null]);
		return { projectId: 'shop', id: title.toLowerCase() };
	});
	expect(asked).toEqual([
		['A', true, null],
		['C', false, 'a'],
	]);
	expect(made.map((item) => [item.chosen, item.task?.id])).toEqual([
		[true, 'a'],
		[false, undefined],
		[true, 'c'],
	]);
});

it('leaves a task in the backlog when the one before it could not be created', async () => {
	const made = await createProposed(items, [0, 1], 'shop', async ({ title, start, after }) => {
		if (title === 'A') throw new Error('no');
		expect([start, after]).toEqual([false, null]);
		return { projectId: 'shop', id: 'b' };
	});
	expect(made.map((item) => [!!item.failed, item.task?.id])).toEqual([
		[true, undefined],
		[false, 'b'],
		[false, undefined],
	]);
});
