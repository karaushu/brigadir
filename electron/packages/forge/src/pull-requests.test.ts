import { expect, it } from 'vitest';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { prCounts, prGroups, mergeBlock } from '@brigadir/core';
import { Forge, ghCommand, parseIssues } from './index';
const repository = {
	name: 'fixture/repo',
	url: 'https://github.com/fixture/repo',
	defaultBranch: 'main',
};
async function forgeWith(state: object) {
	const dir = await mkdtemp(join(tmpdir(), 'brigadir-gh-')),
		file = join(dir, 'gh.json');
	await writeFile(file, JSON.stringify(state));
	process.env.BRIGADIR_TEST_GH_STATE = file;
	return new Forge(ghCommand(process.execPath, [resolve(__dirname, '../fixtures/gh.mjs')]));
}
const day = 86_400_000,
	ago = (days: number) => new Date(Date.now() - days * day).toISOString();
it('reads open and recently closed PRs, marks mine and the ones waiting for me', async () => {
	const forge = await forgeWith({
		viewer: 'me',
		pullRequests: [
			{
				number: 421,
				title: 'Loyalty 1+1',
				author: 'mk',
				requested: ['me'],
				comments: 4,
				checks: 'PENDING',
				updatedAt: ago(0.01),
			},
			{
				number: 419,
				title: 'Orders: export',
				author: 'me',
				reviewDecision: 'APPROVED',
				checks: 'SUCCESS',
				updatedAt: ago(0.1),
			},
			{
				number: 416,
				title: 'Bump',
				author: 'bot',
				isDraft: true,
				checks: 'FAILURE',
				updatedAt: ago(1),
			},
			{
				number: 414,
				title: 'Import',
				author: 'me',
				state: 'MERGED',
				closedAt: ago(3),
				updatedAt: ago(3),
			},
			{
				number: 400,
				title: 'Old',
				author: 'me',
				state: 'CLOSED',
				closedAt: ago(20),
				updatedAt: ago(20),
			},
		],
	});
	const { viewer, prs } = await forge.pullRequests('/tmp', repository);
	expect(viewer).toBe('me');
	expect(prs.find((pr) => pr.number === 421)).toMatchObject({
		waiting: true,
		mine: false,
		comments: 4,
		checks: 'pending',
		reviewers: [{ login: 'me', state: 'REQUESTED' }],
	});
	expect(prs.find((pr) => pr.number === 416)?.state).toBe('DRAFT');
	expect(prCounts(prs)).toEqual({ open: 3, closed: 1, waiting: true });
	expect(prGroups(prs).map((group) => [group.group, group.prs.map((pr) => pr.number)])).toEqual([
		['waiting', [421]],
		['mine', [419]],
		['others', [416]],
		['closed', [414]],
	]);
});
it('reads a PR with threads, files, commits and checks, and says why it cannot be merged', async () => {
	const forge = await forgeWith({
		viewer: 'me',
		pullRequests: [
			{
				number: 421,
				title: 'Loyalty',
				author: 'mk',
				mergeState: 'BLOCKED',
				reviewDecision: 'REVIEW_REQUIRED',
				approvals: 1,
				threads: [
					{
						path: 'src/a.ts',
						line: 12,
						comments: [
							{ author: 'mk', body: 'Why?' },
							{ author: 'me', body: 'Because.' },
						],
					},
				],
				files: [{ path: 'src/a.ts', additions: 3, deletions: 1, viewed: true }],
				commitList: [{ sha: 'a'.repeat(40), subject: 'Add rule', author: 'mk' }],
				checkRuns: [
					{ name: 'unit' },
					{ name: 'e2e', conclusion: 'FAILURE' },
					{ name: 'lint', status: 'IN_PROGRESS', conclusion: null },
				],
			},
		],
	});
	const detail = await forge.pullRequestDetail('/tmp', repository, 421);
	expect(detail.threads[0]).toMatchObject({ path: 'src/a.ts', line: 12, resolved: false });
	expect(detail.threads[0]!.comments).toHaveLength(2);
	expect(detail.files[0]).toMatchObject({ viewed: true, additions: 3 });
	expect(detail.commits[0]?.subject).toBe('Add rule');
	expect(detail.checks.map((check) => check.state)).toEqual(['pass', 'fail', 'pending']);
	expect(detail.summary.checks).toBe('fail');
	expect(detail.mergeMethods).toEqual(['squash', 'merge']);
	expect(detail.defaultMergeMethod).toBe('squash');
	expect(detail.requiredApprovals).toBe(1);
	expect(mergeBlock(detail)).toBe('checks');
	expect(mergeBlock({ ...detail, mergeState: 'CLEAN' })).toBeNull();
});
it('turns a network failure into an error, never into an empty list', async () => {
	const forge = await forgeWith({ graphqlError: true });
	await expect(forge.pullRequests('/tmp', repository)).rejects.toThrow('network');
});
it('names GitHub’s reason for a rejected write, not only the HTTP status (spec/pull-requests-and-ci#review-drafts)', async () => {
	const body = {
		message: 'Unprocessable Entity',
		errors: ['Review Can not request changes on your own pull request'],
		documentation_url: 'https://docs.github.com/rest',
		status: '422',
	};
	const forge = new Forge(async () => ({
		code: 1,
		stdout: JSON.stringify(body),
		stderr: 'gh: Unprocessable Entity (HTTP 422)\n',
	}));
	await expect(
		forge.submitReview('/tmp', repository, 7, {
			event: 'REQUEST_CHANGES',
			body: '',
			commitId: 'abc',
			comments: [],
		})
	).rejects.toThrow(
		'Review Can not request changes on your own pull request (Unprocessable Entity (HTTP 422))'
	);
	const plain = new Forge(async () => ({
		code: 1,
		stdout: '',
		stderr: 'gh: Not Found (HTTP 404)\n',
	}));
	await expect(plain.reply('/tmp', repository, 7, 1, 'Yes')).rejects.toThrow(
		'gh: Not Found (HTTP 404)'
	);
});
it('takes a draft PR out of draft with one GraphQL mutation (spec/pull-requests-and-ci#merge-card)', async () => {
	const calls: string[][] = [];
	const forge = new Forge(async (_, args) => {
		calls.push(args);
		return {
			code: 0,
			stdout:
				'{"data":{"markPullRequestReadyForReview":{"pullRequest":{"id":"PR_7","isDraft":false}}}}',
			stderr: '',
		};
	});
	await forge.markReady('/tmp', 'PR_7');
	expect(calls).toHaveLength(1);
	expect(calls[0]!.find((arg) => arg.startsWith('query='))).toContain(
		'markPullRequestReadyForReview(input:{pullRequestId:$pr})'
	);
	expect(calls[0]).toContain('pr=PR_7');
	const failing = new Forge(async () => ({
		code: 0,
		stdout: '{"errors":[{"message":"Pull request is not a draft"}]}',
		stderr: '',
	}));
	await expect(failing.markReady('/tmp', 'PR_7')).rejects.toThrow('Pull request is not a draft');
});
it('a draft keeps «Merge PR» off even when GitHub says CLEAN, and every block has its words (spec/pull-requests-and-ci#merge-card)', async () => {
	const { mergeBlockLabels, t } = await import('@brigadir/core');
	const detail = {
		mergeState: 'CLEAN' as const,
		mergeable: 'MERGEABLE' as const,
		canMerge: true,
		checks: [],
		summary: { state: 'DRAFT' as const, reviewDecision: null },
	} as unknown as Parameters<typeof mergeBlock>[0];
	expect(mergeBlock(detail)).toBe('draft');
	expect(mergeBlock({ ...detail, summary: { ...detail.summary, state: 'OPEN' } })).toBeNull();
	for (const label of Object.values(mergeBlockLabels)) expect(t('uk', label)).not.toBe(label);
});
it('the list summary carries the merge state from `mergeable` and `mergeStateStatus` (spec/sidebar#pr-line)', async () => {
	const { summary } = await import('./pull-requests');
	const raw = (extra: Record<string, unknown>) => ({
		number: 7,
		title: 'Cart',
		url: 'https://github.com/fixture/repo/pull/7',
		state: 'OPEN',
		author: { login: 'me' },
		headRefName: 'feature-7',
		baseRefName: 'main',
		updatedAt: '2026-12-10T00:00:00Z',
		...extra,
	});
	const merge = (extra: Record<string, unknown>) => summary(raw(extra), 'me').merge;
	// A conflict wins over whatever the status says.
	expect(merge({ mergeable: 'CONFLICTING', mergeStateStatus: 'BLOCKED' })).toBe('conflict');
	expect(merge({ mergeable: 'CONFLICTING', mergeStateStatus: 'CLEAN' })).toBe('conflict');
	expect(merge({ mergeable: 'CONFLICTING' })).toBe('conflict');
	expect(merge({ mergeable: 'UNKNOWN', mergeStateStatus: 'DIRTY' })).toBe('conflict');
	expect(merge({ mergeable: 'MERGEABLE', mergeStateStatus: 'BEHIND' })).toBe('behind');
	expect(merge({ mergeable: 'MERGEABLE', mergeStateStatus: 'BLOCKED' })).toBe('blocked');
	for (const status of ['CLEAN', 'HAS_HOOKS', 'UNSTABLE'])
		expect(merge({ mergeable: 'MERGEABLE', mergeStateStatus: status })).toBe('clean');
	// Still computing, a draft, or a field the query did not get: unknown.
	for (const status of ['UNKNOWN', 'DRAFT', null, undefined, 42])
		expect(merge({ mergeable: 'UNKNOWN', mergeStateStatus: status })).toBe('unknown');
	expect(merge({})).toBe('unknown');
});
it('the list query asks GitHub for the merge state, and the read list carries it (spec/pull-requests-and-ci#reading-and-refresh)', async () => {
	const { listQuery } = await import('./pull-requests');
	expect(listQuery).toMatch(/\bmergeable\b/);
	expect(listQuery).toMatch(/\bmergeStateStatus\b/);
	const forge = await forgeWith({
		viewer: 'me',
		pullRequests: [
			{ number: 1, title: 'Conflict', mergeable: 'CONFLICTING', mergeState: 'DIRTY' },
			{ number: 2, title: 'Behind', mergeState: 'BEHIND' },
			{ number: 3, title: 'Clean', mergeState: 'CLEAN' },
			{ number: 4, title: 'Blocked' },
		],
	});
	const { prs } = await forge.pullRequests('/tmp', repository);
	expect(Object.fromEntries(prs.map((pr) => [pr.number, pr.merge]))).toEqual({
		1: 'conflict',
		2: 'behind',
		3: 'clean',
		4: 'blocked',
	});
});
it('the list summary carries when the PR was opened, when GitHub says it (spec/sidebar#pr-line)', async () => {
	const { summary, listQuery } = await import('./pull-requests');
	expect(listQuery).toMatch(/\bcreatedAt\b/);
	const raw = (extra: Record<string, unknown>) => ({
		number: 7,
		title: 'Cart',
		url: 'https://github.com/fixture/repo/pull/7',
		state: 'OPEN',
		author: { login: 'me' },
		headRefName: 'feature-7',
		baseRefName: 'main',
		updatedAt: '2026-12-10T00:00:00Z',
		...extra,
	});
	expect(summary(raw({ createdAt: '2026-12-01T10:00:00Z' }), 'me').createdAt).toBe(
		'2026-12-01T10:00:00Z'
	);
	expect(summary(raw({}), 'me')).not.toHaveProperty('createdAt');
	for (const value of [null, 42, { at: 'x' }, 'x'.repeat(65)])
		expect(summary(raw({ createdAt: value }), 'me')).not.toHaveProperty('createdAt');
	expect(summary(raw({ createdAt: 'x'.repeat(64) }), 'me').createdAt).toHaveLength(64);
});
it('reads the head commit’s GitHub Actions runs that wait for approval, and still lets an UNSTABLE PR merge (spec/pull-requests-and-ci#approve-workflows)', async () => {
	const fixture = ghCommand(process.execPath, [resolve(__dirname, '../fixtures/gh.mjs')]);
	await forgeWith({
		viewer: 'me',
		pullRequests: [
			{ number: 9, title: 'Release', author: 'github-actions', mergeState: 'UNSTABLE' },
		],
	});
	const suite = (conclusion: string, slug: string, databaseId: unknown, name?: string) => ({
		conclusion,
		app: { slug },
		workflowRun: { databaseId, workflow: name === undefined ? null : { name } },
	});
	// The shape GitHub answers for a release PR opened by github-actions[bot]: no checks, one suite waiting.
	const forge = new Forge(async (cwd, args, input) => {
		const result = await fixture(cwd, args, input),
			value = JSON.parse(result.stdout);
		const pr = value.data?.repository?.pullRequest;
		if (pr)
			pr.lastCommit = {
				nodes: [
					{
						commit: {
							statusCheckRollup: null,
							checkSuites: {
								nodes: [
									suite('ACTION_REQUIRED', 'github-actions', 49246286982, 'CI'),
									suite('ACTION_REQUIRED', 'github-actions', 11),
									suite('SUCCESS', 'github-actions', 12, 'Lint'),
									suite('ACTION_REQUIRED', 'some-other-app', 13, 'Other'),
									suite('ACTION_REQUIRED', 'github-actions', 0, 'Zero'),
									suite('ACTION_REQUIRED', 'github-actions', '14', 'Text'),
									suite('ACTION_REQUIRED', 'github-actions', 1.5, 'Half'),
									{ conclusion: 'ACTION_REQUIRED', app: { slug: 'github-actions' } },
									null,
								],
							},
						},
					},
				],
			};
		return { ...result, stdout: JSON.stringify(value) };
	});
	const detail = await forge.pullRequestDetail('/tmp', repository, 9);
	expect(detail.awaitingRuns).toEqual([
		{ id: 49246286982, workflow: 'CI' },
		{ id: 11, workflow: null },
	]);
	expect(detail.checks).toEqual([]);
	expect(detail.mergeState).toBe('UNSTABLE');
	expect(mergeBlock(detail)).toBeNull();
	// No suites, or no last commit at all: nothing waits.
	const plain = await (
		await forgeWith({ viewer: 'me', pullRequests: [{ number: 9, title: 'Plain', author: 'mk' }] })
	).pullRequestDetail('/tmp', repository, 9);
	expect(plain.awaitingRuns).toEqual([]);
});
it('the list summary carries the head commit (spec/pull-requests-and-ci#review-watch)', async () => {
	const { summary, listQuery } = await import('./pull-requests');
	expect(listQuery).toMatch(/\bheadRefOid\b/);
	const raw = (extra: Record<string, unknown>) => ({
		number: 7,
		title: 'Cart',
		url: 'https://github.com/fixture/repo/pull/7',
		state: 'OPEN',
		author: { login: 'me' },
		headRefName: 'feature-7',
		baseRefName: 'main',
		updatedAt: '2026-12-10T00:00:00Z',
		...extra,
	});
	const sha = 'a'.repeat(40);
	expect(summary(raw({ headRefOid: sha }), 'me').headSha).toBe(sha);
	const submittedAt = '2026-12-10T00:00:00Z';
	const own = { author: { login: 'me' }, state: 'APPROVED', submittedAt, commit: { oid: sha } };
	expect(summary(raw({ latestReviews: { nodes: [own] } }), 'me')).toMatchObject({
		viewerVerdict: submittedAt,
		viewerVerdictHead: sha,
	});
	expect(summary(raw({}), 'me')).not.toHaveProperty('headSha');
	for (const value of [null, 42, 'main', 'ABCDEF1', 'abc', 'a'.repeat(65)])
		expect(summary(raw({ headRefOid: value }), 'me')).not.toHaveProperty('headSha');
});

