import { expect, it, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { SessionStore } from '@brigadir/persistence';
import { newIdentity, saveIdentity } from '@brigadir/host/client';
import { isSessionEvent } from '@brigadir/core';
import { Sessions, journalStartLevel } from './sessions';
it('does not publish a disconnect for a connection that never attached to a stale host', async () => {
	const root = await mkdtemp(join(tmpdir(), 'brigadir-stale-host-'));
	try {
		const store = await SessionStore.at(join(root, 'data')),
			project = await store.addProject(root),
			task = await store.createTask(project.id, 'Dead host', 'claude');
		await saveIdentity(store, await newIdentity(store, task));
		const publish = vi.fn(),
			sessions = new Sessions(store.root, resolve('apps/desktop/out/services'), publish),
			detached = vi.fn();
		sessions.onDetached = detached;
		expect((await sessions.read(task)).connected).toBe(false);
		expect((await sessions.read(task)).connected).toBe(false);
		expect(publish).not.toHaveBeenCalled();
		expect(detached).not.toHaveBeenCalled();
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});
it('unwatches on the host only what no other client still shows when the window goes (spec/remote-access-and-mobile#outbox)', async () => {
	const sessions = new Sessions('/nonexistent', resolve('apps/desktop/out/services'), vi.fn());
	const sent: unknown[] = [];
	const inside = sessions as unknown as {
		watching: Map<string, Set<string>>;
		clients: Map<string, { terminal(command: unknown): Promise<unknown> }>;
	};
	inside.clients.set('p/t', { terminal: async (command) => sent.push(command) });
	inside.watching.set('p/t', new Set(['phone', 'window']));
	sessions.unwatchAll((task, id) => task === 'p/t' && id === 'phone');
	expect(sent).toEqual([{ kind: 'unwatch', id: 'window' }]);
	expect([...inside.watching.get('p/t')!]).toEqual(['phone']);
	sessions.unwatchAll();
	expect(sent).toEqual([
		{ kind: 'unwatch', id: 'window' },
		{ kind: 'unwatch', id: 'phone' },
	]);
	expect(inside.watching.size).toBe(0);
});

// spec/autonomy#task-level, spec/autonomy#change: a task created with its own level journals it (`autonomy.level` with `start: true`), so the
// chat's first row stays when the level changes; a CLI task, a checker and a main-tree task have none (spec/autonomy#levels).
async function withStore(run: (store: SessionStore, projectId: string) => Promise<void>) {
	const root = await mkdtemp(join(tmpdir(), 'brigadir-start-level-'));
	try {
		const store = await SessionStore.at(join(root, 'data')),
			project = await store.addProject(root);
		await run(store, project.id);
	} finally {
		await rm(root, { recursive: true, force: true });
	}
}
const levelRows = async (store: SessionStore, key: { projectId: string; id: string }) =>
	(await store.journal(key)).records
		.map((record) => record.event)
		.filter((event) => event.kind === 'autonomy.level');
it('a task created with its own level journals it once with start: true (spec/autonomy#task-level)', () =>
	withStore(async (store, projectId) => {
		const created = await store.createTask(projectId, 'Client details', 'claude');
		const task = await store.updateTask(created, { autonomy: 'medium' });
		await journalStartLevel(store, task);
		const rows = await levelRows(store, task);
		expect(rows).toEqual([
			{ kind: 'autonomy.level', level: 'medium', by: 'person', scope: 'task', start: true },
		]);
		expect(isSessionEvent(rows[0])).toBe(true);
		// Once: a second call adds nothing.
		await journalStartLevel(store, task);
		expect(await levelRows(store, task)).toHaveLength(1);
	}));
it('a task that follows the global level journals no start row', () =>
	withStore(async (store, projectId) => {
		const task = await store.createTask(projectId, 'Follows', 'claude');
		await journalStartLevel(store, task);
		expect(await levelRows(store, task)).toEqual([]);
		const reset = await store.updateTask(task, { autonomy: null });
		await journalStartLevel(store, reset);
		expect(await levelRows(store, reset)).toEqual([]);
	}));
it('a CLI task, a checker and a main-tree task journal no start row, whatever their level', () =>
	withStore(async (store, projectId) => {
		const cli = await store.createTask(projectId, 'CLI', 'claude', 'terminal');
		await journalStartLevel(store, { ...cli, autonomy: 'full' });
		expect(await levelRows(store, cli)).toEqual([]);
		const checker = await store.createTask(projectId, 'Checker', 'claude');
		await journalStartLevel(store, { ...checker, autonomy: 'full', readOnlyAgent: true });
		expect(await levelRows(store, checker)).toEqual([]);
		const main = await store.ensureMainTree(projectId);
		await journalStartLevel(store, { ...main, autonomy: 'full' });
		expect(await levelRows(store, main)).toEqual([]);
	}));

it('writers of a task without a host wait for each other instead of failing on the owner lock', () =>
	withStore(async (store, projectId) => {
		const task = await store.createTask(projectId, 'Two writers', 'claude');
		const sessions = new Sessions(store.root, resolve('apps/desktop/out/services'), vi.fn());
		await Promise.all(
			(['light', 'medium', 'full'] as const).map((level) =>
				sessions.command(task, { kind: 'setAutonomy', level })
			)
		);
		expect(await levelRows(store, task)).toHaveLength(3);
	}));
