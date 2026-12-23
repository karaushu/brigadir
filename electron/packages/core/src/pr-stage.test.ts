import { describe, expect, it } from 'vitest';
import {
	prAgeAfterMs,
	prStage,
	prWaitsForPerson,
	taskPR,
	taskPRAgeShown,
	taskPRStageText,
	tasksWithWaitingPR,
	type TaskPR,
} from './pr-stage';
import type { PullRequestSummary } from './pull-requests';
import type { PRRef } from './forge';
import type { AgentTask } from './workspace';

/** spec/sidebar#pr-line: an open PR with nothing against it — `ready`. */
const pr = (extra: Partial<PullRequestSummary> = {}): PullRequestSummary => ({
	number: 7,
	title: 'Cart: totals',
	url: 'https://github.com/acme/shop/pull/7',
	state: 'OPEN',
	author: 'me',
	mine: true,
	waiting: false,
	head: 'brigadir/cart',
	base: 'main',
	updatedAt: '2026-12-10T00:00:00Z',
	closedAt: null,
	reviewDecision: null,
	reviewers: [],
	comments: 0,
	checks: 'pass',
	merge: 'clean',
	...extra,
});
const ref = (item: PullRequestSummary, state: PRRef['state'] = 'OPEN'): PRRef => ({
	number: item.number,
	url: item.url,
	title: item.title,
	state,
	head: item.head,
	base: item.base,
});
const task = (refs: Record<string, PRRef>, extra: Partial<AgentTask> = {}): AgentTask => ({
	id: 't1',
	projectId: 'p1',
	title: 'Cart',
	status: 'done',
	pullRequests: refs,
	...extra,
});
const item = (summary: PullRequestSummary, projectId = 'p1') => ({ projectId, pr: summary });

describe('prStage (spec/sidebar#pr-line «When (first match)»)', () => {
	it('gives each stage on its own', () => {
		expect(prStage(pr({ state: 'MERGED', checks: 'none' }))).toBe('merged');
		expect(prStage(pr({ state: 'DRAFT' }))).toBe('draft');
		expect(prStage(pr({ merge: 'conflict' }))).toBe('conflict');
		expect(prStage(pr({ checks: 'fail' }))).toBe('failed');
		expect(prStage(pr({ reviewDecision: 'CHANGES_REQUESTED' }))).toBe('changes');
		expect(prStage(pr({ checks: 'pending' }))).toBe('checks');
		expect(prStage(pr({ merge: 'blocked' }))).toBe('blocked');
		expect(prStage(pr({ merge: 'behind' }))).toBe('blocked');
		expect(prStage(pr())).toBe('ready');
	});
	it('a closed PR has no stage', () => {
		expect(prStage(pr({ state: 'CLOSED' }))).toBeNull();
		expect(prStage(pr({ state: 'CLOSED', merge: 'conflict', checks: 'fail' }))).toBeNull();
	});
	it('takes the first match: merged and draft before anything GitHub reports on the branch', () => {
		const everything: Partial<PullRequestSummary> = {
			merge: 'conflict',
			checks: 'fail',
			reviewDecision: 'CHANGES_REQUESTED',
		};
		expect(prStage(pr({ state: 'MERGED', ...everything }))).toBe('merged');
		expect(prStage(pr({ state: 'DRAFT', ...everything }))).toBe('draft');
		expect(prStage(pr({ state: 'DRAFT', checks: 'fail' }))).toBe('draft');
	});
	it('a conflict beats failed checks, failed beats changes requested, changes beat running checks', () => {
		expect(prStage(pr({ merge: 'conflict', checks: 'fail' }))).toBe('conflict');
		expect(prStage(pr({ checks: 'fail', reviewDecision: 'CHANGES_REQUESTED' }))).toBe('failed');
		expect(prStage(pr({ checks: 'pending', reviewDecision: 'CHANGES_REQUESTED' }))).toBe('changes');
	});
	it('running checks beat a blocked merge; a blocked merge beats ready', () => {
		expect(prStage(pr({ checks: 'pending', merge: 'blocked' }))).toBe('checks');
		expect(prStage(pr({ checks: 'pending', merge: 'behind' }))).toBe('checks');
		expect(prStage(pr({ checks: 'pass', merge: 'blocked' }))).toBe('blocked');
	});
	it('is ready when checks passed or there are none and nothing blocks it', () => {
		expect(prStage(pr({ checks: 'none' }))).toBe('ready');
		expect(prStage(pr({ checks: 'pass', reviewDecision: 'APPROVED' }))).toBe('ready');
		// An older cache has no merge state.
		const { merge: _merge, ...older } = pr();
		expect(prStage(older)).toBe('ready');
	});
	it('while GitHub computes the merge state, a required review blocks it; any other decision stays ready', () => {
		expect(prStage(pr({ merge: 'unknown', reviewDecision: 'REVIEW_REQUIRED' }))).toBe('blocked');
		const { merge: _merge, ...older } = pr({ reviewDecision: 'REVIEW_REQUIRED' });
		expect(prStage(older)).toBe('blocked');
		expect(prStage(pr({ merge: 'unknown', reviewDecision: null }))).toBe('ready');
		expect(prStage(pr({ merge: 'unknown', reviewDecision: 'APPROVED' }))).toBe('ready');
		// A clean merge state is GitHub's answer: a required review it reports alongside does not block.
		expect(prStage(pr({ merge: 'clean', reviewDecision: 'REVIEW_REQUIRED' }))).toBe('ready');
		// Earlier stages still come first.
		expect(
			prStage(pr({ merge: 'unknown', reviewDecision: 'REVIEW_REQUIRED', checks: 'pending' }))
		).toBe('checks');
		expect(
			prStage(pr({ merge: 'unknown', reviewDecision: 'REVIEW_REQUIRED', checks: 'fail' }))
		).toBe('failed');
	});
});

