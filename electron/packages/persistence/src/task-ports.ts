import { readFile } from 'node:fs/promises';

import { isRecord, taskPortCount, type TaskKey } from '@brigadir/core';
import { withFileLock } from './file-lock';
import { portFree, taskWorktree } from './metro-ports';
import { atomicJson, safePath, type SessionStore } from './session';
/**
 * spec/search-menus-and-commands#task-ports: the ten ports of each task with its own worktree, kept as the first one in
 * `task-ports.json` of the data root. The hosts allocate, one at a time under a lock file.
 */
const portsFile = 'task-ports.json',
	lockFile = 'task-ports.lock',
	firstPort = 5210,
	lastPort = 7990;
/** Ports a range never holds: Chromium refuses to open them, or a common local service (Postgres, VNC, Redis, AirPlay, Brigadir) takes them. */
const avoided = [
	5432, 5672, 5900, 6000, 6379, 6566, 6665, 6666, 6667, 6668, 6669, 6697, 7000, 7420, 7421,
];
const inRange = (port: number, first: number) => port >= first && port < first + taskPortCount;
const firstOk = (value: unknown): value is number =>
	Number.isSafeInteger(value) &&
	Number(value) >= firstPort &&
	Number(value) <= lastPort &&
	Number(value) % taskPortCount === 0;
const taskName = (key: TaskKey) => `${key.projectId}/${key.id}`;
/** The first port of every task that has a range, by `projectId/taskId`; an entry that does not validate is left out. */
export async function readTaskPorts(root: string): Promise<Record<string, number>> {
	const ports: Record<string, number> = {};
	try {
		const doc = JSON.parse(await readFile(await safePath(root, portsFile), 'utf8')) as unknown;
		if (isRecord(doc) && doc.schemaVersion === 1 && isRecord(doc.ports))
			for (const [name, first] of Object.entries(doc.ports))
				if (/^[A-Za-z0-9_-]{1,128}\/[A-Za-z0-9_-]{1,128}$/.test(name) && firstOk(first))
					ports[name] = first;
	} catch {
		/* no ports yet */
	}
	return ports;
}
/** The task keeps its range for good, so its addresses stay the same; a new one is the lowest range no task has and nothing listens in. */
export async function taskPortsFor(
	root: string,
	key: TaskKey,
	options: {
		free?: (port: number) => Promise<boolean>;
		/** A task that is archived or deleted: its range goes to the next one. */
		gone?: (key: TaskKey) => Promise<boolean>;
	} = {}
): Promise<number> {
	const name = taskName(key),
		free = options.free ?? portFree;
	const saved = (await readTaskPorts(root))[name];
	if (saved !== undefined) return saved;
	return withFileLock(root, lockFile, 'The task ports are locked.', async () => {
		const ports = await readTaskPorts(root);
		if (ports[name] !== undefined) return ports[name];
		for (const other of Object.keys(ports)) {
			const [projectId, id] = other.split('/') as [string, string];
			if (await options.gone?.({ projectId, id })) delete ports[other];
		}
		const taken = new Set(Object.values(ports));
		for (let first = firstPort; first <= lastPort; first += taskPortCount) {
			if (taken.has(first) || avoided.some((port) => inRange(port, first))) continue;
			const range = Array.from({ length: taskPortCount }, (_, index) => first + index);
			if ((await Promise.all(range.map(free))).includes(false)) continue;
			await atomicJson(await safePath(root, portsFile), {
				schemaVersion: 1,
				ports: { ...ports, [name]: first },
			});
			return first;
		}
		throw new Error('No free ports for the task.');
	});
}
/**
 * spec/search-menus-and-commands#task-ports: `BRIGADIR_PORT` of a task's host. A range inherited from another task's host (a foreman's)
 * never stays: a task without a worktree, or in a project with the ports off, has none.
 */
export async function applyTaskPorts(
	store: SessionStore,
	key: TaskKey,
	env: NodeJS.ProcessEnv,
	options: {
		enabled: boolean;
		free?: (port: number) => Promise<boolean>;
		worktree?: (key: TaskKey) => Promise<string | null>;
	}
): Promise<number | null> {
	let first: number | null = null;
	try {
		if (
			options.enabled &&
			(await store.project(key.projectId)).taskPorts !== false &&
			(await (options.worktree ?? ((key: TaskKey) => taskWorktree(store, key)))(key))
		)
			first = await taskPortsFor(store.root, key, {
				...(options.free ? { free: options.free } : {}),
				gone: async (other) => {
					try {
						return !!(await store.task(other)).archived;
					} catch (error) {
						return isRecord(error) && error.code === 'ENOENT';
					}
				},
			});
	} finally {
		if (first === null) delete env.BRIGADIR_PORT;
		else env.BRIGADIR_PORT = String(first);
	}
	return first;
}
