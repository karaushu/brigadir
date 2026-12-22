import { describe, expect, it, vi } from 'vitest';
import {
	isCrewTurnMarker,
	type AgentTask,
	type CrewTurnMarker,
	type PRAgentReview,
	type PRDraft,
	type PRPostedComment,
	type PRReviewDraft,
	type PullRequestSummary,
	type TaskKey,
} from '@brigadir/core';
import {
	ReviewWatch,
	reviewWatchPrompt,
	watchPromptComments,
	type ReviewWatchDeps,
	reviewAgainPrompt,
} from './review-watch';

// spec/pull-requests-and-ci#review-watch: a review task with `Watch new commits` on reviews each new head of its PR.
const old = 'a'.repeat(40),
	next = 'b'.repeat(40),
	newer = 'c'.repeat(40);

/** `Record` patches: a test may set an optional field to `undefined` (exactOptionalPropertyTypes). */
const task = (patch: Record<string, unknown> = {}): AgentTask =>
	({
		id: 'task-1',
		projectId: 'project-1',
		title: 'Review #7 · Cart',
		status: 'done',
		transport: 'gui',
		prReview: { scopeId: 'scope-1', number: 7, mode: 'review', base: 'main', repo: 'web' },
		...patch,
	}) as AgentTask;
const pr = (patch: Record<string, unknown> = {}) =>
	({ number: 7, state: 'OPEN', headSha: next, ...patch }) as PullRequestSummary;
const review = (
	agentReview: PRAgentReview | null,
	patch: Partial<PRReviewDraft> = {}
): PRReviewDraft => ({
	body: '',
	event: 'COMMENT',
	drafts: [],
	sendComments: true,
	last: null,
	agentReview,
	...patch,
});

/** A world the watch reads: the task, its PR file and the PR list, each changeable between ticks. */
function world(
	state: {
		task?: AgentTask | null;
		review?: PRReviewDraft;
		pr?: PullRequestSummary | null;
		send?: boolean;
		enabled?: boolean;
	} = {}
) {
	const live = {
		task: state.task === undefined ? task() : state.task,
		review: state.review ?? review({ taskId: 'task-1', head: old, watch: true }),
		pr: state.pr === undefined ? pr() : state.pr,
		send: state.send ?? true,
		enabled: state.enabled ?? true,
	};
	const sent: { task: AgentTask; text: string; marker: CrewTurnMarker }[] = [];
	const noted: Partial<PRAgentReview>[] = [];
	const deps = {
		enabled: vi.fn(() => live.enabled),
		reviewTasks: vi.fn(async () => (live.task ? [live.task] : [])),
		task: vi.fn(async (_key: TaskKey) => live.task),
		review: vi.fn(async (_task: AgentTask) => live.review),
		note: vi.fn(async (_task: AgentTask, patch: Partial<PRAgentReview>) => {
			noted.push(patch);
			if (live.review.agentReview)
				live.review = { ...live.review, agentReview: { ...live.review.agentReview, ...patch } };
		}),
		pullRequest: vi.fn(async (_task: AgentTask) => live.pr),
		prepare: vi.fn(async (_task: AgentTask) => ({ base: 'f'.repeat(40) })),
		send: vi.fn(async (sentTask: AgentTask, text: string, marker: CrewTurnMarker) => {
			sent.push({ task: sentTask, text, marker });
			return live.send;
		}),
	} satisfies ReviewWatchDeps;
	return { live, deps, sent, noted, watch: new ReviewWatch(deps) };
}