describe('prWaitsForPerson (spec/sidebar#pr-line «Waits for the person»)', () => {
	it('is true for ready, conflict, failed and changes only', () => {
		expect(
			(['merged', 'draft', 'conflict', 'failed', 'changes', 'checks', 'blocked', 'ready'] as const)
				.filter((stage) => prWaitsForPerson(stage))
				.sort()
		).toEqual(['changes', 'conflict', 'failed', 'ready']);
		expect(prWaitsForPerson(null)).toBe(false);
		expect(prWaitsForPerson(undefined)).toBe(false);
	});
});

describe('taskPR (spec/sidebar#pr-line)', () => {
	it('matches a recorded PR by URL to the list of the same project only', () => {
		const open = pr();
		expect(taskPR(task({ root: ref(open) }), [item(open)])).toEqual({
			number: 7,
			review: { state: 'awaiting', who: null },
			title: 'Cart: totals',
			base: 'main',
			stage: 'ready',
			checks: 'pass',
		});
		// The same URL in another project's list is not this task's PR.
		expect(taskPR(task({ root: ref(open) }), [item(open, 'p2')])).toBeNull();
		// Same number, different URL (another repo): no match.
		expect(
			taskPR(task({ root: ref(open) }), [item(pr({ url: 'https://github.com/acme/other/pull/7' }))])
		).toBeNull();
	});
	it('ignores a ref the list does not hold — no list, no line', () => {
		const open = pr();
		expect(taskPR(task({ root: ref(open) }), [])).toBeNull();
		expect(
			taskPR(task({ root: ref(open) }), [
				item(pr({ number: 8, url: 'https://github.com/acme/shop/pull/8' })),
			])
		).toBeNull();
		expect(taskPR(task({}), [item(open)])).toBeNull();
		const { pullRequests: _refs, ...none } = task({});
		expect(taskPR(none, [item(open)])).toBeNull();
	});
	it('ignores a closed PR, even when it is the only one', () => {
		const closed = pr({ state: 'CLOSED' });
		expect(taskPR(task({ root: ref(closed, 'CLOSED') }), [item(closed)])).toBeNull();
		const open = pr({
			number: 9,
			url: 'https://github.com/acme/api/pull/9',
			checks: 'pending',
		});
		expect(
			taskPR(task({ root: ref(closed, 'CLOSED'), api: ref(open) }), [item(closed), item(open)])
				?.number
		).toBe(9);
	});
	it('takes the state from the list, not from the recorded ref', () => {
		const merged = pr({ state: 'MERGED' });
		// The task recorded it while open; the list says merged.
		expect(taskPR(task({ root: ref(merged, 'OPEN') }), [item(merged)])?.stage).toBe('merged');
	});
	it('a merged PR reports no checks glyph', () => {
		const merged = pr({ state: 'MERGED', checks: 'pass' });
		expect(taskPR(task({ root: ref(merged, 'MERGED') }), [item(merged)])).toMatchObject({
			stage: 'merged',
			checks: 'none',
		});
		// Other stages keep the PR's checks.
		const failing = pr({ checks: 'fail' });
		expect(taskPR(task({ root: ref(failing) }), [item(failing)])?.checks).toBe('fail');
		const draft = pr({ state: 'DRAFT', checks: 'pending' });
		expect(taskPR(task({ root: ref(draft) }), [item(draft)])?.checks).toBe('pending');
	});
	it('says why a blocked merge is blocked: behind its base, a required review, otherwise a branch rule', () => {
		const picked = (summary: PullRequestSummary) =>
			taskPR(task({ root: ref(summary) }), [item(summary)]);
		expect(picked(pr({ merge: 'behind' }))).toMatchObject({
			stage: 'blocked',
			blockedBy: 'behind',
		});
		// Behind wins over a required review.
		expect(picked(pr({ merge: 'behind', reviewDecision: 'REVIEW_REQUIRED' }))).toMatchObject({
			stage: 'blocked',
			blockedBy: 'behind',
		});
		expect(picked(pr({ merge: 'blocked', reviewDecision: 'REVIEW_REQUIRED' }))).toMatchObject({
			stage: 'blocked',
			blockedBy: 'review',
		});
		expect(picked(pr({ merge: 'blocked', reviewDecision: null }))).toMatchObject({
			stage: 'blocked',
			blockedBy: 'rule',
		});
		expect(picked(pr({ merge: 'blocked', reviewDecision: 'APPROVED' }))).toMatchObject({
			stage: 'blocked',
			blockedBy: 'rule',
		});
		// GitHub still computing, a review required: blocked by the review.
		expect(picked(pr({ merge: 'unknown', reviewDecision: 'REVIEW_REQUIRED' }))).toMatchObject({
			stage: 'blocked',
			blockedBy: 'review',
		});
		// Only `blocked` carries a reason.
		expect(picked(pr())).not.toHaveProperty('blockedBy');
		expect(picked(pr({ merge: 'unknown', reviewDecision: null }))).not.toHaveProperty('blockedBy');
	});
	it('of several repos picks the PR by the «Which PR» rank', () => {
		const order = [
			['conflict', { merge: 'conflict' }],
			['failed', { checks: 'fail' }],
			['changes', { reviewDecision: 'CHANGES_REQUESTED' }],
			['ready', {}],
			['checks', { checks: 'pending' }],
			['blocked', { merge: 'blocked' }],
			['draft', { state: 'DRAFT' }],
			['merged', { state: 'MERGED' }],
		] as const;
		const prs = order.map(([, extra], index) =>
			pr({
				...(extra as Partial<PullRequestSummary>),
				number: 100 + index,
				url: `https://github.com/acme/repo${index}/pull/${100 + index}`,
			})
		);
		// Drop the best one at a time, recorded in reverse rank order: the next one in rank wins each time.
		for (let from = 0; from < order.length; from++) {
			const left = prs.slice(from);
			const refs = Object.fromEntries(
				[...left].reverse().map((summary, index) => [`scope${index}`, ref(summary)])
			);
			expect(
				taskPR(
					task(refs),
					left.map((summary) => item(summary))
				)?.stage
			).toBe(order[from]![0]);
		}
	});
	it('a PR that waits for the person beats running checks recorded first', () => {
		const running = pr({
				number: 1,
				url: 'https://github.com/acme/a/pull/1',
				checks: 'pending',
			}),
			ready = pr({ number: 2, url: 'https://github.com/acme/b/pull/2' });
		const picked = taskPR(task({ a: ref(running), b: ref(ready) }), [item(running), item(ready)]);
		expect(picked).toMatchObject({ number: 2, stage: 'ready' });
	});
});

