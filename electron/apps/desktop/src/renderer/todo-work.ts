import {
	t,
	taskPRStageText,
	todoListName,
	type Locale,
	type TodoItem,
	type TodoList,
	type TodoWork,
} from '@brigadir/core';
import { statusLabels, taskActivityText } from './task-line';

/** spec/todo-and-slack-inbox#todo-progress: the line under a to-do; null — nothing to say. */
export function todoWorkText(locale: Locale, item: TodoItem, work: TodoWork): string | null {
	const { task, pr } = work;
	if (item.done) return item.doneBy === 'agent' ? t(locale, 'Done by agent') : null;
	if (work.closed) return t(locale, 'PR closed, the to-do stays open');
	if (!task) return null;
	if (work.ready) return t(locale, 'Ready, the rest is in progress');
	if (task.status === 'done') {
		if (pr) return taskPRStageText(locale, pr);
		if (work.stand === 'you') return t(locale, 'A worker waits for you');
	}
	return task.status === 'completed'
		? t(locale, statusLabels.completed)
		: taskActivityText(locale, task);
}
/** The person's words to the coordinator: a list, or one to-do of it. */
export const takeTodoText = (
	locale: Locale,
	list: Pick<TodoList, 'name'>,
	item?: Pick<TodoItem, 'title'>
): string =>
	(item
		? t(locale, 'Take on the to-do «{title}» from the list «{name}»').replace(
				'{title}',
				() => item.title
			)
		: t(locale, 'Take on the to-do list «{name}»')
	).replace('{name}', () => todoListName(locale, list));
