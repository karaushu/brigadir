import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { create } from 'zustand';
import {
	describeRule,
	formatSlot,
	projectColors,
	scheduleState,
	t,
	upcomingRuns,
	type AgentTask,
	type Locale,
	type Project,
	type ScheduleRun,
	type ScheduleDraft,
	type ScheduleSummary,
} from '@brigadir/core';
import { Button, IconButton, Segments, Switch } from './ui/Controls';
import { TextArea, TextInput } from './ui/Input';
import { Glyph } from './ui/Glyph';
import { ProjectIcon } from './ui/ProjectIcon';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { MenuItem, MenuPopover } from './ui/Popover';
import { missedHints, ScheduleEditor, type ScheduleTiming } from './ui/ScheduleEditor';
import { toastError } from './ui/Toast';
import { scheduleDraft, scheduleSaved } from './schedule-save';
import s from './SchedulesScreen.module.css';
import { SkeletonText } from './ui/Loading';
import { EmptyState } from './ui/EmptyState';
import { ScreenHead } from './ui/ScreenHead';
import { ModalDialog } from './ui/ModalDialog';
import { ListRow } from './ui/ListCard';
import {
	SummaryBlock,
	SummaryColumns,
	SummaryFact,
	SummaryNow,
	SummaryPage,
} from './ui/SummaryPage';
import { TitlebarTools } from './ProjectBoard';
import { nextText, runView, stateGlyph, stateText } from './schedule-view';

/** spec/notifications-slack-notes-and-schedules#schedules: every schedule, one shared read kept fresh by `schedules:changed` and a minute's tick; null until the first read. */
const useScheduleList = create<{ list: ScheduleSummary[] | null }>(() => ({ list: null }));
let watchers = 0,
	unwatch: (() => void) | null = null;
function watchSchedules() {
	if (watchers++ > 0) return;
	const read = () =>
		void window.brigadir
			.listSchedules()
			.then((list) => useScheduleList.setState({ list }))
			.catch(() => useScheduleList.setState((state) => ({ list: state.list ?? [] })));
	read();
	const stop = window.brigadir.onSchedulesChanged(read),
		timer = setInterval(read, 60_000);
	unwatch = () => {
		stop();
		clearInterval(timer);
	};
}
export function useSchedules() {
	useEffect(() => {
		watchSchedules();
		return () => {
			if (--watchers === 0) {
				unwatch?.();
				unwatch = null;
			}
		};
	}, []);
	return useScheduleList((state) => state.list);
}
/**
 * spec/notifications-slack-notes-and-schedules#schedule-ui: the main area of the Schedules section. A schedule — its head with Run
 * now · Pause · Edit, what runs or waits now, what the agent does and the runs, with short facts beside them; Edit opens the
 * dialog. `All schedules` — the table of every schedule with its switch.
 */
export function SchedulesScreen({
	locale,
	projects,
	tasks,
	selected,
	onSelect,
	onOpenTask,
	onNew,
	onLaunch,
	onSearch,
}: {
	locale: Locale;
	projects: Project[];
	tasks: AgentTask[];
	selected: { projectId: string; id: string } | 'all';
	onSelect(schedule: { projectId: string; id: string } | 'all'): void;
	onOpenTask(projectId: string, id: string): void;
	onNew(): void;
	/** spec/notifications-slack-notes-and-schedules#schedule-launch */ onLaunch(
		schedule: ScheduleSummary,
		draft: ScheduleDraft
	): void;
	onSearch(): void;
}) {
	const schedules = useSchedules();
	const schedule =
		selected === 'all'
			? null
			: (schedules?.find(
					(item) => item.projectId === selected.projectId && item.id === selected.id
				) ?? null);
	const tools = <TitlebarTools locale={locale} onSearch={onSearch} plain />;
	if (!schedules)
		return (
			<>
				<ScreenHead title={t(locale, 'Schedules')} tools={tools} />
				<SkeletonText lines={8} />
			</>
		);
	return schedule ? (
		<ScheduleView
			key={`${schedule.projectId}/${schedule.id}`}
			locale={locale}
			schedule={schedule}
			projects={projects}
			tasks={tasks}
			tools={tools}
			onOpenTask={onOpenTask}
			onGone={() => onSelect('all')}
			onLaunch={onLaunch}
		/>
	) : (
		<ScheduleTable
			locale={locale}
			schedules={schedules}
			projects={projects}
			tasks={tasks}
			tools={tools}
			onSelect={onSelect}
			onNew={onNew}
		/>
	);
}