describe('tasksWithWaitingPR (spec/notifications-slack-notes-and-schedules#dock-badge)', () => {
	const open = pr(),
		refs = { root: ref(open) };
	const ids = (tasks: AgentTask[], summary = open) =>
		tasksWithWaitingPR(tasks, [item(summary)]).map((found) => found.id);
	it('counts each stage that waits for the person and no other', () => {
		for (const extra of [
			{},
			{ merge: 'conflict' },
			{ checks: 'fail' },
			{ reviewDecision: 'CHANGES_REQUESTED' },
		] as const)
			expect(ids([task(refs)], pr(extra))).toEqual(['t1']);
		for (const extra of [
			{ checks: 'pending' },
			{ merge: 'blocked' },
			{ state: 'DRAFT' },
			{ state: 'MERGED' },
			{ state: 'CLOSED' },
		] as const)
			expect(ids([task(refs)], pr(extra))).toEqual([]);
	});
	it('leaves out a running, needs-you, completed or archived task and a quiet run', () => {
		for (const status of ['working', 'preparing', 'needs-you', 'completed'] as const)
			expect(ids([task(refs, { status })])).toEqual([]);
		expect(ids([task(refs, { status: 'interrupted' })])).toEqual(['t1']);
		expect(ids([task(refs, { archived: {} } as unknown as Partial<AgentTask>)])).toEqual([]);
		expect(ids([task(refs, { scheduleRun: { quiet: true } } as Partial<AgentTask>)])).toEqual([]);
	});
	it("leaves out a crew's worker while its foreman is there", () => {
		const foreman = task({}, { id: 'foreman', crew: {} } as Partial<AgentTask>),
			worker = task(refs, { id: 'worker', crewTaskId: 'foreman' });
		expect(ids([foreman, worker])).toEqual([]);
		expect(ids([worker])).toEqual(['worker']);
	});
});

