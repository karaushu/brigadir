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
	type ScheduleState,
} from '@brigadir/core';
import { Button } from '../../renderer/ui/Controls';
import { StatusTile } from '../../renderer/ui/StatusTile';
import { Glyph } from '../../renderer/ui/Glyph';
import {
	nextText,
	runsByDay,
	runView,
	scheduleGroups,
	stateText,
} from '../../renderer/schedule-view';
import { BackButton, NavBar, NavState, TitleBar } from '../ui/Nav';
import { Group, SectionHead, SheetRow } from '../ui/Sheet';
import { Empty, useProjects } from '../ui/Groups';
import { Loading } from '../ui/Loading';
import { back, navigate } from '../router';
import { useMobile, useOffline } from '../store';
import { loadSchedules } from '../data';
import s from './Schedules.module.css';
import screen from './Screen.module.css';
import cards from '../chat/Cards.module.css';
import lists from '../ui/Groups.module.css';

const noTasks: never[] = [];
const stateTone: Record<ScheduleState, 'accent' | 'amber' | 'red' | 'neutral'> = {
	ask: 'amber',
	failed: 'red',
	running: 'accent',
	scheduled: 'neutral',
	paused: 'neutral',
	done: 'neutral',
};
/** One word of the state before the rule: the group's head says the rest. */
const stateWord: Record<Exclude<ScheduleState, 'scheduled'>, MessageKey> = {
	ask: 'Missed',
	failed: 'Last run failed',
	running: 'Running',
	paused: 'Paused',
	done: 'Completed',
};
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
		{ projects } = useProjects(),
		offline = useOffline();
	const known = new Map(projects.map((project) => [project.id, project.name]));
	const rows = (schedules ?? []).map((schedule) => ({
		schedule,
		state: scheduleState(schedule, tasks),
	}));
	const groups = scheduleGroups
		.map((group) => ({ ...group, rows: rows.filter(({ state }) => group.states.includes(state)) }))
		.filter((group) => group.rows.length);
	return (
		<div className={screen.screen} data-screen="schedules">
			<TitleBar title={t(locale, 'Schedules')} />
			<div className={screen.scroll}>
				<div className={offline ? `${lists.groups} ${screen.dim}` : lists.groups}>
					{groups.map(({ id, name, rows }) => (
						<section key={id} aria-label={t(locale, name)} data-schedules-group={id}>
							<SectionHead count={rows.length}>{t(locale, name)}</SectionHead>
							<Group flat>
								{rows.map(({ schedule, state }) => (
									<SheetRow
										key={schedule.id}
										icon={<StatusTile glyph="schedule" tone={stateTone[state]} />}
										title={schedule.name}
										sub={
											<>
												{state !== 'scheduled' && (
													<>
														<b className={s.state} data-tone={stateTone[state]}>
															{t(locale, stateWord[state])}
														</b>
														{' · '}
													</>
												)}
												{describeRule(locale, schedule.rule, schedule.timeZone)}
												{' · '}
												{known.get(schedule.projectId) ?? t(locale, 'No project')}
											</>
										}
										{...(state === 'scheduled' ? { tail: nextText(locale, schedule) } : {})}
										data={{ 'schedule-row': schedule.id }}
										onClick={() =>
											navigate({
												screen: 'schedule',
												projectId: schedule.projectId,
												scheduleId: schedule.id,
											})
										}
									/>
								))}
							</Group>
						</section>
					))}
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
	}, [
		projectId,
		scheduleId,
		offline,
		schedule?.lastRun?.at,
		schedule?.lastRun?.found,
		schedule?.checkedUntil,
	]);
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
		prompt = schedule.task.prompt,
		blocked = busy || offline;
	const name = projects.find((item) => item.id === projectId)?.name ?? t(locale, 'No project');
	const missed = (choice: 'run' | 'skip') =>
		void act(
			() => window.brigadir.resolveScheduleMissed(projectId, scheduleId, choice),
			choice === 'run' ? 'Could not start the run.' : 'Could not save the schedule.'
		);
	return (
		<div className={screen.screen} data-screen="schedule" data-schedule={schedule.id}>
			<NavBar
				left={nav}
				title={schedule.name}
				sub={
					<>
						{state !== 'scheduled' && (
							<>
								<span data-schedule-state={state}>
									<NavState tone={stateTone[state]}>{t(locale, stateWord[state])}</NavState>
								</span>
								{' · '}
							</>
						)}
						{describeRule(locale, schedule.rule, schedule.timeZone)}
						{' · '}
						{name}
					</>
				}
			/>
			<div className={screen.scroll}>
				<div className={s.body}>
					{schedule.pendingMissed && (
						<section className={s.ask} role="alert" data-schedule-missed>
							<div className={s.askHead}>
								<StatusTile glyph="schedule" tone="amber" />
								<span>
									<b>{t(locale, 'Missed · needs your answer')}</b>
									<small>{t(locale, 'The computer slept or the app was closed')}</small>
								</span>
							</div>
							<div className={s.actions} data-size="l">
								<Button appearance="primary" disabled={blocked} onClick={() => missed('run')}>
									{t(locale, 'Run once')}
								</Button>
								<Button disabled={blocked} onClick={() => missed('skip')}>
									{t(locale, 'Skip')}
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
					<section className={s.part}>
						<h2>{t(locale, 'What the agent does')}</h2>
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
						<small className={s.facts}>
							{[
								providerName(schedule.task.provider),
								schedule.task.launch?.isolation === 'worktree'
									? 'Worktree'
									: t(locale, 'No isolation'),
								...(state === 'scheduled' && schedule.nextRun
									? [`${t(locale, 'Next run')}: ${nextText(locale, schedule)}`]
									: []),
							].join(' · ')}
						</small>
					</section>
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
					<section className={s.part} aria-label={t(locale, 'Runs')} data-schedule-runs>
						<h2>{t(locale, 'Runs')}</h2>
						{days.map(({ day, rows }) => (
							<div key={day} className={s.day}>
								<small className={s.facts}>{day}</small>
								<div className={s.card}>
									<Group flat>
										{rows.map((run, index) => {
											const view = runView(locale, run, schedule, tasks);
											const { task } = view;
											return (
												<SheetRow
													key={`${run.due}-${index}`}
													icon={
														<span className={s.result} style={{ color: view.glyph.tone }}>
															<Glyph name={view.glyph.name} size={18} />
														</span>
													}
													title={view.found || view.label}
													{...(view.found || view.reason
														? { sub: view.found ? view.label : view.reason }
														: {})}
													tail={<time>{view.time}</time>}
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
