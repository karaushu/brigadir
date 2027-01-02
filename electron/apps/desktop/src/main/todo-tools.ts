import {
	isSoundName,
	isTodoRepeat,
	isRecord,
	todoEventAgentText,
	todoEventKinds,
	todoOfferFrom,
	type AgentTask,
	type TodoEvent,
	type TodoEventKind,
	type TodoOffer,
	newTodoRemind,
	todoListsText,
	todoRemindText,
	todosOfTask,
	type TaskKey,
	type TodoList,
	type TodoRemind,
	type TodoTaskLink,
} from '@brigadir/core';

/**
 * spec/todo-and-slack-inbox#todo-chat-tools, spec/todo-and-slack-inbox#todo-agent-tools: `todo_add`, `todo_remind` and `todo_lists`
 * — one implementation for the Brigadir chat and a task's root agent.
 */
export type TodoToolStore = {
	enabled(): boolean;
	addItem(input: {
		project: string | null;
		list: string | null;
		title: string;
		description: string;
		source: null;
		remind?: TodoRemind;
		on?: TodoEvent;
	}): Promise<{ listId: string; listName: string; project: string | null; itemId: string }>;
	lists(): Promise<TodoList[]>;
	/** `todo_remind` — sets, changes or (null) removes an item's reminder, by a time or by an event. */
	setRemind(listId: string, itemId: string, reminder: TodoToolReminder | null): Promise<unknown>;
	/** spec/todo-and-slack-inbox#todo-take: the list's to-dos that an open task covers already. */
	covered?(list: TodoList): Promise<ReadonlySet<string>>;
	/** The list is given to agents: its to-dos get the tasks made for them, in one write. */
	take?(listId: string, at: string, links: ReadonlyMap<string, TodoTaskLink>): Promise<unknown>;
	/** `todo_ready`: the agent ticked off a to-do of its task. */
	setReady?(listId: string, itemId: string): Promise<unknown>;
};
export type TodoToolProject = { id: string; name: string };
/** A time, or an event to wait for (spec/todo-and-slack-inbox#todo-event). */
export type TodoToolReminder = { remind: TodoRemind } | { on: TodoEvent };
const reminderText = (reminder: TodoToolReminder) =>
	'on' in reminder ? todoEventAgentText(reminder.on) : todoRemindText(reminder.remind, false);
/** The reminder in a tool's arguments: `when` — an event of a task (`task` names it), else `at`; null — neither. */
export async function todoToolReminder(
	args: Record<string, unknown>,
	task: (ref: string | null) => Promise<Pick<AgentTask, 'projectId' | 'id' | 'title'>>
): Promise<TodoToolReminder | null> {
	if (isRecord(args.when)) {
		const event = args.when.event as TodoEventKind;
		if (!todoEventKinds.includes(event))
			throw new Error('when.event takes pr-merged, task-completed or ci-failed.');
		const target = await task(
			typeof args.when.task === 'string' && args.when.task.trim() ? args.when.task.trim() : null
		);
		return {
			on: {
				event,
				project: target.projectId,
				target: { kind: 'task', id: target.id, title: target.title.slice(0, 500) },
			},
		};
	}
	return args.at ? { remind: todoRemindOf(args.at, args.repeat, args.sound) } : null;
}
/** `todo_suggest`: the offer behind the card; throws what the agent should fix. */
export function todoSuggestTool(
	args: Record<string, unknown>,
	key: string,
	project: TodoToolProject | null
): { offer: TodoOffer; text: string } {
	if (isRecord(args.remind)) todoRemindOf(args.remind.at, args.remind.repeat, undefined);
	const offer = todoOfferFrom(args, key, project?.id ?? null);
	if (!offer) throw new Error('title is empty or too long.');
	return {
		offer,
		text: `Offered «${offer.title}» (${project?.name ?? 'No project'}). It is not on a list: the person sees a card and decides.`,
	};
}

/** A reminder from the agent's arguments — `at` ISO (a local time is the computer's), in the future; `sound` a sound's name or `none`. */
export function todoRemindOf(at: unknown, repeat: unknown, sound: unknown): TodoRemind {
	const ms = typeof at === 'string' ? Date.parse(at) : NaN;
	if (!Number.isFinite(ms))
		throw new Error('at is not a time: pass ISO 8601, like 2026-12-08T17:00.');
	if (ms <= Date.now()) throw new Error('at is in the past.');
	if (repeat !== undefined && !isTodoRepeat(repeat))
		throw new Error('repeat takes daily, weekdays, weekly or monthly.');
	const named =
		typeof sound === 'string' && sound.trim().toLowerCase() !== 'none' ? sound.trim() : null;
	if (named !== null && !isSoundName(named)) throw new Error('sound is not a sound name.');
	return newTodoRemind(
		{
			at: new Date(ms).toISOString(),
			repeat: repeat ?? null,
			...(sound === undefined ? {} : { sound: named }),
		},
		Intl.DateTimeFormat().resolvedOptions().timeZone
	);
}