describe('taskPRStageText (spec/sidebar#pr-line «Text»)', () => {
	const line = (extra: Partial<TaskPR>): TaskPR => ({
		number: 7,
		title: 'Cart',
		base: 'release/1.2',
		stage: 'ready',
		checks: 'pass',
		...extra,
	});
	it('in English', () => {
		expect(taskPRStageText('en', line({ stage: 'merged', checks: 'none' }))).toBe('Merged');
		expect(taskPRStageText('en', line({ stage: 'draft' }))).toBe('Draft');
		expect(taskPRStageText('en', line({ stage: 'conflict' }))).toBe('Conflicts with release/1.2');
		expect(taskPRStageText('en', line({ stage: 'failed' }))).toBe('Checks failed');
		expect(taskPRStageText('en', line({ stage: 'changes' }))).toBe('Changes requested');
		expect(taskPRStageText('en', line({ stage: 'checks' }))).toBe('Checks are running');
		expect(taskPRStageText('en', line({ stage: 'blocked', blockedBy: 'review' }))).toBe(
			'Review required'
		);
		expect(taskPRStageText('en', line({ stage: 'blocked', blockedBy: 'rule' }))).toBe(
			'Merge blocked'
		);
		expect(taskPRStageText('en', line({ stage: 'blocked', blockedBy: 'behind' }))).toBe(
			'Behind release/1.2'
		);
		expect(taskPRStageText('en', line({ stage: 'ready' }))).toBe('Ready to merge');
	});
	it('in Ukrainian, with the base substituted', () => {
		expect(taskPRStageText('uk', line({ stage: 'merged', checks: 'none' }))).toBe('Змерджено');
		expect(taskPRStageText('uk', line({ stage: 'draft' }))).toBe('Чернетка');
		expect(taskPRStageText('uk', line({ stage: 'conflict' }))).toBe('Конфлікт із release/1.2');
		expect(taskPRStageText('uk', line({ stage: 'failed' }))).toBe('Checks не пройшли');
		expect(taskPRStageText('uk', line({ stage: 'changes' }))).toBe('Потрібні зміни');
		expect(taskPRStageText('uk', line({ stage: 'checks' }))).toBe('Checks виконуються');
		expect(taskPRStageText('uk', line({ stage: 'blocked', blockedBy: 'review' }))).toBe(
			'Потрібне ревʼю'
		);
		expect(taskPRStageText('uk', line({ stage: 'blocked', blockedBy: 'rule' }))).toBe(
			'Мердж заблоковано'
		);
		expect(taskPRStageText('uk', line({ stage: 'blocked', blockedBy: 'behind' }))).toBe(
			'Відстає від release/1.2'
		);
		expect(taskPRStageText('uk', line({ stage: 'ready' }))).toBe('Готово до мерджу');
	});
	it('no text keeps a placeholder or a disambiguation suffix', () => {
		for (const locale of ['en', 'uk'] as const)
			for (const stage of [
				'merged',
				'draft',
				'conflict',
				'failed',
				'changes',
				'checks',
				'blocked',
				'ready',
			] as const)
				for (const blockedBy of ['review', 'behind', 'rule'] as const)
					expect(taskPRStageText(locale, line({ stage, blockedBy }))).not.toMatch(/[{}()]/);
	});
});

