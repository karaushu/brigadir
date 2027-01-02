import type { Goal } from './goals';
import type { Matter } from './matters';
import { isTaskKey, type SessionEvent, type TaskKey } from './session';
import { isRecord, type AgentTask } from './workspace';

/** spec/coordinator#task-order: a backlog task starts by itself once this task of its project is completed. */
export type TaskAfter = { id: string; title: string };
export const isTaskAfter = (value: unknown): value is TaskAfter =>
	isRecord(value) &&
	typeof value.id === 'string' &&
	!!value.id &&
	value.id.length <= 200 &&
	typeof value.title === 'string' &&
	value.title.length <= 1000;

export type ProposedTodo = { id: string; title: string };
/** spec/coordinator#propose-tasks: one task of a proposed split. */
export type ProposedTask = {
	title: string;
	prompt: string;
	start: 'now' | 'backlog';
	/** Starts after an earlier task of the card (its index) or after an open task. */
	after?: number | TaskAfter;
	/** Why it is there or when it starts, in the agent's words. */ note?: string;
	/** Chosen when the card appears. */ chosen: boolean;
	/** spec/coordinator#propose-list: the to-dos of the card's list this task covers. */ todos?: ProposedTodo[];
	/** The created task, or `failed`. */ task?: TaskKey;
	failed?: true;
};
export type TasksCard = {
	type: 'tasks';
	id: string;
	project: string;
	title: string;
	items: ProposedTask[];
	/** spec/coordinator#propose-list: the to-do list it splits, and its open to-dos in no task. */
	list?: { id: string; name: string };
	rest?: ProposedTodo[];
	state: 'proposed' | 'created' | 'declined';
};
/** spec/coordinator#task-order: an order the coordinator set, with `Undo`. */
export type OrderCard = {
	type: 'order';
	id: string;
	at: string;
	task: TaskKey;
	title: string;
	after: TaskAfter | null;
	before: TaskAfter | null;
	reason: string;
	state: 'done' | 'undone';
};
const text = (value: unknown, limit: number): value is string =>
	typeof value === 'string' && value.length <= limit;
const isTodos = (value: unknown): value is ProposedTodo[] =>
	Array.isArray(value) &&
	value.every((item) => isRecord(item) && text(item.id, 200) && text(item.title, 500));
export const isTasksCard = (c: Record<string, unknown>): boolean =>
	text(c.project, 1000) &&
	text(c.title, 500) &&
	['proposed', 'created', 'declined'].includes(String(c.state)) &&
	(c.list === undefined || (isRecord(c.list) && text(c.list.id, 200) && text(c.list.name, 500))) &&
	(c.rest === undefined || isTodos(c.rest)) &&
	Array.isArray(c.items) &&
	c.items.length > 0 &&
	c.items.every(
		(item, index) =>
			isRecord(item) &&
			text(item.title, 500) &&
			text(item.prompt, 20_000) &&
			(item.start === 'now' || item.start === 'backlog') &&
			typeof item.chosen === 'boolean' &&
			(item.note === undefined || text(item.note, 1000)) &&
			(item.task === undefined || isTaskKey(item.task)) &&
			(item.todos === undefined || isTodos(item.todos)) &&
			(item.after === undefined ||
				isTaskAfter(item.after) ||
				(Number.isSafeInteger(item.after) &&
					(item.after as number) >= 0 &&
					(item.after as number) < index))
	);
export const isOrderCard = (c: Record<string, unknown>): boolean =>
	isTaskKey(c.task) &&
	text(c.at, 40) &&
	text(c.title, 1000) &&
	text(c.reason, 1000) &&
	(c.after === null || isTaskAfter(c.after)) &&
	(c.before === null || isTaskAfter(c.before)) &&
	(c.state === 'done' || c.state === 'undone');

/** The chosen rows of a card as its answer carries them; anything else — the rows chosen from the start. */
export function chosenTasks(card: Pick<TasksCard, 'items'>, value: string | undefined): number[] {
	if (value === undefined) return card.items.flatMap((item, index) => (item.chosen ? [index] : []));
	const picked = new Set(value.split(';')[0]!.split(',').filter(Boolean).map(Number));
	return card.items.flatMap((_, index) => (picked.has(index) ? [index] : []));
}
/** spec/coordinator#propose-list: where the person puts a to-do — a task of the card by its index, one of its own, or none. */
export type TodoMove = { todo: string; to: number | 'new' | 'me' };
/**
 * The card after the person's moves. Tasks keep their places, so `after` and the chosen rows still fit; a to-do's own task is added at
 * the end, and a move that no longer makes sense is left out.
 */
export function movedTodos<T extends Pick<TasksCard, 'items' | 'rest'>>(
	card: T,
	moves: readonly TodoMove[]
): T {
	let items = card.items,
		rest = card.rest ?? [];
	for (const { todo, to } of moves) {
		const found = [...items.flatMap((item) => item.todos ?? []), ...rest].find(
			(one) => one.id === todo
		);
		if (!found || (typeof to === 'number' && !items[to])) continue;
		const without = (todos: readonly ProposedTodo[]) => todos.filter((one) => one.id !== todo);
		items = items.map((item) => (item.todos ? { ...item, todos: without(item.todos) } : item));
		rest = without(rest);
		if (to === 'me') rest = [...rest, found];
		else if (to === 'new')
			items = [
				...items,
				{ title: found.title, prompt: found.title, start: 'now', chosen: true, todos: [found] },
			];
		else
			items = items.map((item, index) =>
				index === to ? { ...item, todos: [...(item.todos ?? []), found] } : item
			);
	}
	return { ...card, items, rest };
}
/** A task the person took every to-do out of: it is not created. */
export const emptiedTask = (item: Pick<ProposedTask, 'todos'>) => item.todos?.length === 0;
/** The answer of the card: the chosen rows, then the moves — `0,2;item-a>1;item-b>new`. */
export const tasksAnswer = (chosen: Iterable<number>, moves: readonly TodoMove[] = []): string =>
	[
		[...chosen].sort((a, b) => a - b).join(','),
		...moves.map(({ todo, to }) => `${todo}>${to}`),
	].join(';');
