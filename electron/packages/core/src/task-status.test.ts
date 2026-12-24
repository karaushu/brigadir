import { expect, test } from 'vitest';
import type { TaskPR } from './pr-stage';
import type { EventRecord, SessionEvent } from './session';
import { opensOnStatus, taskPlan, taskTimeline } from './task-status';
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

test('a review starts with the first word of somebody else (spec/task-window#task-way)', () => {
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
test('a task opens on Status when its work is with the reviewers or over (spec/task-window#panel-status)', () => {
	const open = { r: { number: 7, url: '', title: '', state: 'OPEN' as const, head: '', base: '' } };
	expect(opensOnStatus(task())).toBe(false);
	expect(opensOnStatus(task({ pullRequests: open }))).toBe(true);
	expect(opensOnStatus(task({ pullRequests: open, status: 'working' }))).toBe(false);
	expect(opensOnStatus(task({ status: 'completed' }))).toBe(true);
	expect(opensOnStatus(task({ status: 'completed', crewTaskId: 'lead' }))).toBe(false);
});

const log = (...events: unknown[]) =>
	events.map((event, seq) => ({ seq, at: at(10), event: event as SessionEvent })) as EventRecord[];
const asked = (id: string, text: string | null) => ({
	kind: 'permission.requested',
	request: {
		id,
		tool: { category: 'switch_mode', content: text ? [{ kind: 'text', text }] : [] },
		options: [
			{ id: 'yes', name: 'Yes', kind: 'allow_once' },
			{ id: 'no', name: 'No', kind: 'reject_once' },
		],
	},
});
const answered = (id: string, optionId: string | null) => ({
	kind: 'permission.resolved',
	id,
	optionId,
});
test('Status shows the last plan presented, with its answer', () => {
	const first = [asked('a', '# Cart\n\nOne'), answered('a', 'no')];
	expect(taskPlan(log(...first))).toMatchObject({ title: 'Cart', state: 'revision' });
	const second = [...first, asked('b', '# Cart v2')];
	expect(taskPlan(log(...second))).toMatchObject({ title: 'Cart v2', state: 'waiting' });
	expect(taskPlan(log(...second, answered('b', 'yes')))).toEqual({
		title: 'Cart v2',
		text: '# Cart v2',
		state: 'approved',
	});
	expect(taskPlan(log(...second, { kind: 'host.stopped' }))?.state).toBe('draft');
});
test('a plan document is a plan until the agent removes it, and the request takes it over', () => {
	const document = { kind: 'plan.document', planId: 'd', text: '# Draft' };
	expect(taskPlan(log(document))).toMatchObject({ title: 'Draft', state: 'draft' });
	expect(taskPlan(log(document, { kind: 'plan.removed', planId: 'd' }))).toBeNull();
	expect(taskPlan(log(document, asked('a', null), answered('a', 'yes')))).toMatchObject({
		text: '# Draft',
		state: 'approved',
	});
});
test('a foreman’s plan reads with the parts the person approved', () => {
	const part = { id: '1', title: 'API', agent: 'Dev', prompt: 'Build it', files: [], scopes: [] };
	const plan = { id: 'c', summary: 'Split the cart', parts: [part] };
	const resolved = {
		kind: 'crew.plan.resolved',
		id: 'c',
		approved: true,
		parts: [{ ...part, title: 'Cart API' }],
	};
	const read = taskPlan(log({ kind: 'crew.plan.requested', plan }, resolved));
	expect(read?.state).toBe('approved');
	expect(read?.text).toBe('Split the cart\n\n## Cart API\n\n**Dev**\n\nBuild it');
});
test('without a plan the checklist stands in for it, and with neither there is none', () => {
	const entries = [
		{ text: 'Read', priority: 'medium', status: 'completed' },
		{ text: 'Build', priority: 'medium', status: 'in_progress' },
		{ text: 'Test', priority: 'medium', status: 'pending' },
	];
	expect(taskPlan(log({ kind: 'plan.changed', entries }))).toEqual({
		title: 'Build',
		text: '1. ✓ Read\n1. → Build\n1. Test',
		state: 'steps',
		done: 1,
		total: 3,
	});
	expect(taskPlan(log(asked('a', '# Cart'), { kind: 'plan.changed', entries }))).toMatchObject({
		title: 'Cart',
		done: 1,
		total: 3,
	});
	// A checklist from before the plan does not count its steps.
	expect(taskPlan(log({ kind: 'plan.changed', entries }, asked('a', '# Cart')))).toEqual({
		title: 'Cart',
		text: '# Cart',
		state: 'waiting',
	});
	expect(taskPlan(log())).toBeNull();
});
