import { randomUUID } from 'node:crypto';
import {
	goalLimits,
	isGoal,
	isGoalDate,
	refreshGoal,
	type AgentTask,
	type Goal,
	type GoalChange,
	type TaskKey,
} from '@brigadir/core';
import { atomicJson, readDocument, safePath, SessionStore } from '@brigadir/persistence';

type Deps = {
	dataDir?: string | undefined;
	/** Every task, the archived ones too. */ tasks(): Promise<AgentTask[]>;
	changed(project: string): void;
};
/** Closed goals kept for `Undo`. */
const closedKept = 20;
/**
 * spec/coordinator#goals: the goals of the projects, in `goals.json`. Progress is read from the tasks each time; what a task was when last
 * seen stays, so a deleted completed task still counts.
 */
export class Goals {
	private tail: Promise<unknown> = Promise.resolve();
	constructor(private deps: Deps) {}
	private async path() {
		return safePath((await SessionStore.at(this.deps.dataDir)).root, 'goals.json');
	}
	private async stored(): Promise<Goal[]> {
		const doc = await readDocument(await this.path()).catch((error: NodeJS.ErrnoException) => {
			if (error.code === 'ENOENT') return null;
			throw error;
		});
		return Array.isArray(doc?.goals) ? doc.goals.filter(isGoal) : [];
	}
	private update<T>(change: (goals: Goal[]) => Promise<{ goals: Goal[]; result: T }>): Promise<T> {
		const work = this.tail
			.catch(() => {})
			.then(async () => {
				const { goals, result } = await change(await this.stored());
				const closed = goals.filter((goal) => goal.closedAt).slice(-closedKept);
				await atomicJson(await this.path(), {
					schemaVersion: 1,
					goals: goals.filter((goal) => !goal.closedAt || closed.includes(goal)),
				});
				return result;
			});
		this.tail = work;
		return work;
	}
	/** The open goals of a project (`*` — of all), with their tasks as they are now. */
	async list(scope: string): Promise<Goal[]> {
		const before = await this.stored(),
			mine = before.filter((goal) => !goal.closedAt && (scope === '*' || goal.project === scope));
		if (!mine.length) return [];
		const tasks = await this.deps.tasks(),
			now = mine.map((goal) => refreshGoal(goal, tasks));
		if (JSON.stringify(now) !== JSON.stringify(mine))
			await this.update(async (goals) => ({
				goals: goals.map((goal) => (goal.closedAt ? goal : refreshGoal(goal, tasks))),
				result: null,
			}));
		return now;
	}
	/** Sets, changes or closes a goal; the goal before and after. */
	async change(change: GoalChange): Promise<{ before: Goal | null; goal: Goal }> {
		const tasks = await this.deps.tasks();
		const result = await this.update(async (goals) => {
			const before = change.id
				? (goals.find(
						(goal) => goal.id === change.id && goal.project === change.project && !goal.closedAt
					) ?? null)
				: null;
			if (change.id && !before) throw new Error('This goal is gone.');
			const title = change.title?.trim().slice(0, goalLimits.title) || before?.title;
			if (!title) throw new Error('A goal needs a title.');
			if (change.due && !isGoalDate(change.due))
				throw new Error('The due date must be YYYY-MM-DD.');
			if (
				!before &&
				goals.filter((goal) => !goal.closedAt && goal.project === change.project).length >=
					goalLimits.open
			)
				throw new Error(`A project has ${goalLimits.open} goals at most. Close one first.`);
			const removed = new Set(change.remove ?? []),
				kept = (before?.tasks ?? []).filter((task) => !removed.has(task.id)),
				added = (change.add ?? []).filter((task) => !kept.some((item) => item.id === task.id));
			if (kept.length + added.length > goalLimits.tasks)
				throw new Error(`A goal holds ${goalLimits.tasks} tasks at most.`);
			const goal = refreshGoal(
				{
					id: before?.id ?? `goal-${randomUUID().slice(0, 8)}`,
					project: change.project,
					title,
					due: change.due === undefined ? (before?.due ?? null) : change.due,
					tasks: [...kept, ...added.map((task) => ({ ...task, done: false }))],
					createdAt: before?.createdAt ?? new Date().toISOString(),
					closedAt: change.close ? new Date().toISOString() : null,
				},
				tasks
			);
			return {
				goals: before ? goals.map((item) => (item === before ? goal : item)) : [...goals, goal],
				result: { before, goal },
			};
		});
		this.deps.changed(change.project);
		return result;
	}
	/** Puts a goal back as it was; null — it was not there, so it is closed. */
	async restore(id: string, before: Goal | null) {
		const project = await this.update(async (goals) => {
			const goal = goals.find((item) => item.id === id);
			if (!goal) throw new Error('This goal is gone.');
			const next = before ?? { ...goal, closedAt: new Date().toISOString() };
			return { goals: goals.map((item) => (item === goal ? next : item)), result: goal.project };
		});
		this.deps.changed(project);
	}
	/** The window's `Close`, `Remove goal` and their `Undo`. */
	async close(id: string, closed: boolean) {
		const project = await this.update(async (goals) => {
			const goal = goals.find((item) => item.id === id);
			if (!goal) throw new Error('This goal is gone.');
			return {
				goals: goals.map((item) =>
					item === goal ? { ...goal, closedAt: closed ? new Date().toISOString() : null } : item
				),
				result: goal.project,
			};
		});
		this.deps.changed(project);
	}
	/** The task's menu: in the goal or out of it. */
	async toggle(task: TaskKey, title: string, id: string) {
		const goal = (await this.list(task.projectId)).find((item) => item.id === id);
		if (!goal) return;
		const inside = goal.tasks.some((item) => item.id === task.id);
		await this.change({
			id,
			project: task.projectId,
			...(inside ? { remove: [task.id] } : { add: [{ id: task.id, title }] }),
		});
	}
}
