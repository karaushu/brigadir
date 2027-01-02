import { useState, type HTMLAttributes, type ReactNode } from 'react';
import {
	matterAskReason,
	t,
	taskPRStageText,
	taskPRWaits,
	todoListName,
	todoProgress,
	type AgentTask,
	type CoordinatorDecision,
	type CoordinatorNow,
	type CoordinatorWork,
	type DecisionCard,
	type Goal,
	type Locale,
	type Matter,
	type PendingNotice,
	type TaskKey,
	type TaskOverlap,
	type TaskPR,
	type TodoEntry,
	type TodoFacts,
	type TodoList,
	type TodoProgress,
} from '@brigadir/core';
import { DueTodoRow } from './DueTodos';
import { DecidedList, SharedFiles } from './CoordinatorWork';
import { GoalView } from './GoalCard';
import { answerPending } from './pending-permissions';
import { TodoProgressCard } from './TodoProgress';
import { RouteBars } from './ProjectRoute';
import { statusLabels, taskActivityText } from './task-line';
import { Button, StatusIcon } from './ui/Controls';
import { Glyph } from './ui/Glyph';
import s from './CoordinatorNow.module.css';

export type NowTodoList = { list: TodoList; progress: TodoProgress };
/** spec/coordinator#now-lists: the project's lists with a to-do whose task is open. */
export const nowLists = (
	lists: readonly TodoList[] | null,
	project: string,
	facts: TodoFacts
): NowTodoList[] =>
	(lists ?? []).flatMap((list) => {
		if (list.project !== project || !list.items.some((item) => item.task && !item.done)) return [];
		const progress = todoProgress(list, facts);
		return progress.counts.you + progress.counts.working ? [{ list, progress }] : [];
	});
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
	permissionOf = () => undefined,
	onAnswerFailed = () => {},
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
	onCloseGoal,
	onSetGoal,
	lists = [],
	onOpenList = () => {},
	matters = [],
	decided = work?.decided ?? [],
	onOpenMatter = () => {},
}: Omit<NowProps, 'tasks' | 'now'> & {
	/** `l` — the phone's buttons. */ size?: 's' | 'l';
	parts: CoordinatorNow;
	/** The task's card that waits in the chat. */ decisionOf(
		task: AgentTask
	): DecisionCard | undefined;
	onDecision(card: DecisionCard): void;
	/** The permission the task's agent waits for (spec/coordinator#now-permission). */ permissionOf?(
		task: AgentTask
	): PendingNotice | undefined;
	onAnswerFailed?(): void;
	work?: CoordinatorWork | null;
	onOpenTask?(task: TaskKey): void;
	/** The project's to-dos whose reminder went off. */ todos?: readonly TodoEntry[];
	onOpenTodo?(entry: TodoEntry): void;
	onTodoFailed?(): void;
	/** spec/coordinator#now-lists: the to-do lists agents work on. */ lists?: readonly NowTodoList[];
	onOpenList?(list: TodoList): void;
	/** `Remove goal`, and `Close` of a reached one. */ onCloseGoal?(goal: Goal): void;
	/** Asks the coordinator to set a goal; offered while the project has none. */ onSetGoal?(): void;
	/** Asks the coordinator which of the two goes first. */ onAdvise?(overlap: TaskOverlap): void;
	/** spec/coordinator#bot-matters: the cases from bots that ask the person. */ matters?: readonly Matter[];
	/** Today's decisions, those on the cases too. */ decided?: readonly CoordinatorDecision[];
	onOpenMatter?(matter: Matter): void;
}) {
	const { needsYou, inProgress, next, completedToday } = parts,
		goals = work?.goals ?? [];
	const row = (
		task: AgentTask,
		line: ReactNode,
		extra: { action?: ReactNode; under?: boolean; bars?: boolean }
	) => (
		<NowRow
			key={task.id}
			size={size}
			task={task}
			pr={prOf(task)}
			line={line}
			locale={locale}
			onOpen={() => onOpen(task)}
			onMenu={() => onMenu(task)}
			action={extra.action}
			under={extra.under}>
			{extra.bars && <RouteBars task={task} pr={prOf(task)} waits={waits(task)} locale={locale} />}
		</NowRow>
	);
	/** A task's own request first; then its pull request. */
	const waitingFor = (task: AgentTask): { line: ReactNode; action: ReactNode; under?: boolean } => {
		const card = decisionOf(task),
			pr = task.status === 'needs-you' ? null : prOf(task);
		if (card)
			return {
				line: card.ask === 'question' ? card.question.question : t(locale, 'Plan for approval'),
				action: (
					<Button size={size} onClick={() => onDecision(card)}>
						{t(locale, card.ask === 'question' ? 'Answer (notice)' : 'View plan')}
					</Button>
				),
			};
		if (pr && taskPRWaits(task, pr))
			return {
				line: `#${pr.number} · ${taskPRStageText(locale, pr)}`,
				action: (
					<Button size={size} onClick={() => onOpenPR(task)}>
						{t(locale, pr.stage === 'ready' ? 'Merge' : 'Open PR')}
					</Button>
				),
			};
		const permission = task.status === 'needs-you' ? permissionOf(task) : undefined;
		if (permission?.allow)
			return {
				line: permission.body,
				under: true,
				action: (
					<PermissionAnswers
						key={permission.id}
						item={permission}
						size={size}
						locale={locale}
						onFailed={onAnswerFailed}
					/>
				),
			};
		return {
			line:
				task.status === 'needs-you'
					? taskActivityText(locale, task)
					: t(locale, 'A worker waits for you'),
			action: (
				<Button size={size} onClick={() => onOpen(task)}>
					{t(locale, 'Open task')}
				</Button>
			),
		};
	};
	const waitingRow = (task: AgentTask) => {
		const { line, ...extra } = waitingFor(task);
		return row(task, line, extra);
	};
	const nowText = (task: AgentTask) => {
		const pr = prOf(task);
		return task.status === 'done' && pr
			? `#${pr.number} · ${taskPRStageText(locale, pr)}`
			: taskActivityText(locale, task);
	};
	if (
		![needsYou, todos, lists, inProgress, next, completedToday, goals, matters, decided].some(
			(items) => items.length
		)
	)
		return <p className={s.empty}>{t(locale, 'No tasks yet')}</p>;
	return (
		<div className={s.list}>
			{goals.map((goal) => (
				<GoalView
					key={goal.id}
					goal={goal}
					parts={parts}
					now={Date.now()}
					size={size}
					locale={locale}
					iconOf={(task) => (
						<StatusIcon
							status={task.status}
							question={task.activity?.kind === 'question'}
							label={t(locale, statusLabels[task.status])}
							size={15}
							prStage={prOf(task)?.stage ?? null}
						/>
					)}
					lineOf={(task) => (needsYou.includes(task) ? waitingFor(task).line : nowText(task))}
					holding={waitingFor}
					onOpen={onOpen}
					onClose={onCloseGoal}
				/>
			))}
			{lists.length > 0 && (
				<section className={s.lists} aria-label={t(locale, 'To-do lists')}>
					{lists.map(({ list, progress }) => (
						<TodoProgressCard
							key={list.id}
							name={todoListName(locale, list)}
							progress={progress}
							size={size}
							locale={locale}
							onOpen={() => onOpenList(list)}
						/>
					))}
				</section>
			)}
			<NowSection
				size={size}
				label={t(locale, 'Needs you')}
				count={needsYou.length + todos.length + matters.length}
				locale={locale}
				waits>
				{matters.map((matter) => (
					<MatterLine
						key={matter.card.id}
						matter={matter}
						size={size}
						locale={locale}
						onOpen={() => onOpenMatter(matter)}
					/>
				))}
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
				decided={decided}
				locale={locale}
				onOpenTask={onOpenTask}
				onOpenMatter={onOpenMatter}
			/>
			{work &&
				!goals.length &&
				onSetGoal &&
				inProgress.length + needsYou.length + next.length > 1 && (
					<Button size={size} variant="ghost" className={s.setGoal} onClick={onSetGoal}>
						<Glyph name="base-task" size={14} />
						{t(locale, 'Set a goal')}
					</Button>
				)}
		</div>
	);
}
/** spec/coordinator#now-permission: the one-time answers of the task's own card; the row leaves when the request does. */
function PermissionAnswers({
	item,
	size,
	locale,
	onFailed,
}: {
	item: PendingNotice;
	size: 's' | 'l';
	locale: Locale;
	onFailed(): void;
}) {
	const [sent, setSent] = useState(false);
	const answer = (optionId: string) => {
		setSent(true);
		void answerPending(item, optionId).catch(() => {
			setSent(false);
			onFailed();
		});
	};
	return (
		<>
			<Button size={size} appearance="primary" disabled={sent} onClick={() => answer(item.allow!)}>
				{t(locale, 'Allow')}
			</Button>
			{item.deny && (
				<Button size={size} disabled={sent} onClick={() => answer(item.deny!)}>
					{t(locale, 'Deny')}
				</Button>
			)}
		</>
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
	under,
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
	under?: boolean | undefined;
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
			under={!!under}
			onOpen={onOpen}
			onMenu={onMenu}
			data-now-task={task.id}>
			{children}
		</NowLine>
	);
}
/** A case from a bot that asks the person: what it is, what is asked, and the way to its card. */
export function MatterLine({
	matter: { card },
	size,
	locale,
	where,
	onOpen,
}: {
	matter: Matter;
	size: 's' | 'l';
	locale: Locale;
	/** The project, in the overview of all. */ where?: string | undefined;
	onOpen(): void;
}) {
	return (
		<NowLine
			size={size}
			icon={<Glyph name="bots" size={16} />}
			title={card.title}
			hint={card.title}
			line={[card.ask && matterAskReason(locale, card.ask), where].filter(Boolean).join(' · ')}
			action={
				<Button size={size} onClick={onOpen}>
					{t(locale, 'Show')}
				</Button>
			}
			onOpen={onOpen}
			data-now-matter={card.id}
		/>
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
