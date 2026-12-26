import { afterEach, expect, it, vi } from 'vitest';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Forge, detailQuery } from '@brigadir/forge';
import { SessionStore } from '@brigadir/persistence';
import { gitText, discoverScopes } from '@brigadir/git';
import { PullRequests } from './pull-requests';
import { Changes } from './changes';

/**
 * spec/pull-requests-and-ci#pr-files: a PR file waits for GitHub only once. The remote counts its `upload-pack` runs (one per `git fetch`); the `gh`
 * stub counts reads of the PR. The first file fetches the head and the base in one run; later files, a file after the
 * 20 s TTL or after «Viewed», and a new app with both commits already local fetch and read nothing.
 */
const roots: string[] = [];
const env = process.env.BRIGADIR_TEST_GH;
afterEach(async () => {
	vi.useRealTimers();
	if (env === undefined) delete process.env.BRIGADIR_TEST_GH;
	else process.env.BRIGADIR_TEST_GH = env;
	for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

async function fixture() {
	const dir = await mkdtemp(join(tmpdir(), 'brigadir-pr-trees-'));
	roots.push(dir);
	const root = join(dir, 'repo'),
		remote = join(dir, 'remote.git'),
		log = join(dir, 'fetches.log');
	await mkdir(root);
	await mkdir(remote);
	await gitText(remote, ['init', '--bare', '-b', 'main']);
	const git = (...args: string[]) => gitText(root, args);
	await git('init', '-b', 'main');
	await git('config', 'user.name', 'Fixture');
	await git('config', 'user.email', 'fixture@example.invalid');
	await writeFile(join(root, 'a.ts'), 'export const a = 1;\n');
	await writeFile(join(root, 'b.ts'), 'export const b = 1;\n');
	await git('add', '.');
	await git('commit', '-m', 'Base');
	await git('remote', 'add', 'origin', remote);
	await git('push', 'origin', 'HEAD:refs/heads/staging');
	const base = await git('rev-parse', 'HEAD');
	await writeFile(join(root, 'a.ts'), 'export const a = 2;\n');
	await writeFile(join(root, 'b.ts'), 'export const b = 2;\n');
	await git('commit', '-am', 'Change');
	const head = await git('rev-parse', 'HEAD');
	await git('push', 'origin', 'HEAD:refs/pull/7/head');
	// The local clone has the base, not the head: the head commit is pruned, as in a clone that never fetched the PR.
	await git('reset', '--hard', base);
	await git('reflog', 'expire', '--expire=now', '--all');
	await git('gc', '--prune=now', '--quiet');
	await git('config', 'remote.origin.uploadpack', `echo fetch >> '${log}'; git-upload-pack`);
	const store = await SessionStore.at(join(dir, 'data')),
		project = await store.addProject(root);
	return {
		dir,
		root,
		log,
		base,
		head,
		project: project.id,
		fetches: async () =>
			(await readFile(log, 'utf8').catch(() => '')).split('\n').filter(Boolean).length,
	};
}
/** `hold` keeps a PR read until it resolves, with the node id that read answers (spec/pull-requests-and-ci#reading-and-refresh). */
function gh(
	head: string,
	base: string,
	hold?: () => Promise<string>,
	pr: Record<string, unknown> = {},
	repo: Record<string, unknown> = {}
) {
	const calls: string[][] = [],
		files = [
			{ path: 'a.ts', viewed: false },
			{ path: 'b.ts', viewed: false },
		];
	const forge = new Forge(async (_, args) => {
		calls.push(args);
		if (args[0] === 'auth') return { code: 0, stdout: '', stderr: '' };
		if (args[0] === 'repo')
			return {
				code: 0,
				stdout: JSON.stringify({
					nameWithOwner: 'fixture/repo',
					url: 'https://github.com/fixture/repo',
					defaultBranchRef: { name: 'main' },
				}),
				stderr: '',
			};
		if (args.some((arg) => arg.startsWith('query=mutation')))
			return { code: 0, stdout: '{"data":{}}', stderr: '' };
		if (args.includes(`query=${detailQuery}`)) {
			const node = hold ? await hold() : 'PR_7';
			return {
				code: 0,
				stdout: JSON.stringify({
					data: {
						viewer: { login: 'me' },
						repository: {
							viewerPermission: 'WRITE',
							mergeCommitAllowed: true,
							squashMergeAllowed: true,
							rebaseMergeAllowed: true,
							viewerDefaultMergeMethod: 'MERGE',
							...repo,
							pullRequest: {
								id: node,
								number: 7,
								title: 'Change',
								url: 'https://github.com/fixture/repo/pull/7',
								state: 'OPEN',
								isDraft: false,
								author: { login: 'octo' },
								headRefName: 'feature',
								baseRefName: 'staging',
								updatedAt: new Date().toISOString(),
								closedAt: null,
								mergedAt: null,
								reviewDecision: null,
								totalCommentsCount: 0,
								reviewRequests: { nodes: [] },
								latestReviews: { nodes: [] },
								commits: { nodes: [] },
								body: '',
								createdAt: new Date().toISOString(),
								headRefOid: head,
								baseRefOid: base,
								additions: 2,
								deletions: 2,
								mergeStateStatus: 'CLEAN',
								mergeable: 'MERGEABLE',
								reviewThreads: { nodes: [] },
								comments: { nodes: [] },
								reviews: { nodes: [] },
								files: {
									nodes: files.map((file) => ({
										path: file.path,
										additions: 1,
										deletions: 1,
										changeType: 'MODIFIED',
										viewerViewedState: file.viewed ? 'VIEWED' : 'UNVIEWED',
									})),
								},
								allCommits: { nodes: [] },
								lastCommit: { nodes: [] },
								...pr,
							},
						},
					},
				}),
				stderr: '',
			};
		}
		return {
			code: 0,
			stdout: JSON.stringify({
				data: {
					viewer: { login: 'me' },
					repository: { open: { nodes: [] }, closed: { nodes: [] } },
				},
			}),
			stderr: '',
		};
	});
	return {
		forge,
		calls,
		reads: () => calls.filter((args) => args.includes(`query=${detailQuery}`)).length,
	};
}

it('fetches a PR once for both commits, then opens files without git fetch or a GitHub read, also after the TTL and in a new app (spec/pull-requests-and-ci#pr-files)', async () => {
	process.env.BRIGADIR_TEST_GH = '1';
	const repo = await fixture(),
		{ forge, reads } = gh(repo.head, repo.base),
		changes = new Changes(join(repo.dir, 'data'), join(__dirname, '../../out/services/diff.cjs'));
	const prs = new PullRequests(join(repo.dir, 'data'), forge, changes),
		scope = (await prs.scopes(repo.project, null))[0]!.id;
	await prs.detail(repo.project, null, scope, 7);
	expect(reads()).toBe(1);
	const first = await prs.fileDiff(repo.project, null, scope, 7, 'a.ts');
	expect(first.afterText).toBe('export const a = 2;\n');
	expect(first.beforeText).toBe('export const a = 1;\n');
	expect(await repo.fetches()).toBe(1);
	await prs.fileDiff(repo.project, null, scope, 7, 'b.ts');
	expect(await repo.fetches()).toBe(1);
	// After the 20 s TTL and after own actions drop the PR cache, a file still needs no GitHub read.
	prs.forget();
	vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 61_000 });
	await prs.fileDiff(repo.project, null, scope, 7, 'a.ts');
	await prs.prepare(repo.project, null, scope, 7);
	expect(reads()).toBe(1);
	expect(await repo.fetches()).toBe(1);
	vi.useRealTimers();
	// A new app: the head ref and the base tip are local, so the first file needs no fetch at all.
	const again = gh(repo.head, repo.base),
		next = new PullRequests(join(repo.dir, 'data'), again.forge, changes);
	await next.detail(repo.project, null, scope, 7);
	const diff = await next.fileDiff(repo.project, null, scope, 7, 'b.ts');
	expect(diff.afterText).toBe('export const b = 2;\n');
	expect(await repo.fetches()).toBe(1);
}, 60000);

