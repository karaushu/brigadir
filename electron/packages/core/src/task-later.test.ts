import { expect, it } from 'vitest';
import {
	hasOpenPR,
	isTaskLater,
	taskLaterLabel,
	taskLaterOffer,
	taskLaterOver,
	taskLaterTimes,
	taskMergeOver,
	taskSnoozedText,
	type TaskLater,
} from './task-later';
import { sidebarTasks } from './sidebar';
import { taskPhase } from './task-phase';
import { taskPRWaits } from './pr-stage';
import type { ForgeRepository } from './forge';
import type { AgentTask } from './workspace';

const at = (day: number, hour: number, minute = 0) =>
	new Date(2026, 11, day, hour, minute).getTime();
const task = (extra: Partial<AgentTask> = {}) =>
	({ id: 't', projectId: 'p', title: 'T', status: 'done', ...extra }) as AgentTask;
const url = 'https://github.com/acme/shop/pull/7';
const pullRequests = {
	root: { number: 7, url, state: 'OPEN' as const, title: 'Cart', head: 'cart', base: 'main' },
};

it('spec/tasks#task-later: the menu offers the times that still make sense', () => {
	// Tuesday 14:58.
	expect(taskLaterTimes(at(8, 14, 58)).map(({ choice, at }) => [choice, new Date(at)])).toEqual([
		['hour', new Date(2026, 11, 8, 15, 58)],
		['evening', new Date(2026, 11, 8, 18)],
		['tomorrow', new Date(2026, 11, 9, 9)],
		['monday', new Date(2026, 11, 14, 9)],
	]);
	expect(taskLaterTimes(at(8, 17, 30)).map((item) => item.choice)).not.toContain('evening');
	// On a Sunday tomorrow is Monday.
	expect(taskLaterTimes(at(13, 12)).map((item) => item.choice)).toEqual([
		'hour',
		'evening',
		'tomorrow',
	]);
	expect(taskLaterLabel('uk', 'tomorrow', at(9, 9))).toBe('До завтра · 9:00');
	expect(taskLaterLabel('en', 'merge')).toBe('After the PR merge');
});
it('is offered for a task that goes on and does not wait for the person', () => {
	const offer = (extra: Partial<AgentTask>, others: AgentTask[] = []) => {
		const item = task(extra);
		return taskLaterOffer(item, [item, ...others]);
	};
	for (const status of ['done', 'working', 'failed', 'rate-limited', 'interrupted'] as const)
		expect([status, offer({ status })]).toEqual([status, 'offer']);
	for (const status of ['needs-you', 'completed', 'backlog'] as const)
		expect([status, offer({ status })]).toEqual([status, null]);
	expect(offer({ later: { until: null, from: 'done' } })).toBe('on');
	expect(
		offer({ status: 'working', crew: {} as never }, [
			task({ id: 'w', crewTaskId: 't', status: 'needs-you' }),
		])
	).toBeNull();
});
it('comes back at its time, or at once when the agent needs the person', () => {
	const later: TaskLater = { until: new Date(at(9, 9)).toISOString(), from: 'working' };
	const over = (extra: Partial<AgentTask>, now = at(8, 15), mark = later) =>
		taskLaterOver(task(extra), mark, [], now);
	expect(over({ status: 'working' })).toBe(false);
	// The turn ended: that waits until the time the person chose.
	expect(over({ status: 'done' })).toBe(false);
	expect(over({ status: 'needs-you' })).toBe(true);
	expect(over({ status: 'failed' })).toBe(true);
	expect(over({ status: 'failed' }, at(8, 15), { ...later, from: 'failed' })).toBe(false);
	expect(over({ status: 'completed' })).toBe(true);
	expect(over({ status: 'working' }, at(9, 9))).toBe(true);
});
it('after a merge: when every pull request was read and none is open', () => {
	const item = task({ pullRequests });
	expect(hasOpenPR(item)).toBe(true);
	const read = (state: 'OPEN' | 'MERGED' | 'CLOSED' | null, extra: object = {}) =>
		taskMergeOver(item, [
			{
				repository: { url: 'https://github.com/acme/shop' } as ForgeRepository,
				error: null,
				prs: state ? [{ url, state }] : [],
				...extra,
			},
		]);
	expect(taskMergeOver(item, [])).toBe(false);
	expect(read('OPEN')).toBe(false);
	expect(read('MERGED')).toBe(true);
	expect(read('CLOSED')).toBe(true);
	// Merged so long ago that the list does not hold it; a list read in part proves nothing.
	expect(read(null)).toBe(true);
	expect(read(null, { partial: true })).toBe(false);
	expect(read(null, { error: 'offline' })).toBe(false);
});
it('stands in its own section, last among the open tasks, and its PR does not wait', () => {
	const later: TaskLater = { until: null, from: 'done' };
	expect(taskPhase(task({ later }), { review: { state: 'awaiting', who: null } })).toBe('later');
	expect(taskPhase(task({ later, status: 'completed' }), null)).toBe('completed');
	expect(taskPRWaits(task(), { stage: 'ready' })).toBe(true);
	expect(taskPRWaits(task({ later }), { stage: 'ready' })).toBe(false);
	expect(
		sidebarTasks([
			task({ id: 'done', status: 'completed' }),
			task({ id: 'later', later, pinned: true }),
			task({ id: 'open' }),
		]).map((item) => item.id)
	).toEqual(['open', 'later', 'done']);
});
it('reads only its own shape and says until when', () => {
	expect(isTaskLater({ until: null, from: 'done' })).toBe(true);
	expect(isTaskLater({ until: 'soon', from: 'done' })).toBe(false);
	expect(isTaskLater({ until: null, from: 'gone' })).toBe(false);
	const later: TaskLater = { until: new Date(at(9, 9)).toISOString(), from: 'done' };
	expect(taskSnoozedText('en', later, at(8, 12))).toBe('Snoozed · Tomorrow 9:00');
	expect(taskSnoozedText('uk', { ...later, until: null })).toBe('Відкладено до мерджу PR');
});
