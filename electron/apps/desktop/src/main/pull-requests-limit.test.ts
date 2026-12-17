import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { githubLimitReset } from '@brigadir/core';
import { Forge, forgetGitHubLimits, type GhResult } from '@brigadir/forge';
import { gitText } from '@brigadir/git';
import { PullRequests } from './pull-requests';
import type { Changes } from './changes';

/**
 * spec/pull-requests-and-ci#github-limit: background reads of a repo's PR list spend from a 2,000 points/hour share and none run below 1,000 points
 * left at GitHub; a held read and a read the limit stopped answer the repo's last list. The fake `gh` numbers each list read of a repo, so the
 * answer tells which read it came from. Its unchanged checks (spec/pull-requests-and-ci#unchanged-check) always answer a new tag: every
 * background read past the cache gets to the share, the floor and the limit these tests are about.
 */
const roots: string[] = [];
beforeEach(() => forgetGitHubLimits());
afterEach(async () => {
	vi.useRealTimers();
	for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

async function fixture() {
	const dir = await mkdtemp(join(tmpdir(), 'brigadir-pr-limit-'));
	roots.push(dir);
	const repo = async (name: string) => {
		const path = join(dir, name);
		await mkdir(path);
		await gitText(path, ['init', '-b', 'main']);
		await gitText(path, ['remote', 'add', 'origin', `https://github.com/acme/${name}.git`]);
		return { id: name, name, path, kind: 'root' as const, branch: null, selected: true };
	};
	const scopes = { one: await repo('one'), two: await repo('two') };
	const github = {
		cost: 1,
		remaining: 4000,
		/** GitHub's reset in unix seconds, for both the answers' resetAt and `rate_limit`. */
		reset: Math.round(Date.now() / 1000) + 1800,
		limited: false,
	};
	const reads = new Map<string, number>(),
		calls: string[][] = [];
	let tag = 0;
	const forge = new Forge(async (cwd, args): Promise<GhResult> => {
		calls.push(args);
		const name = cwd.endsWith('two') ? 'two' : 'one';
		if (args[0] === 'auth') return { code: 0, stdout: '', stderr: '' };
		if (args[0] === 'repo')
			return {
				code: 0,
				stdout: JSON.stringify({
					nameWithOwner: `acme/${name}`,
					url: `https://github.com/acme/${name}`,
					defaultBranchRef: { name: 'main' },
				}),
				stderr: '',
			};
		if (args[1] === 'rate_limit')
			return {
				code: 0,
				stdout: JSON.stringify({
					resources: {
						core: { remaining: 5000, reset: github.reset },
						graphql: { remaining: 0, reset: github.reset },
					},
				}),
				stderr: '',
			};
		// `gh api -i <path>`: REST, outside GraphQL's limit; a new tag each time, so the check never answers 304.
		if (args[0] === 'api' && args[1] === '-i')
			return {
				code: 0,
				stdout: `HTTP/2.0 200 OK\r\nEtag: "t${++tag}"\r\n\r\n[]`,
				stderr: '',
			};
		if (github.limited)
			return {
				code: 1,
				stdout: '',
				stderr: 'GraphQL: API rate limit already exceeded for user ID 1.',
			};
		const number = (reads.get(name) ?? 0) + 1;
		reads.set(name, number);
		const at = new Date().toISOString();
		return {
			code: 0,
			stdout: JSON.stringify({
				data: {
					viewer: { login: 'me' },
					rateLimit: {
						cost: github.cost,
						remaining: github.remaining,
						resetAt: new Date(github.reset * 1000).toISOString(),
					},
					repository: {
						open: {
							nodes: [
								{
									number,
									title: `Read ${number}`,
									url: `https://github.com/acme/${name}/pull/${number}`,
									state: 'OPEN',
									isDraft: false,
									author: { login: 'octo' },
									headRefName: 'feature',
									baseRefName: 'main',
									headRefOid: 'a'.repeat(40),
									createdAt: at,
									updatedAt: at,
									closedAt: null,
									mergedAt: null,
									reviewDecision: null,
									mergeable: 'MERGEABLE',
									mergeStateStatus: 'CLEAN',
									totalCommentsCount: 0,
									additions: 1,
									deletions: 1,
									reviewRequests: { nodes: [] },
									latestReviews: { nodes: [] },
									commits: { nodes: [] },
								},
							],
						},
						closed: { nodes: [] },
					},
				},
			}),
			stderr: '',
		};
	});
	const prs = new PullRequests(join(dir, 'data'), forge, {} as Changes),
		shown = vi.spyOn(prs, 'scopes').mockResolvedValue([scopes.one]);
	/** The PR numbers each repo answered, its limit and error. */
	const read = async (fresh = false) =>
		(await prs.list('project', null, fresh)).repos.map((repo) => ({
			scopeId: repo.scopeId,
			prs: repo.prs.map((pr) => pr.number),
			limit: repo.limit,
			error: repo.error,
		}));
	return {
		prs,
		github,
		read,
		show: (...names: ('one' | 'two')[]) =>
			shown.mockResolvedValue(names.map((name) => scopes[name])),
		lists: () => calls.filter((args) => args[1] === 'graphql').length,
		checks: () => calls.filter((args) => args[1] === '-i').length,
	};
}
const ok = (scopeId: string, number: number) => ({
	scopeId,
	prs: [number],
	limit: undefined,
	error: null,
});

it('a background read spends from the hourly share by its cost and is held with the last list once the share runs out; a fresh read always runs (spec/pull-requests-and-ci#github-limit)', async () => {
	const start = Date.now();
	vi.useFakeTimers({ toFake: ['Date'], now: start });
	const repo = await fixture();
	repo.github.cost = 1500;
	// A repo with no list is read; the read takes 1,500 of 2,000.
	expect(await repo.read()).toEqual([ok('one', 1)]);
	expect(repo.lists()).toBe(1);
	// After the 20 s cache the share holds about 500: the unchanged check answers a change, and the share holds the read, which answers the
	// last list without asking GitHub for it.
	const checked = repo.checks();
	vi.setSystemTime(start + 21_000);
	expect(await repo.read()).toEqual([ok('one', 1)]);
	expect(repo.checks()).toBeGreaterThan(checked);
	expect(repo.lists()).toBe(1);
	// A click is outside the share.
	expect(await repo.read(true)).toEqual([ok('one', 2)]);
	expect(repo.lists()).toBe(2);
	// An hour later the share is full again.
	vi.setSystemTime(start + 3_700_000);
	repo.github.reset = Math.round(Date.now() / 1000) + 1800;
	expect(await repo.read()).toEqual([ok('one', 3)]);
	expect(repo.lists()).toBe(3);
}, 30000);

it('holds background reads below 1,000 points left at GitHub, but reads a repo that has no list yet (spec/pull-requests-and-ci#github-limit)', async () => {
	const start = Date.now();
	vi.useFakeTimers({ toFake: ['Date'], now: start });
	const repo = await fixture();
	repo.github.remaining = 900;
	expect(await repo.read()).toEqual([ok('one', 1)]);
	vi.setSystemTime(start + 21_000);
	repo.show('one', 'two');
	expect(await repo.read()).toEqual([ok('one', 1), ok('two', 1)]);
	expect(repo.lists()).toBe(2);
	expect(await repo.read(true)).toEqual([ok('one', 2), ok('two', 2)]);
	// Past GitHub's reset the count of points is unknown and no longer holds reads.
	vi.setSystemTime(repo.github.reset * 1000 + 1000);
	expect(await repo.read()).toEqual([ok('one', 3), ok('two', 3)]);
}, 30000);

it('answers the last list with the reset when the limit stops a read, an error for a repo with no list, and reads again after the reset (spec/pull-requests-and-ci#github-limit)', async () => {
	const start = Date.now();
	vi.useFakeTimers({ toFake: ['Date'], now: start });
	const repo = await fixture();
	repo.show('one', 'two');
	expect(await repo.read()).toEqual([ok('one', 1), ok('two', 1)]);
	repo.show('one');
	repo.github.limited = true;
	const reset = repo.github.reset;
	expect(await repo.read(true)).toEqual([{ scopeId: 'one', prs: [1], limit: reset, error: null }]);
	// While the limit holds, a later read spawns nothing and still answers the last list.
	vi.setSystemTime(start + 21_000);
	const before = repo.lists();
	expect(await repo.read()).toEqual([{ scopeId: 'one', prs: [1], limit: reset, error: null }]);
	expect(await repo.read(true)).toEqual([{ scopeId: 'one', prs: [1], limit: reset, error: null }]);
	expect(repo.lists()).toBe(before);
	// After the reset GitHub is read again and the limit is gone.
	repo.github.limited = false;
	vi.setSystemTime(reset * 1000 + 1000);
	expect(await repo.read(true)).toEqual([ok('one', 2)]);
}, 30000);

it('a repo with no list answers the limit as an error the renderer reads the reset from (spec/pull-requests-and-ci#github-limit)', async () => {
	const repo = await fixture();
	repo.github.limited = true;
	const [one] = await repo.read();
	expect(one).toMatchObject({ scopeId: 'one', prs: [], limit: undefined });
	expect(githubLimitReset(one!.error ?? '')).toBe(repo.github.reset);
}, 30000);
