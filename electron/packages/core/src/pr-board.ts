import { isOpenPR, type PullRequestSummary } from './pull-requests';
import type { AgentTask } from './workspace';

/** spec/pull-requests-and-ci#pr-queue: which PRs a list or a bot takes. */
export type PRFilter = 'all' | 'mine' | 'waiting';
export const prFilters: readonly PRFilter[] = ['all', 'mine', 'waiting'];

/** A review started here (spec/pull-requests-and-ci#pr-queue): drafts, a general comment or verdict (`note`), viewed files — from the PR review file (spec/pull-requests-and-ci#review-drafts). */
export type PRLocalReview = {
	drafts: number;
	note: boolean;
	viewed: { n: number; of: number } | null;
};
export function reviewStarted(local: PRLocalReview | null | undefined) {
	return Boolean(local && (local.drafts > 0 || local.note || (local.viewed?.n ?? 0) > 0));
}
/** A PR key within a project: the canonical repo id (spec/pull-requests-and-ci#review-drafts) and the number. */
export const prKeyOf = (scopeId: string, number: number) => `${scopeId}#${number}`;
/** What a project's record in project-views.json was written for; kept so older files still read. */
export type ProjectTab = 'tasks' | 'prs' | 'notes';
export type ProjectMode = {
	tab: ProjectTab;
	filter: PRFilter;
	repo?: string | null;
	/** spec/pull-requests-and-ci#pr-queue: the project the queue shows, in the `*` record; none — all of them. */ project?:
		string | null;
};
const optionalId = (value: unknown) =>
	value === undefined || value === null || (typeof value === 'string' && value.length <= 400);
export const isProjectMode = (value: unknown): value is ProjectMode =>
	typeof value === 'object' &&
	value !== null &&
	((value as ProjectMode).tab === 'tasks' ||
		(value as ProjectMode).tab === 'prs' ||
		(value as ProjectMode).tab === 'notes') &&
	prFilters.includes((value as ProjectMode).filter) &&
	optionalId((value as ProjectMode).repo) &&
	optionalId((value as ProjectMode).project);
export function prPasses(
	pr: Pick<PullRequestSummary, 'mine' | 'waiting' | 'state'>,
	filter: PRFilter
) {
	return filter === 'all' || (filter === 'mine' ? pr.mine : isOpenPR(pr) && pr.waiting);
}

/**
 * The task a PR belongs to (spec/remote-access-and-mobile#phone-pr-list; spec/pull-requests-and-ci#pr-queue): the PR recorded on a live task of the project — by its address,
 * which names the repo too, or by the repo id and number when the task works in the main tree.
 */
export function prTask(
	tasks: readonly AgentTask[],
	projectId: string,
	item: { scopeId: string; number: number; url?: string | undefined }
): AgentTask | null {
	return (
		tasks.find(
			(task) =>
				task.projectId === projectId &&
				!task.archived &&
				Object.entries(task.pullRequests ?? {}).some(
					([scopeId, ref]) =>
						ref.number === item.number &&
						((item.url !== undefined && ref.url === item.url) || scopeId === item.scopeId)
				)
		) ?? null
	);
}

/**
 * spec/pull-requests-and-ci#review-with-agent: the live review task of a PR — not archived, `prReview.mode = review`, the same number and repo (its id,
 * or its name in the project when the PR is shown from a worktree). Several (older data): the most recently updated.
 */
export function liveReviewTask(
	tasks: readonly AgentTask[],
	pr: { projectId: string; number: number; scopeId: string; repo?: string | null }
): AgentTask | null {
	const found = tasks.filter(
		(task) =>
			task.projectId === pr.projectId &&
			!task.archived &&
			task.prReview?.mode === 'review' &&
			task.prReview.number === pr.number &&
			(task.prReview.scopeId === pr.scopeId || (!!pr.repo && task.prReview.repo === pr.repo))
	);
	return found.reduce<AgentTask | null>(
		(best, task) => (!best || (task.updatedAt ?? '') > (best.updatedAt ?? '') ? task : best),
		null
	);
}
