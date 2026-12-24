import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
	brigadirBotId,
	coordinatorCount,
	coordinatorHeadline,
	coordinatorNow,
	formatTime,
	t,
	type AgentTask,
	type CoordinatorNow,
	type Locale,
	type Project,
	type SettingsTab,
	type TaskPR,
} from '@brigadir/core';
import { AwayCard } from './AwayCard';
import { BrigadirChat } from './BrigadirChat';
import {
	lookFacts,
	projectFacts,
	useAway,
	useCoordinatorSummary,
	waitReason,
} from './coordinator-facts';
import { DecidedList, useCoordinatorWork } from './CoordinatorWork';
import { useBotDirectory } from './bots-data';
import { useWorkspace } from './store';
import { Button } from './ui/Controls';
import { Glyph } from './ui/Glyph';
import { PopupClose } from './ui/PopupClose';
import { ProjectIcon } from './ui/ProjectIcon';
import { toastError } from './ui/Toast';
import s from './AllCoordinator.module.css';

type Row = { project: Project; slot: number; parts: CoordinatorNow };
/**
 * spec/coordinator#all-projects: the coordinator of all projects — an overview with a row per project, and its permanent chat, which opens
 * beside the overview.
 */
export function AllCoordinator({
	projects,
	tasks,
	slotOf,
	prOf,
	waits,
	ready,
	now,
	narrow,
	locale,
	onOpenPR,
	onOpenSettings,
}: {
	projects: readonly Project[];
	/** The person's tasks of every project. */ tasks: readonly AgentTask[];
	slotOf(project: string): number;
	prOf(task: AgentTask): TaskPR | null;
	waits(task: AgentTask): boolean;
	/** The pull requests are read, so what waits is known. */ ready: boolean;
	now: number;
	narrow: boolean;
	locale: Locale;
	onOpenPR(task: AgentTask): void;
	onOpenSettings(target: { tab: SettingsTab; setting?: string; module?: 'slack' }): void;
}) {
	const [chat, setChat] = useState<string | null>(null),
		[talking, setTalking] = useState(false),
		{ bots } = useBotDirectory();
	useEffect(() => {
		let active = true;
		void window.brigadir.openCoordinator('*').then(
			(meta) => active && setChat(meta.id),
			() => active && toastError(t(locale, 'Could not open the coordinator.'))
		);
		return () => {
			active = false;
		};
	}, []);
	const rows = useMemo(() => {
			const all = projects.map((project): Row => ({
				project,
				slot: slotOf(project.id),
				parts: coordinatorNow(
					tasks.filter((task) => task.projectId === project.id),
					prOf,
					waits,
					now
				),
			}));
			// What waits comes first; a project where nothing happens stays out of the overview.
			return [
				...all.filter((row) => row.parts.needsYou.length),
				...all.filter(
					({ parts }) =>
						!parts.needsYou.length && (parts.inProgress.length || parts.completedToday.length)
				),
			];
		}, [projects, tasks, prOf, waits, now, slotOf]),
		facts = useMemo(
			() => rows.map(({ project, parts }) => projectFacts(project, parts, prOf)),
			[rows, prOf]
		);
	const work = useCoordinatorWork('*', tasks),
		written = useCoordinatorSummary(facts, ready),
		seen = useMemo(
			() => lookFacts(projects, tasks, prOf, waits, now),
			[projects, tasks, prOf, waits, now]
		),
		away = useAway('*', seen, ready);
	const open = (task: { projectId: string; id: string }) =>
		useWorkspace.getState().selectTask(task.projectId, task.id);
	const waiting = rows.filter((row) => row.parts.needsYou.length).length;
	const chatProps = {
		bare: true as const,
		coordinator: 'all' as const,
		locale,
		chat,
		ask: null,
		project: null,
		projects,
		paused: !!bots.find(({ bot }) => bot.id === brigadirBotId)?.bot.paused,
		onOpenChat: () => {},
		onOpenSettings,
		onOpenTask: open,
	};
	return (
		<div className={s.view} data-coordinator="*" data-talking={talking || undefined}>
			{!(narrow && talking) && (
				<div className={s.main}>
					<div className={s.scroll}>
						<div className={s.column}>
							<header className={s.head}>
								{written && (
									<small>
										<Glyph name="helmet" size={13} />
										{t(locale, 'Updated {time}').replace('{time}', formatTime(written.at))}
									</small>
								)}
								<h2>
									{written?.summary.title ??
										(rows.length
											? coordinatorHeadline(locale, waiting)
											: t(locale, 'Nothing in progress'))}
								</h2>
								{written?.summary.text ? (
									<p>{written.summary.text}</p>
								) : (
									!rows.length && (
										<p>
											{t(locale, 'Give the coordinator work, and it will hand it to the agents.')}
										</p>
									)
								)}
							</header>
							{away && (
								<AwayCard
									{...away}
									locale={locale}
									now={now}
									projectName={(id) => projects.find((project) => project.id === id)?.name ?? ''}
									onOpen={open}
								/>
							)}
							{rows.length > 0 && (
								<div className={s.rows}>
									{rows.map((row) => (
										<ProjectRow
											key={row.project.id}
											{...row}
											words={written?.summary.projects[row.project.id] ?? null}
											prOf={prOf}
											locale={locale}
											onOpenPR={onOpenPR}
										/>
									))}
								</div>
							)}
							<DecidedList
								decided={work?.decided ?? []}
								locale={locale}
								projectName={(id) => projects.find((project) => project.id === id)?.name ?? ''}
								onOpenTask={open}
							/>
						</div>
					</div>
					{chat && !talking && (
						<div className={s.ask}>
							<BrigadirChat {...chatProps} collapsed={{ onOpen: () => setTalking(true) }} />
						</div>
					)}
				</div>
			)}
			{chat && talking && (
				<aside
					className={s.chat}
					aria-label={t(locale, 'Conversation')}
					onKeyDown={(event) => {
						if (event.key !== 'Escape' || event.defaultPrevented) return;
						event.preventDefault();
						setTalking(false);
					}}>
					<header data-size="s">
						<Glyph name="helmet" size={15} />
						<strong>{t(locale, 'Conversation')}</strong>
						<PopupClose locale={locale} close={() => setTalking(false)} />
					</header>
					<BrigadirChat {...chatProps} />
				</aside>
			)}
		</div>
	);
}
/** A project: its counts, the main point, and what to do first — at most two of the waiting tasks. */
export function ProjectRow({
	project,
	slot,
	parts,
	words,
	prOf,
	locale,
	onOpenPR,
}: Row & {
	words: { lead: string; text: string } | null;
	prOf(task: AgentTask): TaskPR | null;
	locale: Locale;
	onOpenPR(task: AgentTask): void;
}) {
	const { needsYou, inProgress, completedToday } = parts,
		store = useWorkspace.getState,
		titles = (tasks: readonly AgentTask[]) =>
			new Intl.ListFormat(locale, { type: 'conjunction' }).format(
				tasks.slice(0, 2).map((task) => `«${task.title}»`)
			),
		own = needsYou.length
			? { lead: t(locale, 'Waits for you:'), text: titles(needsYou) }
			: inProgress.length
				? { lead: t(locale, 'In progress:'), text: titles(inProgress) }
				: { lead: t(locale, 'Completed today:'), text: titles(completedToday) },
		{ lead, text } = words ?? own;
	const action = (task: AgentTask, first: boolean): ReactNode => {
		const pr = prOf(task),
			why = waitReason(task, pr),
			[label, run] =
				why === 'question' || why === 'plan'
					? ([
							t(locale, why === 'plan' ? 'View plan' : 'Answer (notice)'),
							() => store().openCoordinator(project.id, { task: task.id }),
						] as const)
					: pr && why !== 'request'
						? ([
								why === 'pr-ready'
									? t(locale, 'Merge #{n}…').replace('{n}', String(pr.number))
									: `${t(locale, 'Open PR')} #${pr.number}`,
								() => onOpenPR(task),
							] as const)
						: ([
								t(locale, 'Open task'),
								() => store().selectTask(task.projectId, task.id),
							] as const);
		return (
			<Button
				key={task.id}
				title={task.title}
				appearance={first ? 'primary' : 'neutral'}
				onClick={run}>
				{label}
			</Button>
		);
	};
	return (
		<section
			className={s.row}
			data-coordinator-project={project.id}
			data-waits={needsYou.length > 0 || undefined}
			aria-label={project.name}>
			<ProjectIcon project={project} slot={slot} size={28} />
			<div className={s.words}>
				<div>
					<button
						type="button"
						className={s.open}
						onClick={() => store().openCoordinator(project.id)}>
						{project.name}
					</button>
					<small>
						{needsYou.length > 0 && <b>{coordinatorCount(locale, 'waiting', needsYou.length)}</b>}
						{[
							inProgress.length && coordinatorCount(locale, 'working', inProgress.length),
							completedToday.length && coordinatorCount(locale, 'completed', completedToday.length),
						]
							.filter(Boolean)
							.map((part, index) => (index || needsYou.length ? ` · ${part}` : part))}
					</small>
				</div>
				<p>
					<b>{lead}</b> {text}
				</p>
			</div>
			<div className={s.actions} data-size="m">
				{needsYou.length ? (
					needsYou.slice(0, 2).map((task, index) => action(task, !index))
				) : (
					<Button onClick={() => store().openCoordinator(project.id)}>
						{t(locale, 'Open project')}
					</Button>
				)}
			</div>
		</section>
	);
}
