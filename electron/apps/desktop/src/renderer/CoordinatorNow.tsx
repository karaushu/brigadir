import type { HTMLAttributes, ReactNode } from 'react';
import {
	t,
	taskPRStageText,
	taskPRWaits,
	type AgentTask,
	type CoordinatorNow,
	type CoordinatorWork,
	type DecisionCard,
	type Locale,
	type TaskKey,
	type TaskOverlap,
	type TaskPR,
	type TodoEntry,
} from '@brigadir/core';
import { DueTodoRow } from './DueTodos';
import { DecidedList, SharedFiles } from './CoordinatorWork';
import { RouteBars } from './ProjectRoute';
import { statusLabels, taskActivityText } from './task-line';
import { Button, StatusIcon } from './ui/Controls';
import s from './CoordinatorNow.module.css';

/** How many backlog tasks `Next` lists before `Show all`. */
const nextLimit = 5;
export type NowProps = {
	locale: Locale;
	/** The person's tasks of the project. */ tasks: readonly AgentTask[];
	prOf(task: AgentTask): TaskPR | null;
	waits(task: AgentTask): boolean;
	now: number;
	onOpen(task: AgentTask): void;
	onMenu(task: AgentTask): void;
	/** The page of the task's pull request. */ onOpenPR(task: AgentTask): void;
	/** Every backlog task: the route. */ onShowAll(): void;
};
/** spec/coordinator#coordinator-now: what the project is doing, a section per state; an empty section is not shown. */
export function NowList({
	locale,
	size = 's',
	parts,
	prOf,
	waits,
	decisionOf,
	onDecision,
	onOpen,
	onMenu,
	onOpenPR,
	onShowAll,
	work,
	onOpenTask = () => {},
	onAdvise,
	todos = [],
	onOpenTodo = () => {},
	onTodoFailed = () => {},
}: Omit<NowProps, 'tasks' | 'now'> & {
	/** `l` — the phone's buttons. */ size?: 's' | 'l';
	parts: CoordinatorNow;
	/** The task's card that waits in the chat. */ decisionOf(
		task: AgentTask
	): DecisionCard | undefined;
	onDecision(card: DecisionCard): void;
	work?: CoordinatorWork | null;
	onOpenTask?(task: TaskKey): void;
	/** The project's to-dos whose reminder went off. */ todos?: readonly TodoEntry[];
	onOpenTodo?(entry: TodoEntry): void;
	onTodoFailed?(): void;
	/** Asks the coordinator which of the two goes first. */ onAdvise?(overlap: TaskOverlap): void;
}) {
	const { needsYou, inProgress, next, completedToday } = parts;
	const row = (task: AgentTask, line: ReactNode, extra: { action?: ReactNode; bars?: boolean }) => (
		<NowRow
			key={task.id}
			size={size}
			task={task}
			pr={prOf(task)}
			line={line}
			locale={locale}
			onOpen={() => onOpen(task)}
			onMenu={() => onMenu(task)}
			action={extra.action}>
			{extra.bars && <RouteBars task={task} pr={prOf(task)} waits={waits(task)} locale={locale} />}
		</NowRow>
	);
	/** A task's own request first; then its pull request. */
	const waitingRow = (task: AgentTask) => {
		const card = decisionOf(task),
			pr = task.status === 'needs-you' ? null : prOf(task);
		if (card)
			return row(
				task,
				card.ask === 'question' ? card.question.question : t(locale, 'Plan for approval'),
				{
					action: (
						<Button size={size} onClick={() => onDecision(card)}>
							{t(locale, card.ask === 'question' ? 'Answer (notice)' : 'View plan')}
						</Button>
					),
				}
			);
		if (pr && taskPRWaits(task, pr.stage))
			return row(task, `#${pr.number} · ${taskPRStageText(locale, pr)}`, {
				action: (
					<Button size={size} onClick={() => onOpenPR(task)}>
						{t(locale, pr.stage === 'ready' ? 'Merge…' : 'Open PR')}
					</Button>
				),
			});
		return row(
			task,
			task.status === 'needs-you'
				? taskActivityText(locale, task)
				: t(locale, 'A worker waits for you'),
			{
				action: (
					<Button size={size} onClick={() => onOpen(task)}>
						{t(locale, 'Open task')}
					</Button>
				),
			}
		);
	};
	const nowText = (task: AgentTask) => {
		const pr = prOf(task);
		return task.status === 'done' && pr
			? `#${pr.number} · ${taskPRStageText(locale, pr)}`
			: taskActivityText(locale, task);
	};
	if (
		![needsYou, todos, inProgress, next, completedToday, work?.decided ?? []].some(
			(items) => items.length
		)
	)
		return <p className={s.empty}>{t(locale, 'No tasks yet')}</p>;
	return (
		<div className={s.list}>
			<NowSection
				size={size}
				label={t(locale, 'Needs you')}
				count={needsYou.length + todos.length}
				locale={locale}
				waits>
				{needsYou.map(waitingRow)}
				{todos.map((entry) => (
					<DueTodoRow
						key={entry.item.id}
						entry={entry}
						size={size}
						locale={locale}
						onOpen={() => onOpenTodo(entry)}
						onFailed={onTodoFailed}
					/>
				))}
			</NowSection>
			<NowSection
				size={size}
				label={t(locale, 'In progress')}
				count={inProgress.length}
				locale={locale}>
				{inProgress.map((task) => row(task, nowText(task), { bars: true }))}
			</NowSection>
			<SharedFiles
				size={size}
				overlaps={work?.overlaps ?? []}
				locale={locale}
				onAdvise={onAdvise}
			/>
			<NowSection
				size={size}
				label={t(locale, 'Next')}
				count={next.length}
				locale={locale}
				action={
					next.length > nextLimit && (
						<Button size={size} variant="ghost" onClick={onShowAll}>
							{t(locale, 'Show all')}
						</Button>
					)
				}>
				{next
					.slice(0, nextLimit)
					.map((task) => row(task, task.after ? taskActivityText(locale, task) : null, {}))}
			</NowSection>
			<NowSection
				size={size}
				label={t(locale, 'Completed today')}
				count={completedToday.length}
				locale={locale}>
				{completedToday.map((task) => {
					const pr = prOf(task);
					return row(task, pr && `#${pr.number}`, {});
				})}
			</NowSection>
			<DecidedList
				size={size}
				decided={work?.decided ?? []}
				locale={locale}
				onOpenTask={onOpenTask}
			/>
		</div>
	);
}
export function NowSection({
	size,
	label,
	count,
	locale,
	waits = false,
	action,
	children,
}: {
	label: string;
	count: number;
	locale: Locale;
	waits?: boolean;
	action?: ReactNode;
	children: ReactNode;
	size: 's' | 'l';
}) {
	if (!count) return null;
	return (
		<section className={s.section} aria-label={label} data-waits={waits || undefined}>
			<header data-size={size}>
				<h3>
					{label} <span>{new Intl.NumberFormat(locale).format(count)}</span>
				</h3>
				{action}
			</header>
			{children}
		</section>
	);
}
function NowRow({
	size,
	task,
	pr,
	line,
	locale,
	action,
	onOpen,
	onMenu,
	children,
}: {
	size: 's' | 'l';
	task: AgentTask;
	pr: TaskPR | null;
	/** What it waits for, or what happens now. */ line: ReactNode;
	locale: Locale;
	action?: ReactNode;
	onOpen(): void;
	onMenu(): void;
	children?: ReactNode;
}) {
	const status = t(locale, statusLabels[task.status]);
	return (
		<NowLine
			size={size}
			icon={
				<StatusIcon
					status={task.status}
					question={task.activity?.kind === 'question'}
					label={status}
					size={16}
					prStage={pr?.stage ?? null}
				/>
			}
			title={task.title}
			hint={`${task.title} · ${status}`}
			line={line}
			action={action}
			onOpen={onOpen}
			onMenu={onMenu}
			data-now-task={task.id}>
			{children}
		</NowLine>
	);
}
/** A row of `Now`: what it is, its title over the whole row, a line under it, its action. */
export function NowLine({
	size,
	icon,
	title,
	hint,
	line,
	action,
	under,
	onOpen,
	onMenu,
	children,
	...data
}: {
	size: 's' | 'l';
	icon: ReactNode;
	title: string;
	/** The title's tooltip. */ hint: string;
	line?: ReactNode;
	action?: ReactNode;
	/** The action stands under the words, not beside them: two buttons leave a narrow row no room. */
	under?: boolean;
	onOpen(): void;
	onMenu?: () => void;
	children?: ReactNode;
} & { [key: `data-${string}`]: string | undefined }) {
	const menu: HTMLAttributes<HTMLElement>['onContextMenu'] =
		onMenu &&
		((event) => {
			event.preventDefault();
			onMenu();
		});
	return (
		<div className={s.row} data-under={under ? '' : undefined} {...data} onContextMenu={menu}>
			{icon}
			<div className={s.copy}>
				<button
					type="button"
					className={s.open}
					title={hint}
					onClick={onOpen}
					onKeyDown={(event) => {
						if (!onMenu) return;
						if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
							event.preventDefault();
							onMenu();
						}
					}}>
					{title}
				</button>
				{line && <small>{line}</small>}
				{children}
			</div>
			{action && (
				<div className={s.action} data-size={size}>
					{action}
				</div>
			)}
		</div>
	);
}
