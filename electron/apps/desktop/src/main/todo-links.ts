import {
	completedPR,
	todoEventOutcome,
	type AgentTask,
	type PullRequestSummary,
	type TodoItem,
	type TodoList,
} from '@brigadir/core';
import type { TodoStore } from './todo-store';

type Deps = {
	store(): Promise<Pick<TodoStore, 'lists' | 'completeByTask' | 'endWait'>>;
	/** The Todo module is on. */ enabled(): boolean;
	/** Every task of the workspace, archived ones too. */ tasks(): Promise<AgentTask[]>;
};
const watches = (item: TodoItem) =>
	(!!item.on && !item.on.outcome && !item.done) || (!!item.task && !item.task.settled);
/**
 * What tasks and pull requests do to to-dos: a completed task checks the to-do it was made from (spec/todo-and-slack-inbox#todo-task), and
 * an event ends the wait for it (spec/todo-and-slack-inbox#todo-event). It looks when a task ends, when a project's pull requests are read,
 * when a list changes and at the app's start; nothing here runs by a timer.
 */
export class TodoLinks {
	private tail: Promise<unknown> = Promise.resolve();
	constructor(private deps: Deps) {}
	/** `read` — the pull requests of a project, just read. */
	check(read?: { project: string; prs: readonly PullRequestSummary[] }): Promise<void> {
		const run = this.tail.catch(() => {}).then(() => this.pass(read));
		this.tail = run;
		return run;
	}
	private async pass(read: { project: string; prs: readonly PullRequestSummary[] } | undefined) {
		if (!this.deps.enabled()) return;
		const store = await this.deps.store(),
			watched = (await store.lists()).flatMap((list: TodoList) =>
				list.items.filter(watches).map((item) => ({ list, item }))
			);
		if (!watched.length) return;
		const tasks = await this.deps.tasks();
		for (const { list, item } of watched) {
			const link = item.task;
			if (link && !link.settled) {
				const task = tasks.find((one) => one.projectId === link.projectId && one.id === link.id);
				if (task?.status === 'completed') {
					await store.completeByTask(list.id, item.id, completedPR(task));
					continue;
				}
			}
			if (item.done || !item.on || item.on.outcome) continue;
			const outcome = todoEventOutcome(
				item.on,
				tasks,
				read?.project === item.on.project ? read.prs : null
			);
			if (outcome) await store.endWait(list.id, item.id, outcome);
		}
	}
}
