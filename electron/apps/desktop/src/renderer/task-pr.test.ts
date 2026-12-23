import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentTask, PRRef, PullRequestSummary } from '@brigadir/core';
import { movedToPR, setTaskPRs, taskPRWaits, useTaskPRs } from './task-pr';

const pr = (number: number, extra: Partial<PullRequestSummary> = {}): PullRequestSummary => ({
	number,
	title: `PR ${number}`,
	url: `https://github.com/acme/shop/pull/${number}`,
	state: 'OPEN',
	author: 'me',
	mine: true,
	waiting: false,
	head: `brigadir/${number}`,
	base: 'main',
	updatedAt: '2026-12-10T00:00:00Z',
	closedAt: null,
	reviewDecision: null,
	reviewers: [],
	comments: 0,
	checks: 'pass',
	merge: 'clean',
	...extra,
});
const ref = (item: PullRequestSummary): PRRef => ({
	number: item.number,
	url: item.url,
	title: item.title,
	state: 'OPEN',
	head: item.head,
	base: item.base,
});
const task = (
	id: string,
	prs: PullRequestSummary[],
	extra: Partial<AgentTask> = {}
): AgentTask => ({
	id,
	projectId: 'p1',
	title: id,
	status: 'done',
	pullRequests: Object.fromEntries(prs.map((item, index) => [`scope${index}`, ref(item)])),
	...extra,
});
const items = (...prs: PullRequestSummary[]) => prs.map((item) => ({ projectId: 'p1', pr: item }));

beforeEach(() => {
	useTaskPRs.setState({ byTask: new Map() });
	vi.restoreAllMocks();
});

describe('setTaskPRs (spec/sidebar#pr-line)', () => {
	it('stores each task’s stage under project and task', () => {
		const a = pr(1),
			b = pr(2, { checks: 'fail' });
		setTaskPRs([task('a', [a]), task('b', [b]), task('none', [])], items(a, b));
		const byTask = useTaskPRs.getState().byTask;
		expect([...byTask.keys()].sort()).toEqual(['p1/a', 'p1/b']);
		expect(byTask.get('p1/a')?.stage).toBe('ready');
		expect(byTask.get('p1/b')?.stage).toBe('failed');
	});
	it('keeps the same object for an unchanged stage and replaces only the one that changed', () => {
		const a = pr(1),
			b = pr(2, { checks: 'pending' });
		const tasks = [task('a', [a]), task('b', [b])];
		setTaskPRs(tasks, items(a, b));
		const first = useTaskPRs.getState().byTask;
		// A fresh read: new summary objects, `b` now failed.
		setTaskPRs(tasks, items({ ...a }, { ...b, checks: 'fail' }));
		const second = useTaskPRs.getState().byTask;
		expect(second).not.toBe(first);
		expect(second.get('p1/a')).toBe(first.get('p1/a'));
		expect(second.get('p1/b')).not.toBe(first.get('p1/b'));
		expect(second.get('p1/b')?.stage).toBe('failed');
	});
	it('does not set state when nothing changed', () => {
		const a = pr(1);
		const tasks = [task('a', [a])];
		setTaskPRs(tasks, items(a));
		const before = useTaskPRs.getState().byTask;
		const spy = vi.spyOn(useTaskPRs, 'setState');
		setTaskPRs(tasks, items({ ...a, updatedAt: '2026-12-11T00:00:00Z', comments: 3 }));
		expect(spy).not.toHaveBeenCalled();
		expect(useTaskPRs.getState().byTask).toBe(before);
		// Nothing before, nothing now: no state either.
		useTaskPRs.setState({ byTask: new Map() });
		spy.mockClear();
		setTaskPRs([task('none', [])], items(a));
		expect(spy).not.toHaveBeenCalled();
	});
	it('a change in title, base, checks or reason counts as a change', () => {
		const a = pr(1, { merge: 'blocked' });
		const tasks = [task('a', [a])];
		setTaskPRs(tasks, items(a));
		for (const next of [
			{ ...a, title: 'Renamed' },
			{ ...a, title: 'Renamed', base: 'release' },
			{ ...a, title: 'Renamed', base: 'release', merge: 'behind' as const },
			{
				...a,
				title: 'Renamed',
				base: 'release',
				merge: 'behind' as const,
				checks: 'none' as const,
			},
		]) {
			const before = useTaskPRs.getState().byTask.get('p1/a');
			setTaskPRs(tasks, items(next));
			expect(useTaskPRs.getState().byTask.get('p1/a')).not.toBe(before);
		}
		expect(useTaskPRs.getState().byTask.get('p1/a')).toMatchObject({
			title: 'Renamed',
			base: 'release',
			stage: 'blocked',
			blockedBy: 'behind',
			checks: 'none',
		});
	});
	it('a new `since` counts as a change; the same one keeps the object', () => {
		const a = pr(1, { createdAt: '2026-12-01T10:00:00Z' });
		const tasks = [task('a', [a])];
		setTaskPRs(tasks, items(a));
		const first = useTaskPRs.getState().byTask.get('p1/a');
		expect(first?.since).toBe('2026-12-01T10:00:00Z');
		setTaskPRs(tasks, items({ ...a }));
		expect(useTaskPRs.getState().byTask.get('p1/a')).toBe(first);
		// Merged: the age now counts from the merge.
		setTaskPRs(tasks, items({ ...a, state: 'MERGED', closedAt: '2026-12-05T10:00:00Z' }));
		const merged = useTaskPRs.getState().byTask.get('p1/a');
		expect(merged).not.toBe(first);
		expect(merged).toMatchObject({ stage: 'merged', since: '2026-12-05T10:00:00Z' });
		// Only the time changed (a fresh read of an older cache that lost it).
		setTaskPRs(tasks, items({ ...a, state: 'MERGED', closedAt: null }));
		expect(useTaskPRs.getState().byTask.get('p1/a')).not.toBe(merged);
		expect(useTaskPRs.getState().byTask.get('p1/a')).not.toHaveProperty('since');
	});
	it('no list clears every entry («No list, no line»)', () => {
		const a = pr(1),
			b = pr(2);
		const tasks = [task('a', [a]), task('b', [b])];
		setTaskPRs(tasks, items(a, b));
		expect(useTaskPRs.getState().byTask.size).toBe(2);
		setTaskPRs(tasks, []);
		expect(useTaskPRs.getState().byTask.size).toBe(0);
	});
	it('drops a task whose PR left the list or closed', () => {
		const a = pr(1),
			b = pr(2);
		const tasks = [task('a', [a]), task('b', [b])];
		setTaskPRs(tasks, items(a, b));
		setTaskPRs(tasks, items(a, { ...b, state: 'CLOSED' }));
		expect([...useTaskPRs.getState().byTask.keys()]).toEqual(['p1/a']);
	});
});