it('saves «Viewed» with one mutation and keeps the PR read: the next read shows the mark without asking GitHub (spec/pull-requests-and-ci#pr-files)', async () => {
	process.env.BRIGADIR_TEST_GH = '1';
	const repo = await fixture(),
		{ forge, calls, reads } = gh(repo.head, repo.base),
		changes = new Changes(join(repo.dir, 'data'), join(__dirname, '../../out/services/diff.cjs'));
	const prs = new PullRequests(join(repo.dir, 'data'), forge, changes),
		scope = (await prs.scopes(repo.project, null))[0]!.id;
	await prs.list(repo.project, null);
	await prs.detail(repo.project, null, scope, 7);
	const before = calls.length;
	await prs.viewed(
		{ projectId: repo.project, id: null as unknown as string },
		scope,
		7,
		'b.ts',
		true
	);
	expect(
		calls.slice(before).map((args) => args.find((arg) => arg.startsWith('query='))?.slice(6, 80))
	).toEqual([expect.stringContaining('markFileAsViewed')]);
	expect(calls.slice(before)[0]).toEqual(expect.arrayContaining(['pr=PR_7', 'path=b.ts']));
	const detail = await prs.detail(repo.project, null, scope, 7);
	expect(detail.files.map((file) => file.viewed)).toEqual([false, true]);
	await prs.list(repo.project, null);
	expect(calls.length).toBe(before + 1);
	expect(reads()).toBe(1);
	// Unmarking patches the same cached PR.
	await prs.viewed(
		{ projectId: repo.project, id: null as unknown as string },
		scope,
		7,
		'b.ts',
		false
	);
	expect((await prs.detail(repo.project, null, scope, 7)).files.map((file) => file.viewed)).toEqual(
		[false, false]
	);
}, 60000);

