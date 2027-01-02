import { useRef, useState, type ReactNode } from 'react';
import {
	createTasksLabel,
	emptiedTask,
	t,
	type GoalCard,
	type Locale,
	type OrderCard,
	type ProposedTodo,
	type TaskKey,
	type TasksCard,
} from '@brigadir/core';
import { orderText, proposedLine } from './coordinator-words';
import { ChatCard } from './ui/ChatCard';
import { namedTodos, splitHint, useSplit, type Split } from './split-tasks';
import { Button, Choice, IconButton } from './ui/Controls';
import { MenuItem, MenuPopover, MenuSection, MenuSeparator } from './ui/Popover';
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
	onMove,
}: {
	card: TasksCard;
	locale: Locale;
	chosen: ReadonlySet<number>;
	onChosen(chosen: ReadonlySet<number>): void;
	disabled?: boolean;
	/** No line over the first row: the dialog's header has its own. */ flush?: boolean;
	onOpenTask(task: TaskKey): void;
	/** spec/coordinator#propose-list: puts a to-do elsewhere. */ onMove?: Split['move'];
}) {
	const proposed = card.state === 'proposed',
		todo = (one: ProposedTodo, at: number | null) => (
			<SplitTodo
				key={one.id}
				todo={one}
				at={at}
				card={card}
				locale={locale}
				disabled={disabled}
				onMove={proposed ? onMove : undefined}
			/>
		);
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
									disabled={disabled || emptiedTask(item)}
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
						{!!item.todos?.length && (proposed || namedTodos(item)) && (
							<ul className={s.todos}>{item.todos.map((one) => todo(one, index))}</ul>
						)}
					</li>
				);
			})}
			{!!card.rest?.length && (
				<li data-split-rest>
					<h4>{t(locale, 'Left for you')}</h4>
					<ul className={s.todos}>{card.rest.map((one) => todo(one, null))}</ul>
				</li>
			)}
		</ul>
	);
}
/** spec/coordinator#propose-list: a to-do of the split, with `…` that puts it elsewhere. */
function SplitTodo({
	todo,
	at,
	card,
	locale,
	disabled,
	onMove,
}: {
	todo: ProposedTodo;
	/** Its task; null — left for the person. */ at: number | null;
	card: TasksCard;
	locale: Locale;
	disabled: boolean;
	onMove: Split['move'] | undefined;
}) {
	const [open, setOpen] = useState(false),
		button = useRef<HTMLButtonElement>(null),
		others = card.items.flatMap((item, index) => (index === at ? [] : [{ item, index }])),
		alone = at !== null && card.items[at]!.todos?.length === 1;
	return (
		<li className={s.todo} data-split-todo={todo.id} data-size="s">
			<Glyph name="todo" size={13} />
			<span title={todo.title}>{todo.title}</span>
			{onMove && (
				<>
					<IconButton
						ref={button}
						label={`${t(locale, 'Change where the to-do goes')} · ${todo.title}`}
						aria-haspopup="menu"
						aria-expanded={open}
						disabled={disabled}
						onClick={() => setOpen(!open)}>
						<Glyph name="more" size={14} />
					</IconButton>
					<MenuPopover
						open={open}
						onClose={() => setOpen(false)}
						anchor={button}
						align="end"
						width={290}
						label={t(locale, 'Change where the to-do goes')}
						title={todo.title}
						locale={locale}>
						{!alone && (
							<MenuItem
								icon={<Glyph name="task-new" size={14} />}
								description={t(locale, 'Its own agent and its own PR')}
								data-split-to="new"
								onSelect={() => onMove(todo.id, 'new')}>
								{t(locale, 'As a separate task')}
							</MenuItem>
						)}
						{at !== null && (
							<MenuItem
								icon={<Glyph name="todo" size={14} />}
								description={t(locale, 'The to-do stays in Todo without a task')}
								data-split-to="me"
								onSelect={() => onMove(todo.id, 'me')}>
								{t(locale, 'Leave it to me')}
							</MenuItem>
						)}
						{others.length > 0 && (
							<>
								<MenuSeparator />
								<MenuSection>{t(locale, 'Move to a task')}</MenuSection>
								{others.map(({ item, index }) => (
									<MenuItem
										key={index}
										icon={<Glyph name="tasks" size={14} />}
										data-split-to={String(index)}
										onSelect={() => onMove(todo.id, index)}>
										{item.title}
									</MenuItem>
								))}
							</>
						)}
					</MenuPopover>
				</>
			)}
		</li>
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
		split = useSplit(card),
		{ chosen } = split,
		shown = proposed ? split.card : card,
		from = proposed
			? splitHint(locale, shown, chosen)
			: card.list && `${card.project} · ${card.list.name}`;
	return (
		<ChatCard
			className={chat.card}
			glyph="tasks"
			title={proposed ? t(locale, 'Which tasks to create?') : card.title}
			hint={from ?? (proposed ? `${card.title} · ${card.project}` : card.project)}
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
							onClick={() => onAnswer(card.id, 'start', split.answer())}>
							{createTasksLabel(locale, chosen.size)}
						</Button>
					</>
				)
			}>
			<ProposedTasks
				card={shown}
				locale={locale}
				chosen={chosen}
				onChosen={split.setChosen}
				onOpenTask={onOpenTask}
				onMove={split.move}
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
