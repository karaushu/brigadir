import { followBoardFocus } from './board-focus';
import {
	crewNeedsYou,
	crewWorkers,
	liveCrewWorkers,
	personTasks,
	sidebarMatches,
	type SidebarFilter,
	autonomyInProject,
} from '@brigadir/core';
import { KnowledgePanel } from './Knowledge';
import { SidebarFilterButton } from './SidebarFilter';
import { startedByMatches } from '@brigadir/core';
import { RelayLinks } from './RelayLinks';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
	agentOptionKind,
	boardColumn,
	boardMove,
	backlogColumn,
	botLeave,
	brigadirBotId,
	handRefusal,
	isMessageKey,
	taskDescription,
	taskSections,
	teamColumns,
	youColumn,
	canArchive,
	projectColors,
	t,
	type AgentTask,
	type Locale,
	type MessageKey,
	type ProjectView,
	type SettingsTab,
	type WorkspaceSnapshot,
} from '@brigadir/core';
import { TaskPRBadges, type BoardPR, type useBoardPRs } from './ProjectPRs';
import { openTaskPR } from './task-state';
import { Button, IconButton, Segments } from './ui/Controls';
import { ArchiveScreenButton, archiveTask } from './Archive';
import { EmptyState } from './ui/EmptyState';
import { Glyph } from './ui/Glyph';
import { BotIcon, ProjectIcon } from './ui/ProjectIcon';
import { SkeletonBoard } from './ui/Loading';
import { resolveToast, toastError, toastWarning } from './ui/Toast';
import { useWorkspace } from './store';
import { useCommandShortcut } from './ui/use-command-shortcut';
import { openSectionPR, sectionPR } from './pr-section';
import { actNames, leaveNames } from './BotTrust';
import { botName, useBotDirectory } from './bots-data';
import { autonomyFallback, autonomyLevelName } from './autonomy-ui';
import { taskPRWaits, useTaskPRs } from './task-pr';
import { phaseLabels } from './TaskSections';
import { AllCoordinator } from './AllCoordinator';
import { CoordinatorView } from './CoordinatorView';
import { RouteHead, RouteRow, RouteSection, RouteTable } from './ProjectRoute';
import routeStyles from './ProjectRoute.module.css';
import s from './ProjectScreen.module.css';
import {
	BoardCard,
	BoardColumnView,
	BoardColumns,
	BoardLimit,
	ProjectTitlebar,
	ProjectSectionTitle,
	ProjectToolbar,
	TitlebarTools,
} from './ProjectBoard';
export function ProjectScreen({
	archived,
	openArchive,
	workspace,
	projectId,
	locale,
	newTask,
	editTask,
	taskMenu,
	search,
	knowledgeMenu,
	statusFilter,
	starter = null,
	onStarter,
	onStatus,
	quietRuns = false,
	prs,
	onOpenSettings,
}: {
	/** A setting that a card in the coordinator's chat names. */
	onOpenSettings(target: { tab: SettingsTab; setting?: string; module?: 'slack' }): void;
	/** spec/notifications-slack-notes-and-schedules#schedules: quiet scheduled runs show only with the sidebar filter's «Quiet scheduled runs». */ quietRuns?: boolean;
	/** The rail's read of every project's PRs: a card shows its task's open one. */ prs: ReturnType<
		typeof useBoardPRs
	>;
	workspace: WorkspaceSnapshot;
	projectId: string;
	locale: Locale;
	newTask(backlog: boolean): void;
	editTask(task: AgentTask): void;
	taskMenu(task: AgentTask): void;
	search(): void;
	knowledgeMenu(): void;
	statusFilter: SidebarFilter;
	starter?: string | null;
	onStarter?(id: string | null): void;
	onStatus?(filter: SidebarFilter): void;
	archived: number;
	openArchive(): void;
}) {
	const newTaskKey = useCommandShortcut()('new-task');
	const [knowledgeCount, setKnowledgeCount] = useState(0),
		[knowledgeExpand, setKnowledgeExpand] = useState(0);
	const all = projectId === '*',
		project = workspace.projects.find((item) => item.id === projectId);
	const home = workspace.homeDirectory,
		path = project?.path ?? '';
	/** spec/pull-requests-and-ci#pr-queue: the panel has no title; the window header's name carries the folder as its tooltip. */
	const displayPath = home && path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path;
	// spec/projects-and-board#person-tasks: both views show the person's tasks; a foreman stands for its crew, also under a status filter, as in the sidebar.
	const scoped = useMemo(
		() => workspace.tasks.filter((task) => all || task.projectId === projectId),
		[workspace, projectId]
	);
	const tasks = useMemo(
		() =>
			personTasks(scoped, quietRuns).filter(
				(task) =>
					startedByMatches(task, starter, scoped) &&
					(sidebarMatches(task, statusFilter) ||
						crewWorkers(task, scoped).some((worker) => sidebarMatches(worker, statusFilter)))
			),
		[scoped, statusFilter, quietRuns, starter]
	);
	// spec/crew#attention: a foreman whose worker waits for the person carries the needs-you frame and sorts with needs-you.
	const waiting = useMemo(
		() =>
			new Set(
				tasks
					.filter((task) => task.crew && crewNeedsYou(task, scoped))
					.map((task) => `${task.projectId}/${task.id}`)
			),
		[tasks, scoped]
	);
	const prByTask = useTaskPRs((state) => state.byTask),
		autonomy = autonomyInProject(
			useWorkspace((state) => state.appearance.autonomy) ?? autonomyFallback,
			projectId
		),
		{ bots, create: createBot } = useBotDirectory(),
		phases = useMemo(
			() =>
				taskSections(
					tasks,
					(task) => prByTask.get(`${task.projectId}/${task.id}`),
					quietRuns,
					(task) => waiting.has(`${task.projectId}/${task.id}`) || taskPRWaits(task, prByTask)
				),
			[tasks, prByTask, quietRuns, waiting]
		),
		colors = useMemo(
			() => projectColors(workspace.projects.map((item) => item.id)),
			[workspace.projects]
		);
	/** spec/coordinator#coordinator-view: this project's coordinator was asked for (its menu, Search Everywhere). */
	const asked = useWorkspace((state) =>
		state.coordinator?.project === projectId ? state.coordinator : null
	);
	const slotOf = useCallback((id: string) => colors.get(id) ?? 0, [colors]);
	const [view, setView] = useState<ProjectView>('route'),
		[ready, setReady] = useState(false),
		[busy, setBusy] = useState<string[]>([]),
		[limit, setLimit] = useState<number | null>(null),
		[now, setNow] = useState(Date.now());
	// spec/coordinator#coordinator-view: every task of the person's, whatever the status filter says.
	const coordinates = view === 'coordinator' && (all || !!project),
		mine = useMemo(() => personTasks(scoped, quietRuns), [scoped, quietRuns]),
		prOf = useCallback(
			(task: AgentTask) => prByTask.get(`${task.projectId}/${task.id}`) ?? null,
			[prByTask]
		),
		waits = useCallback(
			(task: AgentTask) =>
				(!!task.crew && crewNeedsYou(task, scoped)) || taskPRWaits(task, prByTask),
			[scoped, prByTask]
		);
	const drag = useRef<AgentTask | null>(null),
		ignoreClick = useRef(0),
		[dragged, setDragged] = useState<AgentTask | null>(null),
		[over, setOver] = useState<string | null>(null);
	const active = useRef(true),
		writes = useRef(0),
		savedView = useRef<ProjectView>('route');
	// spec/projects-and-board#screen-layout: in a window up to 1050 px (the board's own breakpoint) Route / Team keeps only its glyphs.
	const [narrow, setNarrow] = useState(() => matchMedia('(max-width: 1050px)').matches);
	useEffect(() => {
		const query = matchMedia('(max-width: 1050px)'),
			change = () => setNarrow(query.matches);
		query.addEventListener('change', change);
		return () => query.removeEventListener('change', change);
	}, []);
	/** spec/notifications-slack-notes-and-schedules#message-classes: each failure is its own toast. An unread view leaves the board in its current view; Retry reads it again. */
	const retry = (run: () => void) => ({ action: { label: t(locale, 'Retry'), run } });
	async function loadView() {
		setReady(false);
		try {
			const [views, { settings }] = await Promise.all([
				window.brigadir.readProjectViews(),
				window.brigadir.readSettings(),
			]);
			if (active.current) {
				/* spec/settings-modules-and-onboarding#settings-keys */ savedView.current =
					views[projectId] ?? settings.projects.defaultView;
				setView(
					useWorkspace.getState().coordinator?.project === projectId
						? 'coordinator'
						: savedView.current
				);
				setReady(true);
				resolveToast(t(locale, 'Could not read the project view.'));
			}
		} catch {
			if (active.current) {
				setReady(true);
				toastWarning(
					t(locale, 'Could not read the project view.'),
					retry(() => {
						void loadView();
					})
				);
			}
		}
	}
	useEffect(() => {
		active.current = true;
		void loadView();
		void window.brigadir
			.readSettings()
			.then(({ settings }) => {
				if (active.current) setLimit(settings.agents.maxConcurrent);
			})
			.catch(() => {});
		const timer = setInterval(() => setNow(Date.now()), 60000);
		return () => {
			active.current = false;
			clearInterval(timer);
		};
	}, []);
	async function changeView(next: ProjectView) {
		if (!ready) return;
		const id = ++writes.current;
		setView(next);
		try {
			await window.brigadir.saveProjectView(projectId, next);
			savedView.current = next;
		} catch {
			if (active.current && id === writes.current) {
				setView(savedView.current);
				toastError(
					t(locale, 'Could not save the project view.'),
					retry(() => {
						void changeView(next);
					})
				);
			}
		}
	}
	useEffect(() => {
		if (!asked || !ready) return;
		if (savedView.current !== 'coordinator') void changeView('coordinator');
		else setView('coordinator');
		if (!asked.ask && !asked.task && !asked.matter && !asked.draft)
			useWorkspace.setState({ coordinator: null });
	}, [asked, ready]);
	const review = (item: BoardPR) => openSectionPR(sectionPR(item));
	/**
	 * spec/pull-requests-and-ci#pr-queue: a task's PR badge clicked before GitHub was read — read it now and open the PR's page; a PR GitHub does not list (another account, a deleted repo) opens in the task's own PR panel instead.
	 */
	async function reviewTaskPR(task: AgentTask, url: string) {
		const item = (await prs.refresh()).find(
			(value) => value.projectId === task.projectId && value.pr.url === url
		);
		if (item) return review(item);
		const [scopeId, ref] =
			Object.entries(task.pullRequests ?? {}).find(([, value]) => value.url === url) ?? [];
		if (scopeId && ref) openTaskPR(task, { scopeId, number: ref.number });
		useWorkspace.getState().selectTask(task.projectId, task.id);
	}
	/** spec/coordinator#coordinator-now: the page of the pull request a task waits with. */
	const openPR = (task: AgentTask) => {
		const number = prByTask.get(`${task.projectId}/${task.id}`)?.number,
			url = Object.values(task.pullRequests ?? {}).find((ref) => ref.number === number)?.url,
			item = prs.items.find((value) => value.projectId === task.projectId && value.pr.url === url);
		if (item) review(item);
		else if (url) void reviewTaskPR(task, url);
		else open(task);
	};
	async function action(
		id: string,
		operation: () => Promise<unknown>,
		failure: MessageKey,
		repeat = true
	) {
		if (busy.includes(id)) return;
		const focused = document.activeElement;
		setBusy((items) => [...items, id]);
		try {
			await operation();
			await useWorkspace.getState().load();
			followBoardFocus(
				focused,
				id,
				'[data-project-screen] [data-board-task], [data-project-screen] button',
				() => active.current
			);
		} catch (error) {
			// Main says why it refused, in words of ours.
			const said = String(error instanceof Error ? error.message : error).replace(/^.*Error: /, '');
			if (active.current)
				toastError(
					t(locale, isMessageKey(said) ? said : failure),
					repeat
						? retry(() => {
								void action(id, operation, failure, repeat);
							})
						: {}
				);
		} finally {
			if (active.current) setBusy((items) => items.filter((item) => item !== id));
		}
	}
	function finishDrag() {
		drag.current = null;
		ignoreClick.current = performance.now() + 300;
		setDragged(null);
		setOver(null);
	}
	// The concurrency limit counts every agent, crew workers included (spec/tasks#launch-sheet), so the header does too.
	const working = scoped.filter(
		(task) => task.status === 'working' || task.status === 'needs-you'
	).length;
	const projectOf = (task: AgentTask) =>
		workspace.projects.find((item) => item.id === task.projectId) ?? { name: '' };
	const botOf = (task: AgentTask) => bots.find(({ bot }) => bot.id === task.startedBy?.bot);
	const open = (task: AgentTask) => {
		if (drag.current || performance.now() < ignoreClick.current || busy.includes(task.id)) return;
		if (task.status === 'backlog' && !task.hasStarted) editTask(task);
		else useWorkspace.getState().selectTask(task.projectId, task.id);
	};
	const archive = (task: AgentTask) =>
		void action(task.id, () => archiveTask(task), 'Could not archive the task.');
	/** spec/projects-and-board#board-moves: why a card cannot go to a column; null — it can. */
	const dropRefusal = (task: AgentTask, column: string): MessageKey | null => {
		if (column === backlogColumn)
			return boardMove(boardColumn(task.status), 'backlog') ? null : 'This move is not allowed';
		if (task.status !== 'backlog') return 'This move is not allowed';
		if (column === youColumn) return null;
		const bot = bots.find((view) => view.bot.id === column)?.bot;
		return bot ? handRefusal(task, bot) : 'This bot is gone.';
	};
	const move = (task: AgentTask, column: string) => {
		const key = { projectId: task.projectId, id: task.id };
		void action(
			task.id,
			() =>
				column === backlogColumn
					? window.brigadir.moveTask(key, 'backlog')
					: window.brigadir.handTask(key, column === youColumn ? null : column),
			'Could not move the task.'
		);
	};
	const limitMark = limit !== null && (
		<BoardLimit title={t(locale, 'Max concurrent')}>
			{working} / {limit}
		</BoardLimit>
	);
	const addTask = (backlog: boolean) => (
		<IconButton
			size="s"
			label={t(locale, backlog ? 'New task in backlog' : 'New task')}
			hint={t(locale, 'New task')}
			onClick={() => newTask(backlog)}>
			<Glyph name="plus" size={13} />
		</IconButton>
	);
	const archiveAll = (
		<IconButton
			size="s"
			disabled={busy.length > 0}
			label={t(locale, 'Archive the list')}
			data-archive-completed
			onClick={() => {
				void action(
					'archive',
					() => window.brigadir.archiveCompletedTasks(all ? null : projectId),
					'Could not archive the list.'
				);
			}}>
			<Glyph name="archive-box" size={13} />
		</IconButton>
	);
	const columns = teamColumns({
		tasks,
		bots,
		projectId: all ? null : projectId,
		now,
		waiting: (task) => waiting.has(`${task.projectId}/${task.id}`),
	}).map((column) => ({
		...column,
		label: column.view
			? botName(column.view.bot, locale)
			: t(locale, column.id === backlogColumn ? 'Backlog' : 'Your tasks'),
		icon: column.view ? (
			<BotIcon bot={column.view.bot} slot={bots.indexOf(column.view)} size={22} />
		) : (
			<Glyph name={column.id === backlogColumn ? 'agent-backlog' : 'person'} size={16} />
		),
		hint: (column.id === backlogColumn
			? 'Set aside for later'
			: column.id === youColumn
				? 'Drop here and the agent starts'
				: 'Nothing in progress') satisfies MessageKey,
		notes:
			column.id === backlogColumn
				? []
				: [
						{
							icon: 'gauge' as const,
							text: column.view
								? column.view.bot.paused
									? t(locale, 'Paused')
									: `${t(locale, actNames.tasks)} · ${t(locale, leaveNames[botLeave(column.view.bot, 'tasks')])}`
								: t(locale, 'Autonomy · {level}').replace(
										'{level}',
										autonomyLevelName(locale, autonomy.level)
									),
						},
						{
							icon: 'check-pass' as const,
							text: t(locale, 'Completed this week: {n}').replace(
								'{n}',
								new Intl.NumberFormat(locale).format(column.completed)
							),
						},
					],
	}));
	const card = (task: AgentTask) => {
		const live = task.crew ? liveCrewWorkers(task, scoped) : 0;
		const catalog = task.agentOptions?.length
			? task.agentOptions
			: (workspace.tasks.find(
					(item) =>
						item.provider === task.provider &&
						item.transport !== 'terminal' &&
						item.agentOptions?.length
				)?.agentOptions ?? []);
		const selectable = (kind: 'model' | 'effort') =>
			!['working', 'needs-you'].includes(task.status) &&
			task.transport !== 'terminal' &&
			(task.status === 'backlog' ? catalog : (task.agentOptions ?? [])).some(
				(option) =>
					agentOptionKind(option) === kind && option.kind === 'select' && option.choices.length > 0
			);
		return (
			<BoardCard
				key={`${task.projectId}/${task.id}`}
				task={task}
				locale={locale}
				all={all}
				project={projectOf(task)}
				slot={colors.get(task.projectId) ?? 0}
				now={now}
				live={live}
				selectable={selectable}
				busy={busy.includes(task.id)}
				data-crew-attention={waiting.has(`${task.projectId}/${task.id}`) ? 'needs-you' : undefined}
				data-dragging={dragged?.id === task.id && dragged.projectId === task.projectId}
				aria-label={task.title}
				aria-busy={busy.includes(task.id)}
				tabIndex={0}
				draggable={!busy.length}
				onDragStart={(event) => {
					if ((event.target as HTMLElement).closest('button')) {
						event.preventDefault();
						return;
					}
					drag.current = task;
					ignoreClick.current = Number.POSITIVE_INFINITY;
					event.dataTransfer.effectAllowed = 'move';
					event.dataTransfer.setData(
						'application/x-brigadir-task',
						JSON.stringify({ id: task.id, projectId: task.projectId })
					);
					setDragged(task);
				}}
				onDragEnd={finishDrag}
				onClick={() => open(task)}
				onContextMenu={(event) => {
					event.preventDefault();
					taskMenu(task);
				}}
				onKeyDown={(event) => {
					if (event.target !== event.currentTarget) return;
					if (event.key === 'Enter' || event.key === ' ') {
						event.preventDefault();
						open(task);
					}
					if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
						event.preventDefault();
						taskMenu(task);
					}
				}}
				onOption={(kind) => {
					void action(
						task.id,
						() => window.brigadir.taskOptionMenu(task, kind),
						'Could not open the menu.',
						false
					);
				}}
				actions={
					<>
						{task.status === 'backlog' && !task.hasStarted && (
							<IconButton
								size="s"
								className={s.cardAction}
								label={t(locale, 'Edit task')}
								onClick={(event) => {
									event.stopPropagation();
									editTask(task);
								}}>
								<Glyph name="board-edit" size={13} />
							</IconButton>
						)}
						{task.status === 'completed' && canArchive(task, workspace.tasks) && (
							<IconButton
								size="s"
								className={s.cardAction}
								label={t(locale, 'Archive')}
								data-archive-card
								disabled={busy.includes(task.id)}
								onClick={(event) => {
									event.stopPropagation();
									void action(task.id, () => archiveTask(task), 'Could not archive the task.');
								}}>
								<Glyph name="archive-box" size={12} />
							</IconButton>
						)}
					</>
				}
				badges={
					/* spec/pull-requests-and-ci#pr-queue: the task's open PR — a click opens its page in Pull requests. */
					<TaskPRBadges
						task={task}
						items={prs.items}
						locale={locale}
						review={review}
						missing={(owner, url) => void reviewTaskPR(owner, url)}
					/>
				}
				after={
					<RelayLinks
						task={task}
						locale={locale}
						open={(item) => {
							if (item.status === 'backlog' && !item.hasStarted) editTask(item);
							else useWorkspace.getState().selectTask(item.projectId, item.id);
						}}
					/>
				}
			/>
		);
	};
	return (
		<section
			className={s.screen}
			data-project-screen={projectId}
			aria-label={all ? t(locale, 'All projects') : project?.name}>
			<ProjectTitlebar
				title={
					<span className={s.titleName}>
						{all ? (
							<Glyph name="tasks" size={16} />
						) : (
							project && (
								<ProjectIcon project={project} slot={colors.get(projectId) ?? 0} size={20} />
							)
						)}
						<span>{all ? t(locale, 'All projects') : project?.name}</span>
					</span>
				}
				hint={all ? undefined : displayPath}>
				{/* spec/projects-and-board#screen-layout: the project's code without a task — Files, the editor and Git of the main tree. */}
				{!all && (
					<IconButton
						label={t(locale, 'Open main tree')}
						data-open-main-tree
						onClick={() =>
							void useWorkspace
								.getState()
								.openMainTree(projectId, null)
								.catch(() => toastError(t(locale, 'Could not open the main tree.')))
						}>
						<Glyph name="editor" size={15} />
					</IconButton>
				)}
				<TitlebarTools locale={locale} onSearch={search} />
			</ProjectTitlebar>
			{/* spec/projects-and-board#screen-layout: the row names the section with its count. */}
			<ProjectToolbar
				tabs={<ProjectSectionTitle locale={locale} count={(coordinates ? mine : tasks).length} />}>
				{!all && !coordinates && knowledgeCount > 0 && (
					<Button
						aria-label={t(locale, 'Project knowledge')}
						onClick={() => setKnowledgeExpand((value) => value + 1)}
						onContextMenu={(event) => {
							event.preventDefault();
							knowledgeMenu();
						}}
						onKeyDown={(event) => {
							if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
								event.preventDefault();
								knowledgeMenu();
							}
						}}>
						<Glyph name="knowledge" size={13} />
						{knowledgeCount}
					</Button>
				)}
				<ArchiveScreenButton count={archived} locale={locale} onClick={openArchive} />
				{!coordinates && onStarter && onStatus && (
					<SidebarFilterButton
						locale={locale}
						live={personTasks(scoped, quietRuns)}
						value={statusFilter}
						onChange={onStatus}
						starter={starter}
						onStarter={onStarter}
					/>
				)}
				{/* spec/projects-and-board#screen-layout: while the view is read, Route / Team are off. */}
				{
					<Segments
						label={t(locale, 'Project view')}
						value={view}
						iconOnly={narrow}
						disabled={!ready}
						options={[
							{
								value: 'coordinator',
								label: t(locale, 'Coordinator'),
								icon: <Glyph name="helmet" size={13} />,
							},
							{ value: 'route', label: t(locale, 'Route'), icon: <Glyph name="list" size={13} /> },
							{
								value: 'team',
								label: t(locale, 'Team (view)'),
								icon: <Glyph name="board" size={13} />,
							},
						]}
						onChange={(value) => {
							void changeView(value as ProjectView);
						}}
					/>
				}
				{!all && (tasks.length > 0 || view !== 'route' || !!statusFilter || !!starter) && (
					<Button appearance="primary" onClick={() => newTask(false)}>
						<Glyph name="plus" size={13} />
						{t(locale, 'New task')}
						{newTaskKey && <kbd aria-hidden="true">{newTaskKey}</kbd>}
					</Button>
				)}
			</ProjectToolbar>
			{!all && !coordinates && (
				<KnowledgePanel
					projectId={projectId}
					projectName={project?.name ?? projectId}
					locale={locale}
					tasks={workspace.tasks.filter((task) => task.projectId === projectId)}
					expandRequest={knowledgeExpand}
					onCount={setKnowledgeCount}
				/>
			)}
			{/* spec/appearance#loading: while the view is read, skeleton rows or columns, after 150 ms. */}
			{!ready ? (
				<SkeletonBoard
					className={s.skeleton}
					view={view === 'team' ? 'board' : 'list'}
					label={t(locale, 'Tasks (section)')}
					columns={(['progress', 'review', 'backlog'] as const).map((phase) =>
						t(locale, phaseLabels[phase])
					)}
				/>
			) : coordinates && !project ? (
				<AllCoordinator
					projects={workspace.projects}
					tasks={mine}
					slotOf={slotOf}
					prOf={prOf}
					waits={waits}
					ready={prs.loaded}
					now={now}
					narrow={narrow}
					locale={locale}
					asked={asked}
					onAsked={() => useWorkspace.setState({ coordinator: null })}
					onOpenPR={openPR}
					onOpenSettings={onOpenSettings}
				/>
			) : coordinates && project ? (
				<CoordinatorView
					key={projectId}
					project={project}
					projects={workspace.projects}
					locale={locale}
					tasks={mine}
					prOf={prOf}
					waits={waits}
					now={now}
					narrow={narrow}
					ask={asked?.ask ?? null}
					onAsked={() => useWorkspace.setState({ coordinator: null })}
					draft={asked?.draft ?? null}
					matter={asked?.matter ?? null}
					show={asked?.task ?? null}
					onShown={() => useWorkspace.setState({ coordinator: null })}
					ready={prs.loaded}
					onOpen={open}
					onMenu={taskMenu}
					onOpenPR={openPR}
					onShowAll={() => void changeView('route')}
					onOpenSettings={onOpenSettings}
					onOpenTask={(task) => useWorkspace.getState().selectTask(task.projectId, task.id)}
				/>
			) : !tasks.length && (view === 'route' || !!statusFilter || !!starter) ? (
				<EmptyState
					glyph="tasks"
					title={t(locale, statusFilter || starter ? 'No matches' : 'No tasks yet')}>
					{!all && !statusFilter && !starter && (
						<Button appearance="primary" title={newTaskKey} onClick={() => newTask(false)}>
							{t(locale, 'New task')}
						</Button>
					)}
				</EmptyState>
			) : view === 'route' ? (
				<RouteTable>
					<RouteHead count={tasks.length} autonomy={autonomy} locale={locale} />
					{phases.map(({ phase, tasks: items }) => (
						<RouteSection
							key={phase}
							phase={phase}
							label={t(locale, phaseLabels[phase])}
							count={items.length}
							locale={locale}
							folded={phase === 'completed' || phase === 'later'}
							extra={
								phase === 'progress'
									? limitMark
									: phase === 'completed'
										? archiveAll
										: phase === 'backlog' && !all && addTask(true)
							}>
							{items.map((task) => {
								const bot = botOf(task),
									own = task.autonomy && task.autonomy !== autonomy.level ? task.autonomy : null,
									id = `${task.projectId}/${task.id}`;
								return (
									<RouteRow
										key={id}
										task={task}
										project={projectOf(task)}
										slot={colors.get(task.projectId) ?? 0}
										all={all}
										pr={prByTask.get(id) ?? null}
										waits={waiting.has(id) || taskPRWaits(task, prByTask)}
										live={task.crew ? liveCrewWorkers(task, scoped) : 0}
										starter={
											bot
												? {
														name: botName(bot.bot, locale),
														icon: <BotIcon bot={bot.bot} slot={bots.indexOf(bot)} size={14} />,
													}
												: undefined
										}
										level={own ? autonomyLevelName(locale, own) : undefined}
										now={now}
										locale={locale}
										busy={busy.includes(task.id)}
										onOpen={() => open(task)}
										onMenu={() => taskMenu(task)}
										actions={
											phase === 'backlog' ? (
												<>
													{!task.hasStarted && (
														<Button size="s" onClick={() => editTask(task)}>
															{t(locale, 'Edit')}
														</Button>
													)}
													<Button
														size="s"
														appearance="primary"
														data-route-start={task.id}
														disabled={busy.includes(task.id)}
														onClick={() => move(task, youColumn)}>
														{t(locale, 'Start (task)')}
													</Button>
												</>
											) : (
												phase === 'completed' &&
												canArchive(task, workspace.tasks) && (
													<IconButton
														size="s"
														label={t(locale, 'Archive')}
														data-archive-card
														disabled={busy.includes(task.id)}
														onClick={() => archive(task)}>
														<Glyph name="archive-box" size={13} />
													</IconButton>
												)
											)
										}>
										{phase === 'backlog' && (
											<span className={routeStyles.backlog}>{taskDescription(task)}</span>
										)}
									</RouteRow>
								);
							})}
						</RouteSection>
					))}
				</RouteTable>
			) : (
				<BoardColumns>
					{columns.map((column) => {
						const source = dragged,
							refusal = source ? dropRefusal(source, column.id) : null,
							bot = column.view?.bot;
						return (
							<BoardColumnView
								key={column.id}
								column={column.id}
								label={column.label}
								icon={column.icon}
								notes={column.notes}
								count={column.tasks.length}
								hint={
									source && !refusal
										? bot
											? t(locale, 'Hand to {bot}').replace('{bot}', column.label)
											: t(
													locale,
													column.id === backlogColumn ? 'Back to the backlog' : 'Start it yourself'
												)
										: refusal && bot && source?.status === 'backlog'
											? t(locale, refusal)
											: t(locale, column.hint as MessageKey)
								}
								showHint={!!source && (!refusal || (!!bot && source.status === 'backlog'))}
								data-drop={over === column.id}
								data-refuses={(!!refusal && !!bot && source?.status === 'backlog') || undefined}
								onDragOver={(event) => {
									const allowed =
										!!drag.current && !dropRefusal(drag.current, column.id) && !busy.length;
									if (allowed) event.preventDefault();
									event.dataTransfer.dropEffect = allowed ? 'move' : 'none';
									setOver(allowed ? column.id : null);
								}}
								onDragLeave={(event) => {
									if (!event.currentTarget.contains(event.relatedTarget as Node | null))
										setOver(null);
								}}
								onDrop={(event) => {
									event.preventDefault();
									const moved = drag.current;
									finishDrag();
									if (moved && !dropRefusal(moved, column.id) && !busy.length)
										move(moved, column.id);
								}}
								extra={column.id === youColumn && limitMark}
								action={
									!all &&
									(column.id === backlogColumn || column.id === youColumn) &&
									addTask(column.id === backlogColumn)
								}>
								{column.tasks.map(card)}
							</BoardColumnView>
						);
					})}
					{!bots.some(({ bot }) => bot.id !== brigadirBotId) && (
						<section className={s.noBots} data-no-bots>
							<Glyph name="bots" size={28} />
							<h2>{t(locale, 'No bots yet')}</h2>
							<p>
								{t(locale, 'A bot takes tasks from the backlog and works by its own instructions.')}
							</p>
							<Button onClick={createBot}>{t(locale, 'New bot')}</Button>
						</section>
					)}
				</BoardColumns>
			)}
		</section>
	);
}