/**
 * spec/pull-requests-and-ci#reading-and-refresh: two fresh reads of one PR overlap and the older answers last. The cache keeps the newer read, and so does the
 * last-read PR that «Viewed» takes its node id from.
 */
it('keeps the newer of two overlapping PR reads when the older answers last (spec/pull-requests-and-ci#reading-and-refresh)', async () => {
	process.env.BRIGADIR_TEST_GH = '1';
	const repo = await fixture(),
		gates: { node: string; open: (node: string) => void }[] = [];
	const hold = () =>
		new Promise<string>((resolve) => {
			gates.push({ node: '', open: resolve });
		});
	const { forge, calls } = gh(repo.head, repo.base, hold),
		prs = new PullRequests(join(repo.dir, 'data'), forge, {} as Changes),
		scope = (await prs.scopes(repo.project, null))[0]!.id;
	const older = prs.detail(repo.project, null, scope, 7, true);
	await vi.waitFor(() => expect(gates).toHaveLength(1));
	const newer = prs.detail(repo.project, null, scope, 7, true);
	await vi.waitFor(() => expect(gates).toHaveLength(2));
	gates[1]!.open('PR_new');
	expect((await newer).id).toBe('PR_new');
	gates[0]!.open('PR_old');
	expect((await older).id).toBe('PR_old');
	expect((await prs.detail(repo.project, null, scope, 7)).id).toBe('PR_new');
	const before = calls.length;
	await prs.viewed(
		{ projectId: repo.project, id: null as unknown as string },
		scope,
		7,
		'a.ts',
		true
	);
	expect(calls.slice(before)[0]).toEqual(expect.arrayContaining(['pr=PR_new']));
}, 60000);

