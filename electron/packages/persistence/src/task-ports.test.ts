import { expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SessionStore } from './session';
import { applyTaskPorts, readTaskPorts, taskPortsFor } from './task-ports';

const key = (id: string) => ({ projectId: 'project', id });
const free = async () => true;
async function inRoot(work: (root: string) => Promise<void>) {
	const root = await mkdtemp(join(tmpdir(), 'brigadir-task-ports-'));
	try {
		await work(root);
	} finally {
		await rm(root, { recursive: true, force: true });
	}
}
it('gives hosts that start together different ranges and keeps them (spec/search-menus-and-commands#task-ports)', () =>
	inRoot(async (root) => {
		const slow = async () => {
			await new Promise((resolve) => setTimeout(resolve, 10));
			return true;
		};
		const firsts = await Promise.all(
			['a', 'b', 'c'].map((id) => taskPortsFor(root, key(id), { free: slow }))
		);
		expect([...firsts].sort()).toEqual([5210, 5220, 5230]);
		// Its own server listens there now: the range stays.
		expect(await taskPortsFor(root, key('b'), { free: async () => false })).toBe(firsts[1]);
	}));
it('skips a range with a busy port, frees the range of a gone task and never holds a port the browser refuses (spec/search-menus-and-commands#task-ports)', () =>
	inRoot(async (root) => {
		expect(await taskPortsFor(root, key('a'), { free: async (port) => port !== 5213 })).toBe(5220);
		expect(await taskPortsFor(root, key('b'), { free })).toBe(5210);
		expect(
			await taskPortsFor(root, key('c'), { free, gone: async (other) => other.id === 'a' })
		).toBe(5220);
		expect(Object.keys(await readTaskPorts(root)).sort()).toEqual(['project/b', 'project/c']);
		expect(await taskPortsFor(root, key('d'), { free: async (port) => port >= 6000 })).toBe(6010);
	}));
it('sets BRIGADIR_PORT for a worktree only and drops an inherited one (spec/search-menus-and-commands#task-ports)', () =>
	inRoot(async (root) => {
		let taskPorts: false | undefined;
		const store = {
			root,
			project: async () => ({ id: 'project', name: 'P', path: '/p', taskPorts }),
		} as unknown as SessionStore;
		const worktree = async (task: { id: string }) => (task.id === 'inplace' ? null : '/w');
		const foreman: NodeJS.ProcessEnv = {};
		await applyTaskPorts(store, key('foreman'), foreman, { enabled: true, free, worktree });
		expect(foreman.BRIGADIR_PORT).toBe('5210');
		const worker = { ...foreman };
		await applyTaskPorts(store, key('worker'), worker, { enabled: true, free, worktree });
		expect(worker.BRIGADIR_PORT).toBe('5220');
		const inplace = { ...foreman };
		await applyTaskPorts(store, key('inplace'), inplace, { enabled: true, free, worktree });
		expect(inplace.BRIGADIR_PORT).toBeUndefined();
		taskPorts = false;
		await applyTaskPorts(store, key('worker'), worker, { enabled: true, free, worktree });
		expect(worker.BRIGADIR_PORT).toBeUndefined();
	}));