/** A project by id or name (any case); `none` and null — No project. */
export function todoProjectOf(
	projects: readonly TodoToolProject[],
	project: string | null
): TodoToolProject | null {
	if (!project || project.trim().toLowerCase() === 'none') return null;
	const found = projects.find(
		(item) => item.id === project || item.name.toLowerCase() === project.trim().toLowerCase()
	);
	if (!found) throw new Error(`No project ${project}.`);
	return found;
}

/** `todo_add`: the item goes to the list by name in the project (made when missing); the answer says where. */
export async function todoAddTool(
	store: TodoToolStore,
	project: TodoToolProject | null,
	input: {
		title: string;
		description: string;
		list: string | null;
		reminder: TodoToolReminder | null;
	}
) {
	if (!input.title.trim()) throw new Error('title is empty.');
	const added = await store.addItem({
		project: project?.id ?? null,
		list: input.list,
		title: input.title,
		description: input.description,
		source: null,
		...input.reminder,
	});
	return {
		added,
		text: `Added to ${added.listName || 'Untitled list'} (${project?.name ?? 'No project'})${input.reminder ? `, ${reminderText(input.reminder)}` : ''}.`,
	};
}

/** `todo_remind` — the item by id, else by title (an exact title first, then one that contains it). */
export async function todoRemindTool(
	store: TodoToolStore,
	item: string,
	remind: TodoToolReminder | null
): Promise<string> {
	const lists = await store.lists(),
		wanted = item.trim().toLowerCase(),
		all = lists.flatMap((list) => list.items.map((one) => ({ list, item: one })));
	const byId = all.filter((one) => one.item.id === item.trim());
	const exact = all.filter(
		(one) => !one.item.done && one.item.title.trim().toLowerCase() === wanted
	);
	const found = byId.length
		? byId
		: exact.length
			? exact
			: all.filter((one) => !one.item.done && one.item.title.toLowerCase().includes(wanted));
	if (!found.length) throw new Error(`No to-do «${item}». Call todo_lists for the ids.`);
	if (found.length > 1)
		throw new Error(
			`Several to-dos match «${item}»: ${found
				.slice(0, 8)
				.map((one) => `[${one.item.id}] ${one.item.title}`)
				.join('; ')}. Pass the id.`
		);
	const { list, item: target } = found[0]!;
	await store.setRemind(list.id, target.id, remind);
	return remind
		? `Reminder on «${target.title}»: ${reminderText(remind)}.`
		: `Removed the reminder of «${target.title}».`;
}

/** `todo_ready` — a to-do of this very task is done while the task goes on (spec/todo-and-slack-inbox#todo-take). */
export async function todoReadyTool(
	store: TodoToolStore,
	task: TaskKey,
	item: string
): Promise<string> {
	const own = todosOfTask(await store.lists(), task),
		wanted = item.trim().toLowerCase(),
		found =
			own.find((one) => one.item.id === wanted) ??
			own.find((one) => one.item.title.trim().toLowerCase() === wanted);
	if (!found)
		throw new Error(
			own.length
				? `«${item}» is not a to-do of this task. Its to-dos: ${own.map((one) => `[${one.item.id}] ${one.item.title}`).join('; ')}.`
				: 'This task has no to-dos.'
		);
	await store.setReady?.(found.list.id, found.item.id);
	const left = own.filter((one) => one !== found && !one.item.done && !one.item.task?.ready).length;
	return `«${found.item.title}» is marked ready. ${left ? `${left} more to go.` : 'It was the last one.'} The person sees it; the to-do is checked when this task is completed.`;
}

/** `todo_lists` — every list, or one project's (`none` — the lists without one). */
export async function todoListsTool(
	store: TodoToolStore,
	projects: readonly TodoToolProject[],
	project: string | null
): Promise<string> {
	const only = project === null ? undefined : (todoProjectOf(projects, project)?.id ?? null);
	const lists = (await store.lists()).filter((list) => only === undefined || list.project === only);
	return todoListsText(
		lists,
		(id) => projects.find((item) => item.id === id)?.name ?? 'No project'
	);
}
