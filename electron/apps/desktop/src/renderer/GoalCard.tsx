import { useState, type ReactNode } from 'react';
import {
	goalDone,
	goalHolder,
	goalOverdue,
	goalReached,
	t,
	type AgentTask,
	type CoordinatorNow,
	type Goal,
	type GoalCard,
	type Locale,
} from '@brigadir/core';
import { goalDue, goalNote, goalTitle } from './coordinator-words';
import { UndoRow } from './TasksCard';
import { Button, IconButton, StatusIcon } from './ui/Controls';
import { Glyph } from './ui/Glyph';
import { ProgressBar } from './ui/ProgressBar';
import s from './GoalCard.module.css';

/** How many tasks of a goal are listed before the rest is unfolded. */
const shownTasks = 5;
/** spec/coordinator#goals: a goal over `Now` — its progress, the task that holds it back and its tasks, the open ones first. */
export function GoalView({
	goal,
	parts,
	now,
	size,
	locale,
	iconOf,
	lineOf,
	onOpen,
	holding,
	onClose,
}: {
	goal: Goal;
	parts: CoordinatorNow;
	now: number;
	size: 's' | 'l';
	locale: Locale;
	iconOf(task: AgentTask): ReactNode;
	/** What happens in an open task now, in one line. */ lineOf(task: AgentTask): ReactNode;
	onOpen(task: AgentTask): void;
	/** What the task that waits for the person asks, and its button. */
	holding(task: AgentTask): { line: ReactNode; action: ReactNode };
	/** `Close` of a reached goal and, in the window, `Remove goal` of any. */
	onClose?: ((goal: Goal) => void) | undefined;
}) {
	const [all, setAll] = useState(false);
	const live = [...parts.needsYou, ...parts.inProgress, ...parts.next, ...parts.completedToday],
		reached = goalReached(goal),
		holder = goalHolder(goal, live, new Set(parts.needsYou.map((task) => task.id))),
		held = holder && live.find((task) => task.id === holder.id),
		rows = [...goal.tasks.filter((task) => !task.done), ...goal.tasks.filter((task) => task.done)],
		wait = held && holder.waits ? holding(held) : null;
	return (
		<section
			className={s.goal}
			aria-label={goal.title}
			data-goal={goal.id}
			data-reached={reached || undefined}>
			<header data-size={size}>
				<Glyph name="base-task" size={16} />
				<h3 title={goal.title}>{goal.title}</h3>
				{goal.due && (
					<small data-late={goalOverdue(goal, now) || undefined}>{goalDue(goal.due, locale)}</small>
				)}
				<b>
					{t(locale, '{n} of {total}')
						.replace('{n}', String(goalDone(goal)))
						.replace('{total}', String(goal.tasks.length))}
				</b>
				{onClose && !reached && size === 's' && (
					<IconButton label={t(locale, 'Remove goal')} onClick={() => onClose(goal)}>
						<Glyph name="trash" size={14} />
					</IconButton>
				)}
			</header>
			<ProgressBar value={goalDone(goal)} total={goal.tasks.length} tone="green" />
			{reached ? (
				<div className={s.reached} data-size={size}>
					<span>{t(locale, 'Goal reached')}</span>
					{onClose && <Button onClick={() => onClose(goal)}>{t(locale, 'Close')}</Button>}
				</div>
			) : (
				held && (
					<div className={s.hold} data-waits={holder.waits || undefined} data-goal-hold={held.id}>
						<Glyph name={holder.waits ? 'agent-question' : 'clock'} size={15} />
						<span>
							{t(locale, 'Held back by')} <b>«{held.title}»</b>
							<small>{wait ? wait.line : t(locale, 'Other tasks start after it')}</small>
						</span>
						{wait && (
							<div className={s.action} data-size={size}>
								{wait.action}
							</div>
						)}
					</div>
				)
			)}
			<ul>
				{rows.slice(0, all ? undefined : shownTasks).map((item) => {
					const task = live.find((one) => one.id === item.id),
						row = (
							<>
								{item.done || !task ? (
									<StatusIcon
										status={item.done ? 'completed' : 'backlog'}
										label={item.done ? t(locale, 'Completed (task)') : ''}
										size={15}
									/>
								) : (
									iconOf(task)
								)}
								<span className={s.name}>{task?.title ?? item.title}</span>
								<small>
									{item.done ? t(locale, 'Completed (task)') : task ? lineOf(task) : null}
								</small>
							</>
						);
					return (
						<li key={item.id} data-done={item.done || undefined}>
							{task ? (
								<button type="button" title={task.title} onClick={() => onOpen(task)}>
									{row}
								</button>
							) : (
								<div title={item.title}>{row}</div>
							)}
						</li>
					);
				})}
			</ul>
			{rows.length > shownTasks && (
				<Button
					size={size}
					variant="ghost"
					disclosure
					aria-expanded={all}
					className={s.more}
					onClick={() => setAll(!all)}>
					{all
						? t(locale, 'Show less')
						: t(locale, 'And {n} more').replace('{n}', String(rows.length - shownTasks))}
				</Button>
			)}
		</section>
	);
}
/** spec/coordinator#goals: what the coordinator did with a goal, in one row with `Undo`. */
export function GoalCardRow({
	card,
	locale,
	onUndo,
}: {
	card: GoalCard;
	locale: Locale;
	onUndo(): void;
}) {
	return (
		<UndoRow
			card={card}
			icon="base-task"
			title={goalTitle(card, locale)}
			note={goalNote(card, locale)}
			locale={locale}
			onUndo={onUndo}
		/>
	);
}
