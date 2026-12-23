import { expect, test } from 'vitest';
import { prReviewState, taskPR } from './pr-stage';
import type { PRRef } from './forge';
import type { PullRequestSummary } from './pull-requests';
import type { ReviewerRow } from './pr-reviewer';
import { isTaskSectionKey, taskPhase, taskSections, taskSectionKey } from './task-phase';
import type { AgentTask } from './workspace';

const url = 'https://github.com/acme/shop/pull/7';
const pr = (extra: Partial<PullRequestSummary> = {}): PullRequestSummary => ({
	number: 7,
	title: 'Cart',
	url,
	state: 'OPEN',
	author: 'me',
	mine: true,
	waiting: false,
	head: 'cart',
	base: 'main',
	updatedAt: '2026-01-01T00:00:00Z',
	closedAt: null,
	reviewDecision: null,
	reviewers: [],
	comments: 0,
	checks: 'pass',
	merge: 'clean',
	...extra,
});
const bot = (extra: Partial<ReviewerRow>) =>
	({ name: 'Scout', state: 'queued', reviewed: null, pr: { url }, ...extra }) as ReviewerRow;
const task = (id: string, extra: Partial<AgentTask> = {}): AgentTask => ({
	id,
	projectId: 'p1',
	title: id,
	status: 'done',
	...extra,
});

test('the review state is read from what people and bots did (spec/tasks#review-states)', () => {
	expect(prReviewState(pr())).toEqual({ state: 'awaiting', who: null });
	expect(prReviewState(pr({ reviewers: [{ login: 'olena', state: 'REQUESTED' }] }))).toEqual({
		state: 'awaiting',
		who: 'olena',
	});
	expect(prReviewState(pr({ reviewers: [{ login: 'olena', state: 'COMMENTED' }] }))).toEqual({
		state: 'reviewing',
		who: 'olena',
	});
	// The author's own comments are not a review.
	expect(prReviewState(pr({ reviewers: [{ login: 'me', state: 'COMMENTED' }] }))?.state).toBe(
		'awaiting'
	);
	for (const early of [
		{ checks: 'fail' },
		{ checks: 'pending' },
		{ merge: 'conflict' },
		{ state: 'DRAFT' },
		{ state: 'MERGED' },
	] as const)
		expect(prReviewState(pr(early))).toBeNull();
	expect(prReviewState(pr(), [bot({})])?.state).toBe('awaiting');
	// A started review keeps the task there while its fixes are checked.
	expect(prReviewState(pr({ checks: 'pending' }), [bot({ state: 'reading' as never })])).toEqual({
		state: 'reviewing',
		who: 'Scout',
	});
});

test('phases: the person’s word first, then the pull request (spec/tasks#task-phases)', () => {
	const review = { review: { state: 'awaiting', who: null } } as const;
	expect(taskPhase({ status: 'backlog' }, review)).toBe('backlog');
	expect(taskPhase({ status: 'completed' }, review)).toBe('completed');
	expect(taskPhase({ status: 'working' }, review)).toBe('review');
	expect(taskPhase({ status: 'done' }, {})).toBe('progress');
	expect(taskPhase({ status: 'done' }, null)).toBe('progress');
});

test('sections keep their order, drop the empty ones and follow the list’s order (spec/sidebar#task-sections)', () => {
	const ref: PRRef = { number: 7, url, title: 'Cart', state: 'OPEN', head: 'cart', base: 'main' };
	const tasks = [
		task('later', { status: 'backlog' }),
		task('idle'),
		task('asks', { status: 'needs-you' }),
		task('open', { pullRequests: { root: ref } }),
	];
	const items = [{ projectId: 'p1', pr: pr() }];
	expect(
		taskSections(tasks, (item) => taskPR(item, items)).map(({ phase, tasks }) => [
			phase,
			tasks.map((item) => item.id),
		])
	).toEqual([
		['progress', ['asks', 'idle']],
		['review', ['open']],
		['backlog', ['later']],
	]);
});

test('section keys', () => {
	expect(taskSectionKey(null, 'review')).toBe('*/review');
	expect(isTaskSectionKey('*/review')).toBe(true);
	expect(isTaskSectionKey('p1/completed')).toBe(true);
	for (const bad of ['review', '/review', 'p1/else', '../x/review', 7])
		expect(isTaskSectionKey(bad)).toBe(false);
});
