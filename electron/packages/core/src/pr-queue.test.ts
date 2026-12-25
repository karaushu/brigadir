import { describe, expect, it } from 'vitest';
import {
	closedToday,
	laterChoice,
	prQueue,
	prQueueEntry,
	queueNeeds,
	stuckEntries,
} from './pr-queue';
import { laterUntil, putOff, type PullRequestSummary } from './pull-requests';
import type { ReviewerRow, ReviewState } from './pr-reviewer';
import type { AgentTask } from './workspace';

const now = Date.parse('2026-12-10T12:00:00Z');
const pr = (extra: Partial<PullRequestSummary> = {}): PullRequestSummary => ({
	number: 7,
	title: 'Cart: totals',
	url: `https://github.com/acme/shop/pull/${extra.number ?? 7}`,
	state: 'OPEN',
	author: 'ihor',
	mine: false,
	waiting: false,
	head: 'cart',
	base: 'main',
	updatedAt: '2026-12-10T11:00:00Z',
	closedAt: null,
	reviewDecision: null,
	reviewers: [],
	comments: 0,
	checks: 'pass',
	merge: 'clean',
	...extra,
});
const row = (state: ReviewState, item = pr(), bot = 'scout') =>
	({ bot, name: 'Scout', state, pr: item, open: 0, rounds: 0 }) as unknown as ReviewerRow;
const item = (
	value: PullRequestSummary,
	local: { drafts: number; note: boolean } | null = null
) => ({
	projectId: 'p1',
	scopeId: 's1',
	pr: value,
	local: local && { ...local, viewed: null },
});
const owner = (status: string) =>
	({
		id: 't1',
		projectId: 'p1',
		title: 'Cart',
		status,
		pullRequests: { s1: { number: 7, url: 'https://github.com/acme/shop/pull/7' } },
	}) as unknown as AgentTask;
const where = (
	value: PullRequestSummary,
	facts: {
		tasks?: AgentTask[];
		reviews?: ReviewerRow[];
		local?: { drafts: number; note: boolean };
	} = {}
) => {
	const entry = prQueueEntry(
		item(value, facts.local ?? null),
		{ tasks: facts.tasks ?? [], reviews: facts.reviews ?? [] },
		now
	);
	return entry && `${entry.group}:${entry.reason.kind}`;
};

