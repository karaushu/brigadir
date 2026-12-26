import { useState, type ReactNode } from 'react';
import {
	createTasksLabel,
	t,
	type GoalCard,
	type Locale,
	type OrderCard,
	type TaskKey,
	type TasksCard,
} from '@brigadir/core';
import { orderText, proposedLine } from './coordinator-words';
import { ChatCard } from './ui/ChatCard';
import { Button, Choice } from './ui/Controls';
import { Glyph, type GlyphName } from './ui/Glyph';
import chat from './BrigadirChat.module.css';
import s from './TasksCard.module.css';

/** The rows of a split: a check mark each while it is offered, then what became of each task. */
export function ProposedTasks({
	card,
	locale,
	chosen,
	onChosen,
	disabled = false,
	flush = false,
	onOpenTask,
}: {
	card: TasksCard;
	locale: Locale;
	chosen: ReadonlySet<number>;
	onChosen(chosen: ReadonlySet<number>): void;
	disabled?: boolean;
	/** No line over the first row: the dialog's header has its own. */ flush?: boolean;
	onOpenTask(task: TaskKey): void;
}) {
	const proposed = card.state === 'proposed';
	return (
		<ul className={s.tasks} data-flush={flush || undefined}>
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
									disabled={disabled}
									onChange={(event) => {
										const next = new Set(chosen);
										if (event.target.checked) next.add(index);
										else next.delete(index);
										onChosen(next);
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
	);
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
			<ProposedTasks
				card={card}
				locale={locale}
				chosen={chosen}
				onChosen={setChosen}
				onOpenTask={onOpenTask}
			/>
		</ChatCard>
	);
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
		<UndoRow
			card={card}
			icon="check-pass"
			title={orderText(card, locale)}
			note={card.reason}
			locale={locale}
			onUndo={onUndo}>
			<Button appearance="primary" variant="ghost" onClick={() => onOpenTask(card.task)}>
				{t(locale, 'Open task')}
			</Button>
		</UndoRow>
	);
}
/** What the coordinator set by itself, in one row: the words, a note under them, `Undo` and the row's own buttons. */
export function UndoRow({
	card,
	icon,
	title,
	note,
	locale,
	onUndo,
	children,
}: {
	card: Pick<OrderCard | GoalCard, 'type' | 'state'>;
	icon: GlyphName;
	title: string;
	note: string;
	locale: Locale;
	onUndo(): void;
	children?: ReactNode;
}) {
	return (
		<div
			className={`${chat.setting} ${s.order}`}
			data-brigadir-card={card.type}
			data-state={card.state}
			data-size="m">
			<Glyph name={card.state === 'undone' ? 'undo' : icon} size={14} />
			<span>
				<b>{title}</b>
				<span>{card.state === 'undone' ? t(locale, 'Undone') : note}</span>
			</span>
			{card.state === 'done' && <Button onClick={onUndo}>{t(locale, 'Undo (toast)')}</Button>}
			{children}
		</div>
	);
}
