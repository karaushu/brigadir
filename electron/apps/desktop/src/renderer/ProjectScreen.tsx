import { followBoardFocus } from './board-focus';
import {
	crewNeedsYou,
	crewWorkers,
	liveCrewWorkers,
	personTasks,
	sidebarMatches,
	type SidebarFilter,
} from '@brigadir/core';
import { KnowledgePanel } from './Knowledge';
import { SidebarFilterButton } from './SidebarFilter';
import { startedByMatches } from '@brigadir/core';
import { RelayLinks } from './RelayLinks';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
	agentOptionKind,
	boardColumns,
	boardColumn,
	boardMove,
	boardSections,
	canArchive,
	projectColors,
	t,
	type AgentTask,
	type BoardColumn,
	type Locale,
	type MessageKey,
	type ProjectView,
	type WorkspaceSnapshot,
} from '@brigadir/core';
import { TaskPRBadges, type BoardPR, type useBoardPRs } from './ProjectPRs';
import { openTaskPR } from './task-state';
import { Button, IconButton, Segments } from './ui/Controls';
import { ArchiveScreenButton, archiveTask } from './Archive';
import { Glyph } from './ui/Glyph';
import { ProjectIcon } from './ui/ProjectIcon';
import { SkeletonBoard } from './ui/Loading';
import { resolveToast, toastError, toastWarning } from './ui/Toast';
import { useWorkspace } from './store';
import { useCommandShortcut } from './ui/use-command-shortcut';
import { openSectionPR, sectionPR } from './pr-section';
import { movedToPR, useTaskPRs } from './task-pr';
import s from './ProjectScreen.module.css';
import {
	BoardCard,
	BoardColumnView,
	BoardColumns,
	BoardLimit,
	ProjectTitlebar,
	ProjectToolbar,
	TitlebarTools,
} from './ProjectBoard';
const labels: Record<BoardColumn, MessageKey> = {
	backlog: 'Backlog',
	progress: 'In progress',
	completed: 'Completed',
};
const hints: Record<BoardColumn, MessageKey> = {
	backlog: 'Set aside for later',
	progress: 'Drop here and the agent starts',
	completed: 'Drop here what you have accepted',
};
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
}: {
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
	// spec/projects-and-board#person-tasks: the board and the list show the person's tasks; a foreman stands for its crew, also under a status filter, as in the sidebar.
	const scoped = useMemo(
		() => workspace.tasks.filter((task) => all || task.projectId === projectId),
		[workspace, projectId]
	);
	const prByTask = useTaskPRs((state) => state.byTask);
	const tasks = useMemo(
		() =>
			personTasks(scoped, quietRuns).filter(
				(task) =>
					// spec/sidebar#pr-line «A task with an open PR»: the board shows what is not in Pull requests yet.
					!movedToPR(task, prByTask) &&
					startedByMatches(task, starter, scoped) &&
					(sidebarMatches(task, statusFilter) ||
						crewWorkers(task, scoped).some((worker) => sidebarMatches(worker, statusFilter)))
			),
		[scoped, statusFilter, quietRuns, starter, prByTask]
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
	const sections = useMemo(
			() => boardSections(tasks, (task) => waiting.has(`${task.projectId}/${task.id}`)),
			[tasks, waiting]
		),
		colors = useMemo(
			() => projectColors(workspace.projects.map((item) => item.id)),
			[workspace.projects]
		);
	const [view, setView] = useState<ProjectView>('board'),
		[ready, setReady] = useState(false),
		[busy, setBusy] = useState<string[]>([]),
		[limit, setLimit] = useState<number | null>(null),
		[now, setNow] = useState(Date.now());
	const drag = useRef<AgentTask | null>(null),
		ignoreClick = useRef(0),
		[dragging, setDragging] = useState<string | null>(null),
		[over, setOver] = useState<BoardColumn | null>(null);
	const active = useRef(true),
		writes = useRef(0),
		savedView = useRef<ProjectView>('board');
	// spec/projects-and-board#screen-layout: in a window up to 1050 px (the board's own breakpoint) Board / List keeps only its glyphs.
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
				setView(savedView.current);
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
		} catch {
			if (active.current)
				toastError(
					t(locale, failure),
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
		setDragging(null);
		setOver(null);
	}
	// The concurrency limit counts every agent, crew workers included (spec/tasks#launch-sheet), so the header does too.
	const working = scoped.filter(
		(task) => task.status === 'working' || task.status === 'needs-you'
	).length;
	return (
		<section
			className={s.screen}
			data-project-screen={projectId}
			aria-label={all ? t(locale, 'All projects') : project?.name}>
			<ProjectTitlebar
				title={
					<span className={s.titleName}>
						{all ? (
							<Glyph name="board" size={16} />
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
				tabs={
					<h2 className={s.sectionTitle} data-project-section="tasks">
						<Glyph name="base-task" size={15} />
						{t(locale, 'Tasks (section)')}
						<span className={s.sectionCount}>{String(tasks.length)}</span>
					</h2>
				}>
				{!all && knowledgeCount > 0 && (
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
				{onStarter && onStatus && (
					<SidebarFilterButton
						locale={locale}
						live={personTasks(scoped, quietRuns).filter((task) => !movedToPR(task, prByTask))}
						value={statusFilter}
						onChange={onStatus}
						starter={starter}
						onStarter={onStarter}
					/>
				)}
				{/* spec/projects-and-board#screen-layout: while the view is read, Board / List are off. */}
				{
					<Segments
						label={t(locale, 'Project view')}
						value={view}
						iconOnly={narrow}
						disabled={!ready}
						options={[
							{ value: 'board', label: t(locale, 'Board'), icon: <Glyph name="board" size={13} /> },
							{ value: 'list', label: t(locale, 'List'), icon: <Glyph name="list" size={13} /> },
						]}
						onChange={(value) => {
							void changeView(value as ProjectView);
						}}
					/>
				}
				{!all && (tasks.length > 0 || !!statusFilter || !!starter) && (
					<Button appearance="primary" onClick={() => newTask(false)}>
						<Glyph name="plus" size={13} />
						{t(locale, 'New task')}
						{newTaskKey && <kbd aria-hidden="true">{newTaskKey}</kbd>}
					</Button>
				)}
			</ProjectToolbar>
			{!all && (
				<KnowledgePanel
					projectId={projectId}
					projectName={project?.name ?? projectId}
					locale={locale}
					tasks={workspace.tasks.filter((task) => task.projectId === projectId)}
					expandRequest={knowledgeExpand}
					onCount={setKnowledgeCount}
				/>
			)}
			{/* spec/appearance#loading: while the view is read, the board's columns with skeleton cards, after 150 ms. */}
			{!ready ? (
				<SkeletonBoard
					className={s.skeleton}
					view={view}
					label={t(locale, 'Tasks (section)')}
					columns={boardColumns.map((column) => t(locale, labels[column]))}
				/>
			) : !tasks.length ? (
				<div className={s.empty}>
					<Glyph name="chat" size={44} />
					<h1>{t(locale, statusFilter || starter ? 'No matches' : 'No tasks yet')}</h1>
					{!all && !statusFilter && !starter && (
						<div>
							<Button appearance="primary" onClick={() => newTask(false)}>
								{t(locale, 'New task')}
							</Button>
							{newTaskKey && <kbd>{newTaskKey}</kbd>}
						</div>
					)}
				</div>
			) : (
				<BoardColumns view={view} key={view}>
					{boardColumns.map((column) => (
						<BoardColumnView
							key={column}
							column={column}
							label={t(locale, labels[column])}
							count={sections[column].length}
							hint={t(locale, hints[column])}
							data-drop={over === column}
							onDragOver={(event) => {
								const source = drag.current;
								if (source && boardMove(boardColumn(source.status), column) && !busy.length) {
									event.preventDefault();
									event.dataTransfer.dropEffect = 'move';
									setOver(column);
								} else {
									event.dataTransfer.dropEffect = 'none';
									setOver(null);
								}
							}}
							onDragLeave={(event) => {
								if (!event.currentTarget.contains(event.relatedTarget as Node | null))
									setOver(null);
							}}
							onDrop={(event) => {
								event.preventDefault();
								const source = drag.current;
								finishDrag();
								if (source && boardMove(boardColumn(source.status), column) && !busy.length)
									void action(
										source.id,
										() => window.brigadir.moveTask(source, column),
										'Could not move the task.'
									);
							}}
							extra={
								column === 'progress' &&
								limit !== null && (
									<BoardLimit title={t(locale, 'Max concurrent')}>
										{working} / {limit}
									</BoardLimit>
								)
							}
							action={
								column === 'completed'
									? sections.completed.length > 0 && (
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
										)
									: !all && (
											<IconButton
												size="s"
												label={t(locale, column === 'backlog' ? 'New task in backlog' : 'New task')}
												hint={t(locale, 'New task')}
												onClick={() => newTask(column === 'backlog')}>
												<Glyph name="plus" size={13} />
											</IconButton>
										)
							}>
							{sections[column].map((task) => {
								const live = task.crew ? liveCrewWorkers(task, scoped) : 0;
								const projectName =
									workspace.projects.find((item) => item.id === task.projectId)?.name ?? '';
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
											agentOptionKind(option) === kind &&
											option.kind === 'select' &&
											option.choices.length > 0
									);
								const open = () => {
									if (
										drag.current ||
										performance.now() < ignoreClick.current ||
										busy.includes(task.id)
									)
										return;
									if (task.status === 'backlog' && !task.hasStarted) editTask(task);
									else useWorkspace.getState().selectTask(task.projectId, task.id);
								};
								return (
									<BoardCard
										key={`${task.projectId}/${task.id}`}
										task={task}
										locale={locale}
										all={all}
										project={
											workspace.projects.find((item) => item.id === task.projectId) ?? {
												name: projectName,
											}
										}
										slot={colors.get(task.projectId) ?? 0}
										now={now}
										live={live}
										selectable={selectable}
										busy={busy.includes(task.id)}
										data-crew-attention={
											waiting.has(`${task.projectId}/${task.id}`) ? 'needs-you' : undefined
										}
										data-dragging={dragging === task.id}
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
											setDragging(task.id);
										}}
										onDragEnd={finishDrag}
										onClick={open}
										onContextMenu={(event) => {
											event.preventDefault();
											taskMenu(task);
										}}
										onKeyDown={(event) => {
											if (event.target !== event.currentTarget) return;
											if (event.key === 'Enter' || event.key === ' ') {
												event.preventDefault();
												open();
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
															void action(
																task.id,
																() => archiveTask(task),
																'Could not archive the task.'
															);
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
							})}
						</BoardColumnView>
					))}
				</BoardColumns>
			)}
		</section>
	);
}