function ScheduleTable({
	locale,
	schedules,
	projects,
	tasks,
	tools,
	onSelect,
	onNew,
}: {
	locale: Locale;
	schedules: ScheduleSummary[];
	projects: Project[];
	tasks: AgentTask[];
	tools: ReactNode;
	onSelect(schedule: { projectId: string; id: string }): void;
	onNew(): void;
}) {
	const [filter, setFilter] = useState<'all' | 'active' | 'paused'>('all');
	const shown = schedules.filter(
		(item) => filter === 'all' || (filter === 'paused') === item.paused
	);
	const active = schedules.filter((item) => !item.paused).length;
	const colors = useMemo(() => projectColors(projects.map((item) => item.id)), [projects]);
	return (
		<section className={s.screen} aria-label={t(locale, 'All schedules')}>
			<ScreenHead title={t(locale, 'All schedules')} tools={tools}>
				{schedules.length > 0 && (
					<Segments
						label={t(locale, 'Filter schedules')}
						options={[
							{ value: 'all', label: t(locale, 'All'), tail: String(schedules.length) },
							{ value: 'active', label: t(locale, 'Active'), tail: String(active) },
							{
								value: 'paused',
								label: t(locale, 'Paused'),
								tail: String(schedules.length - active),
							},
						]}
						value={filter}
						onChange={(value) => setFilter(value as typeof filter)}
					/>
				)}
			</ScreenHead>
			{/* spec/notifications-slack-notes-and-schedules#schedules: no schedule yet — the glyph, the name and New schedule, as the list's own. */}
			{!schedules.length ? (
				<EmptyState glyph="schedule" title={t(locale, 'No schedules')}>
					<Button appearance="primary" onClick={onNew}>
						<Glyph name="plus" size={13} />
						{t(locale, 'New schedule')}
					</Button>
				</EmptyState>
			) : (
				<div className={s.table} role="table" aria-label={t(locale, 'All schedules')}>
					<div className={s.th} role="row">
						<span role="columnheader">{t(locale, 'Name')}</span>
						<span role="columnheader">{t(locale, 'Repeat (field)')}</span>
						<span role="columnheader">{t(locale, 'Next run')}</span>
						<span role="columnheader">{t(locale, 'Last run')}</span>
						<span role="columnheader">{t(locale, 'On')}</span>
					</div>
					{projects
						.map((project) => ({
							project,
							rows: shown.filter((item) => item.projectId === project.id),
						}))
						.filter((group) => group.rows.length)
						.map(({ project, rows }) => (
							<div key={project.id} role="rowgroup">
								<div className={s.group}>
									<ProjectIcon project={project} slot={colors.get(project.id) ?? 0} size={16} />
									{project.name}
								</div>
								{rows.map((item) => {
									const state = scheduleState(item, tasks),
										last = item.lastRun;
									return (
										<div
											key={item.id}
											className={s.tr}
											role="row"
											data-paused={item.paused || undefined}>
											<button
												className={s.rowButton}
												onClick={() => onSelect({ projectId: item.projectId, id: item.id })}>
												<Glyph name={item.rule.kind === 'once' ? 'clock' : 'schedule'} size={13} />
												<span>{item.name}</span>
											</button>
											<span role="cell">{describeRule(locale, item.rule, item.timeZone)}</span>
											<small role="cell">
												{item.paused ? t(locale, 'Paused') : nextText(locale, item)}
											</small>
											<span
												role="cell"
												className={s.last}
												style={{ color: stateGlyph[state].tone }}>
												{last && (
													<>
														<Glyph
															name={
																stateGlyph[
																	state === 'scheduled' || state === 'paused' ? 'done' : state
																].glyph
															}
															size={13}
														/>
														{formatSlot(locale, last.due, item.timeZone)}
													</>
												)}
											</span>
											<span role="cell" className={s.raised}>
												<Switch
													size="s"
													label={t(locale, item.paused ? 'Resume (schedule)' : 'Pause')}
													checked={!item.paused}
													onChange={(on) =>
														void window.brigadir
															.setSchedulePaused(item.projectId, item.id, !on)
															.catch(() => toastError(t(locale, 'Could not save the schedule.')))
													}
												/>
											</span>
										</div>
									);
								})}
							</div>
						))}
				</div>
			)}
		</section>
	);
}