describe('prQueueEntry (spec/pull-requests-and-ci#pr-queue)', () => {
	it('works without a bot: asked for a review, or your own PR that needs a step', () => {
		expect(where(pr({ waiting: true }))).toBe('needs:review');
		expect(where(pr({ mine: true }))).toBe('needs:stage');
		for (const extra of [
			{ merge: 'conflict' },
			{ checks: 'fail' },
			{ reviewDecision: 'CHANGES_REQUESTED' },
			{ merge: 'behind' },
		] as const)
			expect(where(pr({ mine: true, ...extra }))).toBe('needs:stage');
	});
	it('stands in «Not now» until its time or a push, but an agent’s question stays (spec/pull-requests-and-ci#pr-later)', () => {
		const later = { until: laterUntil(now), head: 'abc1234' },
			mine = { mine: true, headSha: 'abc1234', later };
		expect(where(pr(mine))).toBe('later:stage');
		expect(where(pr({ ...mine, headSha: 'def5678' }))).toBe('needs:stage');
		expect(where(pr({ ...mine, later: { ...later, until: '2026-12-10T11:59:00Z' } }))).toBe(
			'needs:stage'
		);
		// What does not need the person stands where it did.
		expect(where(pr({ ...mine, checks: 'pending' }))).toBe('waiting:stage');
		expect(where(pr(mine), { tasks: [owner('needs-you')] })).toBe('needs:question');
		const facts = { tasks: [], reviews: [] },
			choice = (value: PullRequestSummary) => laterChoice(prQueueEntry(item(value), facts, now)!);
		expect(choice(pr({ mine: true }))).toBe('offer');
		expect(choice(pr(mine))).toBe('on');
		expect(choice(pr())).toBeUndefined();
	});
	it('puts off till 5:00 of the next day', () => {
		const at = new Date(laterUntil(new Date(2026, 11, 10, 23, 50).getTime()));
		expect([at.getDate(), at.getHours(), at.getMinutes()]).toEqual([11, 5, 0]);
		expect(putOff({ later: { until: at.toISOString(), head: null } }, at.getTime())).toBe(false);
	});
	it('waits for others: a reviewer, CI, or the author of a PR that cannot merge', () => {
		expect(where(pr({ mine: true, checks: 'pending' }))).toBe('waiting:stage');
		expect(where(pr({ mine: true, merge: 'blocked', reviewDecision: 'REVIEW_REQUIRED' }))).toBe(
			'waiting:stage'
		);
		expect(where(pr())).toBe('waiting:stage');
		expect(where(pr({ waiting: true, checks: 'fail' }))).toBe('waiting:stage');
	});
	it('says what the PR’s agent does, with no bot around (spec/pull-requests-and-ci#pr-agent)', () => {
		const agent = (status: string) =>
				({
					id: 'a1',
					projectId: 'p1',
					title: 'PR #7',
					status,
					prReview: { scopeId: 's1', number: 7, mode: 'review', base: 'main' },
				}) as unknown as AgentTask,
			asked = pr({ waiting: true });
		expect(where(asked, { tasks: [agent('needs-you')] })).toBe('needs:question');
		expect(where(asked, { tasks: [agent('working')] })).toBe('progress:agent');
		expect(where(asked, { tasks: [agent('done')] })).toBe('needs:review');
		expect(where(asked, { tasks: [agent('working')], reviews: [row('reviewing')] })).toBe(
			'progress:bot'
		);
	});
	it('takes the bot’s word while it works or needs you', () => {
		const asked = pr({ waiting: true });
		expect(where(asked, { reviews: [row('reviewing')] })).toBe('progress:bot');
		expect(where(asked, { reviews: [row('fixing')] })).toBe('progress:bot');
		expect(where(asked, { reviews: [row('author')] })).toBe('waiting:bot');
		expect(where(pr({ checks: 'fail' }), { reviews: [row('drafts')] })).toBe('needs:bot');
	});
	it('a bot that waits for the author waits for you on your own PR', () => {
		expect(
			where(pr({ mine: true, reviewDecision: 'CHANGES_REQUESTED' }), { reviews: [row('author')] })
		).toBe('needs:stage');
	});
	it('ignores a paused or stopped bot and picks the one that speaks', () => {
		const asked = pr({ waiting: true });
		for (const state of ['paused', 'stopped', 'covered', 'reviewed'] as const)
			expect(where(asked, { reviews: [row(state)] })).toBe('needs:review');
		expect(
			where(asked, { reviews: [row('covered', pr(), 'a'), row('reviewing', pr(), 'b')] })
		).toBe('progress:bot');
	});
	it('puts the agent of the PR’s task first, and leaves an archived one out', () => {
		expect(where(pr({ mine: true }), { tasks: [owner('working')] })).toBe('progress:agent');
		expect(where(pr({ mine: true }), { tasks: [owner('needs-you')] })).toBe('needs:question');
		expect(
			where(pr({ mine: true }), {
				tasks: [{ ...owner('working'), archived: true } as unknown as AgentTask],
			})
		).toBe('needs:stage');
	});
	it('a review started here needs you; drafts of PRs and closed ones have their own groups', () => {
		expect(where(pr(), { local: { drafts: 2, note: false } })).toBe('needs:drafts');
		expect(where(pr({ state: 'DRAFT', mine: true }))).toBe('drafts:stage');
		expect(where(pr({ state: 'MERGED', closedAt: '2026-12-09T00:00:00Z' }))).toBe('done:stage');
		expect(where(pr({ state: 'CLOSED', closedAt: '2026-12-09T00:00:00Z' }))).toBe('done:closed');
		expect(where(pr({ state: 'MERGED', closedAt: '2026-11-09T00:00:00Z' }))).toBeNull();
	});
});

describe('prQueue', () => {
	const groups = prQueue(
		[
			item(pr({ number: 1, updatedAt: '2026-12-10T09:00:00Z', waiting: true })),
			item(pr({ number: 2, updatedAt: '2026-12-07T09:00:00Z' })),
			item(pr({ number: 3, updatedAt: '2026-12-10T10:00:00Z', waiting: true })),
			item(pr({ number: 4, updatedAt: '2026-12-08T09:00:00Z' })),
			item(pr({ number: 5 })),
		],
		{ tasks: [], reviews: [] },
		now
	);
	it('keeps the order of groups, the freshest first, without empty ones', () => {
		expect(
			groups.map(({ group, entries }) => [group, entries.map((entry) => entry.item.pr.number)])
		).toEqual([
			['needs', [3, 1]],
			['waiting', [5, 4, 2]],
		]);
		expect(queueNeeds(groups)).toBe(2);
		expect(queueNeeds([])).toBe(0);
	});
	it('calls a day without a move stuck, the oldest first (spec/pull-requests-and-ci#pr-queue-idle)', () => {
		const stuck = stuckEntries(
			groups.flatMap((group) => group.entries),
			now
		);
		expect(stuck.map((entry) => entry.item.pr.number)).toEqual([2, 4]);
	});
	it('knows what closed today', () => {
		expect(closedToday({ closedAt: new Date(now).toISOString() }, now)).toBe(true);
		expect(closedToday({ closedAt: '2026-12-08T00:00:00Z' }, now)).toBe(false);
		expect(closedToday({ closedAt: null }, now)).toBe(false);
	});
});
