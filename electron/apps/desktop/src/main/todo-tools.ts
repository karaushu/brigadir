import {
	isSoundName,
	isTodoRepeat,
	newTodoRemind,
	todoListsText,
	todoRemindText,
	type TodoList,
	type TodoRemind,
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
	}): Promise<{ listId: string; listName: string; project: string | null; itemId: string }>;
	lists(): Promise<TodoList[]>;
	/** `todo_remind` — sets, changes or (null) removes an item's reminder. */
	setRemind(listId: string, itemId: string, remind: TodoRemind | null): Promise<unknown>;
};
export type TodoToolProject = { id: string; name: string };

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
	input: { title: string; description: string; list: string | null; remind: TodoRemind | null }
) {
	if (!input.title.trim()) throw new Error('title is empty.');
	const added = await store.addItem({
		project: project?.id ?? null,
		list: input.list,
		title: input.title,
		description: input.description,
		source: null,
		...(input.remind ? { remind: input.remind } : {}),
	});
	return {
		added,
		text: `Added to ${added.listName || 'Untitled list'} (${project?.name ?? 'No project'})${input.remind ? `, ${todoRemindText(input.remind, false)}` : ''}.`,
	};
}

/** `todo_remind` — the item by id, else by title (an exact title first, then one that contains it). */
export async function todoRemindTool(
	store: TodoToolStore,
	item: string,
	remind: TodoRemind | null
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
		? `Reminder on «${target.title}»: ${todoRemindText(remind, false)}.`
		: `Removed the reminder of «${target.title}».`;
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