describe('ReviewWatch', () => {
	it('returns a released review task to the manual watch after a supervised tick', async () => {
		const { watch, live, sent } = world();
		live.review.agentReview!.supervisor = 'scout';
		await watch.tick();
		expect(sent).toHaveLength(0);
		delete live.review.agentReview!.supervisor;
		watch.note(live.task!, true);
		await watch.tick();
		expect(sent).toHaveLength(1);
	});
	it('a new head while the agent is idle: one prompt with the pr-commits marker, then the head is noted', async () => {
		const { watch, deps, sent, noted, live } = world();
		await watch.tick();
		expect(deps.prepare).toHaveBeenCalledTimes(1);
		expect(sent).toHaveLength(1);
		expect(sent[0]!.marker).toEqual({ kind: 'pr-commits', pr: 7, from: old, to: next });
		expect(isCrewTurnMarker(sent[0]!.marker)).toBe(true);
		expect(sent[0]!.text).toContain('Pull request #7 got new commits');
		expect(noted).toEqual([{ head: next }]);
		// The same head again: nothing more.
		await watch.tick();
		expect(sent).toHaveLength(1);
		// A newer head later: one more prompt, from the head reviewed last.
		live.pr = pr({ headSha: newer });
		await watch.tick();
		expect(sent.map((item) => item.marker)).toEqual([
			{ kind: 'pr-commits', pr: 7, from: old, to: next },
			{ kind: 'pr-commits', pr: 7, from: next, to: newer },
		]);
	});
	it('the switch off: no prompt, and the PR is not read', async () => {
		const { watch, deps, sent } = world({
			review: review({ taskId: 'task-1', head: old, watch: false }),
		});
		await watch.tick();
		await watch.tick();
		expect(sent).toEqual([]);
		expect(deps.pullRequest).not.toHaveBeenCalled();
	});
	it('another task owns the review of the PR: no prompt', async () => {
		const { watch, deps, sent, noted } = world({
			review: review({ taskId: 'task-2', head: old, watch: true }),
		});
		await watch.tick();
		expect(sent).toEqual([]);
		expect(noted).toEqual([]);
		expect(deps.pullRequest).not.toHaveBeenCalled();
	});
	it('no agentReview at all: no prompt', async () => {
		const { watch, sent } = world({ review: review(null) });
		await watch.tick();
		expect(sent).toEqual([]);
	});
	it('an archived task: no prompt, and it is dropped from the watch', async () => {
		const { watch, deps, sent, live } = world({
			task: task({ archived: { at: '2026-12-01T10:00:00.000Z' } as AgentTask['archived'] }),
		});
		await watch.tick();
		expect(sent).toEqual([]);
		expect(deps.pullRequest).not.toHaveBeenCalled();
		// Unarchived later, the watch does not come back by itself: the task left the watched set.
		live.task = task();
		await watch.tick();
		expect(sent).toEqual([]);
	});
	it('a task that is gone, a CLI task or no longer a review is left alone', async () => {
		for (const gone of [
			null,
			task({ transport: 'terminal' }),
			task({ prReview: { scopeId: 's', number: 7, mode: 'fix', base: 'main' } }),
		]) {
			const { watch, deps, sent } = world({ task: gone });
			// The scan found the task while it was a review task; it changed before the check.
			deps.reviewTasks.mockResolvedValueOnce([task()]);
			await watch.tick();
			expect(sent).toEqual([]);
			expect(deps.pullRequest).not.toHaveBeenCalled();
		}
	});
	it('no head reviewed yet: the current head is recorded without a prompt', async () => {
		const { watch, sent, noted, deps } = world({
			review: review({ taskId: 'task-1', head: null, watch: true }),
		});
		await watch.tick();
		expect(sent).toEqual([]);
		expect(deps.prepare).not.toHaveBeenCalled();
		expect(noted).toEqual([{ head: next }]);
		await watch.tick();
		expect(sent).toEqual([]);
	});
	it('the same head as reviewed, or a list without the head: nothing', async () => {
		for (const value of [pr({ headSha: old }), pr({ headSha: undefined })]) {
			const { watch, sent, noted } = world({ pr: value });
			await watch.tick();
			expect(sent).toEqual([]);
			expect(noted).toEqual([]);
		}
	});
	it('the PR is not in the list read: it keeps watching', async () => {
		const { watch, sent, live } = world({ pr: null });
		await watch.tick();
		expect(sent).toEqual([]);
		live.pr = pr();
		await watch.tick();
		expect(sent).toHaveLength(1);
	});
	it('commits land while the agent works: no prompt until it is idle, then one prompt with the newest head', async () => {
		const { watch, sent, noted, live, deps } = world({ task: task({ status: 'working' }) });
		await watch.tick();
		expect(sent).toEqual([]);
		expect(deps.prepare).not.toHaveBeenCalled();
		live.pr = pr({ headSha: newer });
		await watch.tick();
		expect(sent).toEqual([]);
		live.task = task({ status: 'done' });
		await watch.tick();
		expect(sent).toHaveLength(1);
		expect(sent[0]!.marker).toEqual({ kind: 'pr-commits', pr: 7, from: old, to: newer });
		expect(noted).toEqual([{ head: newer }]);
		await watch.tick();
		expect(sent).toHaveLength(1);
	});
	it.each(['interrupted', 'completed'] as const)('a task %s is idle too', async (status) => {
		const { watch, sent } = world({ task: task({ status }) });
		await watch.tick();
		expect(sent).toHaveLength(1);
	});
	it('a task that cannot take the prompt now: the head is not noted, and the next minute tries again', async () => {
		const { watch, sent, noted, live } = world({ send: false });
		await watch.tick();
		expect(sent).toHaveLength(1);
		expect(noted).toEqual([]);
		live.send = true;
		await watch.tick();
		expect(sent).toHaveLength(2);
		expect(sent[1]!.marker).toEqual({ kind: 'pr-commits', pr: 7, from: old, to: next });
		expect(noted).toEqual([{ head: next }]);
	});
	it.each(['MERGED', 'CLOSED'] as const)(
		'a %s PR switches the watch off and stops looking',
		async (state) => {
			const { watch, sent, noted, deps } = world({ pr: pr({ state }) });
			await watch.tick();
			expect(sent).toEqual([]);
			expect(noted).toEqual([{ watch: false }]);
			const reads = deps.pullRequest.mock.calls.length;
			await watch.tick();
			expect(deps.pullRequest.mock.calls.length).toBe(reads);
			expect(noted).toEqual([{ watch: false }]);
		}
	);
	it('the Pull requests module off: nothing is read or sent', async () => {
		const { watch, deps, sent } = world({ enabled: false });
		await watch.tick();
		expect(deps.reviewTasks).not.toHaveBeenCalled();
		expect(deps.task).not.toHaveBeenCalled();
		expect(sent).toEqual([]);
	});
	it('note(key, false) takes the task out at once; note(key, true) brings it back', async () => {
		const { watch, deps, sent, live } = world();
		live.pr = pr({ headSha: old });
		await watch.tick();
		const key = { projectId: 'project-1', id: 'task-1' };
		watch.note(key, false);
		live.pr = pr();
		await watch.tick();
		expect(sent).toEqual([]);
		const reads = deps.pullRequest.mock.calls.length;
		watch.note(key, true);
		await watch.tick();
		expect(deps.pullRequest.mock.calls.length).toBe(reads + 1);
		expect(sent).toHaveLength(1);
	});
	it('a failed read waits for the next tick and keeps the task', async () => {
		const { watch, deps, sent } = world();
		deps.pullRequest.mockRejectedValueOnce(new Error('network'));
		await watch.tick();
		expect(sent).toEqual([]);
		await watch.tick();
		expect(sent).toHaveLength(1);
	});
	it('a tick while one runs joins it', async () => {
		const { watch, deps } = world();
		const first = watch.tick(),
			second = watch.tick();
		expect(second).toBe(first);
		await first;
		expect(deps.reviewTasks).toHaveBeenCalledTimes(1);
	});
	it('the prompt lists the task’s comments in the PR and its drafts, and names the worktree only for a worktree task', async () => {
		const posted: PRPostedComment = {
			id: 'p1',
			path: 'src/a.ts',
			side: 'RIGHT',
			line: 9,
			startLine: 7,
			body: 'Null check is missing\nmore text',
			url: 'https://github.com/o/r/pull/7#discussion_r1',
			commitId: old,
			at: '2026-12-01T10:00:00.000Z',
			taskId: 'task-1',
			by: 'agent',
		};
		const draft: PRDraft = {
			id: 'd1',
			path: 'src/b.ts',
			side: 'RIGHT',
			line: 3,
			startLine: null,
			body: 'Rename this',
			createdAt: '2026-12-01T11:00:00.000Z',
			replyTo: null,
			fromAgent: true,
			taskId: 'task-1',
		};
		const own = review(
			{ taskId: 'task-1', head: old, watch: true },
			{ posted: [posted], drafts: [draft] }
		);
		const quick = world({ review: own });
		await quick.watch.tick();
		const text = quick.sent[0]!.text;
		expect(text).toContain('refs/brigadir-v2/pr/7');
		expect(text).toContain('in the repo web');
		expect(text).toContain(`git -C web diff ${old} refs/brigadir-v2/pr/7`);
		expect(text).toContain(`git -C web diff ${'f'.repeat(40)} refs/brigadir-v2/pr/7`);
		expect(text).toContain('Your comments so far — do not repeat them:');
		expect(text).toContain('- src/a.ts:7-9 (in the PR): Null check is missing');
		expect(text).not.toContain('more text');
		expect(text).toContain('- src/b.ts:3 (draft): Rename this');
		expect(text.indexOf('(in the PR)')).toBeLessThan(text.indexOf('(draft)'));
		expect(text.trim().endsWith('Leave each new finding with pr_comment.')).toBe(true);
		expect(text).not.toContain('Bring your worktree');
		const isolated = world({
			review: own,
			task: task({ launch: { isolation: 'worktree' } as AgentTask['launch'] }),
		});
		await isolated.watch.tick();
		expect(isolated.sent[0]!.text).toContain(
			'Bring your worktree to the new head before you run anything in it: git -C web merge --ff-only refs/brigadir-v2/pr/7'
		);
	});
});

