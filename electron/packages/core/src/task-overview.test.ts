import { expect, test } from 'vitest';
import type { TaskPR } from './pr-stage';
import { opensOnOverview, taskTimeline } from './task-overview';
import type { AgentTask } from './workspace';

const task = (extra: Partial<AgentTask> = {}): AgentTask => ({
	id: 't',
	projectId: 'p',
	title: 't',
	status: 'done',
	...extra,
});
const pr = (extra: Partial<TaskPR> = {}): TaskPR => ({
	number: 7,
	title: 'Cart',
	base: 'main',
	stage: 'blocked',
	checks: 'pass',
	since: '2026-01-01T10:00:00Z',
	...extra,
});
const at = (hour: number) => `2026-01-01T${hour}:00:00Z`;
const comment = (author: string, createdAt: string) => ({
	id: createdAt,
	author,
	body: '',
	createdAt,
	url: '',
});
const detail = (comments: ReturnType<typeof comment>[], closedAt: string | null = null) =>
	({
		summary: { author: 'me', closedAt },
		createdAt: at(10),
		threads: [],
		reviews: [],
		comments,
	}) as unknown as Parameters<typeof taskTimeline>[3];
const line = (...input: Parameters<typeof taskTimeline>) =>
	taskTimeline(...input).map(({ phase, state, from, to }) => [phase, state, from, to]);

test('a review starts with the first word of somebody else (spec/task-window#overview-status)', () => {
	expect(line(task(), at(11), pr(), detail([comment('me', at(12))]))).toEqual([
		['progress', 'passed', at(11), at(10)],
		['awaiting', 'now', at(10), null],
		['reviewing', 'next', null, null],
		['completed', 'next', null, null],
	]);
	const reviewed = detail([comment('me', at(12)), comment('ann', at(13))]);
	expect(line(task(), null, pr(), reviewed).slice(1, 3)).toEqual([
		['awaiting', 'passed', at(10), at(13)],
		['reviewing', 'now', at(13), null],
	]);
});
test('without a pull request only the work and the end stand; an unreviewed merge skips the review', () => {
	expect(line(task(), at(10), null, null)).toEqual([
		['progress', 'now', at(10), null],
		['completed', 'next', null, null],
	]);
	const completed = task({ status: 'completed', completedAt: at(15) });
	expect(line(completed, at(10), null, null)[0]).toEqual(['progress', 'passed', at(10), at(15)]);
	expect(
		line(completed, at(10), pr({ stage: 'merged' }), detail([], at(14))).map(([phase]) => phase)
	).toEqual(['progress', 'awaiting', 'completed']);
});
test('a task opens on the Overview when its work is with the reviewers or over (spec/task-window#overview)', () => {
	const open = { r: { number: 7, url: '', title: '', state: 'OPEN' as const, head: '', base: '' } };
	expect(opensOnOverview(task())).toBe(false);
	expect(opensOnOverview(task({ pullRequests: open }))).toBe(true);
	expect(opensOnOverview(task({ pullRequests: open, status: 'working' }))).toBe(false);
	expect(opensOnOverview(task({ status: 'completed' }))).toBe(true);
});
