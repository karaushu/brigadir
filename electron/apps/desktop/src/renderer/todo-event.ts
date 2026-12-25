import { useEffect, useMemo, useState } from 'react';
import type {
	AgentTask,
	MessageKey,
	PullRequestSummary,
	TodoEvent,
	TodoEventKind,
	TodoEventTarget,
} from '@brigadir/core';

/** spec/todo-and-slack-inbox#todo-event: the choices of `On an event`, shared by the computer's popover and the phone's sheet. */
export const eventLabels: Record<TodoEventKind, MessageKey> = {
	'pr-merged': 'A PR is merged',
	'task-completed': 'A task is completed',
	'ci-failed': 'CI fails',
};
export type TodoTargetOption = {
	value: string;
	label: string;
	group: 'tasks' | 'prs';
	project: string;
	target: TodoEventTarget;
};
export const targetValue = (target: TodoEventTarget) =>
	target.kind === 'task' ? `task/${target.id}` : `pr/${target.url}`;
/**
 * What the event may be about: the open tasks of `project` (null — of every project), the last changed first, then, for an event of a pull
 * request, the open pull requests no listed task has. The one already chosen stays on the list.
 */
export function todoTargets(
	event: TodoEventKind,
	project: string | null,
	tasks: readonly AgentTask[],
	prs: readonly { project: string; pr: PullRequestSummary }[],
	chosen?: TodoEvent
): TodoTargetOption[] {
	const open = tasks
			.filter(
				(task) =>
					task.status !== 'completed' &&
					!task.archived &&
					(project === null || task.projectId === project)
			)
			.sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '')),
		taken = new Set(
			open.flatMap((task) => Object.values(task.pullRequests ?? {}).map((x) => x.url))
		);
	const options: TodoTargetOption[] = open.map((task) => {
		const target = { kind: 'task' as const, id: task.id, title: task.title.slice(0, 500) };
		return {
			value: targetValue(target),
			label: task.title,
			group: 'tasks',
			project: task.projectId,
			target,
		};
	});
	if (event !== 'task-completed')
		for (const { project: owner, pr } of prs) {
			if ((pr.state !== 'OPEN' && pr.state !== 'DRAFT') || taken.has(pr.url)) continue;
			const target = {
				kind: 'pr' as const,
				url: pr.url,
				number: pr.number,
				title: pr.title.slice(0, 500),
			};
			options.push({
				value: targetValue(target),
				label: `#${pr.number} ${pr.title}`,
				group: 'prs',
				project: owner,
				target,
			});
		}
	if (
		chosen &&
		(event !== 'task-completed' || chosen.target.kind === 'task') &&
		!options.some((option) => option.value === targetValue(chosen.target))
	) {
		const { target } = chosen;
		options.unshift({
			value: targetValue(target),
			label: target.kind === 'pr' ? `#${target.number} ${target.title}` : target.title,
			group: target.kind === 'pr' ? 'prs' : 'tasks',
			project: chosen.project,
			target,
		});
	}
	return options;
}
/** `todoTargets` with the pull requests read once the form is open; `prs` — the Pull requests module is on. */
export function useTodoTargets(input: {
	open: boolean;
	event: TodoEventKind;
	project: string | null;
	projects: readonly string[];
	tasks: readonly AgentTask[];
	prs: boolean;
	chosen?: TodoEvent | undefined;
}): TodoTargetOption[] {
	const { open, event, project, tasks, prs, chosen } = input,
		[read, setRead] = useState<{ project: string; pr: PullRequestSummary }[]>([]),
		owners = (project ? [project] : input.projects).join('/');
	useEffect(() => {
		if (!open || !prs || !owners) return;
		let live = true;
		void Promise.all(
			owners.split('/').map((id) =>
				window.brigadir.readPullRequests(id, null).then(
					(snapshot) =>
						snapshot.repos.flatMap((repo) => repo.prs.map((pr) => ({ project: id, pr }))),
					() => []
				)
			)
		).then((lists) => live && setRead(lists.flat()));
		return () => {
			live = false;
		};
	}, [open, prs, owners]);
	return useMemo(
		() => todoTargets(event, project, tasks, prs ? read : [], chosen),
		[event, project, tasks, prs, read, chosen]
	);
}
