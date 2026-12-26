import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import type { AgentTask } from '@brigadir/core';
import { Goals } from './goals';

const roots: string[] = [];
afterEach(async () => {
	for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});
const task = (id: string, extra: Partial<AgentTask> = {}): AgentTask => ({
	id,
	projectId: 'p1',
	title: `Task ${id}`,
	status: 'done',
	...extra,
});
async function setup(tasks: AgentTask[]) {
	const dataDir = await mkdtemp(join(tmpdir(), 'brigadir-goals-'));
	roots.push(dataDir);
	const changed = vi.fn(),
		deps = { dataDir, tasks: async () => tasks, changed };
	return { goals: new Goals(deps), again: () => new Goals(deps), changed, tasks };
}
const add = (...ids: string[]) => ids.map((id) => ({ id, title: '' }));

it('keeps goals on disk with the progress of their tasks (spec/coordinator#goals)', async () => {
	const { goals, again, changed, tasks } = await setup([task('a'), task('b'), task('c')]);
	const { goal, before } = await goals.change({
		project: 'p1',
		title: ' Release ',
		due: '2026-12-28',
		add: add('a', 'b', 'gone'),
	});
	expect(before).toBeNull();
	expect(goal).toMatchObject({
		title: 'Release',
		tasks: [
			{ id: 'a', title: 'Task a', done: false },
			{ id: 'b', title: 'Task b', done: false },
		],
	});
	expect(changed).toHaveBeenCalledWith('p1');
	expect(await goals.list('p2')).toEqual([]);
	// A completed task counts after it is deleted; an open one that is gone does not.
	tasks[0]!.status = 'completed';
	await goals.list('*');
	tasks.splice(0, 2);
	expect((await again().list('p1'))[0]!.tasks).toEqual([{ id: 'a', title: 'Task a', done: true }]);
});
it('changes, closes and takes back (spec/coordinator#goals)', async () => {
	const { goals } = await setup([task('a'), task('b')]);
	const { goal } = await goals.change({
		project: 'p1',
		title: 'G',
		due: '2026-12-28',
		add: add('a'),
	});
	const next = await goals.change({
		id: goal.id,
		project: 'p1',
		due: null,
		add: add('b'),
		remove: ['a'],
	});
	expect(next.goal).toMatchObject({ title: 'G', due: null, tasks: [{ id: 'b' }] });
	await goals.restore(goal.id, next.before);
	expect(await goals.list('p1')).toEqual([goal]);
	await goals.toggle({ projectId: 'p1', id: 'b' }, 'Task b', goal.id);
	await goals.toggle({ projectId: 'p1', id: 'a' }, 'Task a', goal.id);
	expect((await goals.list('p1'))[0]!.tasks.map((item) => item.id)).toEqual(['b']);
	await goals.close(goal.id, true);
	expect(await goals.list('p1')).toEqual([]);
	await goals.close(goal.id, false);
	expect(await goals.list('p1')).toHaveLength(1);
	await goals.restore(goal.id, null);
	expect(await goals.list('p1')).toEqual([]);
});
it('refuses what is not a goal of the project (spec/coordinator#goals)', async () => {
	const { goals } = await setup([task('a')]);
	const make = (title: string) => goals.change({ project: 'p1', title, add: add('a') });
	await expect(goals.change({ project: 'p1', title: 'x', due: '2026-02-30' })).rejects.toThrow(
		'due'
	);
	const { goal } = await make('1');
	await expect(goals.change({ id: goal.id, project: 'p2', title: 'x' })).rejects.toThrow('gone');
	for (const title of ['2', '3', '4', '5']) await make(title);
	await expect(make('6')).rejects.toThrow('5 goals at most');
});
