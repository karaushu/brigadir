import { describe, expect, it } from 'vitest';
import type { AgentTask, ScheduleRun } from '@brigadir/core';
import { runsByDay, runView } from './schedule-view';

/* spec/notifications-slack-notes-and-schedules#schedule-ui: a run's result, its reason and its day, in the schedule's zone. */
const schedule = { projectId: 'p1', timeZone: 'Europe/Kyiv' };
const run = (due: string, value: Partial<ScheduleRun> = {}): ScheduleRun => ({
	due,
	at: due,
	status: 'started',
	...value,
});
const task = (status: string) =>
	({ id: 't1', projectId: 'p1', title: 'Nightly', status }) as unknown as AgentTask;

describe('runs', () => {
	it('groups by the day of the schedule, not of the reader', () => {
		const days = runsByDay(
			'en',
			[run('2026-03-10T22:30:00Z'), run('2026-03-10T21:30:00Z')],
			schedule.timeZone
		);
		expect(days.map(({ rows }) => rows.length)).toEqual([1, 1]);
	});
	it('names the result by its task, else by what stopped it', () => {
		const started = run('2026-03-10T07:00:00Z', { taskId: 't1' });
		expect(runView('en', started, schedule, [task('failed')])).toMatchObject({
			time: '09:00',
			label: 'Error',
			reason: 'Nightly',
			failed: true,
		});
		expect(runView('en', started, schedule, [task('completed')])).toMatchObject({ failed: false });
		expect(
			runView(
				'en',
				run('2026-03-10T07:00:00Z', { status: 'skipped', reason: 'previous-run-active' }),
				schedule,
				[]
			)
		).toMatchObject({ task: undefined, label: 'Skipped', reason: 'Previous run still active' });
	});
});
