/**
 * spec/notifications-slack-notes-and-schedules#schedule-ui: how a schedule and its runs read — the state's glyph and words, the next run, a run's
 * result and reason. Shared by the computer's section and the phone (spec/remote-access-and-mobile#phone-schedules), so it draws nothing.
 */
import {
	formatSlot,
	t,
	type AgentTask,
	type Locale,
	type MessageKey,
	type ScheduleRun,
	type ScheduleState,
	type ScheduleSummary,
} from '@brigadir/core';
import type { GlyphName } from './ui/Glyph';

export const stateGlyph: Record<
	ScheduleState,
	{
		glyph:
			'schedule' | 'agent-run' | 'check-skipped' | 'agent-failed' | 'pause' | 'agent-completed';
		tone: string;
	}
> = {
	scheduled: { glyph: 'schedule', tone: 'var(--fg2)' },
	running: { glyph: 'agent-run', tone: 'var(--accent)' },
	ask: { glyph: 'check-skipped', tone: 'var(--amber)' },
	failed: { glyph: 'agent-failed', tone: 'var(--red)' },
	paused: { glyph: 'pause', tone: 'var(--fg3)' },
	done: { glyph: 'agent-completed', tone: 'var(--fg3)' },
};
/** The groups in the order a person looks: what waits, what runs, what is to come, what stands. */
export const scheduleGroups: { id: string; name: MessageKey; states: ScheduleState[] }[] = [
	{ id: 'needs-you', name: 'Needs you', states: ['ask', 'failed'] },
	{ id: 'running', name: 'Running now (schedule)', states: ['running'] },
	{ id: 'scheduled', name: 'Scheduled (group)', states: ['scheduled'] },
	{ id: 'paused', name: 'Paused', states: ['paused'] },
	{ id: 'done', name: 'Completed', states: ['done'] },
];
/** «in 25 min» within the hour, else the slot — the list's and the table's «Next run». */
export function nextText(locale: Locale, schedule: ScheduleSummary, now = Date.now()) {
	if (!schedule.nextRun) return '';
	const ms = Date.parse(schedule.nextRun) - now;
	if (ms < 3_600_000) {
		const minutes = Math.max(1, Math.round(ms / 60_000));
		return t(locale, 'in {minutes} min').replace(
			'{minutes}',
			new Intl.NumberFormat(locale).format(minutes)
		);
	}
	return formatSlot(locale, schedule.nextRun, schedule.timeZone);
}
export function stateText(
	locale: Locale,
	state: ScheduleState,
	schedule: ScheduleSummary,
	now = Date.now()
): string {
	switch (state) {
		case 'running':
			return t(locale, 'Running');
		case 'ask':
			return t(locale, 'Missed · needs your answer');
		case 'failed':
			return t(locale, 'Last run failed');
		case 'paused':
			return t(locale, 'Paused');
		case 'done':
			return t(locale, 'Completed');
		case 'scheduled':
			return nextText(locale, schedule, now);
	}
}
const runLabel: Record<ScheduleRun['status'], MessageKey> = {
	started: 'Working',
	skipped: 'Skipped',
	missed: 'Missed',
	'failed-to-start': 'Could not start',
};
/** The runs in the list's order (the newest first) under their days, in the schedule's zone. */
export function runsByDay(locale: Locale, runs: readonly ScheduleRun[], timeZone: string) {
	const out: { day: string; rows: ScheduleRun[] }[] = [];
	const format = new Intl.DateTimeFormat(locale === 'uk' ? 'uk' : 'en-GB', {
		timeZone,
		weekday: 'short',
		day: 'numeric',
		month: 'short',
	});
	for (const run of runs) {
		const day = format.format(Date.parse(run.due)),
			last = out[out.length - 1];
		if (last?.day === day) last.rows.push(run);
		else out.push({ day, rows: [run] });
	}
	return out;
}
/** One run: its task while it exists, the time, the result with its glyph, and why it did not run (else the task's title). */
export function runView(
	locale: Locale,
	run: ScheduleRun,
	schedule: Pick<ScheduleSummary, 'projectId' | 'timeZone'>,
	tasks: readonly AgentTask[]
): {
	task: AgentTask | undefined;
	time: string;
	glyph: { name: GlyphName; tone: string };
	label: string;
	reason: string;
	/** spec/notifications-slack-notes-and-schedules#schedule-found: once the run is over. */ found: string;
	failed: boolean;
} {
	const task = run.taskId
		? tasks.find((item) => item.projectId === schedule.projectId && item.id === run.taskId)
		: undefined;
	const time = new Intl.DateTimeFormat(locale === 'uk' ? 'uk' : 'en-GB', {
		timeZone: schedule.timeZone,
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23',
	}).format(Date.parse(run.due));
	const status = task?.status,
		failed = run.status === 'failed-to-start' || status === 'failed';
	const glyph =
		run.status === 'missed' || run.status === 'skipped'
			? { name: 'check-skipped' as const, tone: 'var(--amber)' }
			: run.status === 'failed-to-start' || status === 'failed'
				? { name: 'agent-failed' as const, tone: 'var(--red)' }
				: status === 'working' || status === 'preparing' || status === 'queued'
					? { name: 'agent-run' as const, tone: 'var(--accent)' }
					: status === 'needs-you' || status === 'interrupted' || status === 'rate-limited'
						? { name: 'agent-permission' as const, tone: 'var(--amber)' }
						: {
								name: 'agent-completed' as const,
								tone: status === 'completed' ? 'var(--fg3)' : 'var(--green)',
							};
	const reason =
		run.reason === 'previous-run-active'
			? t(locale, 'Previous run still active')
			: run.reason === 'missed'
				? t(locale, 'The computer slept or the app was closed')
				: run.reason === 'asked-skip'
					? t(locale, 'You skipped it')
					: (task?.title ?? '');
	const label = task
		? t(
				locale,
				(
					{
						'needs-you': 'Needs you',
						failed: 'Error',
						completed: 'Completed (task)',
						done: 'Turn completed',
						working: 'Working',
						interrupted: 'Interrupted',
						'rate-limited': 'Rate limited',
						queued: 'Queued',
						backlog: 'Backlog',
					} as Record<string, MessageKey>
				)[task.status] ?? 'Working'
			)
		: t(locale, runLabel[run.status]);
	const going = !!status && ['queued', 'preparing', 'working'].includes(status);
	return { task, time, glyph, label, reason, found: going ? '' : (run.found ?? ''), failed };
}
