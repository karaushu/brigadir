import { describe, it, expect } from 'vitest';
import { brigadirBot } from './bots';
import type { PullRequestSummary } from './pull-requests';
import {
	directComments,
	feedbackRoute,
	readyForReview,
	requestChanges,
	reviewerDefaults as s,
	reviewGroups,
	supervisesReview,
	takesPR,
	type ReadyFacts,
} from './pr-reviewer';
const pr: PullRequestSummary = {
	number: 1,
	title: 'Change',
	url: 'https://github.com/x/y/pull/1',
	state: 'OPEN',
	author: 'alice',
	mine: false,
	waiting: true,
	head: 'feature',
	headSha: 'abc1234',
	base: 'main',
	updatedAt: 'now',
	closedAt: null,
	reviewDecision: 'REVIEW_REQUIRED',
	reviewers: [],
	comments: 0,
	checks: 'pass',
	merge: 'blocked',
};
describe('spec/bots#pr-reviewer-intake', () => {
	it('combines scopes, applies author filtering only to other PRs and excludes drafts and bots', () => {
		const other = { ...pr, waiting: false };
		expect(takesPR(s, pr, false)).toBe(true);
		expect(takesPR(s, other, true)).toBe(true);
		expect(takesPR(s, other, false)).toBe(false);
		expect(
			takesPR({ ...s, other: true, authors: '@ALICE', authorMode: 'only' }, other, false)
		).toBe(true);
		expect(
			takesPR({ ...s, other: true, authors: 'alice', authorMode: 'except' }, other, false)
		).toBe(false);
		expect(takesPR({ ...s, waiting: false, fromTasks: false }, pr, true)).toBe(false);
		for (const patch of [
			{ state: 'DRAFT' as const },
			{ state: 'CLOSED' as const },
			{ author: 'a[bot]' },
			{ botAuthor: true },
			{ headSha: '' },
		])
			expect(takesPR(s, { ...pr, ...patch }, true)).toBe(false);
	});
	it('routes by live owner first, keeping private findings private', () => {
		expect(feedbackRoute(s, true, true)).toBe('task');
		expect(feedbackRoute({ ...s, hand: false }, false, true)).toBe('draft');
		expect(feedbackRoute(s, true, false)).toBe('person');
		expect(feedbackRoute(s, false, false)).toBe('github');
	});
	it('only restricts global comments and never automatically requests changes on an unverified finding', () => {
		const bot = {
			...brigadirBot(null),
			projects: ['p'],
			template: 'prReviewer' as const,
			permissions: 'tasks' as const,
		};
		for (const global of ['agent', 'you'])
			for (const direct of [true, false]) {
				const settings = { ...s, direct, request: 'auto' };
				const allowed = directComments({ ...bot, settings }, 'p', global, 'github');
				expect(allowed).toBe(direct && global === 'agent');
				expect(directComments({ ...bot, settings }, 'other', global, 'github')).toBe(false);
				expect(directComments({ ...bot, settings }, 'p', global, 'task')).toBe(false);
				expect(requestChanges(settings, allowed, false)).toBe('never');
				expect(requestChanges(settings, allowed, true)).toBe(allowed ? 'auto' : 'ask');
			}
		expect(requestChanges(s, true, true)).toBe('ask');
		expect(requestChanges({ ...s, request: 'never' }, true, true)).toBe('never');
	});
});
describe('spec/bots#pr-reviewer-ready', () => {
	const facts: ReadyFacts = {
		reviewed: 'abc1234',
		blocking: 0,
		decision: false,
		drafts: 0,
		reviewing: false,
		handoff: false,
		queued: false,
	};
	it('requires every condition together, allowing a required approval and an earlier own request', () => {
		expect(readyForReview(pr, s, facts)).toBe(true);
		const own = { ...pr, reviewDecision: 'CHANGES_REQUESTED' as const, ownChanges: true };
		expect(readyForReview(own, s, facts)).toBe(true);
		expect(readyForReview({ ...own, otherChanges: true }, s, facts)).toBe(false);
		expect(readyForReview({ ...pr, checks: 'none' }, { ...s, allowNone: true }, facts)).toBe(true);
		for (const patch of [
			{ state: 'CLOSED' },
			{ state: 'MERGED' },
			{ state: 'DRAFT' },
			{ headSha: 'other' },
			{ checks: 'fail' },
			{ checks: 'pending' },
			{ checks: 'none' },
			{ merge: 'conflict' },
			{ merge: 'unknown' },
			{ reviewDecision: 'CHANGES_REQUESTED' },
		] satisfies Partial<PullRequestSummary>[])
			expect(readyForReview({ ...pr, ...patch }, s, facts)).toBe(false);
		for (const patch of [
			{ reviewed: null },
			{ blocking: 1 },
			{ decision: true },
			{ drafts: 1 },
			{ reviewing: true },
			{ handoff: true },
			{ queued: true },
		])
			expect(readyForReview(pr, s, { ...facts, ...patch })).toBe(false);
	});
	it('puts each state in one Overview group', () => {
		for (const group of ['needs', 'progress', 'waiting', 'done'] as const)
			expect(Object.values(reviewGroups)).toContain(group);
		expect(supervisesReview('reviewed')).toBe(true);
		for (const state of ['merged', 'closed', 'stopped', 'covered', 'offer'] as const)
			expect(supervisesReview(state)).toBe(false);
		expect(reviewGroups).toMatchObject({
			waiting: 'needs',
			ready: 'needs',
			budget: 'needs',
			call: 'needs',
			failed: 'needs',
			drafts: 'needs',
			queued: 'progress',
			reviewing: 'progress',
			checking: 'progress',
			draft: 'waiting',
			ci: 'waiting',
			author: 'waiting',
			fixing: 'waiting',
			checks: 'waiting',
			conflict: 'waiting',
			merged: 'done',
			closed: 'done',
			stopped: 'done',
			reviewed: 'done',
		});
	});
});
