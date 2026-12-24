import { expect, it, vi } from 'vitest';
import type { AgentTask } from '@brigadir/core';
import { TaskOrder } from './task-order';

const task = (id: string, extra: Partial<AgentTask> = {}): AgentTask => ({
	id,
	projectId: 'p1',
	title: id.toUpperCase(),
	status: 'backlog',
	...extra,
});
function setup(list: AgentTask[]) {
	const tasks = new Map(list.map((item) => [item.id, item])),
		start = vi.fn(async () => {});
	const order = new TaskOrder({
		tasks: async () => [...tasks.values()],
		save: async ({ id }, after) => tasks.set(id, { ...tasks.get(id)!, after }),
		start,
	});
	const change = (id: string, extra: Partial<AgentTask>) =>
		tasks.set(id, { ...tasks.get(id)!, ...extra });
	return { order, start, change, after: (id: string) => tasks.get(id)!.after ?? null };
}
const key = (id: string, projectId = 'p1') => ({ projectId, id });

it('starts a waiting task once the first one is completed, and only once (spec/coordinator#task-order)', async () => {
	const { order, start, change, after } = setup([task('a', { status: 'working' }), task('b')]);
	expect(await order.set(key('b'), key('a'))).toMatchObject({
		before: null,
		after: { id: 'a', title: 'A' },
	});
	await order.check();
	expect(start).not.toHaveBeenCalled();
	change('a', { status: 'completed' });
	await order.check();
	await order.check();
	expect(start.mock.calls).toEqual([[key('b')]]);
	expect(after('b')).toBeNull();
});
it('only ends the wait when the first task is gone, or when the person started the waiting one', async () => {
	const wait = { after: { id: 'gone', title: 'G' } };
	const { order, start, after } = setup([
		task('b', wait),
		task('c', { status: 'working', after: { id: 'd', title: 'D' } }),
		task('d', { status: 'completed' }),
	]);
	await order.check();
	expect([after('b'), after('c')]).toEqual([null, null]);
	expect(start).not.toHaveBeenCalled();
});
it('refuses circles, other projects, completed and started tasks', async () => {
	const { order } = setup([
		task('a'),
		task('b', { after: { id: 'a', title: 'A' } }),
		task('w', { status: 'working' }),
		task('done', { status: 'completed' }),
		task('x', { projectId: 'p2' }),
	]);
	await expect(order.set(key('a'), key('b'))).rejects.toThrow('wait for each other');
	await expect(order.set(key('a'), key('x', 'p2'))).rejects.toThrow('own project');
	await expect(order.set(key('a'), key('done'))).rejects.toThrow('already completed');
	await expect(order.set(key('w'), key('a'))).rejects.toThrow('backlog');
});
it('undoes an order only while it is still the one that was set', async () => {
	const { order, after } = setup([
		task('a', { status: 'working' }),
		task('b'),
		task('c', { status: 'working' }),
	]);
	const { after: set } = await order.set(key('b'), key('a'));
	await order.set(key('b'), key('c'));
	await expect(order.set(key('b'), null, set)).rejects.toThrow('changed since');
	await order.set(key('b'), null, { id: 'c', title: 'C' });
	expect(after('b')).toBeNull();
});