/** The schedule whose editor is open: the screen's `Edit` and the row's `Edit schedule`. */
export const useScheduleEdit = create<{ id: string | null }>(() => ({ id: null }));
const monthMs = 30 * 24 * 3_600_000;

function ScheduleView({
	locale,
	schedule,
	projects,
	tasks,
	tools,
	onOpenTask,
	onGone,
	onLaunch,
}: {
	locale: Locale;
	schedule: ScheduleSummary;
	projects: Project[];
	tasks: AgentTask[];
	tools: ReactNode;
	onOpenTask(projectId: string, id: string): void;
	onGone(): void;
	onLaunch(schedule: ScheduleSummary, draft: ScheduleDraft): void;
}) {
	const [runs, setRuns] = useState<ScheduleRun[] | null>(null),
		[menu, setMenu] = useState(false),
		[deleting, setDeleting] = useState(false);
	const editing = useScheduleEdit((state) => state.id === schedule.id),
		closeEdit = () => useScheduleEdit.setState({ id: null });
	const more = useRef<HTMLButtonElement>(null);
	const { projectId, id } = schedule;
	useEffect(() => {
		let active = true;
		void window.brigadir
			.readScheduleRuns(projectId, id)
			.then((items) => active && setRuns(items))
			.catch(() => active && setRuns([]));
		return () => {
			active = false;
		};
	}, [projectId, id, schedule.lastRun?.at, schedule.lastRun?.found, schedule.checkedUntil]);
	// Another schedule opens without the editor of this one.
	useEffect(() => closeEdit, []);
	const state = scheduleState(schedule, tasks),
		project = projects.find((item) => item.id === projectId),
		colors = useMemo(() => projectColors(projects.map((item) => item.id)), [projects]);
	const act = (work: Promise<unknown>) =>
		void work.catch(() => toastError(t(locale, 'Could not start the run.')));
	const agent = schedule.task.provider === 'codex' ? 'Codex' : 'Claude',
		worktree = schedule.task.launch?.isolation === 'worktree',
		repos = (schedule.task.launch?.scopes ?? [])
			.filter((scope) => scope.selected)
			.map((scope) => (scope.name === '.' ? (project?.name ?? '') : scope.name));
	const running =
		state === 'running' && schedule.lastRun?.taskId
			? tasks.find((item) => item.projectId === projectId && item.id === schedule.lastRun!.taskId)
			: undefined;
	// How the finished runs of the last 30 days went; one still going has no result yet.
	const finished = (runs ?? []).filter(
			(run) =>
				Date.parse(run.due) > Date.now() - monthMs &&
				!(running && run.taskId === running.id) &&
				run.status !== 'missed' &&
				run.status !== 'skipped'
		),
		clean = finished.filter((run) => !runView(locale, run, schedule, tasks).failed);
	return (
		<section className={s.screen} aria-label={schedule.name}>
			<ScreenHead
				title={schedule.name}
				tools={tools}
				facts={
					<>
						{project && (
							<ProjectIcon project={project} slot={colors.get(project.id) ?? 0} size={16} />
						)}
						<span>
							{[project?.name, describeRule(locale, schedule.rule, schedule.timeZone), agent]
								.filter(Boolean)
								.join(' · ')}
						</span>
					</>
				}>
				<Button
					aria-label={t(locale, 'Run now')}
					title={t(locale, 'Run now')}
					onClick={() => act(window.brigadir.runScheduleNow(projectId, id))}>
					<Glyph name="resume" size={13} />
					<span data-head-label>{t(locale, 'Run now')}</span>
				</Button>
				<Button
					aria-label={t(locale, schedule.paused ? 'Resume (schedule)' : 'Pause')}
					title={t(locale, schedule.paused ? 'Resume (schedule)' : 'Pause')}
					onClick={() => act(window.brigadir.setSchedulePaused(projectId, id, !schedule.paused))}>
					<Glyph name={schedule.paused ? 'schedule' : 'pause'} size={13} />
					<span data-head-label>{t(locale, schedule.paused ? 'Resume (schedule)' : 'Pause')}</span>
				</Button>
				<Button
					aria-label={t(locale, 'Edit')}
					title={t(locale, 'Edit')}
					onClick={() => useScheduleEdit.setState({ id })}>
					<Glyph name="edit" size={13} />
					<span data-head-label>{t(locale, 'Edit')}</span>
				</Button>
				<IconButton
					ref={more}
					variant="soft"
					label={t(locale, 'More')}
					aria-expanded={menu}
					onClick={() => setMenu(true)}>
					<Glyph name="more" size={15} />
				</IconButton>
			</ScreenHead>
			<MenuPopover
				open={menu}
				onClose={() => setMenu(false)}
				anchor={more}
				label={schedule.name}
				locale={locale}
				align="end">
				{schedule.lastRun?.taskId && (
					<MenuItem
						icon={<Glyph name="chat" size={14} />}
						onSelect={() => onOpenTask(projectId, schedule.lastRun!.taskId!)}>
						{t(locale, 'Open last run')}
					</MenuItem>
				)}
				<MenuItem icon={<Glyph name="trash" size={14} />} danger onSelect={() => setDeleting(true)}>
					{t(locale, 'Delete schedule')}
				</MenuItem>
			</MenuPopover>
			<SummaryPage className={s.page}>
				<SummaryColumns
					side={
						<>
							<section>
								<h2>{t(locale, 'When (schedule)')}</h2>
								<SummaryFact
									mark={<Glyph name={schedule.paused ? 'pause' : 'clock'} size={14} />}
									title={
										schedule.paused || !schedule.nextRun
											? stateText(locale, schedule.paused ? 'paused' : 'done', schedule)
											: formatSlot(locale, schedule.nextRun, schedule.timeZone)
									}
									note={
										!schedule.paused && schedule.nextRun ? t(locale, 'next run (fact)') : undefined
									}
								/>
								<SummaryFact
									wrap
									mark={<Glyph name="check-skipped" size={14} />}
									title={t(locale, 'If missed')}
									note={t(locale, missedHints[schedule.missed])}
								/>
							</section>
							<section>
								<h2>{t(locale, 'Where and how')}</h2>
								<SummaryFact
									mark={
										<Glyph
											name={schedule.task.provider === 'codex' ? 'openai' : 'claude'}
											size={14}
										/>
									}
									title={agent}
									note={t(locale, 'Agent')}
								/>
								{repos.length > 0 && (
									<SummaryFact
										wrap
										mark={<Glyph name="folder" size={14} />}
										title={repos.join(', ')}
										note={t(locale, 'Repos and folders')}
									/>
								)}
								<SummaryFact
									mark={<Glyph name="sidebar-branch" size={14} />}
									title={worktree ? 'Worktree' : t(locale, 'No isolation')}
									note={t(locale, 'Isolation')}
								/>
								<SummaryFact
									mark={<Glyph name="tasks" size={14} />}
									title={t(locale, 'In Tasks')}
									note={t(locale, schedule.inTasks === 'always' ? 'Always' : 'When they need you')}
								/>
								<div className={s.launch} data-size="s">
									<Button onClick={() => onLaunch(schedule, scheduleDraft(schedule))}>
										{t(locale, 'Change')}
									</Button>
								</div>
							</section>
							{finished.length > 0 && (
								<section>
									<h2>{t(locale, 'Last 30 days')}</h2>
									<SummaryFact
										mark={
											<Glyph
												name={clean.length === finished.length ? 'check-pass' : 'agent-failed'}
												size={14}
											/>
										}
										title={t(locale, '{ok} of {total} without errors')
											.replace('{ok}', String(clean.length))
											.replace('{total}', String(finished.length))}
									/>
								</section>
							)}
						</>
					}>
					{schedule.pendingMissed ? (
						<SummaryNow
							glyph="schedule"
							waiting
							title={t(locale, 'Missed · needs your answer')}
							note={formatSlot(locale, schedule.pendingMissed.latest, schedule.timeZone)}>
							<Button
								onClick={() => act(window.brigadir.resolveScheduleMissed(projectId, id, 'skip'))}>
								{t(locale, 'Skip')}
							</Button>
							<Button
								appearance="primary"
								onClick={() => act(window.brigadir.resolveScheduleMissed(projectId, id, 'run'))}>
								{t(locale, 'Run now')}
							</Button>
						</SummaryNow>
					) : (
						running && (
							<SummaryNow
								glyph="schedule"
								title={t(locale, 'Running now (schedule)')}
								note={running.title}>
								<Button appearance="primary" onClick={() => onOpenTask(projectId, running.id)}>
									{t(locale, 'Open task')}
								</Button>
							</SummaryNow>
						)
					)}
					<section>
						<h2>{t(locale, 'What the agent does')}</h2>
						<div className={s.prompt}>{schedule.task.prompt}</div>
					</section>
					{runs && !runs.length ? (
						<section>
							<h2>{t(locale, 'Runs')}</h2>
							<div className={s.empty}>
								<Glyph name="schedule" size={22} />
								<b>{t(locale, 'No runs yet')}</b>
								{schedule.nextRun && (
									<p>
										{t(locale, 'First run: {when}').replace(
											'{when}',
											formatSlot(locale, schedule.nextRun, schedule.timeZone)
										)}
									</p>
								)}
							</div>
						</section>
					) : (
						runs && (
							<SummaryBlock title={t(locale, 'Runs')} note={runs.length}>
								{runs.map((run, index) => (
									<RunRow
										key={`${run.due}-${index}`}
										locale={locale}
										run={run}
										schedule={schedule}
										tasks={tasks}
										onOpenTask={onOpenTask}
									/>
								))}
							</SummaryBlock>
						)
					)}
				</SummaryColumns>
			</SummaryPage>
			{editing && (
				<ScheduleDialog
					locale={locale}
					schedule={schedule}
					close={closeEdit}
					onDelete={() => {
						closeEdit();
						setDeleting(true);
					}}
					onLaunch={(draft) => {
						closeEdit();
						onLaunch(schedule, draft);
					}}
				/>
			)}
			{deleting && (
				<ConfirmDialog
					title={t(locale, 'Delete the schedule?')}
					locale={locale}
					action={t(locale, 'Delete')}
					danger
					error={t(locale, 'Could not save the schedule.')}
					cancel={() => setDeleting(false)}
					confirm={async () => {
						await window.brigadir.deleteSchedule(projectId, id);
						setDeleting(false);
						onGone();
					}}>
					<p>
						<b>{schedule.name}</b>
					</p>
					<p>{t(locale, 'Its tasks stay; the run history is deleted.')}</p>
				</ConfirmDialog>
			)}
		</section>
	);
}