/** spec/pull-requests-and-ci#review-drafts: the review drafts belong to the PR — every task of the project and the main tree read and write one file. */
it('shares review drafts of a PR between tasks and joins the old per-task files once (spec/pull-requests-and-ci#review-drafts)', async () => {
	const { dir, root, project, base, head } = await fixture(),
		{ forge } = gh(head, base),
		store = await SessionStore.at(join(dir, 'data'));
	const pulls = new PullRequests(join(dir, 'data'), forge, {} as Changes),
		[scope] = await discoverScopes(root);
	const [a, b, c] = await Promise.all(
		['A', 'B', 'C'].map((title) => store.createTask(project, title, 'claude'))
	);
	const draft = (body: string) => ({
		path: 'a.ts',
		side: 'RIGHT' as const,
		line: 1,
		startLine: null,
		body,
		replyTo: null,
	});
	// Before the project file exists: two tasks had their own files, one draft in both.
	const old = (body: string, id: string, at: string) => ({
		id,
		path: 'a.ts',
		side: 'RIGHT',
		line: 1,
		startLine: null,
		body,
		createdAt: at,
		replyTo: null,
	});
	await writeFile(
		join(await store.taskDir(a!), `pr-review-${scope!.id}-7.json`),
		JSON.stringify({
			schemaVersion: 1,
			review: {
				body: '',
				event: 'COMMENT',
				sendComments: true,
				last: null,
				drafts: [
					old('First', 'd1', '2026-10-01T10:00:00Z'),
					old('Both', 'd2', '2026-10-01T11:00:00Z'),
				],
			},
		})
	);
	await writeFile(
		join(await store.taskDir(b!), `pr-review-${scope!.id}-7.json`),
		JSON.stringify({
			schemaVersion: 1,
			review: {
				body: 'Overall',
				event: 'COMMENT',
				sendComments: true,
				last: null,
				drafts: [
					old('Both', 'd2', '2026-10-01T11:00:00Z'),
					old('Second', 'd3', '2026-10-01T12:00:00Z'),
				],
			},
		})
	);
	expect((await pulls.readDraft(c!, scope!.id, 7)).drafts.map((item) => item.body)).toEqual([
		'First',
		'Both',
		'Second',
	]);
	// The first write creates the PR file; every task, the main tree included, sees the same drafts.
	await pulls.addDraft(a!, scope!.id, 7, draft('From A'));
	const file = JSON.parse(
		await readFile(
			join(dir, 'data/projects', project, 'pull-requests', `review-${scope!.id}-7.json`),
			'utf8'
		)
	);
	expect(file.review.drafts.map((item: { body: string }) => item.body)).toEqual([
		'First',
		'Both',
		'Second',
		'From A',
	]);
	for (const task of [b!, c!, await store.ensureMainTree(project)])
		expect((await pulls.readDraft(task, scope!.id, 7)).drafts.map((item) => item.body)).toEqual([
			'First',
			'Both',
			'Second',
			'From A',
		]);
	// Parallel writes from two tasks are serialized on the PR: neither is lost.
	await Promise.all([
		pulls.addDraft(b!, scope!.id, 7, draft('From B')),
		pulls.addDraft(c!, scope!.id, 7, draft('From C')),
	]);
	expect(
		(await pulls.readDraft(a!, scope!.id, 7)).drafts
			.map((item) => item.body)
			.slice(-2)
			.sort()
	).toEqual(['From B', 'From C']);
});

/**
 * Security review W2 (spec/remote-access-and-mobile#phone-task-tools): «Delete the branch» deletes `refs/heads/<head>` in the PR's base repository. For a
 * PR from a fork that is a branch of the same name here, not the PR's; for a PR whose head is the default branch it is
 * the default branch. Both are refused before the merge, so nothing is merged with a delete GitHub would do to the wrong
 * branch; without the delete the merge goes as before.
 */
it('refuses to delete the branch of a PR from a fork or of the default branch, before merging (security review W2)', async () => {
	process.env.BRIGADIR_TEST_GH = '1';
	const repo = await fixture();
	const writes = (calls: string[][]) =>
		calls
			.filter((args) => args[0] === 'api' && args[1] === '--method')
			.map((args) => `${args[2]} ${args[3]}`);
	for (const pr of [{ isCrossRepository: true }, { headRefName: 'main' }]) {
		const { forge, calls } = gh(repo.head, repo.base, undefined, pr),
			prs = new PullRequests(join(repo.dir, 'data'), forge, {} as Changes),
			scope = (await prs.scopes(repo.project, null))[0]!.id,
			key = { projectId: repo.project, id: null as unknown as string };
		await expect(prs.merge(key, scope, 7, 'squash', true)).rejects.toThrow(/branch/i);
		expect(writes(calls)).toEqual([]);
		await prs.merge(key, scope, 7, 'squash', false);
		expect(writes(calls)).toEqual(['PUT repos/fixture/repo/pulls/7/merge']);
	}
	// A same-repo branch is still deleted with the merge.
	const { forge, calls } = gh(repo.head, repo.base),
		prs = new PullRequests(join(repo.dir, 'data'), forge, {} as Changes),
		scope = (await prs.scopes(repo.project, null))[0]!.id;
	await prs.merge(
		{ projectId: repo.project, id: null as unknown as string },
		scope,
		7,
		'squash',
		true
	);
	expect(writes(calls)).toEqual([
		'PUT repos/fixture/repo/pulls/7/merge',
		'DELETE repos/fixture/repo/git/refs/heads/feature',
	]);
}, 60000);

