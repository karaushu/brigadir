import { t, type Locale } from './messages';
import type { PullRequestSummary, RepoPullRequests } from './pull-requests';
import { crewNeedsYou } from './sidebar';
import { todoReminderPresets, todoWhenLabel } from './todo-reminder';
import { isRecord, taskStatuses, type AgentTask, type TaskStatus } from './workspace';

/**
 * spec/tasks#task-later: a task the person put off. `until` — when it comes back, `null` — once its pull requests are merged or closed;
 * `from` — its state then: only a later question or failure brings it back early.
 */
export type TaskLater = { until: string | null; from: TaskStatus };
export const isTaskLater = (value: unknown): value is TaskLater =>
	isRecord(value) &&
	Object.keys(value).every((key) => key === 'until' || key === 'from') &&
	(value.until === null ||
		(typeof value.until === 'string' &&
			value.until.length <= 40 &&
			Number.isFinite(Date.parse(value.until)))) &&
	taskStatuses.some((status) => status === value.from);

export const taskLaterChoices = ['hour', 'evening', 'tomorrow', 'monday', 'merge'] as const;
export type TaskLaterChoice = (typeof taskLaterChoices)[number];
/** The times of the task menu's `Snooze`; `evening` is offered an hour before 18:00 at the latest, `monday` when it is not tomorrow. */
export function taskLaterTimes(
	now = Date.now()
): { choice: Exclude<TaskLaterChoice, 'merge'>; at: number }[] {
	const { hour, tomorrow, monday } = todoReminderPresets(now),
		evening = new Date(now).setHours(18, 0, 0, 0);
	return [
		{ choice: 'hour', at: hour },
		...(evening - now > 3_600_000 ? [{ choice: 'evening' as const, at: evening }] : []),
		{ choice: 'tomorrow', at: tomorrow },
		...(monday !== tomorrow ? [{ choice: 'monday' as const, at: monday }] : []),
	];
}

/** When a put-off task comes back, at the end of its row: `Tomorrow 9:00`. */
export const taskLaterWhen = (locale: Locale, { until }: TaskLater, now = Date.now()): string =>
	until === null ? t(locale, 'After the PR merge') : todoWhenLabel(locale, Date.parse(until), now);
export const taskSnoozedText = (locale: Locale, later: TaskLater, now = Date.now()): string =>
	later.until === null
		? t(locale, 'Snoozed till the PR merge')
		: t(locale, 'Snoozed · {when}').replace('{when}', taskLaterWhen(locale, later, now));

const openStates: readonly string[] = ['OPEN', 'DRAFT'];
type Later = Pick<
	AgentTask,
	'status' | 'later' | 'archived' | 'crewTaskId' | 'pullRequests' | 'crew' | 'projectId' | 'id'
>;
/** What the task's menu offers: put it off, bring it back, or nothing — a finished task, a worker, or one that waits for the person now. */
export function taskLaterOffer(
	task: AgentTask,
	tasks: readonly AgentTask[]
): 'offer' | 'on' | null {
	if (task.later) return 'on';
	return task.archived ||
		task.crewTaskId ||
		['backlog', 'completed', 'needs-you'].includes(task.status) ||
		crewNeedsYou(task, tasks)
		? null
		: 'offer';
}
export const hasOpenPR = (task: Pick<Later, 'pullRequests'>) =>
	Object.values(task.pullRequests ?? {}).some((ref) => openStates.includes(ref.state));

/** The task is back: its time came, it was finished, or its agent (or a worker) now needs the person. */
export function taskLaterOver(
	task: AgentTask,
	later: TaskLater,
	tasks: readonly AgentTask[],
	now: number
): boolean {
	return (
		(later.until !== null && Date.parse(later.until) <= now) ||
		!!task.archived ||
		['backlog', 'completed', 'needs-you'].includes(task.status) ||
		(task.status === 'failed' && later.from !== 'failed') ||
		crewNeedsYou(task, tasks)
	);
}
type RepoList = Pick<RepoPullRequests, 'repository' | 'error' | 'partial' | 'limit'> & {
	prs: readonly Pick<PullRequestSummary, 'url' | 'state'>[];
};
/** `After the PR merge`: none of the task's pull requests is open. One missing from a list read in full was closed long ago. */
export function taskMergeOver(
	task: Pick<Later, 'pullRequests'>,
	repos: readonly RepoList[]
): boolean {
	return Object.values(task.pullRequests ?? {}).every((ref) => {
		const pr = repos.flatMap((repo) => repo.prs).find((item) => item.url === ref.url);
		if (pr) return !openStates.includes(pr.state);
		return repos.some(
			(repo) =>
				!!repo.repository &&
				ref.url.startsWith(`${repo.repository.url}/pull/`) &&
				!repo.error &&
				!repo.partial &&
				!repo.limit
		);
	});
}

const clock = (at: Date) => `${at.getHours()}:${String(at.getMinutes()).padStart(2, '0')}`;
/** `Until tomorrow · 9:00`. */
export function taskLaterLabel(locale: Locale, choice: TaskLaterChoice, at?: number): string {
	const name = t(
		locale,
		choice === 'hour'
			? 'For 1 hour'
			: choice === 'evening'
				? 'Until this evening'
				: choice === 'tomorrow'
					? 'Until tomorrow'
					: choice === 'monday'
						? 'Until Monday'
						: 'After the PR merge'
	);
	return at === undefined ? name : `${name} · ${clock(new Date(at))}`;
}
