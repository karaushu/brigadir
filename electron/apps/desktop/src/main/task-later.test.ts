import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AgentTask, RepoPullRequests } from '@brigadir/core';
import { TaskLaterStore } from './task-later';

let dir: string;
beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), 'brigadir-task-later-'));
});
afterEach(async () => {
	vi.useRealTimers();
	await rm(dir, { recursive: true, force: true });
});
const key = { projectId: 'shop', id: 'cart' };
const url = 'https://github.com/acme/shop/pull/7';
const task = (extra: Partial<AgentTask> = {}) =>
	({ ...key, title: 'Cart', status: 'done', ...extra }) as AgentTask;
const marked = async (store: TaskLaterStore, extra: Partial<AgentTask> = {}) =>
	(await store.decorate({ tasks: [task(extra)] })).tasks[0]!.later;
const saved = async () => JSON.parse(await readFile(join(dir, 'task-later.json'), 'utf8')).items;

it('spec/tasks#task-later: keeps the mark over a restart and drops it for good on a question', async () => {
	const later = { until: new Date(Date.now() + 60_000).toISOString(), from: 'working' as const };
	await new TaskLaterStore(dir).set(key, later);
	const store = new TaskLaterStore(dir);
	expect(await marked(store)).toEqual(later);
	expect(await marked(store, { status: 'needs-you' })).toBeUndefined();
	await store.waitForWrites();
	expect(await saved()).toEqual({});
	expect(await marked(store, { status: 'working' })).toBeUndefined();
});
it('announces a return by time once, also after a restart past it', async () => {
	let now = Date.now();
	const changed = vi.fn(),
		store = new TaskLaterStore(dir, changed, () => now);
	await store.set(key, { until: new Date(now + 5000).toISOString(), from: 'done' });
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
	expect(await marked(store)).toBeDefined();
	now += 5000;
	vi.advanceTimersByTime(5000);
	vi.useRealTimers();
	await vi.waitFor(() => expect(changed).toHaveBeenCalledExactlyOnceWith('shop'));
	expect(await saved()).toEqual({});
});
it('comes back once its pull requests are merged, and by hand', async () => {
	const changed = vi.fn(),
		store = new TaskLaterStore(dir, changed),
		item = task({
			pullRequests: {
				root: { number: 7, url, state: 'OPEN', title: 'Cart', head: 'cart', base: 'main' },
			},
		}),
		pr = (state: string) => [{ prs: [{ url, state }] }] as RepoPullRequests[];
	await store.set(key, { until: null, from: 'done' });
	await store.merged('shop', [item], pr('OPEN'));
	expect(await marked(store)).toBeDefined();
	await store.merged('shop', [item], pr('MERGED'));
	expect(await marked(store)).toBeUndefined();
	expect(changed).toHaveBeenCalledOnce();
	await store.set(key, { until: null, from: 'done' });
	await store.wake(key);
	expect(await marked(store)).toBeUndefined();
});