/** spec/pull-requests-and-ci#merge, spec/pull-requests-and-ci#approve-workflows: main checks fresh data before each write. */
it('merges an UNSTABLE PR, approves each waiting workflow run, and refuses both without write access (spec/pull-requests-and-ci#approve-workflows)', async () => {
	process.env.BRIGADIR_TEST_GH = '1';
	const repo = await fixture();
	const writes = (calls: string[][]) =>
		calls
			.filter((args) => args[0] === 'api' && args[1] === '--method')
			.map((args) => `${args[2]} ${args[3]}`);
	const waiting = {
		mergeStateStatus: 'UNSTABLE',
		lastCommit: {
			nodes: [
				{
					commit: {
						statusCheckRollup: null,
						checkSuites: {
							nodes: [101, 102].map((databaseId) => ({
								conclusion: 'ACTION_REQUIRED',
								app: { slug: 'github-actions' },
								workflowRun: { databaseId, workflow: { name: 'CI' } },
							})),
						},
					},
				},
			],
		},
	};
	const key = { projectId: repo.project, id: null as unknown as string };
	{
		const { forge, calls, reads } = gh(repo.head, repo.base, undefined, waiting),
			prs = new PullRequests(join(repo.dir, 'data'), forge, {} as Changes),
			scope = (await prs.scopes(repo.project, null))[0]!.id;
		await prs.detail(repo.project, null, scope, 7);
		const before = reads();
		await prs.approveRuns(key, scope, 7);
		// Read fresh, not from the 20 s cache.
		expect(reads()).toBe(before + 1);
		expect(writes(calls)).toEqual([
			'POST repos/fixture/repo/actions/runs/101/approve',
			'POST repos/fixture/repo/actions/runs/102/approve',
		]);
		// The next read asks GitHub again: the runs have started.
		await prs.detail(repo.project, null, scope, 7);
		expect(reads()).toBe(before + 2);
		await prs.merge(key, scope, 7, 'squash', false);
		expect(writes(calls).at(-1)).toBe('PUT repos/fixture/repo/pulls/7/merge');
	}
	{
		const { forge, calls } = gh(repo.head, repo.base, undefined, { mergeStateStatus: 'BLOCKED' }),
			prs = new PullRequests(join(repo.dir, 'data'), forge, {} as Changes),
			scope = (await prs.scopes(repo.project, null))[0]!.id;
		await expect(prs.merge(key, scope, 7, 'squash', false)).rejects.toThrow(
			'GitHub does not allow merging this pull request now'
		);
		expect(writes(calls)).toEqual([]);
	}
	{
		// A reader without write access: neither write is tried.
		const { forge, calls } = gh(repo.head, repo.base, undefined, waiting, {
				viewerPermission: 'READ',
			}),
			prs = new PullRequests(join(repo.dir, 'data'), forge, {} as Changes),
			scope = (await prs.scopes(repo.project, null))[0]!.id;
		await expect(prs.approveRuns(key, scope, 7)).rejects.toThrow(
			'You cannot approve workflows in this repo'
		);
		await expect(prs.merge(key, scope, 7, 'squash', false)).rejects.toThrow();
		expect(writes(calls)).toEqual([]);
	}
}, 60000);

