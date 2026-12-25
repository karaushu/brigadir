import { useMemo, type ReactNode } from 'react';
import {
	snoozeTodoRemind,
	t,
	todoChip,
	todoListName,
	todoToday,
	type Locale,
	type TodoEntry,
	type TodoList,
} from '@brigadir/core';
import { useTodoListsWhile } from './todo-data';
import { Button } from './ui/Controls';
import { Glyph } from './ui/Glyph';
import { NowLine } from './CoordinatorNow';

/** The to-dos whose reminder went off: of one project, or (`*`) of all of them and of lists without one. */
export const dueTodos = (lists: readonly TodoList[] | null, project: string): TodoEntry[] =>
	todoToday(
		(lists ?? []).filter((list) => project === '*' || list.project === project),
		Date.now()
	).due;
/** `dueTodos` of the window, read only while the Todo module is on. */
export function useDueTodos(project: string, on: boolean): TodoEntry[] {
	const lists = useTodoListsWhile(on);
	return useMemo(() => dueTodos(on ? lists : null, project), [lists, project, on]);
}
/**
 * spec/coordinator#coordinator-now: a due to-do among what needs the person — its title, why it is due and its list; under them `Done` checks it
 * and `Snooze · 10 min` moves it, a click opens it.
 */
export function DueTodoRow({
	entry: { list, item },
	size,
	locale,
	where,
	onOpen,
	onFailed,
}: {
	entry: TodoEntry;
	size: 's' | 'l';
	locale: Locale;
	/** In the overview of all projects: the list's project. */ where?: string | undefined;
	onOpen(): void;
	onFailed(): void;
}) {
	const change = (patch: Parameters<typeof window.brigadir.updateTodoItem>[2]) =>
			void window.brigadir.updateTodoItem(list.id, item.id, patch).catch(onFailed),
		line: ReactNode = [todoChip(locale, item, Date.now())?.text, where, todoListName(locale, list)]
			.filter(Boolean)
			.join(' · ');
	return (
		<NowLine
			size={size}
			icon={<Glyph name="todo" size={16} />}
			title={item.title}
			hint={item.title}
			line={line}
			under
			onOpen={onOpen}
			data-now-todo={item.id}
			action={
				<>
					<Button size={size} onClick={() => change({ done: true })}>
						{t(locale, 'Done (to-do)')}
					</Button>
					<Button
						size={size}
						onClick={() =>
							item.remind && change({ remind: snoozeTodoRemind(item.remind, Date.now() + 600_000) })
						}>
						{t(locale, 'Snooze · 10 min')}
					</Button>
				</>
			}
		/>
	);
}
