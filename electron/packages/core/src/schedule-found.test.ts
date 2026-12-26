import { expect, it } from 'vitest';
import { runFoundLimit, runFoundLine, runsWithFound, type ScheduleRun } from './schedules';

it('takes one plain line (spec/notifications-slack-notes-and-schedules#schedule-found)', () => {
	expect(runFoundLine('## **3 orders** without a payment.\n\nDetails')).toBe(
		'3 orders without a payment'
	);
	expect(runFoundLine('\n```\n')).toBeNull();
	expect(runFoundLine('')).toBeNull();
	expect(runFoundLine('word '.repeat(100))!.length).toBeLessThanOrEqual(runFoundLimit);
});
it('puts the newest line on its run', () => {
	const run = (taskId: string, found?: string): ScheduleRun => ({
		due: '2026-10-30T07:00:00.000Z',
		at: '2026-10-30T07:00:00.000Z',
		status: 'started',
		taskId,
		...(found ? { found } : {}),
	});
	expect(runsWithFound([run('b', 'second'), run('b', 'first'), run('b'), run('a')])).toEqual([
		run('b', 'second'),
		run('a'),
	]);
});
