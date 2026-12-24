import { expect, it } from 'vitest';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { MergeHold, Scope } from '@brigadir/core';
import { SessionStore } from '@brigadir/persistence';
import { gitText } from './command';
import { squashBranch } from './merge';
import { abortMerge, releaseMergeHold } from './merge-flow';

/** A task whose repo holds a crew squash that stopped at a conflict. */
async function conflicted(run: (store: SessionStore, scope: Scope) => Promise<void>) {
	const root = await mkdtemp(join(tmpdir(), 'brigadir-merge-hold-')),
		path = join(root, 'repo');
	try {
		await gitText(root, ['init', '-q', '-b', 'main', path]);
		await gitText(path, ['config', 'user.name', 'Fixture']);
		await gitText(path, ['config', 'user.email', 'fixture@example.invalid']);
		const commit = async (text: string) => {
			await writeFile(join(path, 'shared.ts'), text);
			await gitText(path, ['add', '-A']);
			await gitText(path, ['commit', '-q', '-m', text.trim()]);
		};
		await commit('seed\n');
		await gitText(path, ['checkout', '-q', '-b', 'worker']);
		await commit('worker\n');
		await gitText(path, ['checkout', '-q', 'main']);
		await commit('main\n');
		expect((await squashBranch(path, 'worker', 'feat: part')).conflicts).toEqual(['shared.ts']);
		await run(await SessionStore.at(join(root, 'data')), {
			id: 'a'.repeat(16),
			path,
			name: 'repo',
			kind: 'root',
			branch: 'main',
			selected: true,
		});
	} finally {
		await rm(root, { recursive: true, force: true });
	}
}

it.each<[MergeHold, string]>([
	[{ by: 'accept', after: 'done' }, 'done'],
	[{ by: 'accept', after: 'interrupted' }, 'interrupted'],
	[{ by: 'accept', after: null }, 'needs-you'],
	[{ by: 'sync', after: 'done' }, 'needs-you'],
])('releases %o to %s only once the merge is over (spec/crew#open-merge)', async (hold, status) => {
	await conflicted(async (store, scope) => {
		const project = await store.addProject(scope.path),
			task = await store.createTask(project.id, 'Crew', 'claude');
		await store.updateTask(task, { mergeHold: hold });
		await store.setStatus(task, 'needs-you');
		expect(await releaseMergeHold(store, task, [scope])).toBe(false);
		expect(await store.task(task)).toMatchObject({ status: 'needs-you', mergeHold: hold });
		await abortMerge(scope);
		expect(await releaseMergeHold(store, task, [scope])).toBe(true);
		expect(await store.task(task)).toMatchObject({ status, mergeHold: null });
	});
});

it('leaves a task alone that went on by itself (spec/crew#open-merge)', async () => {
	await conflicted(async (store, scope) => {
		const project = await store.addProject(scope.path),
			task = await store.createTask(project.id, 'Crew', 'claude');
		await store.updateTask(task, { mergeHold: { by: 'accept', after: 'done' } });
		await store.setStatus(task, 'completed');
		await abortMerge(scope);
		await releaseMergeHold(store, task, [scope]);
		expect((await store.task(task)).status).toBe('completed');
	});
});