/**
 * spec/notifications-slack-notes-and-schedules#schedule-edit: the schedule's name, what the agent does and when, in one dialog; nothing changes
 * until `Save` (⌘↩), and the toast's Undo puts back the schedule as it was.
 */
function ScheduleDialog({
	locale,
	schedule,
	close,
	onDelete,
	onLaunch,
}: {
	locale: Locale;
	schedule: ScheduleSummary;
	close(): void;
	onDelete(): void;
	/** `Agent, repos and isolation`: the page takes what the dialog holds. */ onLaunch(
		draft: ScheduleDraft
	): void;
}) {
	const { projectId, id } = schedule;
	const [name, setName] = useState(schedule.name),
		[prompt, setPrompt] = useState(schedule.task.prompt),
		[timing, setTiming] = useState<ScheduleTiming>({
			rule: schedule.rule,
			timeZone: schedule.timeZone,
			missed: schedule.missed,
			inTasks: schedule.inTasks,
		}),
		[valid, setValid] = useState(true),
		[saving, setSaving] = useState(false);
	const field = useRef<HTMLInputElement>(null),
		label = useId();
	const ready = valid && !saving && !!name.trim() && !!prompt.trim();
	const draft = {
		...timing,
		name: name.trim(),
		task: { ...schedule.task, prompt: prompt.trim() },
	};
	const save = async () => {
		if (!ready) return;
		setSaving(true);
		try {
			await window.brigadir.editSchedule(projectId, id, draft);
			close();
			scheduleSaved(locale, schedule);
		} catch {
			setSaving(false);
			toastError(t(locale, 'Could not save the schedule.'));
		}
	};
	const next = valid ? upcomingRuns(timing.rule, timing.timeZone, Date.now(), 1)[0] : undefined;
	return (
		<ModalDialog
			title={t(locale, 'Edit the schedule')}
			locale={locale}
			close={close}
			width={860}
			top="center"
			initialFocus={field}
			data-schedule-dialog
			onKeyDown={(event) => {
				if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
					event.preventDefault();
					void save();
				}
			}}
			footer={
				<>
					<span className={s.next}>
						{next !== undefined && (
							<>
								<Glyph name="clock" size={14} />
								{t(locale, 'Next run: {when}').replace(
									'{when}',
									formatSlot(locale, next, timing.timeZone)
								)}
							</>
						)}
					</span>
					<Button size="l" appearance="danger" onClick={onDelete}>
						{t(locale, 'Delete')}
					</Button>
					<Button size="l" appearance="primary" disabled={!ready} onClick={() => void save()}>
						{t(locale, 'Save')}
					</Button>
				</>
			}>
			<div className={s.form}>
				<div className={s.what}>
					<label htmlFor={`${label}-name`}>{t(locale, 'Name')}</label>
					<TextInput
						ref={field}
						id={`${label}-name`}
						size="l"
						value={name}
						maxLength={120}
						onChange={(event) => setName(event.currentTarget.value)}
					/>
					<label htmlFor={`${label}-prompt`}>{t(locale, 'What the agent does')}</label>
					<TextArea
						id={`${label}-prompt`}
						className={s.promptField}
						value={prompt}
						onChange={(event) => setPrompt(event.currentTarget.value)}
					/>
					<div data-size="s">
						<Button disabled={!valid || saving} onClick={() => onLaunch(draft)}>
							<Glyph name="settings" size={13} />
							{t(locale, 'Agent, repos and isolation')}
						</Button>
					</div>
				</div>
				<div className={s.when}>
					<span>{t(locale, 'When (schedule)')}</span>
					<ScheduleEditor
						locale={locale}
						value={timing}
						allowOnce={schedule.rule.kind === 'once'}
						cards
						onChange={(value, ok) => {
							setTiming(value);
							setValid(ok);
						}}
					/>
				</div>
			</div>
		</ModalDialog>
	);
}

