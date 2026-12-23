import { create } from 'zustand';
import {
	taskPR,
	taskPRWaits as stageWaits,
	type AgentTask,
	type PullRequestSummary,
	type TaskPR,
} from '@brigadir/core';

/**
 * spec/sidebar#pr-line: each task's PR stage, matched from the PR list App already reads for every project. It lives in a
 * store so a row re-renders only when its own stage changes; an unchanged stage keeps its object.
 */
type TaskPRs = { byTask: ReadonlyMap<string, TaskPR> };
export const useTaskPRs = create<TaskPRs>(() => ({ byTask: new Map() }));

const taskKey = (task: Pick<AgentTask, 'projectId' | 'id'>) => `${task.projectId}/${task.id}`;
const samePR = (a: TaskPR, b: TaskPR) =>
	a.number === b.number &&
	a.title === b.title &&
	a.base === b.base &&
	a.stage === b.stage &&
	a.checks === b.checks &&
	a.blockedBy === b.blockedBy &&
	a.since === b.since;

/** No list (module off, not read yet) → pass no items: every row loses its PR line («No list, no line»). */
export function setTaskPRs(
	tasks: readonly AgentTask[],
	items: readonly { projectId: string; pr: PullRequestSummary }[]
) {
	const before = useTaskPRs.getState().byTask,
		next = new Map<string, TaskPR>();
	let changed = false;
	for (const task of tasks) {
		const pr = items.length ? taskPR(task, items) : null;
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
}

export const useTaskPR = (task: Pick<AgentTask, 'projectId' | 'id'>, enabled = true) =>
	useTaskPRs((state) => (enabled ? (state.byTask.get(taskKey(task)) ?? null) : null));

/** spec/sidebar#pr-line «Waits for the person»: not while a turn runs — the agent is on it. */
export function taskPRWaits(task: AgentTask, byTask: ReadonlyMap<string, TaskPR>) {
	return stageWaits(task, byTask.get(taskKey(task))?.stage);
}

/**
 * spec/sidebar#pr-line «A task with an open PR»: its work goes on in Pull requests, so Tasks leaves it out while the PR list shows the PR. A merged
 * PR brings it back, to be completed.
 */
export function movedToPR(task: AgentTask, byTask: ReadonlyMap<string, TaskPR>) {
	const pr = byTask.get(taskKey(task));
	return !!pr && pr.stage !== 'merged' && !task.archived && task.status !== 'completed';
}
