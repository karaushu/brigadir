import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { githubLimitReset } from '@brigadir/core';
import {
	Forge,
	ForgeError,
	ForgeLimit,
	forgetGitHubLimits,
	githubPoints,
	type GhResult,
	type GhRunner,
} from './index';

/**
 * spec/pull-requests-and-ci#github-limit: a `gh` call GitHub's limit stopped stops that API in the whole process until GitHub's reset; the other API
 * keeps working. The fake runner counts every spawn.
 */
const repository = {
		name: 'fixture/repo',
		url: 'https://github.com/fixture/repo',
		defaultBranch: 'main',
	},
	ref = {
		number: 12,
		url: 'https://github.com/fixture/repo/pull/12',
		title: 'A change',
		state: 'OPEN',
		headRefName: 'feature',
		baseRefName: 'main',
		mergeable: 'MERGEABLE',
	};
const ok = (value: unknown): GhResult => ({ code: 0, stdout: JSON.stringify(value), stderr: '' }),
	list = (rateLimit?: unknown) =>
		ok({
			data: {
				viewer: { login: 'me' },
				...(rateLimit ? { rateLimit } : {}),
				repository: { open: { nodes: [] }, closed: { nodes: [] } },
			},
		}),
	graphqlLimit: GhResult = {
		code: 1,
		stdout: '',
		stderr: 'GraphQL: API rate limit already exceeded for user ID 1.',
	},
	/** `gh api -i` prints the status line and headers before the body, for an error too. */
	restLimit: GhResult = {
		code: 1,
		stdout:
			'HTTP/2.0 403 Forbidden\r\nX-Ratelimit-Remaining: 0\r\n\r\n{"message":"API rate limit exceeded for user ID 1."}',
		stderr: 'gh: API rate limit exceeded for user ID 1. (HTTP 403)',
	},
	rateLimit = (graphql: object, core: object = { remaining: 5000, reset: 0 }) =>
		ok({ resources: { core, graphql } });
const seconds = () => Math.round(Date.now() / 1000);
/**
 * The key of a call: its first two arguments (`api graphql`, `api rate_limit`, `pr view`, `repo view`, `auth status`), and for a REST read
 * `gh api -i [-H …] <path>` (spec/pull-requests-and-ci#unchanged-check) `api <path>`, so `api user`.
 */
const keyOf = (args: readonly string[]) =>
	args[0] === 'api' && args[1] === '-i' ? `api ${args.at(-1)}` : `${args[0]} ${args[1]}`;
/** Answers by the key of the call, else by its first argument. */
function fake(answers: Record<string, () => GhResult>) {
	const calls: string[][] = [];
	const run: GhRunner = async (_, args) => {
		calls.push(args);
		const answer = answers[keyOf(args)] ?? answers[args[0]!];
		if (!answer) throw new Error(`unexpected gh ${args.join(' ')}`);
		return answer();
	};
	return {
		calls,
		run,
		spawned: (key: string) => calls.filter((args) => keyOf(args) === key).length,
	};
}
beforeEach(() => forgetGitHubLimits());
afterEach(() => vi.useRealTimers());

it('a GraphQL limit reads its reset from rate_limit and stops GraphQL in every Forge without spawning, while REST and auth keep working', async () => {
	const reset = seconds() + 1800;
	let graphql = () => graphqlLimit;
	const gh = fake({
		'api graphql': () => graphql(),
		'api rate_limit': () =>
			rateLimit({ remaining: 0, reset }, { remaining: 4000, reset: reset + 99 }),
		'api user': () => ok({ login: 'me' }),
		'pr view': () => ok(ref),
		'repo view': () => ok({}),
		auth: () => ({ code: 0, stdout: '', stderr: '' }),
	});
	const forge = new Forge(gh.run);
	const error = await forge.pullRequests('/tmp', repository).catch((caught: unknown) => caught);
	expect(error).toBeInstanceOf(ForgeLimit);
	expect(error).toBeInstanceOf(ForgeError);
	expect((error as ForgeLimit).resetsAt).toBe(reset);
	expect(githubLimitReset((error as Error).message)).toBe(reset);
	expect(gh.calls.map(keyOf)).toEqual(['api graphql', 'api rate_limit']);
	// The limit belongs to the process: another Forge stops too, before spawning anything.
	graphql = () => list();
	const other = new Forge(gh.run),
		before = gh.calls.length;
	for (const call of [
		() => other.pullRequests('/tmp', repository),
		() => forge.pullRequestDetail('/tmp', repository, 12),
		() => other.details('/tmp', repository, 12),
		() => other.repository('/tmp', repository.url),
	])
		await expect(call()).rejects.toMatchObject({ resetsAt: reset });
	expect(gh.calls.length).toBe(before);
	// REST and `gh auth` spend no GraphQL points.
	expect(await other.viewer('/tmp')).toBe('me');
	expect(await other.auth('/tmp')).toBe('ready');
	expect(gh.calls.slice(before).map(keyOf)).toEqual(['api user', 'auth status']);
	// The REST read is the conditional one, without a tag the first time.
	expect(gh.calls[before]).toEqual(['api', '-i', 'user']);
});

