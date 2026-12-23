import { expect, test } from 'vitest';
import type { PermissionRequest } from './agent';
import type { TaskPR } from './pr-stage';
import type { SessionEvent } from './session';
import { foldTaskRoute, isTaskRoute, taskRoute, type TaskRoute } from './task-route';
import type { AgentTask } from './workspace';

const task = (extra: Partial<AgentTask> = {}): AgentTask => ({
	id: 't',
	projectId: 'p',
	title: 't',
	status: 'working',
	...extra,
});
const pr = (stage: TaskPR['stage']): TaskPR => ({
	number: 7,
	title: 'Cart',
	base: 'main',
	stage,
	checks: 'none',
});
const line = (...input: Parameters<typeof taskRoute>) =>
	taskRoute(...input).map(({ state, by }) => (by ? `${state}:${by}` : state));
const fold = (events: Partial<SessionEvent>[], route: TaskRoute = {}) =>
	events.reduce(
		(last, event) => foldTaskRoute(last, event as SessionEvent, () => undefined),
		route
	);

test('the current stage follows the work, its review and its pull request (spec/projects-and-board#route-stages)', () => {
	expect(line(task(), null)).toEqual(['skipped', 'now', 'next', 'next', 'next']);
	expect(
		line(task({ status: 'needs-you', activity: { kind: 'plan', title: '', path: null } }), null)
	).toEqual(['you', 'next', 'next', 'next', 'next']);
	expect(line(task({ route: { plan: 'host', review: 'reviewing' } }), null)).toEqual([
		'passed:host',
		'passed',
		'now',
		'next',
		'next',
	]);
	expect(line(task({ status: 'done', route: { review: 'arbiter' } }), pr('checks'))).toEqual([
		'skipped',
		'passed',
		'passed:arbiter',
		'now',
		'next',
	]);
	expect(line(task({ status: 'done', route: { ci: 2 } }), pr('ready'), true)).toEqual([
		'skipped',
		'passed',
		'skipped',
		'passed:agent',
		'you',
	]);
});
test('a finished, stopped, failed and backlog task', () => {
	expect(line(task({ status: 'done' }), null)[1]).toBe('idle');
	expect(line(task({ status: 'interrupted' }), null)[1]).toBe('stopped');
	expect(line(task({ status: 'failed' }), null)[1]).toBe('failed');
	expect(line(task({ status: 'backlog' }), null)).toEqual(Array(5).fill('next'));
	expect(line(task({ status: 'completed' }), pr('merged'))[4]).toBe('passed');
	expect(line(task({ status: 'completed' }), null)).toEqual([
		'skipped',
		'passed',
		'skipped',
		'skipped',
		'skipped',
	]);
});
test('the record is folded from the journal (spec/projects-and-board#route-record)', () => {
	expect(fold([{ kind: 'autonomy.decided', point: 'plan', by: 'host' }] as never)).toEqual({
		plan: 'host',
	});
	expect(
		fold([
			{ kind: 'task-review.started', point: 'code' },
			{ kind: 'task-review.arbiter', point: 'code', state: 'ruled' },
			{ kind: 'task-review.finished', point: 'code', state: 'passed' },
		] as never)
	).toEqual({ review: 'arbiter' });
	expect(
		fold([
			{ kind: 'task-review.started', point: 'code' },
			{ kind: 'task-review.finished', point: 'code', state: 'failed' },
		] as never)
	).toEqual({});
	const ci = { kind: 'autonomy.decided', point: 'ci', by: 'agent' };
	expect(fold([ci, ci] as never)).toEqual({ ci: 2 });
	const same: TaskRoute = { plan: 'you' };
	expect(fold([{ kind: 'crew.plan.resolved', approved: true }] as never, same)).toBe(same);
});
test('an approved plan is the person’s, a rejected one is not', () => {
	const request = {
		kind: 'plan',
		options: [
			{ id: 'yes', kind: 'allow_once', name: 'Yes' },
			{ id: 'no', kind: 'reject_once', name: 'No' },
		],
		tool: { category: 'switch_mode' },
	} as unknown as PermissionRequest;
	const answer = (optionId: string) =>
		foldTaskRoute(
			{},
			{ kind: 'permission.resolved', id: 'r', optionId } as SessionEvent,
			() => request
		);
	expect([answer('yes'), answer('no')]).toEqual([{ plan: 'you' }, {}]);
});
test('a stored route is checked', () => {
	expect(isTaskRoute({ plan: 'you', review: 'passed', ci: 1 })).toBe(true);
	for (const bad of [{ plan: 'agent' }, { review: 'x' }, { ci: 0 }, { other: 1 }, null])
		expect(isTaskRoute(bad)).toBe(false);
});
