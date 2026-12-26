import { isRecord, type AgentTask } from './workspace';

/** spec/coordinator#goals: several tasks of a project under one name and date. `done` outlives the task, so an archived one still counts. */
export type GoalTask = { id: string; title: string; done: boolean };
export type Goal = {
	id: string;
	project: string;
	title: string;
	/** `YYYY-MM-DD`; null — no date. */ due: string | null;
	tasks: GoalTask[];
	createdAt: string;
	/** Closed or removed: no longer shown; `Undo` opens it again. */ closedAt: string | null;
};
export const goalLimits = { open: 5, tasks: 40, title: 80 } as const;
/** What a goal is changed to: a new one without `id`; `add` and `remove` are tasks. */
export type GoalChange = {
	id?: string;
	project: string;
	title?: string;
	due?: string | null;
	add?: readonly { id: string; title: string }[];
	remove?: readonly string[];
	close?: boolean;
};
/** spec/coordinator#goals: what the coordinator did with a goal, with `Undo`. */
export type GoalCard = {
	type: 'goal';
	id: string;
	at: string;
	action: 'set' | 'changed' | 'closed';
	goal: Goal;
	before: Goal | null;
	state: 'done' | 'undone';
};
export const isGoalDate = (value: unknown): value is string =>
	typeof value === 'string' &&
	/^\d{4}-\d{2}-\d{2}$/.test(value) &&
	!Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
	new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);
const text = (value: unknown, limit: number): value is string =>
	typeof value === 'string' && value.length > 0 && value.length <= limit;
export const isGoal = (value: unknown): value is Goal =>
	isRecord(value) &&
	text(value.id, 100) &&
	text(value.project, 200) &&
	text(value.title, 200) &&
	(value.due === null || isGoalDate(value.due)) &&
	text(value.createdAt, 40) &&
	(value.closedAt === null || text(value.closedAt, 40)) &&
	Array.isArray(value.tasks) &&
	value.tasks.length <= goalLimits.tasks &&
	value.tasks.every(
		(task) =>
			isRecord(task) &&
			text(task.id, 200) &&
			typeof task.title === 'string' &&
			task.title.length <= 1000 &&
			typeof task.done === 'boolean'
	);
export const isGoalCard = (card: Record<string, unknown>): boolean =>
	text(card.at, 40) &&
	['set', 'changed', 'closed'].includes(String(card.action)) &&
	isGoal(card.goal) &&
	(card.before === null || isGoal(card.before)) &&
	(card.state === 'done' || card.state === 'undone');

/** The goal with its tasks as they are now; a task that is gone stays only when it was completed. */
export function refreshGoal(
	goal: Goal,
	tasks: readonly Pick<AgentTask, 'id' | 'projectId' | 'title' | 'status'>[]
): Goal {
	return {
		...goal,
		tasks: goal.tasks.flatMap((item) => {
			const task = tasks.find((one) => one.id === item.id && one.projectId === goal.project);
			if (task) return [{ id: item.id, title: task.title, done: task.status === 'completed' }];
			return item.done ? [item] : [];
		}),
	};
}
export const goalDone = (goal: Pick<Goal, 'tasks'>): number =>
	goal.tasks.filter((task) => task.done).length;
export const goalReached = (goal: Pick<Goal, 'tasks'>): boolean =>
	goal.tasks.length > 0 && goalDone(goal) === goal.tasks.length;
/** The day after the due date has begun and the goal is not reached. */
export function goalOverdue(goal: Pick<Goal, 'tasks' | 'due'>, now: number): boolean {
	if (!goal.due || goalReached(goal)) return false;
	const [year, month, day] = goal.due.split('-').map(Number);
	return now >= new Date(year!, month! - 1, day! + 1).getTime();
}
/**
 * spec/coordinator#goals: the task that holds the goal back. One that waits for the person comes first; otherwise the one that other tasks
 * of the goal start after. Among equals, the one more tasks start after, then the goal's own order.
 */
export function goalHolder(
	goal: Pick<Goal, 'tasks'>,
	tasks: readonly Pick<AgentTask, 'id' | 'status' | 'after'>[],
	waits: ReadonlySet<string>
): { id: string; waits: boolean; blocks: number } | null {
	const open = goal.tasks.filter((task) => !task.done),
		inGoal = new Set(open.map((task) => task.id)),
		after = new Map(
			tasks
				.filter((task) => inGoal.has(task.id) && task.status === 'backlog' && task.after)
				.map((task) => [task.id, task.after!.id])
		);
	const held = (id: string) => {
		const found = new Set<string>();
		for (let grew = true; grew;) {
			grew = false;
			for (const [task, first] of after)
				if (!found.has(task) && task !== id && (first === id || found.has(first))) {
					found.add(task);
					grew = true;
				}
		}
		return found.size;
	};
	const ranked = open
		.map((task) => ({ id: task.id, waits: waits.has(task.id), blocks: held(task.id) }))
		.filter((task) => task.waits || (task.blocks > 0 && !after.has(task.id)))
		.sort((a, b) => Number(b.waits) - Number(a.waits) || b.blocks - a.blocks);
	return ranked[0] ?? null;
}
/** What the coordinator is told about the goals (English, rule 12). */
export const goalsText = (goals: readonly Goal[]): string =>
	goals
		.map((goal) => {
			const left = goal.tasks.filter((task) => !task.done);
			return `- Goal «${goal.title}» (${goal.id})${goal.due ? `, due ${goal.due}` : ''}: ${goalDone(goal)} of ${goal.tasks.length} tasks completed.${
				left.length ? ` Left: ${left.map((task) => `«${task.title}»`).join(', ')}.` : ''
			}`;
		})
		.join('\n');
