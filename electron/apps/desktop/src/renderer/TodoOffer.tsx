import { useState } from 'react';
import {
	newTodoRemind,
	offeredTodo,
	t,
	todoListName,
	type Locale,
	type TodoList,
	type TodoOffer,
} from '@brigadir/core';
import { MarkdownStill, markdown } from './MarkdownBlock';
import { useWorkspace } from './store';
import { useTodoLists } from './todo-data';
import { localTimeZone } from './todo-remind';
import { ReminderChip } from './TodoChips';
import { Button } from './ui/Controls';
import { ChatCard } from './ui/ChatCard';
import { toastError } from './ui/Toast';
import s from './TodoOffer.module.css';

/** The reminder an offer comes with; undefined — none, or its time has passed, so the to-do is added without it. */
export const offerRemind = (offer: TodoOffer, now = Date.now()) =>
	offer.remind && Date.parse(offer.remind.at) > now
		? newTodoRemind(offer.remind, localTimeZone())
		: undefined;
/** What happens to an offer: the to-do made from it, `add`, and whether an add is on its way or failed. The phone's card uses it too. */
export function useTodoOffer(offer: TodoOffer, lists: readonly TodoList[] | null) {
	const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
	return {
		made: lists && offeredTodo(lists, offer.key),
		state,
		add: async () => {
			setState('busy');
			try {
				await window.brigadir.addTodoOffer(offer);
				setState('idle');
				return true;
			} catch {
				setState('failed');
				return false;
			}
		},
	};
}
/**
 * spec/todo-and-slack-inbox#todo-offer: a to-do the agent offers — its title, the project it would go to, the description and the reminder.
 * `Add to Todo` puts it on a list; then the card says where it is.
 */
export function TodoOfferCard({
	offer,
	project,
	locale,
}: {
	offer: TodoOffer;
	/** The project's name; null — `No project`. */ project: string | null;
	locale: Locale;
}) {
	const lists = useTodoLists(),
		{ made, state, add } = useTodoOffer(offer, lists),
		remind = offerRemind(offer);
	return (
		<ChatCard
			className={s.card}
			glyph="todo"
			title={offer.title}
			hint={`${t(locale, 'Suggested to-do')} · ${project ?? t(locale, 'No project')}`}
			data-todo-offer={made ? 'added' : 'open'}
			note={
				made &&
				t(locale, 'In Todo · {target}').replace('{target}', () => todoListName(locale, made.list))
			}
			actions={
				made ? (
					<Button onClick={() => useWorkspace.getState().openTodo(made.list.id, made.item.id)}>
						{t(locale, 'Open list')}
					</Button>
				) : (
					<Button
						appearance="primary"
						disabled={!lists || state === 'busy'}
						onClick={() =>
							void add().then((ok) => ok || toastError(t(locale, 'Could not add to Todo.')))
						}>
						{t(locale, 'Add to Todo')}
					</Button>
				)
			}>
			{offer.description || (remind && !made) ? (
				<>
					{offer.description && (
						<div className={s.text}>
							<MarkdownStill html={markdown.render(offer.description)} />
						</div>
					)}
					{remind && !made && (
						<ReminderChip locale={locale} item={{ done: false, remind }} hint="Reminder" />
					)}
				</>
			) : null}
		</ChatCard>
	);
}
