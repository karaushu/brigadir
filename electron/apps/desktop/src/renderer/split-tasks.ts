import { useMemo, useState } from 'react';
import {
	emptiedTask,
	movedTodos,
	splitTodosCount,
	tasksAnswer,
	type Locale,
	type TasksCard,
	type TodoMove,
} from '@brigadir/core';

/**
 * What the person makes of a proposed split before it is created: the checked rows and, for a to-do list, where each to-do goes
 * (spec/coordinator#propose-list). One state for the computer's card and the phone's.
 */
export function useSplit(card: TasksCard) {
	const [checked, setChecked] = useState<ReadonlySet<number>>(
			() => new Set(card.items.flatMap((item, index) => (item.chosen ? [index] : [])))
		),
		[moves, setMoves] = useState<readonly TodoMove[]>([]);
	const moved = useMemo(() => (moves.length ? movedTodos(card, moves) : card), [card, moves]),
		chosen = useMemo(
			() => new Set([...checked].filter((index) => !emptiedTask(moved.items[index]!))),
			[checked, moved]
		);
	return {
		card: moved,
		chosen,
		setChosen: setChecked,
		move(todo: string, to: TodoMove['to']) {
			setMoves([...moves, { todo, to }]);
			// A to-do given to a task is meant to be done: its task is checked.
			if (to !== 'me') setChecked(new Set(checked).add(to === 'new' ? moved.items.length : to));
		},
		answer: () => tasksAnswer(chosen, moves),
	};
}
export type Split = ReturnType<typeof useSplit>;
/** `Release 2.0 · 6 of 8 to-dos`: how many open to-dos of the list the checked tasks cover. */
export function splitHint(
	locale: Locale,
	card: TasksCard,
	chosen: ReadonlySet<number>
): string | null {
	if (!card.list) return null;
	const total =
			(card.rest?.length ?? 0) +
			card.items.reduce((sum, item) => sum + (item.todos?.length ?? 0), 0),
		covered = card.items.reduce(
			(sum, item, index) => sum + (chosen.has(index) ? (item.todos?.length ?? 0) : 0),
			0
		);
	return `${card.list.name} · ${splitTodosCount(locale, covered, total)}`;
}
/** The to-dos a task row names under its title: a task of one to-do with its own title says nothing new. */
export const namedTodos = (item: TasksCard['items'][number]) =>
	item.todos && (item.todos.length > 1 || item.todos[0]?.title !== item.title)
		? item.todos
		: undefined;
