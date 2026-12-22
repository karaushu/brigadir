import { describe, expect, it } from 'vitest';
import { isProjectMode, liveReviewTask, prPasses, reviewStarted } from './pr-board';
import type { AgentTask } from './workspace';

const pr = { state: 'OPEN', mine: false, waiting: false } as const;

describe('what a list of PRs takes (spec/pull-requests-and-ci#pr-queue)', () => {
	it('passes yours, and only an open PR as waiting for you', () => {
		expect(prPasses(pr, 'all')).toBe(true);
		expect(prPasses(pr, 'mine')).toBe(false);
		expect(prPasses({ ...pr, mine: true }, 'mine')).toBe(true);
		expect(prPasses({ ...pr, waiting: true }, 'waiting')).toBe(true);
		expect(prPasses({ ...pr, state: 'MERGED', waiting: true }, 'waiting')).toBe(false);
	});
	it('calls a review started with a draft, a note or a viewed file', () => {
		expect(reviewStarted(null)).toBe(false);
		expect(reviewStarted({ drafts: 0, note: false, viewed: { n: 0, of: 6 } })).toBe(false);
		expect(reviewStarted({ drafts: 0, note: true, viewed: null })).toBe(true);
		expect(reviewStarted({ drafts: 0, note: false, viewed: { n: 1, of: 6 } })).toBe(true);
	});
	it('reads the filter of the queue and records of an older version', () => {
		expect(isProjectMode({ tab: 'prs', filter: 'mine', project: 'p1' })).toBe(true);
		expect(isProjectMode({ tab: 'tasks', filter: 'all', repo: 'p1/s1' })).toBe(true);
		expect(isProjectMode({ tab: 'prs', filter: 'all', project: 7 })).toBe(false);
	});
});

describe('the live review task of a PR (spec/pull-requests-and-ci#review-with-agent)', () => {
	const task = (over: Partial<AgentTask>): AgentTask =>
		({
			id: 't1',
			projectId: 'p',
			title: 'Review #7',
			status: 'working',
			prReview: { scopeId: 'main-repo', number: 7, mode: 'review', base: 'main', repo: 'mobile' },
			updatedAt: '2026-11-11T10:00:00Z',
			...over,
		}) as AgentTask;
	const pr = { projectId: 'p', number: 7, scopeId: 'main-repo' };
	it('finds it by the repo id, or by the repo name from a worktree', () => {
		expect(liveReviewTask([task({})], pr)?.id).toBe('t1');
		expect(
			liveReviewTask([task({})], { ...pr, scopeId: 'worktree-repo', repo: 'mobile' })?.id
		).toBe('t1');
		expect(liveReviewTask([task({})], { ...pr, scopeId: 'worktree-repo' })).toBeNull();
	});
	it('skips archived tasks, other modes, numbers and projects; the newest of several wins', () => {
		expect(
			liveReviewTask([task({ archived: { at: '2026-11-11T11:00:00Z' } as never })], pr)
		).toBeNull();
		expect(
			liveReviewTask(
				[task({ prReview: { scopeId: 'main-repo', number: 7, mode: 'fix', base: 'main' } })],
				pr
			)
		).toBeNull();
		expect(liveReviewTask([task({})], { ...pr, number: 8 })).toBeNull();
		expect(liveReviewTask([task({})], { ...pr, projectId: 'q' })).toBeNull();
		expect(
			liveReviewTask([task({}), task({ id: 't2', updatedAt: '2026-11-11T12:00:00Z' })], pr)?.id
		).toBe('t2');
	});
});
