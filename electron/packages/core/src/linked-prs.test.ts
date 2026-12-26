import { expect, it } from 'vitest';
import { linkedPRs } from './linked-prs';
import type { PRRef } from './forge';
import type { PullRequestSummary, RepoPullRequests } from './pull-requests';

const ref = (repo: string, number: number, state: PRRef['state'] = 'OPEN'): PRRef => ({
	number,
	url: `https://github.com/acme/${repo}/pull/${number}`,
	title: repo,
	state,
	head: 'work',
	base: 'main',
});
const repo = (scopeId: string, parent?: string, prs: Partial<PullRequestSummary>[] = []) =>
	({
		scopeId,
		name: scopeId,
		repository: null,
		prs,
		error: null,
		...(parent ? { parent } : {}),
	}) as RepoPullRequests;
const repos = [repo('app'), repo('kit', 'app'), repo('icons', 'kit'), repo('api')];

it('puts a submodule before its parent and keeps the order of the repos (spec/pull-requests-and-ci#linked-prs)', () => {
	const list = linkedPRs(
		{
			pullRequests: {
				app: ref('app', 1),
				api: ref('api', 2),
				kit: ref('kit', 3),
				icons: ref('icons', 4),
			},
		},
		repos
	);
	expect(list.map((pr) => pr.scopeId)).toEqual(['icons', 'kit', 'app', 'api']);
	expect(list.map((pr) => pr.first)).toEqual([[], ['icons'], ['icons', 'kit'], []]);
});
it('waits only for open PRs, by the state GitHub gave last', () => {
	const pullRequests = { app: ref('app', 1), kit: ref('kit', 3) };
	expect(linkedPRs({ pullRequests }, repos)[1]!.first).toEqual(['kit']);
	const read = [repo('app'), repo('kit', 'app', [{ number: 3, state: 'MERGED' }])];
	expect(linkedPRs({ pullRequests }, read)[1]!.first).toEqual([]);
	expect(linkedPRs({ pullRequests }, read)[0]!.state).toBe('MERGED');
});
it('links nothing with one PR or the same PR from two checkouts', () => {
	expect(linkedPRs({ pullRequests: { app: ref('app', 1) } }, repos)).toEqual([]);
	expect(linkedPRs({ pullRequests: { app: ref('app', 1), wt: ref('app', 1) } }, repos)).toEqual([]);
	expect(
		linkedPRs({ pullRequests: { app: ref('app', 1), api: ref('api', 2) } }, undefined)
	).toHaveLength(2);
});