it('lists checkouts of one GitHub repository once, named by their Brigadir project (spec/pull-requests-and-ci#repo-picker)', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'brigadir-pr-join-'));
	roots.push(dir);
	const repo = async (name: string) => {
		const path = join(dir, name);
		await mkdir(path);
		await gitText(path, ['init', '-b', 'main']);
		await gitText(path, [
			'-c',
			'user.name=F',
			'-c',
			'user.email=f@example.invalid',
			'commit',
			'--allow-empty',
			'-m',
			'Base',
		]);
		await gitText(path, ['remote', 'add', 'origin', `https://github.com/acme/${name}.git`]);
		return path;
	};
	const [b2c, client] = await Promise.all([repo('b2c'), repo('client')]);
	const worktree = join(dir, 'client-ios-cookie-banner-att');
	await gitText(client, ['worktree', 'add', '-b', 'att', worktree]);
	const store = await SessionStore.at(join(dir, 'data')),
		project = await store.addProject(b2c);
	await store.addProject(client);
	const scopes = [
		{ id: 'root', name: '.', path: b2c, kind: 'root' as const },
		{ id: 'wt', name: 'client-ios-cookie-banner-att', path: worktree, kind: 'external' as const },
		{ id: 'main', name: 'web-client', path: client, kind: 'external' as const },
	].map((scope) => ({ ...scope, branch: null, selected: true }));
	const forge = new Forge(async (cwd, args) => {
		if (args[0] === 'auth') return { code: 0, stdout: '', stderr: '' };
		if (args[0] === 'repo') {
			const name = cwd === b2c ? 'b2c' : 'client';
			return {
				code: 0,
				stdout: JSON.stringify({
					nameWithOwner: `acme/${name}`,
					url: `https://github.com/acme/${name}`,
					defaultBranchRef: { name: 'main' },
				}),
				stderr: '',
			};
		}
		return {
			code: 0,
			stdout: JSON.stringify({
				data: { viewer: { login: 'me' }, repository: { pullRequests: { nodes: [] } } },
			}),
			stderr: '',
		};
	});
	const prs = new PullRequests(join(dir, 'data'), forge, {} as Changes);
	vi.spyOn(prs, 'scopes').mockResolvedValue(scopes);
	const list = await prs.list(project.id, 'task');
	expect(
		list.repos.map(({ scopeId, label, checkouts }) => ({ scopeId, label, checkouts }))
	).toEqual([
		{ scopeId: 'root', label: undefined, checkouts: undefined },
		{ scopeId: 'wt', label: 'client', checkouts: ['main'] },
	]);
	// spec/pull-requests-and-ci#linked-prs: a submodule names the nearest repo around it.
	vi.spyOn(prs, 'scopes').mockResolvedValue([
		scopes[0]!,
		{ ...scopes[1]!, path: join(b2c, 'client'), kind: 'submodule' as const },
	]);
	expect((await prs.list(project.id, 'task')).repos.map(({ parent }) => parent)).toEqual([
		undefined,
		'root',
	]);
});

it('names a repo from outside the project by its Brigadir project, else by its GitHub name, never repeating a name (spec/pull-requests-and-ci#repo-picker)', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'brigadir-pr-labels-'));
	roots.push(dir);
	const repo = async (name: string) => {
		const path = join(dir, name);
		await mkdir(path);
		await gitText(path, ['init', '-b', 'main']);
		await gitText(path, [
			'-c',
			'user.name=F',
			'-c',
			'user.email=f@example.invalid',
			'commit',
			'--allow-empty',
			'-m',
			'Base',
		]);
		return path;
	};
	const [b2c, client, tools] = await Promise.all([repo('b2c'), repo('client'), repo('tools')]);
	await gitText(client, ['worktree', 'add', '-b', 'att', join(dir, 'client-cookie-banner-att')]);
	await gitText(b2c, ['worktree', 'add', '-b', 'other', join(dir, 'b2c-other')]);
	const store = await SessionStore.at(join(dir, 'data')),
		project = await store.addProject(b2c);
	await store.addProject(client);
	const scope = (id: string, name: string, path: string, kind: 'root' | 'external') => ({
		id,
		name,
		path,
		kind,
		branch: null,
		selected: true,
	});
	const scopes = [
		scope('root', '.', b2c, 'root'),
		scope('client', 'client-cookie-banner-att', join(dir, 'client-cookie-banner-att'), 'external'),
		scope('tools', 'tools-wt', tools, 'external'),
		scope('own', 'b2c-other', join(dir, 'b2c-other'), 'external'),
	];
	const github = (name: string) => ({
		name,
		url: `https://github.com/${name}`,
		defaultBranch: 'main',
	});
	const repos = scopes.map((item) => ({
		scopeId: item.id,
		name: item.name,
		repository: github(item.id === 'tools' ? 'acme/devtools' : `acme/${item.id}`),
		prs: [],
		error: null,
	}));
	const prs = new PullRequests(
		join(dir, 'data'),
		new Forge(async () => ({ code: 0, stdout: '', stderr: '' })),
		{} as Changes
	);
	const labeled = await (
		prs as unknown as {
			labeled(...args: unknown[]): Promise<{ scopeId: string; label?: string }[]>;
		}
	).labeled(project.id, scopes, repos);
	expect(Object.fromEntries(labeled.map((item) => [item.scopeId, item.label ?? null]))).toEqual({
		root: null,
		client: 'client',
		tools: 'devtools',
		// Another worktree of the task's own project would read like the root: it keeps its folder name.
		own: null,
	});
});

