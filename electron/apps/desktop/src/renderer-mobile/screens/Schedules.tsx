/**
 * spec/remote-access-and-mobile#phone-schedules: the machine's scheduled tasks on the phone — the list by project, one schedule with its state, prompt
 * and runs, `Run now`, `Pause` and the answer to a missed run. Making, editing and deleting a schedule stay on the computer.
 */
import { useEffect, useMemo, useState } from 'react';
import {
	describeRule,
	formatSlot,
	providerName,
	scheduleState,
	t,
	type Locale,
	type MessageKey,
	type ScheduleRun,
} from '@brigadir/core';
import { Button } from '../../renderer/ui/Controls';
import { Glyph } from '../../renderer/ui/Glyph';
import { runsByDay, runView, stateGlyph, stateText } from '../../renderer/schedule-view';
import { BackButton, NavBar } from '../ui/Nav';
import { Group, SectionHead, SheetRow } from '../ui/Sheet';
import { Empty, GlyphTile, groupByProject, GroupHead, useProjects } from '../ui/Groups';
import { Loading } from '../ui/Loading';
import { back, navigate } from '../router';
import { useMobile, useOffline } from '../store';
import { loadSchedules } from '../data';
import s from './Schedules.module.css';
import screen from './Screen.module.css';
import cards from '../chat/Cards.module.css';
import lists from '../ui/Groups.module.css';

const noTasks: never[] = [];
/** The schedules, read again each minute while a Schedules screen shows, so «in 25 min» stays true. */
function useSchedules() {
	useEffect(() => {
		const timer = setInterval(() => void loadSchedules(), 60_000);
		return () => clearInterval(timer);
	}, []);
	return useMobile((state) => state.schedules);
}
export function SchedulesScreen({ locale }: { locale: Locale }) {
	const schedules = useSchedules(),
		tasks = useMobile((state) => state.workspace?.tasks ?? noTasks),
		{ projects, colors } = useProjects(),
		offline = useOffline();
	const groups = groupByProject(schedules ?? [], projects, (schedule) => schedule.projectId);
	return (
		<div className={screen.screen} data-screen="schedules">
			<NavBar
				left={<BackButton label={t(locale, 'Projects')} locale={locale} onClick={back} />}
				title={t(locale, 'Schedules')}
			/>
			<div className={screen.scroll}>
				<div className={offline ? `${lists.groups} ${screen.dim}` : lists.groups}>
					{groups.map(({ id, project, items }) => {
						const name = project?.name ?? t(locale, 'No project');
						return (
							<section key={id || '-'} aria-label={name} data-schedules-group={id || 'none'}>
								<GroupHead
									name={name}
									slot={project ? (colors.get(id) ?? 0) : null}
									glyph="schedule"
									count={items.length}
								/>
								<Group>
									{items.map((schedule) => {
										const state = scheduleState(schedule, tasks);
										return (
											<SheetRow
												key={schedule.id}
												icon={
													<GlyphTile name={stateGlyph[state].glyph} tone={stateGlyph[state].tone} />
												}
												title={schedule.name}
												sub={
													<>
														{describeRule(locale, schedule.rule, schedule.timeZone)}
														{' · '}
														<span
															style={
																state === 'ask' || state === 'failed'
																	? { color: stateGlyph[state].tone }
																	: undefined
															}>
															{stateText(locale, state, schedule)}
														</span>
													</>
												}
												chevron
												data={{ 'schedule-row': schedule.id }}
												onClick={() =>
													navigate({
														screen: 'schedule',
														projectId: schedule.projectId,
														scheduleId: schedule.id,
													})
												}
											/>
										);
									})}
								</Group>
							</section>
						);
					})}
					{schedules && !groups.length && (
						<Empty glyph="schedule" title={t(locale, 'No schedules')} />
					)}
					{!schedules && !offline && <Loading locale={locale} />}
				</div>
			</div>
		</div>
	);
}

