import { useState } from 'react';
import {
	createTasksLabel,
	t,
	type Locale,
	type OrderCard,
	type TaskKey,
	type TasksCard,
} from '@brigadir/core';
import { ChatCard } from './ui/ChatCard';
import { Button, Choice } from './ui/Controls';
import { Glyph } from './ui/Glyph';
import chat from './BrigadirChat.module.css';
import s from './TasksCard.module.css';

/** When a proposed task starts, in the app's words, and the agent's note after it. */
function proposedLine(card: TasksCard, index: number, locale: Locale): string {
	const item = card.items[index]!,
		first = typeof item.after === 'number' ? card.items[item.after]!.title : item.after?.title;
	return [
		first !== undefined
			? t(locale, 'After «{title}»').replace('{title}', () => first)
			: t(
					locale,
					item.start === 'backlog'
						? 'Waits in the backlog'
						: card.state === 'created'
							? 'Started'
							: 'Starts now'
				),
		item.note,
	]
		.filter(Boolean)
		.join(' · ');
}
/** spec/coordinator#propose-tasks: a split of the work; the person checks what to create. */
export function TasksCardView({
	card,
	locale,
	onAnswer,
	onOpenTask,
}: {
	card: TasksCard;
	locale: Locale;
	onAnswer(card: string, action: 'start' | 'decline', value?: string | null): void;
	onOpenTask(task: TaskKey): void;
}) {
	const proposed = card.state === 'proposed',
		[chosen, setChosen] = useState<ReadonlySet<number>>(
			() => new Set(card.items.flatMap((item, index) => (item.chosen ? [index] : [])))
		);
	return (
		<ChatCard
			className={chat.card}
			glyph="tasks"
			title={proposed ? t(locale, 'Which tasks to create?') : card.title}
			hint={proposed ? `${card.title} · ${card.project}` : card.project}
			waiting={proposed}
			data-brigadir-card="tasks"
			note={card.state === 'declined' ? t(locale, 'Declined') : null}
			actions={
				proposed && (
					<>
						<Button size="s" onClick={() => onAnswer(card.id, 'decline')}>
							{t(locale, 'Decline')}
						</Button>
						<Button
							size="s"
							appearance="primary"
							disabled={!chosen.size}
							onClick={() =>
								onAnswer(card.id, 'start', [...chosen].sort((a, b) => a - b).join(','))
							}>
							{createTasksLabel(locale, chosen.size)}
						</Button>
					</>
				)
			}>
			<ul className={s.tasks}>
				{card.items.map((item, index) => {
					const words = (
						<span>
							<b>{item.title}</b>
							<small data-failed={item.failed || undefined}>
								{proposed || item.task
									? proposedLine(card, index, locale)
									: t(locale, item.failed ? 'Could not create' : 'Not created')}
							</small>
						</span>
					);
					return (
						<li key={index}>
							{proposed ? (
								<label title={item.prompt}>
									<Choice
										type="checkbox"
										label={item.title}
										checked={chosen.has(index)}
										onChange={(event) => {
											const next = new Set(chosen);
											if (event.target.checked) next.add(index);
											else next.delete(index);
											setChosen(next);
										}}
									/>
									{words}
								</label>
							) : item.task ? (
								<button type="button" onClick={() => onOpenTask(item.task!)}>
									<Glyph name="check-pass" size={14} />
									{words}
								</button>
							) : (
								<div>
									<Glyph name={item.failed ? 'check-fail' : 'check-skipped'} size={14} />
									{words}
								</div>
							)}
						</li>
					);
				})}
			</ul>
		</ChatCard>
	);
}
/** What an order card says, also in the list of decisions. */
export function orderText(card: OrderCard, locale: Locale): string {
	const { after } = card;
	return after
		? t(locale, '«{title}» starts after «{first}»')
				.replace('{title}', () => card.title)
				.replace('{first}', () => after.title)
		: t(locale, 'Task «{title}» no longer waits').replace('{title}', () => card.title);
}
/** spec/coordinator#task-order: an order the coordinator set, in one row with `Undo`. */
export function OrderCardRow({
	card,
	locale,
	onUndo,
	onOpenTask,
}: {
	card: OrderCard;
	locale: Locale;
	onUndo(): void;
	onOpenTask(task: TaskKey): void;
}) {
	return (
		<div
			className={`${chat.setting} ${s.order}`}
			data-brigadir-card="order"
			data-state={card.state}
			data-size="m">
			<Glyph name={card.state === 'undone' ? 'undo' : 'check-pass'} size={14} />
			<span>
				<b>{orderText(card, locale)}</b>
				<span>{card.state === 'undone' ? t(locale, 'Undone') : card.reason}</span>
			</span>
			{card.state === 'done' && <Button onClick={onUndo}>{t(locale, 'Undo (toast)')}</Button>}
			<Button appearance="primary" variant="ghost" onClick={() => onOpenTask(card.task)}>
				{t(locale, 'Open task')}
			</Button>
		</div>
	);
}
