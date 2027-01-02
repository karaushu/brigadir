import { create } from 'zustand';
import {
	taskPR,
	taskPRClosed,
	taskPRWaits as stageWaits,
	type AgentTask,
	type PullRequestSummary,
	type ReviewerRow,
	type TaskPR,
} from '@brigadir/core';

/**
 * spec/sidebar#pr-line: each task's PR stage, matched from the PR list App already reads for every project. It lives in a
 * store so a row re-renders only when its own stage changes; an unchanged stage keeps its object.
 */
type TaskPRs = {
	byTask: ReadonlyMap<string, TaskPR>;
	/** Tasks whose pull request was closed without a merge (spec/todo-and-slack-inbox#todo-progress). */ closed: ReadonlySet<string>;
	/** The bots' reviews of these pull requests (spec/task-window#panel-status). */ reviews: readonly ReviewerRow[];
};
const noReviews: readonly ReviewerRow[] = [];
export const useTaskPRs = create<TaskPRs>(() => ({
	byTask: new Map(),
	closed: new Set(),
	reviews: noReviews,
}));

const taskKey = (task: Pick<AgentTask, 'projectId' | 'id'>) => `${task.projectId}/${task.id}`;
const samePR = (a: TaskPR, b: TaskPR) =>
	a.number === b.number &&
	a.title === b.title &&
	a.base === b.base &&
	a.stage === b.stage &&
	a.checks === b.checks &&
	a.blockedBy === b.blockedBy &&
	a.since === b.since &&
	a.later === b.later &&
	a.review?.state === b.review?.state &&
	a.review?.who === b.review?.who;

/** No list (module off, not read yet) → pass no items: every row loses its PR line («No list, no line»). */
export function setTaskPRs(
	tasks: readonly AgentTask[],
	items: readonly { projectId: string; pr: PullRequestSummary }[],
	/** The bots' reviews, for the review state (spec/tasks#review-states). */ reviews: readonly ReviewerRow[] = noReviews
) {
	const before = useTaskPRs.getState().byTask,
		next = new Map<string, TaskPR>();
	let changed = false;
	for (const task of tasks) {
		const pr = items.length ? taskPR(task, items, reviews) : null;
		if (!pr) continue;
		const key = taskKey(task),
			old = before.get(key);
		if (old && samePR(old, pr)) next.set(key, old);
		else {
			next.set(key, pr);
			changed = true;
		}
	}
	if (changed || next.size !== before.size) useTaskPRs.setState({ byTask: next });
	const closed = new Set(
			items.length
				? tasks.filter((task) => !next.has(taskKey(task)) && taskPRClosed(task, items)).map(taskKey)
				: []
		),
		known = useTaskPRs.getState().closed;
	if (closed.size !== known.size || [...closed].some((key) => !known.has(key)))
		useTaskPRs.setState({ closed });
	if (useTaskPRs.getState().reviews !== reviews) useTaskPRs.setState({ reviews });
}

export const useTaskPR = (task: Pick<AgentTask, 'projectId' | 'id'>, enabled = true) =>
	useTaskPRs((state) => (enabled ? (state.byTask.get(taskKey(task)) ?? null) : null));

/** spec/sidebar#pr-line «Waits for the person»: not while a turn runs — the agent is on it. */
export function taskPRWaits(task: AgentTask, byTask: ReadonlyMap<string, TaskPR>) {
	return stageWaits(task, byTask.get(taskKey(task)));
}