/** Longer than six lines on a phone, or already of more lines (as a proposal's prompt). */
const long = (prompt: string) => prompt.length > 260 || prompt.split('\n').length > 6;
export function ScheduleScreen({
	projectId,
	scheduleId,
	locale,
}: {
	projectId: string;
	scheduleId: string;
	locale: Locale;
}) {
	const schedules = useSchedules(),
		tasks = useMobile((state) => state.workspace?.tasks ?? noTasks),
		{ projects } = useProjects(),
		offline = useOffline();
	const schedule =
		schedules?.find((item) => item.projectId === projectId && item.id === scheduleId) ?? null;
	const [runs, setRuns] = useState<ScheduleRun[] | null>(null),
		[whole, setWhole] = useState(false),
		[busy, setBusy] = useState(false),
		[error, setError] = useState<MessageKey | null>(null);
	useEffect(() => {
		if (offline) return;
		let active = true;
		void window.brigadir.readScheduleRuns(projectId, scheduleId).then(
			(items) => active && setRuns(items),
			// The runs read before stay; the next change reads them again.
			() => {}
		);
		return () => {
			active = false;
		};
	}, [projectId, scheduleId, offline, schedule?.lastRun?.at, schedule?.checkedUntil]);
	const days = useMemo(
		() => (schedule ? runsByDay(locale, runs ?? [], schedule.timeZone) : []),
		[runs, locale, schedule?.timeZone]
	);
	const nav = <BackButton label={t(locale, 'Schedules')} locale={locale} onClick={back} />;
	if (!schedule)
		return (
			<div className={screen.screen} data-screen="schedule">
				<NavBar left={nav} title={t(locale, 'Schedules')} />
				{schedules ? (
					<Empty glyph="schedule" title={t(locale, 'The schedule was deleted')} />
				) : (
					!offline && <Loading locale={locale} />
				)}
			</div>
		);
	const act = async (work: () => Promise<unknown>, failure: MessageKey) => {
		setBusy(true);
		setError(null);
		try {
			await work();
			await loadSchedules();
		} catch {
			setError(failure);
		} finally {
			setBusy(false);
		}
	};
	const state = scheduleState(schedule, tasks),
		look = stateGlyph[state],
		prompt = schedule.task.prompt,
		blocked = busy || offline;
	const facts: [MessageKey, string][] = [
		['Project', projects.find((item) => item.id === projectId)?.name ?? t(locale, 'No project')],
		['Agent', providerName(schedule.task.provider)],
		[
			'Isolation',
			schedule.task.launch?.isolation === 'worktree' ? 'Worktree' : t(locale, 'No isolation'),
		],
	];
	return (
		<div className={screen.screen} data-screen="schedule" data-schedule={schedule.id}>
			<NavBar
				left={nav}
				title={schedule.name}
				sub={describeRule(locale, schedule.rule, schedule.timeZone)}
			/>
			<div className={screen.scroll}>
				<div className={s.body}>
					{schedule.pendingMissed && (
						<section className={s.ask} role="alert" data-schedule-missed>
							<b>
								<Glyph name="check-skipped" size={18} />
								{t(locale, 'Missed · needs your answer')}
							</b>
							<div className={s.actions} data-size="l">
								<Button
									disabled={blocked}
									onClick={() =>
										void act(
											() => window.brigadir.resolveScheduleMissed(projectId, scheduleId, 'skip'),
											'Could not save the schedule.'
										)
									}>
									{t(locale, 'Skip')}
								</Button>
								<Button
									appearance="primary"
									disabled={blocked}
									onClick={() =>
										void act(
											() => window.brigadir.resolveScheduleMissed(projectId, scheduleId, 'run'),
											'Could not start the run.'
										)
									}>
									{t(locale, 'Run once')}
								</Button>
							</div>
						</section>
					)}
					<div className={s.actions} data-size="l">
						<Button
							disabled={blocked}
							data-schedule-run
							onClick={() =>
								void act(
									() => window.brigadir.runScheduleNow(projectId, scheduleId),
									'Could not start the run.'
								)
							}>
							{t(locale, 'Run now')}
						</Button>
						<Button
							disabled={blocked}
							data-schedule-pause
							onClick={() =>
								void act(
									() => window.brigadir.setSchedulePaused(projectId, scheduleId, !schedule.paused),
									'Could not save the schedule.'
								)
							}>
							{t(locale, schedule.paused ? 'Resume (schedule)' : 'Pause')}
						</Button>
					</div>
					{error && (
						<p className={s.error} role="alert">
							{t(locale, error)}
						</p>
					)}
					<Group className={s.flush}>
						{!schedule.pendingMissed && (
							<SheetRow
								icon={<GlyphTile name={look.glyph} tone={look.tone} />}
								title={
									<span
										style={state === 'scheduled' ? undefined : { color: look.tone }}
										data-schedule-state={state}>
										{stateText(locale, state, schedule)}
									</span>
								}
							/>
						)}
						{facts.map(([label, value]) => (
							<SheetRow
								key={label}
								title={t(locale, label)}
								tail={<span className={`ell ${s.fact}`}>{value}</span>}
							/>
						))}
					</Group>
					<div className={s.promptCard}>
						<p className={cards.prompt} data-folded={(!whole && long(prompt)) || undefined}>
							{prompt}
						</p>
						{long(prompt) && (
							<button
								type="button"
								className={cards.whole}
								aria-expanded={whole}
								onClick={() => setWhole((value) => !value)}>
								{t(locale, whole ? 'Collapse prompt' : 'Whole prompt')}
							</button>
						)}
					</div>
				</div>
				{runs && !runs.length ? (
					<div className={s.none}>
						<b>{t(locale, 'No runs yet')}</b>
						{schedule.nextRun && !schedule.paused && (
							<span>
								{t(locale, 'First run: {when}').replace(
									'{when}',
									formatSlot(locale, schedule.nextRun, schedule.timeZone)
								)}
							</span>
						)}
					</div>
				) : runs ? (
					<section className={s.runs} aria-label={t(locale, 'Runs')} data-schedule-runs>
						<h2 className={s.heading}>
							{t(locale, 'Runs · {n}').replace(
								'{n}',
								new Intl.NumberFormat(locale).format(runs.length)
							)}
						</h2>
						{days.map(({ day, rows }) => (
							<div key={day}>
								<SectionHead>{day}</SectionHead>
								<Group>
									{rows.map((run, index) => {
										const view = runView(locale, run, schedule, tasks);
										const { task } = view;
										return (
											<SheetRow
												key={`${run.due}-${index}`}
												icon={<GlyphTile name={view.glyph.name} tone={view.glyph.tone} />}
												title={view.label}
												{...(view.reason ? { sub: view.reason } : {})}
												tail={<time className={s.time}>{view.time}</time>}
												chevron={!!task}
												data={{ 'schedule-run-row': run.status }}
												{...(task
													? {
															onClick: () =>
																navigate({ screen: 'task', projectId, taskId: task.id }),
														}
													: {})}
											/>
										);
									})}
								</Group>
							</div>
						))}
					</section>
				) : (
					!offline && <Loading locale={locale} />
				)}
			</div>
		</div>
	);
}