it('a REST limit stops REST only; GraphQL keeps reading', async () => {
	const reset = seconds() + 900;
	const gh = fake({
		'api user': () => restLimit,
		'api rate_limit': () =>
			rateLimit({ remaining: 3000, reset: reset + 50 }, { remaining: 0, reset }),
		'api graphql': () => list(),
	});
	const forge = new Forge(gh.run);
	await expect(forge.viewer('/tmp')).rejects.toMatchObject({ resetsAt: reset });
	await expect(forge.viewer('/tmp')).rejects.toBeInstanceOf(ForgeLimit);
	expect(gh.spawned('api user')).toBe(1);
	expect((await forge.pullRequests('/tmp', repository)).prs).toEqual([]);
	expect(gh.spawned('api graphql')).toBe(1);
});

it('a limit without a reset (secondary limit, rate_limit unreadable or already reset) waits one minute', async () => {
	const secondary: GhResult = {
		code: 1,
		stdout: '',
		stderr:
			'You have exceeded a secondary rate limit. Please wait a few minutes before you try again.',
	};
	for (const answer of [
		() => rateLimit({ remaining: 3000, reset: seconds() + 3000 }),
		() => ({ code: 1, stdout: '', stderr: 'network connection failed' }),
		() => ({ code: 0, stdout: 'not json', stderr: '' }),
		() => rateLimit({ remaining: 0, reset: seconds() - 10 }),
	]) {
		forgetGitHubLimits();
		const gh = fake({ 'api graphql': () => secondary, 'api rate_limit': answer }),
			start = seconds();
		const error = await new Forge(gh.run)
			.pullRequests('/tmp', repository)
			.catch((caught: unknown) => caught);
		expect(error).toBeInstanceOf(ForgeLimit);
		expect((error as ForgeLimit).resetsAt).toBeGreaterThanOrEqual(start + 59);
		expect((error as ForgeLimit).resetsAt).toBeLessThanOrEqual(seconds() + 61);
	}
});

it('calls run again once the reset has passed', async () => {
	const now = Date.now();
	vi.useFakeTimers({ toFake: ['Date'], now });
	const reset = Math.round(now / 1000) + 600;
	let graphql = () => graphqlLimit;
	const gh = fake({
		'api graphql': () => graphql(),
		'api rate_limit': () => rateLimit({ remaining: 0, reset }),
	});
	const forge = new Forge(gh.run);
	await expect(forge.pullRequests('/tmp', repository)).rejects.toBeInstanceOf(ForgeLimit);
	graphql = () => list();
	vi.setSystemTime(now + 599_000);
	await expect(forge.pullRequests('/tmp', repository)).rejects.toBeInstanceOf(ForgeLimit);
	expect(gh.spawned('api graphql')).toBe(1);
	vi.setSystemTime(now + 601_000);
	expect((await forge.pullRequests('/tmp', repository)).viewer).toBe('me');
	expect((await forge.pullRequests('/tmp', repository)).viewer).toBe('me');
	expect(gh.spawned('api graphql')).toBe(3);
});

it('keeps the cost and the points left from a GraphQL answer; the points are forgotten past their reset', async () => {
	const resetAt = new Date(Date.now() + 1_200_000).toISOString();
	let answer = () => list({ cost: 7, remaining: 4321, resetAt });
	const forge = new Forge(fake({ 'api graphql': () => answer() }).run);
	expect(githubPoints()).toBeNull();
	expect((await forge.pullRequests('/tmp', repository)).cost).toBe(7);
	const resetsAt = Math.round(Date.parse(resetAt) / 1000);
	expect(githubPoints()).toEqual({ remaining: 4321, resetsAt });
	expect(githubPoints(resetsAt * 1000 + 1)).toBeNull();
	// An answer without rateLimit has no cost and leaves the last count as it was.
	answer = () => list();
	expect((await forge.pullRequests('/tmp', repository)).cost).toBeNull();
	expect(githubPoints()).toEqual({ remaining: 4321, resetsAt });
});

it('only stderr of a failed call is a limit: a check named after the limit, auth status and a successful call with a warning are not', async () => {
	const gh = fake({
		'pr view': () => ok(ref),
		'pr checks': () => ({
			code: 1,
			stdout: JSON.stringify([
				{
					name: 'API rate limit exceeded guard',
					bucket: 'fail',
					link: 'https://github.com/fixture/repo/actions/runs/1',
				},
			]),
			stderr: '',
		}),
		auth: () => ({ code: 1, stdout: '', stderr: 'API rate limit exceeded for user ID 1.' }),
		'api graphql': () => ({ ...list(), stderr: 'warning: API rate limit exceeded soon' }),
		'api rate_limit': () => rateLimit({ remaining: 0, reset: seconds() + 3600 }),
	});
	const forge = new Forge(gh.run);
	expect((await forge.details('/tmp', repository, 12)).checks[0]?.bucket).toBe('fail');
	expect(await forge.auth('/tmp')).toBe('error');
	expect((await forge.pullRequests('/tmp', repository)).viewer).toBe('me');
	expect((await forge.pullRequests('/tmp', repository)).viewer).toBe('me');
	expect(gh.spawned('api rate_limit')).toBe(0);
	expect(gh.spawned('api graphql')).toBe(2);
});
