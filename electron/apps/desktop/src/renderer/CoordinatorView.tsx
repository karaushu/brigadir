import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
	brigadirBotId,
	coordinatorCount,
	coordinatorNow,
	decisionCards,
	t,
	taskPRStageText,
	taskPRWaits,
	type AgentTask,
	type CoordinatorNow,
	type CoordinatorWork,
	type TaskKey,
	type TaskOverlap,
	type DecisionCard,
	type Locale,
	type Project,
	type SettingsTab,
	type TaskPR,
} from '@brigadir/core';
import { AwayCard } from './AwayCard';
import { useWorkspace } from './store';
import { BrigadirChat } from './BrigadirChat';
import { DecidedList, SharedFiles, useCoordinatorWork } from './CoordinatorWork';
import { lookFacts, useAway } from './coordinator-facts';
import { showDecision } from './DecisionCard';
import { RouteBars } from './ProjectRoute';
import { useBotDirectory } from './bots-data';
import { useBrigadirChat } from './brigadir-data';
import { statusLabels, taskActivityText } from './task-line';
import { Button, StatusIcon } from './ui/Controls';
import { FoldButton } from './ui/FoldButton';
import { toastError } from './ui/Toast';
import s from './CoordinatorView.module.css';

/** How many backlog tasks `Next` lists before `Show all`. */
const nextLimit = 5;
type NowProps = {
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
/**
 * spec/coordinator#coordinator-view: a project's coordinator — its permanent chat in the middle and `Now` on the right; in a narrow window
 * `Now` is a strip over the chat.
 */
export function CoordinatorView({
	project,
	projects,
	ask,
	onAsked,
	show,
	onShown,
	ready,
	narrow,
	onOpenSettings,
	onOpenTask,
	...rest
}: NowProps & {
	project: Project;
	projects: readonly Project[];
	/** A message to send once the chat is there. */
	ask: string | null;
	onAsked(): void;
	/** The task whose waiting card to bring into view. */ show: string | null;
	onShown(): void;
	/** The pull requests are read, so what waits is known. */ ready: boolean;
	narrow: boolean;
	onOpenSettings(target: { tab: SettingsTab; setting?: string; module?: 'slack' }): void;
	onOpenTask(task: { projectId: string; id: string }): void;
}) {
	const { locale, tasks, prOf, waits, now } = rest;
	const [chat, setChat] = useState<string | null>(null),
		[unfolded, setUnfolded] = useState(false);
	const { rows } = useBrigadirChat(chat),
		{ bots } = useBotDirectory();
	useEffect(() => {
		let active = true;
		void window.brigadir.openCoordinator(project.id).then(
			(meta) => active && setChat(meta.id),
			() => active && toastError(t(locale, 'Could not open the coordinator.'))
		);
		return () => {
			active = false;
		};
	}, [project.id]);
	const waiting = useMemo(
			() => decisionCards(rows ?? []).filter((card) => card.state === 'waiting'),
			[rows]
		),
		parts = useMemo(() => coordinatorNow(tasks, prOf, waits, now), [tasks, prOf, waits, now]);
	const shown = show ? waiting.find((card) => card.task.id === show) : undefined;
	useEffect(() => {
		if (!shown) return;
		const frame = requestAnimationFrame(() => showDecision(shown.id));
		onShown();
		return () => cancelAnimationFrame(frame);
	}, [shown?.id]);
	const facts = useMemo(
			() => lookFacts([project], tasks, prOf, waits, now),
			[project, tasks, prOf, waits, now]
		),
		away = useAway(project.id, facts, ready);
	const work = useCoordinatorWork(project.id, tasks);
	const list = (
		<NowList
			work={work}
			onOpenTask={onOpenTask}
			onAdvise={(overlap) =>
				useWorkspace.getState().openCoordinator(project.id, {
					ask: t(locale, 'Which should go first: «{one}» or «{two}»? They change the same files.')
						.replace('{one}', () => overlap.tasks[0].title)
						.replace('{two}', () => overlap.tasks[1].title),
				})
			}
			{...rest}
			parts={parts}
			decisionOf={(task) => waiting.find((card) => card.task.id === task.id)}
			onDecision={(card) => {
				setUnfolded(false);
				requestAnimationFrame(() => showDecision(card.id));
			}}
		/>
	);
	return (
		<div className={s.view} data-coordinator={project.id} data-narrow={narrow || undefined}>
			{narrow && (
				<div className={s.strip} data-size="s">
					<span>
						{[
							parts.needsYou.length > 0 && (
								<b key="you">{coordinatorCount(locale, 'waiting', parts.needsYou.length)}</b>
							),
							parts.inProgress.length > 0 &&
								coordinatorCount(locale, 'working', parts.inProgress.length),
							parts.completedToday.length > 0 &&
								coordinatorCount(locale, 'completed', parts.completedToday.length),
						]
							.filter(Boolean)
							.flatMap((part, index) => (index ? [' · ', part] : [part]))}
					</span>
					<FoldButton open={unfolded} onClick={() => setUnfolded(!unfolded)}>
						{t(locale, 'Now (when)')}
					</FoldButton>
				</div>
			)}
			{narrow && unfolded && <div className={s.unfolded}>{list}</div>}
			<div className={s.chat}>
				{chat && (
					<BrigadirChat
						bare
						coordinator={project}
						locale={locale}
						chat={chat}
						ask={ask}
						onAsked={onAsked}
						footer={
							away && (
								<AwayCard {...away} locale={locale} now={now} onOpen={(task) => onOpenTask(task)} />
							)
						}
						project={project.name}
						projects={projects}
						paused={!!bots.find(({ bot }) => bot.id === brigadirBotId)?.bot.paused}
						onOpenChat={() => {}}
						onOpenSettings={onOpenSettings}
						onOpenTask={onOpenTask}
					/>
				)}
			</div>
			{!narrow && (
				<aside className={s.now} aria-label={t(locale, 'Now (when)')}>
					{list}
				</aside>
			)}
		</div>
	);
}
/** spec/coordinator#coordinator-now: what the project is doing, a section per state; an empty section is not shown. */
export function NowList({
	locale,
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
}: Omit<NowProps, 'tasks' | 'now'> & {
	parts: CoordinatorNow;
	/** The task's card that waits in the chat. */ decisionOf(
		task: AgentTask
	): DecisionCard | undefined;
	onDecision(card: DecisionCard): void;
	work?: CoordinatorWork | null;
	onOpenTask?(task: TaskKey): void;
	/** Asks the coordinator which of the two goes first. */ onAdvise?(overlap: TaskOverlap): void;
}) {
	const { needsYou, inProgress, next, completedToday } = parts;
	const row = (task: AgentTask, line: ReactNode, extra: { action?: ReactNode; bars?: boolean }) => (
		<NowRow
			key={task.id}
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
						<Button size="s" onClick={() => onDecision(card)}>
							{t(locale, card.ask === 'question' ? 'Answer (notice)' : 'View plan')}
						</Button>
					),
				}
			);
		if (pr && taskPRWaits(task, pr.stage))
			return row(task, `#${pr.number} · ${taskPRStageText(locale, pr)}`, {
				action: (
					<Button size="s" onClick={() => onOpenPR(task)}>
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
					<Button size="s" onClick={() => onOpen(task)}>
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
		![needsYou, inProgress, next, completedToday, work?.decided ?? []].some((items) => items.length)
	)
		return <p className={s.empty}>{t(locale, 'No tasks yet')}</p>;
	return (
		<div className={s.list}>
			<NowSection label={t(locale, 'Needs you')} count={needsYou.length} locale={locale} waits>
				{needsYou.map(waitingRow)}
			</NowSection>
			<NowSection label={t(locale, 'In progress')} count={inProgress.length} locale={locale}>
				{inProgress.map((task) => row(task, nowText(task), { bars: true }))}
			</NowSection>
			<SharedFiles overlaps={work?.overlaps ?? []} locale={locale} onAdvise={onAdvise} />
			<NowSection
				label={t(locale, 'Next')}
				count={next.length}
				locale={locale}
				action={
					next.length > nextLimit && (
						<Button size="s" variant="ghost" onClick={onShowAll}>
							{t(locale, 'Show all')}
						</Button>
					)
				}>
				{next
					.slice(0, nextLimit)
					.map((task) => row(task, task.after ? taskActivityText(locale, task) : null, {}))}
			</NowSection>
			<NowSection
				label={t(locale, 'Completed today')}
				count={completedToday.length}
				locale={locale}>
				{completedToday.map((task) => {
					const pr = prOf(task);
					return row(task, pr && `#${pr.number}`, {});
				})}
			</NowSection>
			<DecidedList decided={work?.decided ?? []} locale={locale} onOpenTask={onOpenTask} />
		</div>
	);
}
export function NowSection({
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
}) {
	if (!count) return null;
	return (
		<section className={s.section} aria-label={label} data-waits={waits || undefined}>
			<header data-size="s">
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
	task,
	pr,
	line,
	locale,
	action,
	onOpen,
	onMenu,
	children,
}: {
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
		<div
			className={s.row}
			data-now-task={task.id}
			onContextMenu={(event) => {
				event.preventDefault();
				onMenu();
			}}>
			<StatusIcon status={task.status} label={status} size={16} prStage={pr?.stage ?? null} />
			<div className={s.copy}>
				<button
					type="button"
					className={s.open}
					title={`${task.title} · ${status}`}
					onClick={onOpen}
					onKeyDown={(event) => {
						if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
							event.preventDefault();
							onMenu();
						}
					}}>
					{task.title}
				</button>
				{line && <small>{line}</small>}
				{children}
			</div>
			{action && (
				<div className={s.action} data-size="s">
					{action}
				</div>
			)}
		</div>
	);
}
