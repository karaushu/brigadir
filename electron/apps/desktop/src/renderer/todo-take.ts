import { useMemo } from 'react';
import {
	crewNeedsYou,
	t,
	todoPR,
	type AgentTask,
	type Locale,
	type TodoFacts,
	type TodoItem,
	type TodoList,
	type TodoWork,
} from '@brigadir/core';
import { useWorkspace } from './store';
import { taskPRWaits, useTaskPRs } from './task-pr';
import { openTaskPR } from './task-state';
import { takeTodoText } from './todo-work';
import { toastError } from './ui/Toast';

/** What the to-dos' progress is read from in the window: the tasks and the pull requests it already has. */
const keyOf = (task: Pick<AgentTask, 'projectId' | 'id'>) => `${task.projectId}/${task.id}`;
export function useTodoFacts(tasks: readonly AgentTask[]): TodoFacts {
	const { byTask, closed } = useTaskPRs();
	return useMemo(
		() => ({
			tasks,
			prOf: (task) => byTask.get(keyOf(task)),
			waits: (task) => (!!task.crew && crewNeedsYou(task, tasks)) || taskPRWaits(task, byTask),
			closed: (task) => closed.has(keyOf(task)),
		}),
		[tasks, byTask, closed]
	);
}
/**
 * `Move to project` of a list: the projects as a native menu, from the row or the screen's chip. The chosen project; null — `No project`,
 * or nothing was chosen.
 */
export async function moveTodoList(
	locale: Locale,
	id: string,
	at?: HTMLElement
): Promise<string | null> {
	const box = at?.getBoundingClientRect();
	const choice = await window.brigadir.todoProjectMenu(
		id,
		box ? box.left : null,
		box ? box.bottom + 4 : null
	);
	if (!choice) return null;
	const project = choice === 'none' ? null : choice;
	try {
		await window.brigadir.setTodoListProject(id, project);
		return project;
	} catch {
		toastError(t(locale, 'Could not save the to-do.'));
		return null;
	}
}
/**
 * spec/todo-and-slack-inbox#todo-take: hands the list, or one to-do, to the project's coordinator. A list without a project asks for one
 * first, at `at`; leaving that menu leaves everything as it was.
 */
export async function takeTodo(locale: Locale, list: TodoList, item?: TodoItem, at?: HTMLElement) {
	const known = useWorkspace
			.getState()
			.workspace?.projects.some((project) => project.id === list.project),
		project = known ? list.project : await moveTodoList(locale, list.id, at);
	if (project)
		useWorkspace.getState().openCoordinator(project, { ask: takeTodoText(locale, list, item) });
}
/** Opens a to-do's pull request in its task; one whose task is gone opens in the browser. */
export function openTodoPR(
	item: TodoItem,
	work: TodoWork,
	onOpenTask: (task: AgentTask) => void
): void {
	const shown = todoPR(item, work),
		ref = Object.entries(work.task?.pullRequests ?? {}).find(
			([, one]) => one.number === shown?.number
		);
	if (work.task && ref) {
		openTaskPR(work.task, { scopeId: ref[0], number: ref[1].number });
		onOpenTask(work.task);
	} else if (item.task?.pr) void window.brigadir.openWebLink(item.task.pr.url);
}
