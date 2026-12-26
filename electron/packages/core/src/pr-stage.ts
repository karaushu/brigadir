import { t, type Locale } from './messages';
import { putOff, type PRChecksState, type PullRequestSummary } from './pull-requests';
import type { ReviewerRow } from './pr-reviewer';
import { personTasks } from './sidebar';
import { isPRAgent, type AgentTask } from './workspace';

/** spec/sidebar#pr-line: what a task's pull request waits for, one per task. */
export type TaskPRStage =
	'merged' | 'draft' | 'conflict' | 'failed' | 'changes' | 'checks' | 'blocked' | 'ready';
export type TaskPR = {
	number: number;
	title: string;
	base: string;
	stage: TaskPRStage;
	/** The checks glyph after the stage; `none` — no glyph (no checks, or merged). */ checks: PRChecksState;
	/** `blocked`: why GitHub blocks the merge — a required review, the branch behind its base, or another branch rule. */ blockedBy?:
		'review' | 'behind' | 'rule';
	/** spec/sidebar#pr-line «Age»: since when — the merge of a merged PR, else its opening; absent when the list does not say. */ since?: string;
	/** spec/tasks#review-states: the PR is open for review; absent — it is not there yet, or merged. */ review?: TaskPRReviewState;
	/** spec/pull-requests-and-ci#pr-later: put off, so it does not wait for the person. */ later?: true;
};
/** spec/tasks#review-states: nobody has started (`awaiting`), or somebody has. `who` — whom it waits for, or who reviews. */
export type TaskPRReviewState = {
	state: 'awaiting' | 'reviewing';
	who: string | null;
};

/** spec/sidebar#pr-line «Age»: shown once the PR is older than a day. */
export const prAgeAfterMs = 24 * 60 * 60 * 1000;
export function taskPRAgeShown(pr: TaskPR, now: number = Date.now()): boolean {
	const at = pr.since ? Date.parse(pr.since) : NaN;
	return Number.isFinite(at) && now - at >= prAgeAfterMs;
}

/** spec/sidebar#pr-line «When (first match)»; a closed PR has no stage. */
export function prStage(pr: PullRequestSummary): TaskPRStage | null {
	if (pr.state === 'CLOSED') return null;
	if (pr.state === 'MERGED') return 'merged';
	if (pr.state === 'DRAFT') return 'draft';
	if (pr.merge === 'conflict') return 'conflict';
	if (pr.checks === 'fail') return 'failed';
	if (pr.reviewDecision === 'CHANGES_REQUESTED') return 'changes';
	if (pr.checks === 'pending') return 'checks';
	if (pr.merge === 'blocked' || pr.merge === 'behind') return 'blocked';
	// GitHub is still computing the merge state: a required review it already reported still blocks it.
	if ((pr.merge ?? 'unknown') === 'unknown' && pr.reviewDecision === 'REVIEW_REQUIRED')
		return 'blocked';
	return 'ready';
}

/** spec/sidebar#pr-line «Waits for the person»: these rank right after `needs-you`. */
export const prWaitsForPerson = (stage: TaskPRStage | null | undefined) =>
	stage === 'ready' || stage === 'conflict' || stage === 'failed' || stage === 'changes';

/** spec/sidebar#pr-line «Waits for the person»: not while a turn runs — the agent is on it — nor while the person put the PR or the task off. */
export const taskPRWaits = (
	task: Pick<AgentTask, 'status' | 'later'>,
	pr: Pick<TaskPR, 'stage' | 'later'> | null | undefined
) =>
	!task.later &&
	task.status !== 'working' &&
	task.status !== 'preparing' &&
	!pr?.later &&
	prWaitsForPerson(pr?.stage);

/** spec/sidebar#pr-line «Which PR»: the one that waits for the person first, then the rest in this order. */
const stageRank: Record<TaskPRStage, number> = {
	conflict: 0,
	failed: 1,
	changes: 2,
	ready: 3,
	checks: 4,
	blocked: 5,
	draft: 6,
	merged: 7,
};

/** States of a bot that has not read the pull request, or no longer follows it. */
const botIdle: readonly string[] = [
	'offer',
	'queued',
	'ci',
	'checks',
	'conflict',
	'draft',
	'covered',
	'paused',
	'stopped',
	'merged',
	'closed',
];
/**
 * spec/tasks#review-states: GitHub has no «in review», so it is read from what people and bots did. A started review keeps the task
 * there while its fixes are checked; before that the PR has to be ready to be read.
 */
export function prReviewState(
	pr: PullRequestSummary,
	reviews: readonly Pick<ReviewerRow, 'name' | 'state' | 'pr' | 'reviewed'>[] = []
): TaskPRReviewState | null {
	if (pr.state !== 'OPEN') return null;
	const answered = pr.reviewers.find(
			(reviewer) => reviewer.state !== 'REQUESTED' && reviewer.login !== pr.author
		),
		bot = reviews.find(
			(row) => row.pr.url === pr.url && (row.reviewed !== null || !botIdle.includes(row.state))
		);
	if (answered || bot || pr.reviewDecision === 'APPROVED')
		return { state: 'reviewing', who: answered?.login ?? bot?.name ?? null };
	if (pr.checks === 'fail' || pr.checks === 'pending' || pr.merge === 'conflict') return null;
	return {
		state: 'awaiting',
		who: pr.reviewers.find((reviewer) => reviewer.state === 'REQUESTED')?.login ?? null,
	};
}

