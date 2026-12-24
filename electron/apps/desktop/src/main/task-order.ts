import { waitsInCircle, type AgentTask, type TaskAfter, type TaskKey } from '@brigadir/core';

type Deps = {
	tasks(): Promise<AgentTask[]>;
	save(task: TaskKey, after: TaskAfter | null): Promise<unknown>;
	start(task: TaskKey): Promise<unknown>;
};
const same = (task: AgentTask, key: TaskKey) =>
	task.projectId === key.projectId && task.id === key.id;
/**
 * spec/coordinator#task-order: a backlog task that waits for another one. It looks when a task is completed, when an order changes and at
 * the app's start; nothing here runs by a timer.
 */
export class TaskOrder {
	private tail: Promise<unknown> = Promise.resolve();
	constructor(private deps: Deps) {}
	private exclusive<T>(work: () => Promise<T>): Promise<T> {
		const run = this.tail.catch(() => {}).then(work);
		this.tail = run;
		return run;
	}
	/** Sets what the task waits for (null — nothing, it stays in the backlog); what it waited for before. */
	async set(key: TaskKey, after: TaskKey | null, expected?: TaskAfter | null) {
		const result = await this.exclusive(async () => {
			const tasks = await this.deps.tasks(),
				task = tasks.find((item) => same(item, key));
			if (!task || task.archived) throw new Error('This task is gone.');
			if (task.status !== 'backlog')
				throw new Error('Only a backlog task can wait for another task.');
			const before = task.after ?? null;
			if (expected !== undefined && (expected?.id ?? null) !== (before?.id ?? null))
				throw new Error('The order changed since. Undo is off.');
			if (!after) {
				await this.deps.save(key, null);
				return { task, before, after: null };
			}
			const first = tasks.find((item) => same(item, after));
			if (!first || first.archived || first.projectId !== key.projectId)
				throw new Error('A task can wait only for an open task of its own project.');
			if (first.status === 'completed') throw new Error('That task is already completed.');
			if (
				waitsInCircle(
					tasks.filter((item) => item.projectId === key.projectId && item.status === 'backlog'),
					key.id,
					first.id
				)
			)
				throw new Error('These tasks would wait for each other.');
			const next = { id: first.id, title: first.title };
			await this.deps.save(key, next);
			return { task, before, after: next };
		});
		void this.check().catch(() => {});
		return result;
	}
	/** Starts what no longer has to wait. A first task that is gone without being completed only ends the wait. */
	check(): Promise<void> {
		return this.exclusive(async () => {
			const tasks = await this.deps.tasks();
			for (const task of tasks) {
				if (!task.after) continue;
				const first = tasks.find((item) => same(item, { ...task, id: task.after!.id })),
					completed = first?.status === 'completed',
					waits = task.status === 'backlog' && !task.archived;
				if (waits && first && !completed && !first.archived) continue;
				await this.deps.save(task, null);
				if (waits && completed)
					void this.deps.start({ projectId: task.projectId, id: task.id }).catch(() => {});
			}
		});
	}
}