describe('reviewWatchPrompt', () => {
	const input = {
		pr: 12,
		from: old,
		to: next,
		repo: '.',
		base: 'd'.repeat(40),
		worktree: false,
		comments: [] as {
			path: string;
			line: number;
			startLine: number | null;
			inPR: boolean;
			body: string;
		}[],
	};
	it('heads with the short heads and the ref, and with no comments has no list', () => {
		const text = reviewWatchPrompt(input);
		expect(text.split('\n')[0]).toBe(
			`Pull request #12 got new commits: ${old.slice(0, 12)}..${next.slice(0, 12)}. The new head is fetched as refs/brigadir-v2/pr/12 in the repo ..`
		);
		expect(text).toContain(
			`If ${old.slice(0, 12)} is not an ancestor of the new head, the branch was rewritten`
		);
		expect(text).not.toContain('Your comments so far');
		expect(text).not.toContain('Bring your worktree');
	});
	it('lists at most 100 comments', () => {
		expect(watchPromptComments).toBe(100);
		const comments = Array.from({ length: 150 }, (_, index) => ({
			path: `f${index}.ts`,
			line: index + 1,
			startLine: null,
			inPR: index % 2 === 0,
			body: `Finding ${index}`,
		}));
		const lines = reviewWatchPrompt({ ...input, comments })
			.split('\n')
			.filter((line) => line.startsWith('- '));
		expect(lines).toHaveLength(100);
		expect(lines[0]).toBe('- f0.ts:1 (in the PR): Finding 0');
		expect(lines[99]).toBe('- f99.ts:100 (draft): Finding 99');
	});
	it('cuts a comment to its first line, at most 200 characters; a range only when it starts before the line', () => {
		const lines = reviewWatchPrompt({
			...input,
			comments: [
				{ path: 'a.ts', line: 5, startLine: 5, inPR: true, body: `${'x'.repeat(300)}\nsecond` },
				{ path: 'b.ts', line: 5, startLine: 2, inPR: false, body: 'Range' },
			],
		})
			.split('\n')
			.filter((line) => line.startsWith('- '));
		expect(lines[0]).toBe(`- a.ts:5 (in the PR): ${'x'.repeat(200)}`);
		expect(lines[1]).toBe('- b.ts:2-5 (draft): Range');
	});
});

describe('a repeated review in the same chat (spec/pull-requests-and-ci#pr-agent)', () => {
	const input = {
		pr: 7,
		repo: 'web',
		base: 'c0ffee',
		to: next,
		worktree: true,
		comments: [],
	};
	it('reads what is new since the last review, after the earlier findings', () => {
		const text = reviewAgainPrompt({ ...input, from: old });
		expect(text).toContain(`${old.slice(0, 12)}..${next.slice(0, 12)}`);
		expect(text).toContain('Go through your earlier findings first');
	});
	it('reads the same head once more when nothing is new', () => {
		const text = reviewAgainPrompt({ ...input, from: next });
		expect(text).toContain('refs/brigadir-v2/pr/7');
		expect(text).toContain('Go through your earlier findings first');
	});
});
