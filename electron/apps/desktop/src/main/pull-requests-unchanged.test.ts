import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Forge, forgetGitHubLimits, type GhResult } from '@brigadir/forge';
import { gitText } from '@brigadir/git';
import { PullRequests } from './pull-requests';
import type { Changes } from './changes';

/**
 * spec/pull-requests-and-ci#unchanged-check: before a background read of a repo's list, main asks GitHub's REST API with the last tags whether
 * the latest PR or the checks of a waiting head changed; all `304` answer the last list without the GraphQL query. The fake `gh` keeps a tag per
 * REST path (`"v1"` unless set) and answers `304` to that tag; its GraphQL list answers the PRs in `github.prs`.
 */
const roots: string[] = [];
beforeEach(() => forgetGitHubLimits());
afterEach(async () => {
	vi.useRealTimers();
	for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

type FakePR = {
	number: number;
	head: string;
	checks: 'SUCCESS' | 'PENDING' | null;
	updatedAt?: string;
};
const latest = 'repos/acme/one/pulls?state=all&sort=updated&direction=desc&per_page=1',
	suites = (head: string) => `repos/acme/one/commits/${head}/check-suites?per_page=100`,
	status = (head: string) => `repos/acme/one/commits/${head}/status`;

async function fixture() {
	const dir = await mkdtemp(join(tmpdir(), 'brigadir-pr-unchanged-'));
	roots.push(dir);
	const path = join(dir, 'one');
	await mkdir(path);
	await gitText(path, ['init', '-b', 'main']);
	await gitText(path, ['remote', 'add', 'origin', 'https://github.com/acme/one.git']);
	const scope = {
		id: 'one',
		name: 'one',
		path,
		kind: 'root' as const,
		branch: null,
		selected: true,
	};
	const github = {
		prs: [{ number: 1, head: 'a'.repeat(40), checks: 'SUCCESS' }] as FakePR[],
		/** The tag of each REST path; a path not here has `"v1"`. */
		etags: new Map<string, string>(),
		/** REST paths that fail. */
		failing: new Set<string>(),
	};
	const calls: string[][] = [];
	const forge = new Forge(async (_, args): Promise<GhResult> => {
		calls.push(args);
		if (args[0] === 'auth') return { code: 0, stdout: '', stderr: '' };
		if (args[0] === 'repo')
			return {
				code: 0,
				stdout: JSON.stringify({
					nameWithOwner: 'acme/one',
					url: 'https://github.com/acme/one',
					defaultBranchRef: { name: 'main' },
				}),
				stderr: '',
			};
		if (args[0] === 'api' && args[1] === '-i') {
			const path = args.at(-1)!,
				tag = args.includes('-H')
					? args[args.indexOf('-H') + 1]!.replace(/^If-None-Match: /, '')
					: null,
				etag = github.etags.get(path) ?? '"v1"';
			if (github.failing.has(path))
				return {
					code: 1,
					stdout: 'HTTP/2.0 502 Bad Gateway\r\n\r\n',
					stderr: 'gh: Bad Gateway (HTTP 502)',
				};
			if (tag === etag)
				return {
					code: 1,
					stdout: `HTTP/2.0 304 Not Modified\r\nEtag: ${etag}\r\n\r\n`,
					stderr: 'gh: HTTP 304',
				};
			return { code: 0, stdout: `HTTP/2.0 200 OK\r\nEtag: ${etag}\r\n\r\n[]`, stderr: '' };
		}
		if (args[1] !== 'graphql') throw new Error(`unexpected gh ${args.join(' ')}`);
		const at = new Date().toISOString();
		return {
			code: 0,
			stdout: JSON.stringify({
				data: {
					viewer: { login: 'me' },
					rateLimit: {
						cost: 1,
						remaining: 4000,
						resetAt: new Date(Date.now() + 1_800_000).toISOString(),
					},
					repository: {
						open: {
							nodes: github.prs.map((pr) => ({
								number: pr.number,
								title: `PR ${pr.number}`,
								url: `https://github.com/acme/one/pull/${pr.number}`,
								state: 'OPEN',
								isDraft: false,
								author: { login: 'octo' },
								headRefName: `feature-${pr.number}`,
								baseRefName: 'main',
								headRefOid: pr.head,
								createdAt: at,
								updatedAt: pr.updatedAt ?? at,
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
								commits: {
									nodes: pr.checks ? [{ commit: { statusCheckRollup: { state: pr.checks } } }] : [],
								},
							})),
						},
						closed: { nodes: [] },
					},
				},
			}),
			stderr: '',
		};
	});
	const prs = new PullRequests(join(dir, 'data'), forge, {} as Changes);
	vi.spyOn(prs, 'scopes').mockResolvedValue([scope]);
	let mark = 0;
	return {
		github,
		/** The PR numbers and check states the repo answered. */
		read: async (fresh = false) =>
			(await prs.list('project', null, fresh)).repos.flatMap((repo) => {
				expect(repo.error).toBeNull();
				return repo.prs.map((pr) => [pr.number, pr.checks]);
			}),
		lists: () => calls.filter((args) => args[1] === 'graphql').length,
		/** The REST checks since the last call: path and the tag it was sent with. */
		checks: () => {
			const since = calls.slice(mark);
			mark = calls.length;
			return since
				.filter((args) => args[1] === '-i')
				.map((args) => [args.at(-1), args.includes('-H') ? args[args.indexOf('-H') + 1] : null]);
		},
	};
}
function clock() {
	const start = Date.now();
	vi.useFakeTimers({ toFake: ['Date'], now: start });
	return (ms: number) => vi.setSystemTime(start + ms);
}

it('a background read past the 20 s cache whose checks all answer 304 asks no GraphQL and answers the last list', async () => {
	const at = clock(),
		repo = await fixture();
	expect(await repo.read()).toEqual([[1, 'pass']]);
	expect(repo.lists()).toBe(1);
	// The first read takes the tag of the latest PR; a PR with passed checks is not asked about.
	expect(repo.checks()).toEqual([[latest, null]]);
	repo.github.prs = [{ number: 2, head: 'b'.repeat(40), checks: 'SUCCESS' }];
	for (const ms of [21_000, 42_000, 600_000]) {
		at(ms);
		expect(await repo.read()).toEqual([[1, 'pass']]);
		expect(repo.checks()).toEqual([[latest, 'If-None-Match: "v1"']]);
	}
	expect(repo.lists()).toBe(1);
}, 30000);

it('a new tag of the latest PR reads the list, and the next round asks with that tag', async () => {
	const at = clock(),
		repo = await fixture();
	await repo.read();
	repo.checks();
	repo.github.prs = [{ number: 2, head: 'b'.repeat(40), checks: 'SUCCESS' }];
	repo.github.etags.set(latest, '"v2"');
	at(21_000);
	expect(await repo.read()).toEqual([[2, 'pass']]);
	expect(repo.lists()).toBe(2);
	expect(repo.checks()).toEqual([[latest, 'If-None-Match: "v1"']]);
	at(42_000);
	expect(await repo.read()).toEqual([[2, 'pass']]);
	expect(repo.checks()).toEqual([[latest, 'If-None-Match: "v2"']]);
	expect(repo.lists()).toBe(2);
}, 30000);

it("a pending PR's head is asked for its check suites and status; a change there reads the list", async () => {
	const at = clock(),
		repo = await fixture(),
		head = 'c'.repeat(40),
		done = 'd'.repeat(40);
	repo.github.prs = [
		{ number: 1, head, checks: 'PENDING' },
		{ number: 2, head: done, checks: 'SUCCESS' },
	];
	expect(await repo.read()).toEqual([
		[1, 'pending'],
		[2, 'pass'],
	]);
	expect(repo.checks()).toEqual(
		expect.arrayContaining([
			[latest, null],
			[suites(head), null],
			[status(head), null],
		])
	);
	at(21_000);
	expect(await repo.read()).toEqual([
		[1, 'pending'],
		[2, 'pass'],
	]);
	const asked = repo.checks();
	expect(asked).toHaveLength(3);
	expect(asked).toEqual(
		expect.arrayContaining([
			[latest, 'If-None-Match: "v1"'],
			[suites(head), 'If-None-Match: "v1"'],
			[status(head), 'If-None-Match: "v1"'],
		])
	);
	expect(repo.lists()).toBe(1);
	// A status lands on the head: its tag moves, the list is read.
	repo.github.prs = [
		{ number: 1, head, checks: 'SUCCESS' },
		{ number: 2, head: done, checks: 'SUCCESS' },
	];
	repo.github.etags.set(status(head), '"s2"');
	at(42_000);
	expect(await repo.read()).toEqual([
		[1, 'pass'],
		[2, 'pass'],
	]);
	expect(repo.lists()).toBe(2);
	// Its checks are done: from now on only the latest PR is asked.
	repo.checks();
	at(63_000);
	await repo.read();
	expect(repo.checks()).toEqual([[latest, 'If-None-Match: "v1"']]);
	expect(repo.lists()).toBe(2);
}, 30000);

it('a check suite change of a pending head reads the list too', async () => {
	const at = clock(),
		repo = await fixture(),
		head = 'c'.repeat(40);
	repo.github.prs = [{ number: 1, head, checks: 'PENDING' }];
	await repo.read();
	repo.github.etags.set(suites(head), '"s2"');
	at(21_000);
	await repo.read();
	expect(repo.lists()).toBe(2);
}, 30000);

it('a head that starts waiting with a read is tagged just after it, and a quiet next round reads nothing', async () => {
	const at = clock(),
		repo = await fixture(),
		head = 'e'.repeat(40);
	await repo.read();
	repo.checks();
	repo.github.prs = [{ number: 1, head, checks: 'PENDING' }];
	repo.github.etags.set(latest, '"v2"');
	at(21_000);
	expect(await repo.read()).toEqual([[1, 'pending']]);
	expect(repo.lists()).toBe(2);
	expect(repo.checks()).toEqual([
		[latest, 'If-None-Match: "v1"'],
		[suites(head), null],
		[status(head), null],
	]);
	at(42_000);
	await repo.read();
	expect(repo.checks()).toEqual(
		expect.arrayContaining([
			[latest, 'If-None-Match: "v2"'],
			[suites(head), 'If-None-Match: "v1"'],
			[status(head), 'If-None-Match: "v1"'],
		])
	);
	expect(repo.lists()).toBe(2);
}, 30000);

it('at most 10 waiting heads of a repo are asked about', async () => {
	const at = clock(),
		repo = await fixture();
	repo.github.prs = Array.from({ length: 12 }, (_, index) => ({
		number: index + 1,
		head: (index + 10).toString(16).padStart(40, '0'),
		checks: 'PENDING' as const,
	}));
	await repo.read();
	expect(repo.checks()).toHaveLength(1 + 10 * 2);
	at(21_000);
	await repo.read();
	const asked = repo.checks();
	expect(asked).toHaveLength(1 + 10 * 2);
	expect(asked.every(([, tag]) => tag === 'If-None-Match: "v1"')).toBe(true);
	expect(repo.lists()).toBe(1);
}, 30000);

it('an open PR with no checks is asked about for 10 minutes after its last change', async () => {
	const at = clock(),
		repo = await fixture(),
		quiet = 'f'.repeat(40),
		old = '9'.repeat(40);
	repo.github.prs = [
		{ number: 1, head: quiet, checks: null, updatedAt: new Date().toISOString() },
		{
			number: 2,
			head: old,
			checks: null,
			updatedAt: new Date(Date.now() - 11 * 60_000).toISOString(),
		},
	];
	await repo.read();
	repo.checks();
	at(21_000);
	await repo.read();
	const asked = repo.checks();
	expect(asked).toEqual(
		expect.arrayContaining([
			[latest, 'If-None-Match: "v1"'],
			[suites(quiet), 'If-None-Match: "v1"'],
			[status(quiet), 'If-None-Match: "v1"'],
		])
	);
	expect(asked).toHaveLength(3);
	// Past 10 minutes it drops out, as the older one did from the start.
	at(10 * 60_000 + 1000);
	await repo.read();
	expect(repo.checks()).toEqual([[latest, 'If-None-Match: "v1"']]);
	expect(repo.lists()).toBe(1);
}, 30000);

it('reads in full 15 minutes after the last full read, even when every check answers 304', async () => {
	const at = clock(),
		repo = await fixture();
	await repo.read();
	repo.github.prs = [
		{ number: 1, head: 'a'.repeat(40), checks: 'SUCCESS' },
		{ number: 2, head: 'b'.repeat(40), checks: 'SUCCESS' },
	];
	at(15 * 60_000 - 21_000);
	expect(await repo.read()).toEqual([[1, 'pass']]);
	expect(repo.lists()).toBe(1);
	at(15 * 60_000);
	expect(await repo.read()).toEqual([
		[1, 'pass'],
		[2, 'pass'],
	]);
	expect(repo.lists()).toBe(2);
	// The full read starts the 15 minutes again.
	at(15 * 60_000 + 21_000);
	await repo.read();
	expect(repo.lists()).toBe(2);
}, 30000);

it('a failed check is not an answer: the list is read', async () => {
	const at = clock(),
		repo = await fixture();
	await repo.read();
	repo.github.failing.add(latest);
	at(21_000);
	await repo.read();
	expect(repo.lists()).toBe(2);
	// While the check fails, every round reads.
	at(42_000);
	await repo.read();
	expect(repo.lists()).toBe(3);
	// Once it answers again, the read with it takes its tag and the next round is free.
	repo.github.failing.clear();
	at(63_000);
	await repo.read();
	at(84_000);
	await repo.read();
	expect(repo.lists()).toBe(4);
}, 30000);

it('a fresh read always reads, and its tags make the next quiet background read free', async () => {
	const at = clock(),
		repo = await fixture();
	await repo.read();
	expect(await repo.read(true)).toEqual([[1, 'pass']]);
	expect(await repo.read(true)).toEqual([[1, 'pass']]);
	expect(repo.lists()).toBe(3);
	at(21_000);
	await repo.read();
	expect(repo.lists()).toBe(3);
	expect(await repo.read(true)).toEqual([[1, 'pass']]);
	expect(repo.lists()).toBe(4);
}, 30000);