/** spec/pull-requests-and-ci#review-posting, #review-watch: the agent's comments in the PR and its watch live in the PR's drafts file. */
async function agentReviewSetup() {
	process.env.BRIGADIR_TEST_GH = '1';
	const repo = await fixture(),
		recorded = gh(repo.head, repo.base),
		store = await SessionStore.at(join(repo.dir, 'data')),
		prs = new PullRequests(join(repo.dir, 'data'), recorded.forge, {} as Changes),
		[scope] = await discoverScopes(repo.root);
	const [a, b] = await Promise.all(
		['Review #7', 'Review #7 again'].map((title) => store.createTask(repo.project, title, 'claude'))
	);
	const file = join(
		repo.dir,
		'data/projects',
		repo.project,
		'pull-requests',
		`review-${scope!.id}-7.json`
	);
	const agentDraft = (id: string, taskId: string, patch: Record<string, unknown> = {}) => ({
		id,
		path: 'a.ts',
		side: 'RIGHT',
		line: 1,
		startLine: null,
		body: `Agent ${id}`,
		createdAt: '2026-12-01T10:00:00.000Z',
		replyTo: null,
		fromAgent: true,
		taskId,
		...patch,
	});
	const seed = async (review: Record<string, unknown>) => {
		await mkdir(join(file, '..'), { recursive: true });
		await writeFile(
			file,
			JSON.stringify({
				schemaVersion: 1,
				review: {
					body: '',
					event: 'COMMENT',
					sendComments: true,
					last: null,
					drafts: [],
					...review,
				},
			})
		);
	};
	const onDisk = async () => JSON.parse(await readFile(file, 'utf8')).review;
	return { repo, recorded, prs, scope: scope!.id, a: a!, b: b!, agentDraft, seed, onDisk };
}

it('a sent review moves the agent drafts that went with it into posted, by the person (spec/pull-requests-and-ci#review-posting)', async () => {
	const { repo, recorded, prs, scope, a, agentDraft, seed, onDisk } = await agentReviewSetup();
	const earlier = {
		id: 'p0',
		path: 'b.ts',
		side: 'RIGHT',
		line: 1,
		startLine: null,
		body: 'Posted earlier',
		url: 'https://github.com/fixture/repo/pull/7#discussion_r1',
		commitId: repo.head,
		at: '2026-12-01T09:00:00.000Z',
		taskId: a.id,
		by: 'agent',
	};
	await seed({
		posted: [earlier],
		drafts: [
			agentDraft('d1', a.id),
			{ ...agentDraft('mine', a.id), fromAgent: undefined, taskId: undefined, body: 'My own' },
			{ ...agentDraft('reply', a.id), replyTo: 99, fromAgent: undefined, taskId: undefined },
		],
	});
	const after = await prs.submit(a, scope, 7);
	expect(after.last?.head).toBe(repo.head);
	const writes = recorded.calls
		.filter((args) => args[0] === 'api' && args[1] === '--method')
		.map((args) => args[3]);
	expect(writes[0]).toBe('repos/fixture/repo/pulls/7/reviews');
	expect(writes.slice(1)).toEqual([expect.stringMatching(/\/99\/replies$/)]);
	expect(after.drafts).toEqual([]);
	const file = await onDisk();
	expect(file.posted).toHaveLength(2);
	expect(file.posted[0]).toEqual(earlier);
	expect(file.posted[1]).toMatchObject({
		id: 'd1',
		path: 'a.ts',
		line: 1,
		body: 'Agent d1',
		url: null,
		commitId: repo.head,
		taskId: a.id,
		by: 'person',
	});
	// The person's own comment and the reply are not the agent's: they never go into posted.
	expect(file.posted.map((item: { id: string }) => item.id)).not.toContain('mine');
	expect(file.posted.map((item: { id: string }) => item.id)).not.toContain('reply');
}, 60000);

