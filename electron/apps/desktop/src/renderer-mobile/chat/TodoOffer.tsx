/**
 * spec/todo-and-slack-inbox#todo-offer on the phone: a to-do the agent offers, in a bot's chat and in a task's — the bot cards' look, the same
 * `Add to Todo` as on the computer.
 */
import { t, todoListName, type Locale, type TodoOffer } from '@brigadir/core';
import { Button } from '../../renderer/ui/Controls';
import { offerRemind, useTodoOffer } from '../../renderer/TodoOffer';
import { ReminderChip } from '../../renderer/TodoChips';
import { markdown } from '../../renderer/markdown';
import { reload } from '../data';
import { navigate } from '../router';
import { useMobile, useOffline } from '../store';
import { Card, Mark } from './BotCards';
import b from './BotCards.module.css';

export function TodoOfferCard({
	offer,
	project,
	locale,
}: {
	offer: TodoOffer;
	/** The project's name; null — `No project`. */ project: string | null;
	locale: Locale;
}) {
	const lists = useMobile((state) => state.todo),
		on = useMobile((state) => state.modules.todo),
		offline = useOffline(),
		{ made, state, add } = useTodoOffer(offer, lists),
		remind = made ? undefined : offerRemind(offer);
	return (
		<Card
			locale={locale}
			kind="todo-offer"
			icon={<Mark name="todo" />}
			title={offer.title}
			note={
				made
					? t(locale, 'In Todo · {target}').replace('{target}', () =>
							todoListName(locale, made.list)
						)
					: state === 'failed'
						? t(locale, 'Could not add to Todo.')
						: undefined
			}
			actions={
				on &&
				(made ? (
					<Button
						onClick={() =>
							navigate({ screen: 'todo-list', listId: made.list.id, itemId: made.item.id })
						}>
						{t(locale, 'Open list')}
					</Button>
				) : (
					<Button
						appearance="primary"
						disabled={offline || !lists || state === 'busy'}
						onClick={() => void add().then((ok) => (ok ? reload('todo') : undefined))}>
						{t(locale, 'Add to Todo')}
					</Button>
				))
			}>
			<span className={b.line}>
				{`${t(locale, 'Suggested to-do')} · ${project ?? t(locale, 'No project')}`}
			</span>
			{offer.description && (
				<div dangerouslySetInnerHTML={{ __html: markdown.render(offer.description) }} />
			)}
			{remind && <ReminderChip locale={locale} item={{ done: false, remind }} hint="Reminder" />}
		</Card>
	);
}
