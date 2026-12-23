import type { PullRequestDetail } from './pull-requests';
import type { TaskPR } from './pr-stage';
import type { AgentTask } from './workspace';

/** spec/task-window#overview: a finished task and one with an open pull request open on the Overview, the rest on the chat. */
export function opensOnOverview(task: AgentTask): boolean {
	return (
		task.status === 'completed' ||
		(task.status === 'done' &&
			Object.values(task.pullRequests ?? {}).some((ref) => ref.state === 'OPEN'))
	);
}
/** spec/task-window#overview-status: a line of the Status list; `next` — still ahead. */
export type TaskMoment = {
	phase: 'progress' | 'awaiting' | 'reviewing' | 'completed';
	state: 'passed' | 'now' | 'next';
	/** Null when the task does not say. */ from: string | null;
	to: string | null;
};
const earliest = (times: readonly (string | undefined | null)[]) =>
	times.filter((at): at is string => !!at && Number.isFinite(Date.parse(at))).sort()[0] ?? null;

/**
 * spec/task-window#overview-status: work until the pull request opened, waiting until somebody else said something in it, review
 * until the merge. Without a pull request only the work and the end stand.
 */
export function taskTimeline(
	task: AgentTask,
	/** When the first turn started. */ started: string | null,
	pr: TaskPR | null,
	detail: Pick<
		PullRequestDetail,
		'summary' | 'createdAt' | 'threads' | 'comments' | 'reviews'
	> | null
): TaskMoment[] {
	const done = task.status === 'completed' || pr?.stage === 'merged',
		ended = detail?.summary.closedAt ?? task.completedAt ?? null,
		moment = (
			phase: TaskMoment['phase'],
			state: TaskMoment['state'],
			from: string | null,
			to: string | null
		): TaskMoment => ({ phase, state, from, to });
	const last = moment(
		'completed',
		done ? 'passed' : 'next',
		done ? (task.completedAt ?? ended) : null,
		null
	);
	if (!pr) return [moment('progress', done ? 'passed' : 'now', started, done ? ended : null), last];
	const opened = detail?.createdAt ?? pr.since ?? null;
	// A draft is still the agent's work.
	if (pr.stage === 'draft')
		return [
			moment('progress', 'now', started, null),
			moment('awaiting', 'next', null, null),
			moment('reviewing', 'next', null, null),
			last,
		];
	const author = detail?.summary.author,
		others = (item: { author: string }) => item.author !== author,
		answered = detail
			? earliest([
					...detail.reviews.filter(others).map((item) => item.submittedAt),
					...detail.comments.filter(others).map((item) => item.createdAt),
					...detail.threads
						.flatMap((thread) => thread.comments)
						.filter(others)
						.map((item) => item.createdAt),
				])
			: null,
		reviewing = !!answered || pr.review?.state === 'reviewing';
	return [
		moment('progress', 'passed', started, opened),
		moment(
			'awaiting',
			reviewing || done ? 'passed' : 'now',
			opened,
			answered ?? (done ? ended : null)
		),
		// A merge nobody reviewed skips the review.
		...(done && !reviewing
			? []
			: [
					moment(
						'reviewing',
						done ? 'passed' : reviewing ? 'now' : 'next',
						answered,
						done ? ended : null
					),
				]),
		last,
	];
}
