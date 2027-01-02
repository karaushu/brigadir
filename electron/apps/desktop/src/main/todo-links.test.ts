import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import type { AgentTask, PullRequestSummary, TodoEvent } from '@brigadir/core';
import { TodoLinks } from './todo-links';
import { TodoStore } from './todo-store';

const roots: string[] = [];
afterEach(async () => {
	await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});
const task = (value: object = {}) =>
	({ id: 't1', projectId: 'p1', title: 'Fix it', status: 'working', ...value }) as AgentTask;
async function setup() {
	const root = await mkdtemp(join(tmpdir(), 'brigadir-todo-links-'));
	roots.push(root);
	const store = new TodoStore(root),
		list = await store.createList('p1', 'Release'),
		state = { on: true, tasks: [task()] };
	const links = new TodoLinks({
		store: async () => store,
		enabled: () => state.on,
		tasks: async () => state.tasks,
	});
	const item = async (id: string) =>
		(await store.read(list.id)).items.find((one) => one.id === id)!;
	return { store, list, state, links, item };
}

it('a completed task checks its to-do once; unchecked by the person it stays open (spec/todo-and-slack-inbox#todo-task)', async () => {
	const { store, list, state, links, item } = await setup(),
		id = await store.createItem(list.id, 'Fix it', '');
	await store.linkTask(list.id, id, { projectId: 'p1', id: 't1', title: 'Fix it' });
	await links.check();
	expect((await item(id)).done).toBe(false);
	const pr = { number: 7, url: 'https://github.com/a/b/pull/7' };
	state.tasks = [
		task({
			status: 'completed',
			mergedPR: pr.url,
			pullRequests: { root: { ...pr, state: 'OPEN' } },
		}),
	];
	state.on = false;
	await links.check();
	expect((await item(id)).done).toBe(false);
	state.on = true;
	await links.check();
	expect(await item(id)).toMatchObject({
		done: true,
		doneBy: 'agent',
		task: { settled: true, pr: { ...pr, merged: true } },
	});
	await store.updateItem(list.id, id, { done: false });
	await links.check();
	expect(await item(id)).toMatchObject({ done: false });
	expect(await item(id)).not.toHaveProperty('doneBy');
});

it('a merged pull request makes the to-do due at the next pass, and only once (spec/todo-and-slack-inbox#todo-event)', async () => {
	const { store, list, links, item } = await setup(),
		url = 'https://github.com/a/b/pull/7',
		on: TodoEvent = {
			event: 'pr-merged',
			project: 'p1',
			target: { kind: 'pr', url, number: 7, title: 'Fix' },
			sound: null,
		},
		read = (state: string) => [{ url, number: 7, state, checks: 'pass' }] as PullRequestSummary[];
	const id = await store.createItem(list.id, 'Tell Olena', '', null, { on });
	await links.check({ project: 'p1', prs: read('OPEN') });
	await links.check({ project: 'p2', prs: read('MERGED') });
	expect((await item(id)).remind).toBeUndefined();
	await links.check({ project: 'p1', prs: read('MERGED') });
	expect(await item(id)).toMatchObject({
		on: { outcome: 'pr-merged' },
		remind: { firedAt: null, sound: null },
	});
	expect((await store.fireReminders(new Date())).map((fired) => fired.item.id)).toEqual([id]);
	await links.check({ project: 'p1', prs: read('MERGED') });
	expect((await item(id)).remind!.firedAt).not.toBeNull();
	// A new time takes the wait's place; an ended one stays to say why.
	await store.updateItem(list.id, id, { done: true });
	expect(await item(id)).not.toHaveProperty('on');
});

it('an offer is added once, however many times it is pressed (spec/todo-and-slack-inbox#todo-offer)', async () => {
	const { store } = await setup(),
		add = () =>
			store.addItem({
				project: 'p1',
				list: null,
				title: 'Call Olena',
				description: '',
				source: null,
				offer: 'task/p1/t1/call-1',
			});
	const [one, two] = await Promise.all([add(), add()]);
	expect(two).toEqual(one);
	expect((await store.lists()).flatMap((list) => list.items)).toHaveLength(1);
});