function RunRow({
	locale,
	run,
	schedule,
	tasks,
	onOpenTask,
}: {
	locale: Locale;
	run: ScheduleRun;
	schedule: ScheduleSummary;
	tasks: AgentTask[];
	onOpenTask(projectId: string, id: string): void;
}) {
	const { task, glyph, label, reason, found, failed } = runView(locale, run, schedule, tasks);
	const quiet = task?.scheduleRun?.quiet;
	// The task's own name says something only when it is not the schedule's with its time.
	const detail = [label, task?.title.startsWith(schedule.name) ? '' : reason].filter(Boolean);
	return (
		<ListRow
			tall
			lead={
				<span className={s.result} style={{ color: glyph.tone }}>
					<Glyph name={glyph.name} size={16} />
				</span>
			}
			title={found || formatSlot(locale, run.due, schedule.timeZone)}
			detail={[found && formatSlot(locale, run.due, schedule.timeZone), ...detail]
				.filter(Boolean)
				.join(' · ')}
			line={{ 'data-run': run.status, 'data-run-task': task?.id }}
			open={
				task && {
					label: `${t(locale, 'Open task')} · ${task.title}`,
					run: () => onOpenTask(schedule.projectId, task.id),
				}
			}
			control={
				<>
					{/* spec/notifications-slack-notes-and-schedules#schedule-ui: a failed run offers Retry — a new run now. */}
					{failed && (
						<Button
							onClick={() =>
								void window.brigadir
									.runScheduleNow(schedule.projectId, schedule.id)
									.catch(() => toastError(t(locale, 'Could not start the run.')))
							}>
							{t(locale, 'Retry')}
						</Button>
					)}
					{task?.scheduleRun && (
						<span
							className={quiet ? s.quiet : s.tag}
							title={t(
								locale,
								quiet ? 'Not shown in Tasks: finished without changes' : 'Shown in Tasks'
							)}>
							{!quiet && <Glyph name="tasks" size={11} />}
							{t(locale, quiet ? 'Only here' : 'In Tasks')}
						</span>
					)}
					{task && (
						<span className={s.chevron} aria-hidden="true">
							<Glyph name="intro-chevron" size={12} />
						</span>
					)}
				</>
			}
		/>
	);
}