it('a sent review without agent drafts leaves posted as it was, and posted keeps the last 200 (spec/pull-requests-and-ci#review-posting)', async () => {
	const { prs, scope, a, agentDraft, seed, onDisk } = await agentReviewSetup();
	await seed({ drafts: [{ ...agentDraft('mine', a.id), fromAgent: undefined }] });
	await prs.submit(a, scope, 7);
	expect(await onDisk()).not.toHaveProperty('posted');
	const many = Array.from({ length: 200 }, (_, index) => ({
		id: `p${index}`,
		path: 'a.ts',
		side: 'RIGHT',
		line: 1,
		startLine: null,
		body: 'x',
		url: null,
		commitId: null,
		at: '2026-12-01T09:00:00.000Z',
		taskId: a.id,
		by: 'agent',
	}));
	await seed({ posted: many, drafts: [agentDraft('d1', a.id), agentDraft('d2', a.id)] });
	await prs.submit(a, scope, 7);
	const posted = (await onDisk()).posted as { id: string }[];
	expect(posted).toHaveLength(200);
	expect(posted[0]!.id).toBe('p2');
	expect(posted.slice(-2).map((item) => item.id)).toEqual(['d1', 'd2']);
}, 60000);

it('a newer review task takes the watch over with the switch off; only the owner switches it and notes heads (spec/pull-requests-and-ci#review-watch)', async () => {
	const { repo, prs, scope, a, b, onDisk } = await agentReviewSetup();
	await prs.startAgentReview(a, scope, 7, repo.base);
	expect((await onDisk()).agentReview).toEqual({ taskId: a.id, head: repo.base, watch: false });
	await prs.setWatch(a, scope, 7, true);
	expect((await prs.readDraft(a, scope, 7)).agentReview).toEqual({
		taskId: a.id,
		head: repo.base,
		watch: true,
	});
	await prs.noteAgentReview(a, scope, 7, { head: repo.head, supervisor: 'scout' });
	await prs.noteAgentReview(a, scope, 7, { supervisor: '' });
	expect((await onDisk()).agentReview).toEqual({ taskId: a.id, head: repo.head, watch: true });
	// Another task's note changes nothing; its switch is refused.
	await prs.noteAgentReview(b, scope, 7, { head: repo.base, watch: false });
	expect((await onDisk()).agentReview).toEqual({ taskId: a.id, head: repo.head, watch: true });
	await expect(prs.setWatch(b, scope, 7, true)).rejects.toThrow(
		'Another task reviews this pull request now'
	);
	expect((await onDisk()).agentReview).toEqual({ taskId: a.id, head: repo.head, watch: true });
	// A newer review task of the PR takes it over, the switch off.
	await prs.startAgentReview(b, scope, 7, null);
	expect((await onDisk()).agentReview).toEqual({ taskId: b.id, head: null, watch: false });
	await expect(prs.setWatch(a, scope, 7, true)).rejects.toThrow();
	// The owner's switch keeps the head; a note of the owner keeps its taskId.
	await prs.setWatch(b, scope, 7, true);
	await prs.noteAgentReview(b, scope, 7, { watch: false, taskId: 'someone-else' } as never);
	expect((await onDisk()).agentReview).toEqual({ taskId: b.id, head: null, watch: false });
}, 60000);

it('setWatch on a PR nobody reviews yet makes this task its reviewer with no head (spec/pull-requests-and-ci#review-watch)', async () => {
	const { prs, scope, a, onDisk } = await agentReviewSetup();
	await prs.setWatch(a, scope, 7, true);
	expect((await onDisk()).agentReview).toEqual({ taskId: a.id, head: null, watch: true });
	expect((await onDisk()).drafts).toEqual([]);
}, 60000);

// A review that went to GitHub before a thread reply failed still records the agent drafts it carried
// (spec/pull-requests-and-ci#review-form: «Agent drafts that went with it join the PR's posted list»).
it('a review sent before a thread reply fails still records the agent drafts it carried (spec/pull-requests-and-ci#review-posting)', async () => {
	const { recorded, prs, scope, a, agentDraft, seed, onDisk } = await agentReviewSetup();
	recorded.forge.reply = async () => {
		throw new Error('network unavailable');
	};
	await seed({
		drafts: [
			agentDraft('d1', a.id),
			{ ...agentDraft('reply', a.id), replyTo: 99, fromAgent: undefined, taskId: undefined },
		],
	});
	await expect(prs.submit(a, scope, 7)).rejects.toThrow('network unavailable');
	const file = await onDisk();
	// The review with d1 reached GitHub: d1 left the drafts…
	expect(file.drafts.map((item: { id: string }) => item.id)).toEqual(['reply']);
	// …and is in the PR, sent by the person.
	expect(file.posted?.map((item: { id: string; by: string }) => [item.id, item.by])).toEqual([
		['d1', 'person'],
	]);
}, 60000);
