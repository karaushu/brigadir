import { afterEach, expect, it, vi } from 'vitest';
import { mkdir, mkdtemp, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PullRequestSummary, TaskKey } from '@brigadir/core';

// The worktree path is shown from the home folder as `~`: the home folder is a temp folder of the test.
const fake = vi.hoisted(() => ({ home: '' }));
vi.mock('node:os', async (original) => {
	const actual = await original<typeof import('node:os')>();
	const homedir = () => fake.home || actual.homedir();
	return { ...actual, homedir, default: { ...actual, homedir } };
});
const { SessionStore } = await import('@brigadir/persistence');
const { discoverScopes, gitText } = await import('@brigadir/git');
const { BranchCleanup } = await import('./branch-cleanup');

const roots: string[] = [];
afterEach(async () => {
	fake.home = '';
	for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

async function commit(path: string, file: string, message: string) {
	await mkdir(join(path, file, '..'), { recursive: true });
	await writeFile(join(path, file), `${message}\n`);
	await gitText(path, ['add', '--', file]);
	await gitText(path, ['commit', '-q', '-m', message]);
}
const tip = (path: string, ref: string) => gitText(path, ['rev-parse', ref]);
const hasBranch = (path: string, branch: string) =>
	gitText(path, ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`]).then(
		(out) => !!out,
		() => false
	);
const exists = (path: string) =>
	stat(path).then(
		() => true,
		() => false
	);

function pr(patch: Partial<PullRequestSummary>): PullRequestSummary {
	return {
		number: 1,
		title: 'PR',
		url: 'https://example.invalid/pr/1',
		state: 'MERGED',
		author: 'someone',
		mine: true,
		waiting: false,
		head: 'x',
		base: 'main',
		updatedAt: '2026-12-01T00:00:00Z',
		closedAt: '2026-12-01T00:00:00Z',
		reviewDecision: null,
		reviewers: [],
		comments: 0,
		checks: 'none',
		...patch,
	};
}

/** A project on `main` with an origin whose HEAD is `main`, a data dir with the project, and a temp home folder. */
async function fixture(options: { prs?: (scopeId: string) => PullRequestSummary[] } = {}) {
	const base = await realpath(await mkdtemp(join(tmpdir(), 'brigadir-branch-cleanup-')));
	roots.push(base);
	fake.home = join(base, 'home');
	await mkdir(fake.home);
	const remote = join(base, 'origin.git'),
		project = join(base, 'project'),
		data = join(base, 'data');
	await mkdir(remote);
	await gitText(remote, ['init', '-q', '--bare', '-b', 'main']);
	await mkdir(project);
	await gitText(project, ['init', '-q', '-b', 'main']);
	await gitText(project, ['config', 'user.name', 'Fixture']);
	await gitText(project, ['config', 'user.email', 'fixture@example.invalid']);
	await gitText(project, ['config', 'commit.gpgsign', 'false']);
	await commit(project, 'README', 'Initial');
	await gitText(project, ['remote', 'add', 'origin', remote]);
	await gitText(project, ['push', '-q', '-u', 'origin', 'main']);
	await gitText(project, ['remote', 'set-head', 'origin', 'main']);
	const store = await SessionStore.at(data),
		{ id: projectId } = await store.addProject(project),
		rootScope = (await discoverScopes(project)).find((scope) => scope.kind === 'root')!;
	const removed: TaskKey[] = [];
	let cwds: string[] = [];
	const cleanup = new BranchCleanup({
		dataDir: data,
		prs: async () => [{ scopeId: rootScope.id, prs: options.prs?.(rootScope.id) ?? [] }],
		removeTaskWorktree: async (key) => {
			removed.push(key);
		},
		processCwds: async () => cwds,
	});
	return {
		base,
		project,
		data,
		store,
		projectId,
		cleanup,
		removed,
		setCwds: (value: string[]) => {
			cwds = value;
		},
	};
}

it('reads merge state, origin presence and the in-use reasons of branches (spec/tasks#branch-cleanup-model)', async () => {
	const { project, projectId, cleanup } = await fixture({
		prs: () => [
			pr({ head: 'squashed', state: 'MERGED', number: 42, closedAt: '2026-12-02T10:00:00Z' }),
			pr({ head: 'abandoned', state: 'CLOSED', number: 7, closedAt: '2026-11-02T10:00:00Z' }),
			pr({ head: 'ahead-two', state: 'OPEN', number: 9, closedAt: null }),
		],
	});
	await gitText(project, ['switch', '-q', '-c', 'merged-one']);
	await commit(project, 'merged.txt', 'Merged work');
	await gitText(project, ['push', '-q', 'origin', 'merged-one']);
	await gitText(project, ['switch', '-q', 'main']);
	await gitText(project, ['merge', '-q', '--no-ff', '-m', 'Merge merged-one', 'merged-one']);
	await gitText(project, ['push', '-q', 'origin', 'main']);
	await gitText(project, ['switch', '-q', '-c', 'ahead-two', 'main']);
	await commit(project, 'a1.txt', 'Ahead one');
	await commit(project, 'a2.txt', 'Ahead two');
	await gitText(project, ['switch', '-q', '-c', 'squashed', 'main']);
	await commit(project, 's.txt', 'Squashed work');
	await gitText(project, ['switch', '-q', '-c', 'abandoned', 'main']);
	await commit(project, 'ab.txt', 'Abandoned work');
	await gitText(project, ['switch', '-q', '-c', 'feature-here', 'main']);
	await commit(project, 'here.txt', 'Here');

	const snapshot = await cleanup.read();
	const by = (name: string) => snapshot.branches.find((row) => row.branch === name)!;
	expect(snapshot.branches.map((row) => row.branch).sort()).toEqual([
		'abandoned',
		'ahead-two',
		'feature-here',
		'main',
		'merged-one',
		'squashed',
	]);
	expect(snapshot.defaults[projectId]).toBe('main');
	expect(by('merged-one')).toMatchObject({
		projectId,
		merge: { kind: 'merged' },
		inUse: null,
		taskId: null,
		worktree: null,
	});
	expect(by('merged-one').repos).toEqual([
		expect.objectContaining({
			name: '.',
			path: project,
			tip: await tip(project, 'merged-one'),
			merged: true,
			ahead: 0,
			origin: 'yes',
		}),
	]);
	expect(by('ahead-two')).toMatchObject({
		merge: { kind: 'ahead', ahead: 2 },
		inUse: null,
		subject: 'Ahead two',
	});
	expect(by('ahead-two').repos[0]).toMatchObject({ merged: false, ahead: 2, origin: 'no' });
	expect(by('ahead-two').committedAt).toBeGreaterThan(0);
	expect(by('ahead-two').usedAt).toBe(by('ahead-two').committedAt);
	expect(by('squashed').merge).toEqual({ kind: 'pr', number: 42, at: '2026-12-02T10:00:00Z' });
	expect(by('abandoned').merge).toEqual({ kind: 'closed', number: 7, ahead: 1 });
	expect(by('main').inUse).toBe('default');
	expect(by('feature-here').inUse).toBe('project-folder');
	// Only one project: reading another id lists nothing.
	expect((await cleanup.read(['other'])).branches).toEqual([]);
}, 30000);

it('lists linked worktrees with their display path, dirty count, lock and process, and passes the reason to their branches', async () => {
	const { base, project, cleanup, setCwds } = await fixture();
	const inside = join(project, '.claude/worktrees/inside'),
		home = join(fake.home, 'elsewhere/wt'),
		busy = join(base, 'busy'),
		locked = join(base, 'locked'),
		detached = join(base, 'detached');
	await gitText(project, ['worktree', 'add', '-q', '-b', 'wt-inside', inside, 'main']);
	await gitText(project, ['worktree', 'add', '-q', '-b', 'wt-home', home, 'main']);
	await gitText(project, ['worktree', 'add', '-q', '-b', 'busy-branch', busy, 'main']);
	await gitText(project, ['worktree', 'add', '-q', '-b', 'locked-branch', locked, 'main']);
	await gitText(project, ['worktree', 'lock', '--reason', 'x', locked]);
	await gitText(project, ['worktree', 'add', '-q', '--detach', detached, 'main']);
	await writeFile(join(inside, 'one.txt'), '1');
	await writeFile(join(inside, 'README'), 'changed');
	setCwds([join(busy, 'src'), join(base, 'busy-not-this')]);

	const snapshot = await cleanup.read();
	const tree = (path: string) => snapshot.worktrees.find((row) => row.path === path)!;
	const branch = (name: string) => snapshot.branches.find((row) => row.branch === name)!;
	expect(snapshot.worktrees.map((row) => row.path).sort()).toEqual(
		[inside, home, busy, locked, detached].sort()
	);
	expect(tree(inside)).toMatchObject({
		display: '.claude/worktrees/inside',
		own: false,
		taskId: null,
		leftover: false,
		branch: 'wt-inside',
		repos: 1,
		uncommitted: 2,
		lock: null,
		busy: false,
		inUse: null,
	});
	expect(tree(inside).usedAt).toBeGreaterThan(0);
	expect(tree(home).display).toBe('~/elsewhere/wt');
	expect(tree(busy)).toMatchObject({ display: busy, busy: true, inUse: 'process', uncommitted: 0 });
	expect(tree(locked)).toMatchObject({ lock: 'x', inUse: 'locked', busy: false });
	expect(tree(detached)).toMatchObject({ branch: null, detachedMerged: true, inUse: null });
	// A branch checked out in a worktree is in use while that worktree is.
	expect(branch('busy-branch')).toMatchObject({ inUse: 'process' });
	expect(branch('busy-branch').worktree?.path).toBe(busy);
	expect(branch('locked-branch').inUse).toBe('locked');
	expect(branch('wt-inside')).toMatchObject({ inUse: null, merge: { kind: 'merged' } });
	expect(branch('wt-inside').worktree?.path).toBe(inside);
	expect(branch('wt-home').worktree?.display).toBe('~/elsewhere/wt');
}, 30000);

it('finds owners: a live task keeps its branch, an archived task owns its worktree under the data dir, a leftover has no task', async () => {
	const { data, project, projectId, store, cleanup, removed } = await fixture();
	const live = await store.createTask(projectId, 'Live work', 'claude'),
		archived = await store.createTask(projectId, 'Old work', 'claude');
	await store.updateTask(live, { worktreeBranch: 'live-branch' });
	await store.updateTask(archived, { worktreeBranch: 'archived-branch' });
	await store.archive(archived, {
		at: '2026-12-01T00:00:00Z',
		by: 'manual',
		status: 'queued',
		worktree: 'kept',
	});
	await gitText(project, ['branch', 'live-branch']);
	const own = join(data, 'worktrees', projectId, archived.id),
		leftover = join(data, 'worktrees', projectId, 'gone-task');
	await gitText(project, ['worktree', 'add', '-q', '-b', 'archived-branch', own, 'main']);
	await gitText(project, ['worktree', 'add', '-q', '-b', 'leftover-branch', leftover, 'main']);

	const snapshot = await cleanup.read();
	const tree = (path: string) => snapshot.worktrees.find((row) => row.path === path)!;
	const branch = (name: string) => snapshot.branches.find((row) => row.branch === name)!;
	expect(branch('live-branch')).toMatchObject({ taskId: live.id, inUse: 'live-task' });
	expect(branch('archived-branch')).toMatchObject({ taskId: archived.id, inUse: null });
	expect(tree(own)).toMatchObject({ own: true, taskId: archived.id, leftover: false, inUse: null });
	expect(tree(leftover)).toMatchObject({ own: true, taskId: null, leftover: true, inUse: null });

	// The owner's worktree goes the «Remove worktree…» way; the leftover with git, its folder and branch handled here.
	const result = await cleanup.removeWorktrees([
		{ projectId, path: own, uncommitted: 0 },
		{ projectId, path: leftover, uncommitted: 0 },
	]);
	expect(result.failures).toEqual([]);
	expect(removed).toEqual([{ projectId, id: archived.id }]);
	expect(await exists(own)).toBe(true);
	expect(await exists(leftover)).toBe(false);
	expect(await gitText(project, ['worktree', 'list', '--porcelain'])).not.toContain(leftover);
	expect(await hasBranch(project, 'leftover-branch')).toBe(true);
}, 30000);

it('removes a clean foreign worktree and keeps its branch; refuses a dirtier, locked or busy one (spec/tasks#branch-cleanup-delete)', async () => {
	const { base, project, projectId, cleanup, setCwds } = await fixture();
	const clean = join(project, '.claude/worktrees/clean'),
		dirty = join(base, 'dirty'),
		locked = join(base, 'locked'),
		busy = join(base, 'busy');
	await gitText(project, ['worktree', 'add', '-q', '-b', 'clean-branch', clean, 'main']);
	await gitText(project, ['worktree', 'add', '-q', '-b', 'dirty-branch', dirty, 'main']);
	await gitText(project, ['worktree', 'add', '-q', '-b', 'locked-branch', locked, 'main']);
	await gitText(project, ['worktree', 'lock', locked]);
	await gitText(project, ['worktree', 'add', '-q', '-b', 'busy-branch', busy, 'main']);
	await writeFile(join(dirty, 'new.txt'), 'new');
	setCwds([busy]);

	const first = await cleanup.removeWorktrees([
		{ projectId, path: clean, uncommitted: 0 },
		{ projectId, path: dirty, uncommitted: 0 },
		{ projectId, path: locked, uncommitted: 0 },
		{ projectId, path: busy, uncommitted: 0 },
		{ projectId, path: join(base, 'never-was'), uncommitted: 0 },
	]);
	expect(first.deleted).toEqual([]);
	expect(first.freed).toBeGreaterThan(0);
	expect(first.failures.map((failure) => failure.name).sort()).toEqual(
		[dirty, locked, busy, join(base, 'never-was')].sort()
	);
	expect(await exists(clean)).toBe(false);
	expect(await hasBranch(project, 'clean-branch')).toBe(true);
	for (const path of [dirty, locked, busy]) expect(await exists(path)).toBe(true);
	expect(await readFile(join(dirty, 'new.txt'), 'utf8')).toBe('new');

	// The dialog named the dirty file: it goes with --force.
	const second = await cleanup.removeWorktrees([{ projectId, path: dirty, uncommitted: 1 }]);
	expect(second.failures).toEqual([]);
	expect(await exists(dirty)).toBe(false);
	expect(await hasBranch(project, 'dirty-branch')).toBe(true);
}, 30000);

it('deletes merged and not merged branches, logs them per repo before, refuses ones in use and dirtier worktrees', async () => {
	const { base, data, project, projectId, cleanup } = await fixture();
	await gitText(project, ['switch', '-q', '-c', 'merged-one']);
	await commit(project, 'm.txt', 'Merged');
	await gitText(project, ['push', '-q', 'origin', 'merged-one']);
	await gitText(project, ['switch', '-q', 'main']);
	await gitText(project, ['merge', '-q', '--ff-only', 'merged-one']);
	await gitText(project, ['push', '-q', 'origin', 'main']);
	await gitText(project, ['branch', 'ahead-two', 'main']);
	const wt = join(base, 'wt');
	await gitText(project, ['worktree', 'add', '-q', '-b', 'wt-branch', wt, 'main']);
	await commit(wt, 'w.txt', 'In the worktree');
	await writeFile(join(wt, 'dirty.txt'), 'dirty');
	await gitText(project, ['switch', '-q', 'ahead-two']);
	await commit(project, 'a1.txt', 'One');
	await commit(project, 'a2.txt', 'Two');
	await gitText(project, ['switch', '-q', 'main']);
	const mergedSha = await tip(project, 'merged-one'),
		aheadSha = await tip(project, 'ahead-two'),
		wtSha = await tip(project, 'wt-branch');

	const result = await cleanup.deleteBranches([
		{ projectId, branch: 'merged-one', origin: true, uncommitted: 0 },
		{ projectId, branch: 'ahead-two', origin: false, uncommitted: 0 },
		{ projectId, branch: 'main', origin: false, uncommitted: 0 },
		{ projectId, branch: 'wt-branch', origin: false, uncommitted: 0 },
		{ projectId, branch: 'no-such-branch', origin: false, uncommitted: 0 },
	]);
	expect(result.deleted).toEqual([
		{ projectId, repo: project, branch: 'merged-one', sha: mergedSha },
		{ projectId, repo: project, branch: 'ahead-two', sha: aheadSha },
	]);
	expect(result.failures.map((failure) => failure.name).sort()).toEqual([
		'main',
		'no-such-branch',
		'wt-branch',
	]);
	expect(await hasBranch(project, 'merged-one')).toBe(false);
	expect(await hasBranch(project, 'ahead-two')).toBe(false);
	expect(await hasBranch(project, 'main')).toBe(true);
	expect(await hasBranch(project, 'wt-branch')).toBe(true);
	expect(await exists(join(wt, 'dirty.txt'))).toBe(true);
	// Also deleted on origin.
	expect(await gitText(project, ['ls-remote', '--heads', 'origin', 'merged-one'])).toBe('');

	const log = async () =>
		(await readFile(join(data, 'branch-cleanup.jsonl'), 'utf8'))
			.split('\n')
			.filter(Boolean)
			.map((line) => JSON.parse(line) as Record<string, unknown>);
	const lines = await log();
	expect(lines).toHaveLength(2);
	expect(lines.map((line) => Object.keys(line))).toEqual([
		['at', 'branch', 'origin', 'projectId', 'repo', 'sha'],
		['at', 'branch', 'origin', 'projectId', 'repo', 'sha'],
	]);
	expect(lines[0]).toMatchObject({
		branch: 'merged-one',
		origin: true,
		projectId,
		repo: project,
		sha: mergedSha,
	});
	expect(lines[1]).toMatchObject({ branch: 'ahead-two', origin: false, sha: aheadSha });
	expect(Number.isNaN(Date.parse(String(lines[0]!.at)))).toBe(false);

	// With the dirty file acknowledged: the worktree goes first, then the not merged branch with -D.
	const second = await cleanup.deleteBranches([
		{ projectId, branch: 'wt-branch', origin: false, uncommitted: 1 },
	]);
	expect(second.failures).toEqual([]);
	expect(second.deleted).toEqual([{ projectId, repo: project, branch: 'wt-branch', sha: wtSha }]);
	expect(second.freed).toBeGreaterThan(0);
	expect(await exists(wt)).toBe(false);
	expect(await hasBranch(project, 'wt-branch')).toBe(false);
	expect((await log()).map((line) => line.branch)).toEqual([
		'merged-one',
		'ahead-two',
		'wt-branch',
	]);
}, 30000);

it('Restore recreates deleted branches at their logged commits and leaves an existing branch alone', async () => {
	const { project, projectId, cleanup } = await fixture();
	await gitText(project, ['switch', '-q', '-c', 'gone']);
	await commit(project, 'g.txt', 'Gone work');
	await gitText(project, ['switch', '-q', 'main']);
	await gitText(project, ['branch', 'other', 'main']);
	const goneSha = await tip(project, 'gone'),
		mainSha = await tip(project, 'main');
	const result = await cleanup.deleteBranches([
		{ projectId, branch: 'gone', origin: false, uncommitted: 0 },
		{ projectId, branch: 'other', origin: false, uncommitted: 0 },
	]);
	expect(result.deleted.map((entry) => entry.branch)).toEqual(['gone', 'other']);
	// `other` is made again by someone else at a different commit before Restore.
	await gitText(project, ['branch', 'other', goneSha]);
	await cleanup.restore([
		...result.deleted,
		// A repo that is not the project's is ignored.
		{ projectId, repo: '/nowhere/else', branch: 'stray', sha: mainSha },
		{ projectId: 'no-such-project', repo: project, branch: 'stray', sha: mainSha },
	]);
	expect(await tip(project, 'gone')).toBe(goneSha);
	expect(await tip(project, 'other')).toBe(goneSha);
	expect(await hasBranch(project, 'stray')).toBe(false);
}, 30000);

// spec/tasks#branch-cleanup-model: without origin the default is `main`, else `master`, never the folder's branch.
it('without origin, main stays the default branch while the project folder is on another branch', async () => {
	const { project, cleanup } = await fixture();
	await gitText(project, ['remote', 'remove', 'origin']);
	await gitText(project, ['switch', '-q', '-c', 'feature']);
	await commit(project, 'f.txt', 'Feature');
	await gitText(project, ['branch', 'sub', 'feature']);
	const snapshot = await cleanup.read();
	const branch = (name: string) => snapshot.branches.find((row) => row.branch === name)!;
	expect(branch('main').inUse).toBe('default');
	expect(branch('feature').inUse).toBe('project-folder');
	expect(branch('sub').merge).toEqual({ kind: 'ahead', ahead: 1 });
}, 30000);