describe('taskPRWaits (spec/sidebar#pr-line «Waits for the person … while no turn runs»)', () => {
	const stages = (stage: 'ready' | 'checks') => {
		const a = pr(1, stage === 'checks' ? { checks: 'pending' } : {});
		setTaskPRs([task('a', [a])], items(a));
		return useTaskPRs.getState().byTask;
	};
	it('is true for a waiting stage while no turn runs', () => {
		const byTask = stages('ready');
		for (const status of ['done', 'interrupted', 'failed', 'needs-you'] as const)
			expect(taskPRWaits(task('a', [], { status }), byTask)).toBe(true);
	});
	it('is false while the agent works or prepares', () => {
		const byTask = stages('ready');
		expect(taskPRWaits(task('a', [], { status: 'working' }), byTask)).toBe(false);
		expect(taskPRWaits(task('a', [], { status: 'preparing' }), byTask)).toBe(false);
	});
	it('is false for a stage that does not wait for the person, or a task without a stage', () => {
		expect(taskPRWaits(task('a', []), stages('checks'))).toBe(false);
		expect(taskPRWaits(task('other', []), stages('ready'))).toBe(false);
		expect(taskPRWaits(task('a', [], { projectId: 'p2' }), stages('ready'))).toBe(false);
	});
});

describe('movedToPR (spec/sidebar#pr-line «A task with an open PR»)', () => {
	it('holds while the list shows the open PR; a merged one, no list or a completed task stay in Tasks', () => {
		const a = pr(1),
			moved = (item: AgentTask) => movedToPR(item, useTaskPRs.getState().byTask);
		setTaskPRs([task('a', [a])], items(a));
		expect(moved(task('a', [a]))).toBe(true);
		expect(moved(task('a', [a], { status: 'completed' }))).toBe(false);
		expect(moved(task('other', []))).toBe(false);
		setTaskPRs([task('a', [a])], items({ ...a, state: 'MERGED' }));
		expect(moved(task('a', [a]))).toBe(false);
		setTaskPRs([task('a', [a])], []);
		expect(moved(task('a', [a]))).toBe(false);
	});
});
