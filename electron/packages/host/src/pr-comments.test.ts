import { describe, expect, it, vi } from 'vitest';
import { agentCommentSignature, type AutonomyAnswerer } from '@brigadir/core';
import { placePrComment, signedBody, type PrCommentDeps, type PrCommentInput } from './pr-comments';

// spec/pull-requests-and-ci#review-posting, spec/autonomy#pr-comments: where a review task's comment goes.
const repository = {
	name: 'fixture/repo',
	url: 'https://github.com/fixture/repo',
	defaultBranch: 'main',
};
const head = 'abcdef1234567890';
const input = (patch: Partial<PrCommentInput> = {}): PrCommentInput => ({
	path: 'src/a.ts',
	side: 'RIGHT',
	line: 9,
	startLine: 7,
	body: '  Null check is missing  ',
	confident: true,
	...patch,
});
function deps(
	patch: {
		answer?: AutonomyAnswerer | Error;
		target?: { cwd: string; repository: typeof repository } | null;
		state?: string | null;
		head?: string | null;
		post?: Error;
	} = {}
) {
	const pullRequestBody = vi.fn(async () => ({
		head: patch.head === undefined ? head : patch.head,
		state: patch.state === undefined ? 'OPEN' : patch.state,
	}));
	const lineComment = vi.fn(async () => {
		if (patch.post) throw patch.post;
		return { id: 4242, url: 'https://github.com/fixture/repo/pull/12#discussion_r4242' };
	});
	const value: PrCommentDeps = {
		answer: async () => {
			if (patch.answer instanceof Error) throw patch.answer;
			return patch.answer ?? 'agent';
		},
		target: async () => (patch.target === undefined ? { cwd: '/repo', repository } : patch.target),
		forge: { pullRequestBody, lineComment },
		taskId: 'task-1',
		now: () => new Date('2026-12-14T10:00:00.000Z'),
	};
	return { value, pullRequestBody, lineComment };
}

describe('placePrComment', () => {
	it('a comment the agent is not sure of is a draft, and GitHub is not asked', async () => {
		const { value, pullRequestBody, lineComment } = deps();
		expect(await placePrComment(value, 12, input({ confident: false }))).toEqual({ kind: 'draft' });
		expect(pullRequestBody).not.toHaveBeenCalled();
		expect(lineComment).not.toHaveBeenCalled();
	});
	it('while the point is the person’s, a confident comment is a draft', async () => {
		const { value, lineComment } = deps({ answer: 'you' });
		expect(await placePrComment(value, 12, input())).toEqual({ kind: 'draft' });
		expect(lineComment).not.toHaveBeenCalled();
	});
	it('settings that cannot be read count as the person’s', async () => {
		const { value, lineComment } = deps({ answer: new Error('EACCES') });
		expect(await placePrComment(value, 12, input())).toEqual({ kind: 'draft' });
		expect(lineComment).not.toHaveBeenCalled();
	});
	it('no known repo of the PR → a draft', async () => {
		const { value, pullRequestBody } = deps({ target: null });
		expect(await placePrComment(value, 12, input())).toEqual({ kind: 'draft' });
		expect(pullRequestBody).not.toHaveBeenCalled();
	});
	it.each(['MERGED', 'CLOSED', null])('a PR in state %s → a draft', async (state) => {
		const { value, lineComment } = deps({ state });
		expect(await placePrComment(value, 12, input())).toEqual({ kind: 'draft' });
		expect(lineComment).not.toHaveBeenCalled();
	});
	it('an open PR without a head → a draft', async () => {
		const { value, lineComment } = deps({ head: null });
		expect(await placePrComment(value, 12, input())).toEqual({ kind: 'draft' });
		expect(lineComment).not.toHaveBeenCalled();
	});
	it('posts a confident comment on the head with the signature, and records it without the signature', async () => {
		const { value, pullRequestBody, lineComment } = deps();
		const place = await placePrComment(value, 12, input());
		expect(pullRequestBody).toHaveBeenCalledWith('/repo', repository, 12);
		expect(lineComment).toHaveBeenCalledTimes(1);
		expect(lineComment).toHaveBeenCalledWith('/repo', repository, 12, {
			commitId: head,
			path: 'src/a.ts',
			line: 9,
			side: 'RIGHT',
			startLine: 7,
			body: `Null check is missing\n\n${agentCommentSignature}`,
		});
		expect(place.kind).toBe('posted');
		if (place.kind !== 'posted') return;
		expect(place.posted).toMatchObject({
			path: 'src/a.ts',
			side: 'RIGHT',
			line: 9,
			startLine: 7,
			body: 'Null check is missing',
			url: 'https://github.com/fixture/repo/pull/12#discussion_r4242',
			commitId: head,
			at: '2026-12-14T10:00:00.000Z',
			taskId: 'task-1',
			by: 'agent',
		});
		expect(place.posted.body).not.toContain(agentCommentSignature);
		expect(place.posted.id).toMatch(/^[0-9a-f-]{36}$/);
	});
	it('a post GitHub refuses is refused with its reason, without the trailing dot', async () => {
		const { value } = deps({ post: new Error('Line must be part of the diff.') });
		expect(await placePrComment(value, 12, input())).toEqual({
			kind: 'refused',
			reason: 'Line must be part of the diff',
		});
	});
	it('a failed read of the PR is refused too, and an empty reason gets a plain one', async () => {
		const { value, pullRequestBody } = deps();
		pullRequestBody.mockRejectedValueOnce(new Error('network unavailable'));
		expect(await placePrComment(value, 12, input())).toEqual({
			kind: 'refused',
			reason: 'network unavailable',
		});
		const blank = deps({ post: new Error('  ') });
		expect(await placePrComment(blank.value, 12, input())).toEqual({
			kind: 'refused',
			reason: 'GitHub request failed',
		});
	});
	it('signedBody: the trimmed text, an empty line, then the signature', () => {
		expect(signedBody('  Fix it \n')).toBe(`Fix it\n\n${agentCommentSignature}`);
	});
});
it('keeps a supervised comment private if the head moved before posting', async () => {
	const { value, lineComment } = deps();
	expect(await placePrComment({ ...value, expectedHead: 'other' }, 12, input())).toEqual({
		kind: 'draft',
	});
	expect(lineComment).not.toHaveBeenCalled();
});
