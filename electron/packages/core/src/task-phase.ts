import { sidebarTasks } from './sidebar';
import type { TaskPR } from './pr-stage';
import { isId, type AgentTask } from './workspace';

/** spec/tasks#task-phases: where a task is on its way — the sections of the sidebar's Tasks list. */
export const taskPhases = ['progress', 'review', 'completed', 'backlog', 'later'] as const;
export type TaskPhase = (typeof taskPhases)[number];
export const isTaskPhase = (value: unknown): value is TaskPhase =>
	taskPhases.includes(value as TaskPhase);
/** spec/sidebar#task-grouping: `project` — sections under each project; `together` — one set of sections for every project. */
export const taskGroupings = ['project', 'together'] as const;
export type TaskGrouping = (typeof taskGroupings)[number];
export const isTaskGrouping = (value: unknown): value is TaskGrouping =>
	taskGroupings.includes(value as TaskGrouping);
/** A section's fold in sidebar.json: `<project id>/<phase>`, or `*` for the sections of every project together. */
export const taskSectionKey = (projectId: string | null, phase: TaskPhase) =>
	`${projectId ?? '*'}/${phase}`;
export function isTaskSectionKey(value: unknown): value is string {
	if (typeof value !== 'string') return false;
	const at = value.indexOf('/'),
		owner = value.slice(0, at);
	return at > 0 && (owner === '*' || isId(owner)) && isTaskPhase(value.slice(at + 1));
}

/**
 * spec/tasks#task-phases: the person's own word (backlog, completed) first, then the pull request. A merged PR leaves the task in
 * progress until it is completed.
 */
export function taskPhase(
	task: Pick<AgentTask, 'status' | 'later'>,
	pr: Pick<TaskPR, 'review'> | null | undefined
): TaskPhase {
	if (task.status === 'backlog') return 'backlog';
	if (task.status === 'completed') return 'completed';
	// spec/tasks#task-later: put off by the person until a time or a merge.
	if (task.later) return 'later';
	return pr?.review ? 'review' : 'progress';
}

export type TaskSection<T extends AgentTask = AgentTask> = { phase: TaskPhase; tasks: T[] };
/** The sections that hold a task, in their order, each in the list's own order (`sidebarTasks`). `prOf` — the task's PR line. */
export function taskSections(
	tasks: readonly AgentTask[],
	prOf: (task: AgentTask) => TaskPR | null | undefined,
	quietRuns = false,
	prWaits: (task: AgentTask) => boolean = () => false
): TaskSection[] {
	const ordered = sidebarTasks(tasks, quietRuns, prWaits);
	return taskPhases.flatMap((phase) => {
		const found = ordered.filter((task) => taskPhase(task, prOf(task)) === phase);
		return found.length ? [{ phase, tasks: found }] : [];
	});
}
