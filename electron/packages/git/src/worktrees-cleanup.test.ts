import { afterEach, expect, it } from 'vitest';
import { appendFile, mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ProcessCoordinator, SessionStore } from '@brigadir/persistence';
import { Worktrees } from './worktrees';
import { gitText } from './command';

// spec/tasks#branch-cleanup-delete: an archived task whose branch was deleted in the archive gets it back at the logged commit.
const roots: string[] = [];
afterEach(async () => {
	for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});
async function commit(path: string, file: string, message: string) {
	await writeFile(join(path, file), `${message}\n`);
	await gitText(path, ['add', '--', file]);
	await gitText(path, ['commit', '-q', '-m', message]);
	return gitText(path, ['rev-parse', 'HEAD']);
}
async function setup() {
	const root = await mkdtemp(join(tmpdir(), 'brigadir-worktrees-cleanup-'));
	roots.push(root);
	const repo = join(root, 'repo');
	await mkdir(repo, { recursive: true });
	await gitText(repo, ['init', '-q', '-b', 'main']);
	await gitText(repo, ['config', 'user.name', 'Fixture']);
	await gitText(repo, ['config', 'user.email', 'fixture@example.invalid']);
	await commit(repo, 'package.json', 'Initial');
	const store = await SessionStore.at(join(root, 'data')),
		project = await store.addProject(repo),
		processes = new ProcessCoordinator(resolve('apps/desktop/out/services/process-owner'));
	return {
		repo,
		source: await realpath(repo),
		store,
		projectId: project.id,
		trees: new Worktrees(store, processes),
	};
}
const line = (entry: Record<string, unknown>) =>
	`${JSON.stringify({ at: '2026-12-01T00:00:00.000Z', origin: false, ...entry })}\n`;

it('recreates a released branch deleted in the archive at the newest logged commit of this project and repo', async () => {
	const { repo, source, store, projectId, trees } = await setup();
	const task = await store.createTask(projectId, 'Archived', 'claude');
	const first = await trees.prepare(task, { branch: 'brigadir/again', baseRef: 'main' });
	expect(first.state).toBe('ready');
	const older = await commit(first.root, 'one.txt', 'Older work'),
		work = await commit(first.root, 'two.txt', 'Task work');
	const base = await commit(repo, 'main.txt', 'Main moves on');
	await trees.remove(task);
	await gitText(repo, ['branch', '-D', 'brigadir/again']);
	await appendFile(
		join(store.root, 'branch-cleanup.jsonl'),
		[
			line({ projectId, repo: source, branch: 'brigadir/again', sha: older }),
			line({ projectId, repo: source, branch: 'brigadir/again', sha: work }),
			'not json\n',
			// Another project, another repo, another branch and a bad sha do not count.
			line({ projectId: 'other-project', repo: source, branch: 'brigadir/again', sha: base }),
			line({ projectId, repo: join(source, 'elsewhere'), branch: 'brigadir/again', sha: base }),
			line({ projectId, repo: source, branch: 'brigadir/other', sha: base }),
			line({ projectId, repo: source, branch: 'brigadir/again', sha: 'HEAD' }),
		].join('')
	);

	const again = await trees.prepare(task, { branch: 'brigadir/again', baseRef: 'main' });
	expect(again.state).toBe('ready');
	expect(await gitText(again.root, ['rev-parse', 'HEAD'])).toBe(work);
	expect(await gitText(again.root, ['branch', '--show-current'])).toBe('brigadir/again');
	expect(await gitText(repo, ['rev-parse', 'refs/heads/brigadir/again'])).toBe(work);
	await trees.remove(task);
}, 30000);

it('starts from the base when the logged commit no longer exists', async () => {
	const { repo, source, store, projectId, trees } = await setup();
	const task = await store.createTask(projectId, 'Lost', 'claude');
	const first = await trees.prepare(task, { branch: 'brigadir/lost', baseRef: 'main' });
	await commit(first.root, 'x.txt', 'Lost work');
	await trees.remove(task);
	await gitText(repo, ['branch', '-D', 'brigadir/lost']);
	await appendFile(
		join(store.root, 'branch-cleanup.jsonl'),
		line({ projectId, repo: source, branch: 'brigadir/lost', sha: 'd'.repeat(40) })
	);
	const again = await trees.prepare(task, { branch: 'brigadir/lost', baseRef: 'main' });
	expect(again.state).toBe('ready');
	expect(await gitText(again.root, ['rev-parse', 'HEAD'])).toBe(
		await gitText(repo, ['rev-parse', 'main'])
	);
	await trees.remove(task);
}, 30000);

it('takes the logged commit only for the branch the task released, not for a new task with the same branch name', async () => {
	const { repo, source, store, projectId, trees } = await setup();
	const owner = await store.createTask(projectId, 'Owner', 'claude');
	const first = await trees.prepare(owner, { branch: 'brigadir/shared', baseRef: 'main' });
	const work = await commit(first.root, 'w.txt', 'Owner work');
	await trees.remove(owner);
	await gitText(repo, ['branch', '-D', 'brigadir/shared']);
	await appendFile(
		join(store.root, 'branch-cleanup.jsonl'),
		line({ projectId, repo: source, branch: 'brigadir/shared', sha: work })
	);
	const stranger = await store.createTask(projectId, 'Stranger', 'claude');
	const state = await trees.prepare(stranger, { branch: 'brigadir/shared', baseRef: 'main' });
	expect(state.state).toBe('ready');
	expect(await gitText(state.root, ['rev-parse', 'HEAD'])).toBe(
		await gitText(repo, ['rev-parse', 'main'])
	);
	await trees.remove(stranger);
}, 30000);