/** How long after a merge it still completes its task: a merge older than this belongs to a task the person left open. */
const mergeCompletesFor = 3 * 86_400_000;
/**
 * spec/tasks#merge-completes: the merged pull request that completes the task now, or null. The agent is done, no other pull request of
 * the task is open, and this one has not completed it before.
 */
export function mergedTaskPR(
	task: AgentTask,
	prs: readonly PullRequestSummary[],
	now: number
): string | null {
	if (task.status !== 'done' || task.archived || task.crewTaskId || isPRAgent(task)) return null;
	const own = Object.values(task.pullRequests ?? {}).map((ref) =>
		prs.find((pr) => pr.url === ref.url)
	);
	if (own.some((pr) => !pr || pr.state === 'OPEN' || pr.state === 'DRAFT')) return null;
	const last = own
		.flatMap((pr) => (pr?.state === 'MERGED' && pr.closedAt ? [pr] : []))
		.sort((a, b) => b.closedAt!.localeCompare(a.closedAt!))[0];
	return last && last.url !== task.mergedPR && now - Date.parse(last.closedAt!) < mergeCompletesFor
		? last.url
		: null;
}

/** The facts a stage's line is written from (`taskPRStageText`). */
export function stagePR(pr: PullRequestSummary, stage: TaskPRStage): TaskPR {
	const since = stage === 'merged' ? pr.closedAt : pr.createdAt;
	return {
		number: pr.number,
		title: pr.title,
		base: pr.base,
		stage,
		checks: stage === 'merged' ? 'none' : pr.checks,
		...(since ? { since } : {}),
		...(stage === 'blocked'
			? {
					blockedBy:
						pr.merge === 'behind'
							? ('behind' as const)
							: pr.reviewDecision === 'REVIEW_REQUIRED'
								? ('review' as const)
								: ('rule' as const),
				}
			: {}),
	};
}

/**
 * spec/sidebar#pr-line: the task's recorded pull requests (`task.pullRequests`) matched by URL to the PR list of its
 * project. A PR the list does not hold has no stage: no list, no line.
 */
export function taskPR(
	task: AgentTask,
	items: readonly { projectId: string; pr: PullRequestSummary }[],
	reviews: readonly ReviewerRow[] = []
): TaskPR | null {
	let best: TaskPR | null = null;
	// A PR put off speaks only when the task has no other.
	const rank = (pr: TaskPR) => stageRank[pr.stage] + (pr.later ? 10 : 0);
	for (const ref of Object.values(task.pullRequests ?? {})) {
		const pr = items.find(
			(item) => item.projectId === task.projectId && item.pr.url === ref.url
		)?.pr;
		const stage = pr ? prStage(pr) : null;
		if (!pr || !stage) continue;
		const review = prReviewState(pr, reviews),
			found: TaskPR = {
				...stagePR(pr, stage),
				...(review ? { review } : {}),
				...(putOff(pr) ? { later: true } : {}),
			};
		if (!best || rank(found) < rank(best)) best = found;
	}
	return best;
}

/**
 * spec/notifications-slack-notes-and-schedules#dock-badge: the person's live tasks whose PR waits for them. A `needs-you`
 * task is left out: its request counts it, unless Brigadir still answers that request itself.
 */
export function tasksWithWaitingPR(
	tasks: readonly AgentTask[],
	items: readonly { projectId: string; pr: PullRequestSummary }[]
): AgentTask[] {
	return personTasks(tasks).filter(
		(task) =>
			task.status !== 'completed' &&
			task.status !== 'needs-you' &&
			taskPRWaits(task, taskPR(task, items))
	);
}

/** spec/sidebar#pr-line «Text». */
export function taskPRStageText(locale: Locale, pr: TaskPR): string {
	switch (pr.stage) {
		case 'merged':
			return t(locale, 'Merged (PR)');
		case 'draft':
			return t(locale, 'Draft (PR)');
		case 'conflict':
			return t(locale, 'Conflicts with {base}').replace('{base}', pr.base);
		case 'failed':
			return t(locale, 'Checks failed');
		case 'changes':
			return t(locale, 'Changes requested');
		case 'checks':
			return t(locale, 'Checks are running');
		case 'blocked':
			return pr.blockedBy === 'behind'
				? t(locale, 'Behind {base}').replace('{base}', pr.base)
				: pr.blockedBy === 'review'
					? pr.review?.state === 'awaiting' && pr.review.who
						? t(locale, 'Waiting for {name}').replace('{name}', pr.review.who)
						: t(locale, 'Review required')
					: t(locale, 'Merge blocked');
		case 'ready':
			return t(locale, 'Ready to merge');
	}
}