describe('PR age (spec/sidebar#pr-line «Age»)', () => {
	const opened = '2026-12-01T10:00:00Z',
		merged = '2026-12-05T10:00:00Z';
	const since = (summary: PullRequestSummary) =>
		taskPR(task({ root: ref(summary) }), [item(summary)])?.since;
	it('counts an open PR from its opening and a merged one from its merge', () => {
		expect(since(pr({ createdAt: opened }))).toBe(opened);
		expect(since(pr({ createdAt: opened, checks: 'pending' }))).toBe(opened);
		expect(since(pr({ state: 'DRAFT', createdAt: opened }))).toBe(opened);
		expect(since(pr({ state: 'MERGED', createdAt: opened, closedAt: merged }))).toBe(merged);
	});
	it('has no `since` when the list does not say', () => {
		const open = taskPR(task({ root: ref(pr()) }), [item(pr())]);
		expect(open).not.toHaveProperty('since');
		// A merged PR without a merge time does not fall back to its opening.
		const mergedNoTime = pr({ state: 'MERGED', createdAt: opened, closedAt: null });
		expect(taskPR(task({ root: ref(mergedNoTime) }), [item(mergedNoTime)])).not.toHaveProperty(
			'since'
		);
	});
	it('shows the age once the PR is a day old', () => {
		const at = Date.parse(opened);
		const line = (value?: string): TaskPR => ({
			number: 1,
			title: 'x',
			base: 'main',
			stage: 'ready',
			checks: 'pass',
			...(value === undefined ? {} : { since: value }),
		});
		expect(prAgeAfterMs).toBe(24 * 60 * 60 * 1000);
		expect(taskPRAgeShown(line(opened), at + prAgeAfterMs - 1)).toBe(false);
		expect(taskPRAgeShown(line(opened), at + prAgeAfterMs)).toBe(true);
		expect(taskPRAgeShown(line(opened), at + 3 * prAgeAfterMs)).toBe(true);
		expect(taskPRAgeShown(line(opened), at)).toBe(false);
		expect(taskPRAgeShown(line('not a date'), at + 10 * prAgeAfterMs)).toBe(false);
		expect(taskPRAgeShown(line(''), at + 10 * prAgeAfterMs)).toBe(false);
		expect(taskPRAgeShown(line(), at + 10 * prAgeAfterMs)).toBe(false);
		// The default clock is now.
		expect(taskPRAgeShown(line(new Date(Date.now() - 2 * prAgeAfterMs).toISOString()))).toBe(true);
		expect(taskPRAgeShown(line(new Date().toISOString()))).toBe(false);
	});
});
