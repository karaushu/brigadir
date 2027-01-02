import type { PullRequestSummary } from './pull-requests';
import type { TaskPR } from './pr-stage';
import type { TodoItem, TodoList, TodoPR, TodoTaskLink } from './todo';
import type { AgentTask } from './workspace';

/** spec/todo-and-slack-inbox#todo-progress: where a to-do stands — checked, waits for the person, agents are on it, or the person's own. */
export type TodoStand = 'done' | 'you' | 'working' | 'own';
export const todoStands: readonly TodoStand[] = ['done', 'you', 'working', 'own'];
export type TodoWork = {
	stand: TodoStand;
	/** The task, while it exists. */ task: AgentTask | undefined;
	pr: TaskPR | null;
	/** Its pull request was closed without a merge. */ closed: boolean;
	/** Ticked off inside a task whose other to-dos are still in progress. */ ready: boolean;
};
/** What a to-do's state is read from, the same on the computer and the phone. */
export type TodoFacts = {
	tasks: readonly AgentTask[];
	prOf(task: AgentTask): TaskPR | null | undefined;
	/** The task, its crew or its pull request waits for the person. */
	waits(task: AgentTask): boolean;
	/** Its pull request was closed without a merge (`taskPRClosed`). */
	closed(task: AgentTask): boolean;
};
const taskOf = (link: TodoTaskLink | undefined, tasks: readonly AgentTask[]) =>
	link && tasks.find((task) => task.projectId === link.projectId && task.id === link.id);

/** Every pull request of the task was closed without a merge, and no turn runs that could open another. */
export function taskPRClosed(
	task: Pick<AgentTask, 'pullRequests' | 'status'>,
	items: readonly { pr: Pick<PullRequestSummary, 'url' | 'state'> }[]
): boolean {
	const refs = Object.values(task.pullRequests ?? {});
	return (
		task.status === 'done' &&
		refs.length > 0 &&
		refs.every(
			(ref) => (items.find(({ pr }) => pr.url === ref.url)?.pr.state ?? ref.state) === 'CLOSED'
		)
	);
}
/** spec/task-window#panel-status: the to-do is done as far as the agent goes. */
export const todoReady = (
	item: Pick<TodoItem, 'done' | 'task'>,
	task: Pick<AgentTask, 'status'>,
	pr: Pick<TaskPR, 'stage'> | null | undefined
): boolean =>
	item.done ||
	!!item.task?.ready ||
	task.status === 'completed' ||
	(task.status === 'done' && !!pr && pr.stage !== 'draft');

export function todoWork(item: TodoItem, facts: TodoFacts): TodoWork {
	const task = taskOf(item.task, facts.tasks),
		pr = (task && facts.prOf(task)) ?? null,
		base = { task, pr, closed: false, ready: false };
	if (item.done) return { ...base, stand: 'done' };
	if (!task || task.status === 'completed') return { ...base, stand: 'own' };
	if (!pr && facts.closed(task)) return { ...base, stand: 'own', closed: true };
	const waits = task.status === 'needs-you' || facts.waits(task);
	return {
		...base,
		stand: waits ? 'you' : 'working',
		ready: !!item.task?.ready && !pr && task.status !== 'done',
	};
}
/** A list with a to-do given to a task shows its progress. */
export const todoWorked = (list: Pick<TodoList, 'items'>): boolean =>
	list.items.some((item) => item.task);

export type TodoProgress = {
	counts: Record<TodoStand, number>;
	total: number;
	/** Pull requests of its tasks, and how many of them are merged. */ prs: number;
	merged: number;
	works: ReadonlyMap<string, TodoWork>;
};
export function todoProgress(list: Pick<TodoList, 'items'>, facts: TodoFacts): TodoProgress {
	const counts: Record<TodoStand, number> = { done: 0, you: 0, working: 0, own: 0 },
		works = new Map<string, TodoWork>(),
		prs = new Map<string, boolean>();
	for (const item of list.items) {
		const work = todoWork(item, facts),
			chip = todoPR(item, work);
		works.set(item.id, work);
		counts[work.stand]++;
		if (chip)
			prs.set(
				`${item.task!.projectId}/${item.task!.id}`,
				work.pr ? work.pr.stage === 'merged' : !!item.task!.pr?.merged
			);
	}
	return {
		counts,
		total: list.items.length,
		prs: prs.size,
		merged: [...prs.values()].filter(Boolean).length,
		works,
	};
}
/** The number at a to-do's end: of the live pull request, else of the one it was done with. */
export const todoPR = (
	item: Pick<TodoItem, 'task'>,
	work: Pick<TodoWork, 'pr'>
): Pick<TodoPR, 'number'> | null => work.pr ?? item.task?.pr ?? null;

/** spec/todo-and-slack-inbox#todo-take: open to-dos no open task covers. */
export function takeableTodos(list: Pick<TodoList, 'items'>, facts: TodoFacts): TodoItem[] {
	return list.items.filter((item) => todoWork(item, facts).stand === 'own');
}
/** `Take on` stands on the row: added after the list was given to agents, or its pull request was closed. */
export const todoTakeable = (
	item: TodoItem,
	list: Pick<TodoList, 'takenAt'>,
	work: Pick<TodoWork, 'stand' | 'closed'>
): boolean =>
	work.stand === 'own' &&
	(work.closed || (!item.task && !!list.takenAt && item.createdAt > list.takenAt));
/** The list offers `Take on` itself: nobody took it on yet, or it gained to-dos since. */
export const listTakeable = (
	list: Pick<TodoList, 'items' | 'takenAt'>,
	facts: TodoFacts
): boolean =>
	list.items.some((item) => {
		const work = todoWork(item, facts);
		return list.takenAt ? todoTakeable(item, list, work) : work.stand === 'own' && !item.task;
	});
/** The to-dos made into one task, over all lists, with the list of each. */
export const todosOfTask = (
	lists: readonly TodoList[],
	task: Pick<AgentTask, 'projectId' | 'id'>
): { list: TodoList; item: TodoItem }[] =>
	lists.flatMap((list) =>
		list.items
			.filter((item) => item.task?.id === task.id && item.task.projectId === task.projectId)
			.map((item) => ({ list, item }))
	);
/** What a completed task leaves on its to-dos: the pull request that completed it, else the last one it opened. */
export function completedPR(task: Pick<AgentTask, 'pullRequests' | 'mergedPR'>): TodoPR | null {
	const refs = Object.values(task.pullRequests ?? {}).filter((ref) => ref.state !== 'CLOSED'),
		ref = refs.find((one) => one.url === task.mergedPR) ?? refs.at(-1);
	return ref
		? {
				number: ref.number,
				url: ref.url,
				...(ref.state === 'MERGED' || ref.url === task.mergedPR ? { merged: true as const } : {}),
			}
		: null;
}