/** What the person's answer makes of the card: the card with the moves and the rows to create. */
export function answeredTasks<T extends Pick<TasksCard, 'items' | 'rest'>>(
	card: T,
	value: string | undefined
): { card: T; chosen: number[] } {
	const moves = (value?.split(';').slice(1) ?? []).flatMap((part): TodoMove[] => {
		const [todo = '', to = ''] = part.split('>');
		return to === 'new' || to === 'me'
			? [{ todo, to }]
			: /^\d{1,3}$/.test(to)
				? [{ todo, to: Number(to) }]
				: [];
	});
	const moved = moves.length ? movedTodos(card, moves) : card;
	return {
		card: moved,
		chosen: chosenTasks(moved, value).filter((index) => !emptiedTask(moved.items[index]!)),
	};
}
/** spec/coordinator#propose-list: the end of a created task's prompt (English, rule 12). */
export function taskTodosText(
	list: string,
	todos: readonly { id: string; title: string; description: string }[]
): string {
	const many = todos.length > 1;
	return [
		`This task is for ${many ? 'these to-dos' : 'this to-do'} of the person's list «${list}», and no other:`,
		...todos.map(({ id, title, description }) =>
			[
				`- [${id}] ${title}`,
				...(description.trim()
					? description
							.trim()
							.slice(0, 2000)
							.split('\n')
							.map((line) => `  ${line}`)
					: []),
			].join('\n')
		),
		'If the text above mentions other to-dos of that list, they are done elsewhere.',
		...(many
			? ['When one of them is done, call todo_ready with its id, so the person sees the progress.']
			: []),
	].join('\n');
}
/** What a chosen task waits for: a task of the card that is not created passes its own wait on. */
export function proposedAfter(
	items: readonly ProposedTask[],
	index: number,
	chosen: readonly number[]
): number | TaskAfter | null {
	let after = items[index]!.after;
	while (typeof after === 'number' && !chosen.includes(after)) after = items[after]!.after;
	return after ?? null;
}
/** Whether `task` would wait for itself through the tasks it starts after. */
export function waitsInCircle(
	tasks: readonly Pick<AgentTask, 'id' | 'after'>[],
	task: string,
	after: string
): boolean {
	const seen = new Set([task]);
	for (let id: string | undefined = after; id;) {
		if (seen.has(id)) return true;
		seen.add(id);
		id = tasks.find((item) => item.id === id)?.after?.id;
	}
	return false;
}

export type TaskFiles = {
	id: string;
	title: string;
	/** Changed files as `<repo>\0<path>` (`root` — the root repo), and the folder each repo is worked on in. */ files: string[];
	folders: Record<string, string>;
};
export type TaskOverlap = {
	tasks: [{ id: string; title: string }, { id: string; title: string }];
	/** Paths, `<repo>/<path>` outside the root repo. */ files: string[];
};
/**
 * spec/coordinator#shared-files: pairs of tasks that change the same files in their own copies of a repo. In one folder the tasks see each
 * other's changes, and the repo's lock already speaks of it.
 */
export function fileOverlaps(tasks: readonly TaskFiles[]): TaskOverlap[] {
	const found: TaskOverlap[] = [];
	tasks.forEach((one, index) => {
		const files = new Set(one.files);
		for (const two of tasks.slice(index + 1)) {
			const shared = two.files.filter((file) => {
				const scope = file.slice(0, file.indexOf('\0'));
				return files.has(file) && one.folders[scope] !== two.folders[scope];
			});
			if (shared.length)
				found.push({
					tasks: [
						{ id: one.id, title: one.title },
						{ id: two.id, title: two.title },
					],
					files: shared.map((file) => file.replace(/^root\0/, '').replace('\0', '/')).sort(),
				});
		}
	});
	return found.sort((a, b) => b.files.length - a.files.length);
}
/** A decision nobody asked the person about: autonomy's in a task, or an order the coordinator set. */
export type CoordinatorDecision =
	| {
			kind: 'autonomy';
			at: string;
			task: TaskKey;
			title: string;
			provider: 'claude' | 'codex' | null;
			event: Extract<SessionEvent, { kind: 'autonomy.decided' }>;
	  }
	| { kind: 'order'; at: string; chat: string; card: OrderCard }
	| { kind: 'matter'; at: string; matter: Matter };
export type CoordinatorWork = {
	/** spec/coordinator#goals: the open goals, the oldest first. */ goals: Goal[];
	overlaps: TaskOverlap[];
	/** Since midnight, the newest first. */ decided: CoordinatorDecision[];
};
/** What the coordinator's agent is told besides the task list (English, rule 12). */
export function coordinatorWorkText(
	overlaps: readonly TaskOverlap[],
	tasks: readonly Pick<AgentTask, 'title' | 'status' | 'after'>[]
): string {
	return [
		...tasks.flatMap((task) =>
			task.status === 'backlog' && task.after
				? [`- «${task.title}» starts by itself after «${task.after.title}» is completed.`]
				: []
		),
		...overlaps
			.slice(0, 10)
			.map(
				({ tasks: [one, two], files }) =>
					`- «${one.title}» and «${two.title}» change the same files: ${files.slice(0, 8).join(', ')}${files.length > 8 ? ` and ${files.length - 8} more` : ''}.`
			),
	].join('\n');
}