it('marks only truncated open lists and normalizes comment provenance without sending bodies', async () => {
	const { parseList } = await import('./pull-requests');
	const node = {
		number: 1,
		title: 'T',
		url: 'https://github.com/x/y/pull/1',
		state: 'OPEN',
		headRefName: 'b',
		baseRefName: 'main',
		updatedAt: 'now',
		recent: {
			nodes: [
				{ id: '1', createdAt: '1', author: { login: 'ci', __typename: 'Bot' } },
				{
					id: '2',
					createdAt: '2',
					author: { login: 'me' },
					body: 'note\\n\\n— agent review (Brigadir)',
				},
				{ id: '3', createdAt: '3', author: { login: 'me' }, body: 'hello' },
			],
		},
	};
	const value = {
		data: {
			viewer: { login: 'me' },
			repository: {
				open: { pageInfo: { hasNextPage: false }, nodes: [node] },
				closed: { pageInfo: { hasNextPage: true }, nodes: [] },
			},
		},
	};
	const result = parseList(value);
	expect(result.partial).toBeFalsy();
	expect(result.prs[0]?.recentComments).toMatchObject([
		{ bot: true },
		{ fromTask: true },
		{ fromTask: false },
	]);
	expect(JSON.stringify(result)).not.toContain('hello');
	value.data.repository.open.pageInfo.hasNextPage = true;
	expect(parseList(value).partial).toBe(true);
});

it('reads open issues with the labels they still have and when each was last added (spec/bots#issue-events)', () => {
	const label = (name: string, createdAt: string) => ({ createdAt, label: { name } });
	const node = {
		number: 7,
		title: 'Checkout',
		url: 'https://github.com/x/y/issues/7',
		createdAt: '2026-12-01T10:00:00Z',
		body: 'x'.repeat(9000),
		author: { login: 'sentry', __typename: 'Bot' },
		labels: { nodes: [{ name: 'bug' }] },
		timelineItems: {
			nodes: [
				label('bug', '2026-12-01T10:00:00Z'),
				label('gone', '2026-12-01T10:01:00Z'),
				label('bug', '2026-12-01T10:02:00Z'),
			],
		},
	};
	const [issue] = parseIssues({ data: { repository: { issues: { nodes: [node] } } } });
	expect(issue).toMatchObject({
		author: 'sentry',
		botAuthor: true,
		labels: ['bug'],
		labeled: [{ name: 'bug', at: '2026-12-01T10:02:00Z' }],
	});
	expect(issue!.text).toHaveLength(8000);
	expect(() => parseIssues({ data: { repository: null } })).toThrow();
});
