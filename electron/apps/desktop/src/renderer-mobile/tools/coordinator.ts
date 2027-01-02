/**
 * spec/coordinator#coordinator-phone: what the phone's coordinators show — the person's tasks with their pull requests from the lists the PR
 * tab reads (`tools/queue`), and which segment a project opens with on this phone.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
	crewNeedsYou,
	personTasks,
	taskPR,
	taskPRClosed,
	taskPRWaits,
	todoPR,
	type AgentTask,
	type Locale,
	type TaskPR,
	type TodoFacts,
	type TodoItem,
	type TodoList,
	type TodoWork,
} from '@brigadir/core';
import { takeTodoText } from '../../renderer/todo-work';
import { navigate } from '../router';
import { useMobile } from '../store';
import { loadQueue, useQueue } from './queue';

const keyOf = (task: Pick<AgentTask, 'projectId' | 'id'>) => `${task.projectId}/${task.id}`;
const minute = 60_000;
/** The person's tasks, of one project or of all; `ready` once the pull requests are read, so what waits is known. */
export function useCoordinatorTasks(projectId: string | null) {
	const { projects, lists, items, facts } = useQueue(),
		{ tasks: every, reviews } = facts,
		modules = useMobile((state) => state.modules),
		links = useMobile((state) => state.links),
		known = useMobile((state) => state.workspace !== null);
	const [now, setNow] = useState(Date.now);
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), minute);
		return () => clearInterval(timer);
	}, []);
	const scope = projectId ?? projects.map((project) => project.id).join('\0');
	// The machine's own cache answers a list read a moment ago.
	useEffect(() => {
		if (modules.prs && scope)
			void loadQueue(
				scope.split('\0').map((id) => ({ id })),
				false
			);
	}, [modules.prs, scope, links]);
	const tasks = useMemo(
			() =>
				personTasks(
					projectId ? every.filter((task) => task.projectId === projectId) : every,
					false
				),
			[every, projectId]
		),
		prs = useMemo(() => {
			const found = new Map<string, TaskPR>();
			if (modules.prs)
				for (const task of tasks) {
					const pr = taskPR(task, items, reviews);
					if (pr) found.set(keyOf(task), pr);
				}
			return found;
		}, [tasks, items, reviews, modules.prs]);
	const prOf = useCallback((task: AgentTask) => prs.get(keyOf(task)) ?? null, [prs]),
		waits = useCallback(
			(task: AgentTask) =>
				(!!task.crew && crewNeedsYou(task, every)) || taskPRWaits(task, prs.get(keyOf(task))),
			[every, prs]
		),
		/** What the to-dos' progress is read from (spec/todo-and-slack-inbox#todo-progress). */
		todo = useMemo<TodoFacts>(
			() => ({
				tasks: every,
				prOf,
				waits,
				closed: (task) => modules.prs && taskPRClosed(task, items),
			}),
			[every, prOf, waits, items, modules.prs]
		);
	// The bots' section is always there, so its mark says that the modules are read.
	const ready =
		known &&
		modules.bots &&
		(!modules.prs ||
			projects
				.filter((project) => !projectId || project.id === projectId)
				.every(({ id }) => lists[id]?.value || lists[id]?.error));
	return { tasks, prOf, waits, ready, now, todo };
}
/** The pull request's page: of the task that made it. */
export const openTaskPR = (task: AgentTask) =>
	navigate({ screen: 'tool', projectId: task.projectId, taskId: task.id, tool: 'pr' });

/** A to-do's pull request: in its task, or in the browser once the task is gone. */
export function openTodoPR(item: TodoItem, work: TodoWork) {
	const number = todoPR(item, work)?.number;
	if (work.task && Object.values(work.task.pullRequests ?? {}).some((ref) => ref.number === number))
		openTaskPR(work.task);
	else if (item.task?.pr) window.open(item.task.pr.url, '_blank', 'noopener,noreferrer');
}
/** spec/todo-and-slack-inbox#todo-take: the person's message goes to the project's coordinator, and its chat opens. */
export async function takeTodo(
	locale: Locale,
	project: string,
	list: TodoList,
	item?: TodoItem
): Promise<void> {
	const { id } = await window.brigadir.openCoordinator(project);
	await window.brigadir.sendBrigadirChat(id, takeTodoText(locale, list, item), []);
	navigate({ screen: 'project', projectId: project, tab: 'coordinator' });
}

const chosenKey = 'brigadir.coordinators';
const readChosen = (): string[] => {
	try {
		const value: unknown = JSON.parse(localStorage.getItem(chosenKey) ?? '[]');
		return Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
	} catch {
		return [];
	}
};
/** Whether this phone opens a project (`*` — all of them) with its coordinator; tasks until the person chooses. */
export const opensCoordinator = (scope: string): boolean => readChosen().includes(scope);
export function rememberCoordinator(scope: string, chosen: boolean) {
	const rest = readChosen().filter((item) => item !== scope);
	try {
		localStorage.setItem(chosenKey, JSON.stringify(chosen ? [...rest, scope] : rest));
	} catch {
		// Storage blocked (a private window): the choice lasts until the page closes.
	}
}
/** A project from the home, with the segment this phone left it on. */
export const openProject = (projectId: string) =>
	navigate({
		screen: 'project',
		projectId,
		...(opensCoordinator(projectId) ? { tab: 'coordinator' as const } : {}),
	});
