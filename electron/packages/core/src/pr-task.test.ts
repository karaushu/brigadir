import { describe, expect, it } from 'vitest';
import { prTask } from './pr-board';
import type { AgentTask, PRRef } from './index';

// spec/pull-requests-and-ci#pr-agent-asks: the task a PR came from — not archived, in the project, with this PR among its pull requests
// (the same repo and number, or the same URL). Its agent answers the PR's agent.
const URL = 'https://github.com/o/r/pull/7';
const ref = (patch: Partial<PRRef> = {}): PRRef => ({
	number: 7,
	url: URL,
	title: 'Cart',
	state: 'OPEN',
	head: 'feat/cart',
	base: 'main',
	...patch,
});
const task = (id: string, patch: Partial<AgentTask> = {}): AgentTask =>
	({
		id,
		projectId: 'p1',
		title: `Task ${id}`,
		status: 'done',
		provider: 'claude',
		...patch,
	}) as AgentTask;

describe('prTask', () => {
	it('finds the task with the same repo and number', () => {
		const owner = task('owner', { pullRequests: { s1: ref() } });
		const tasks = [task('plain'), owner];
		expect(prTask(tasks, 'p1', { scopeId: 's1', number: 7, url: URL })).toBe(owner);
		expect(prTask(tasks, 'p1', { scopeId: 's1', number: 7 })).toBe(owner);
	});

	it('finds the task by the PR URL when the PR is shown from another tree', () => {
		const owner = task('owner', { pullRequests: { 'worktree-scope': ref() } });
		expect(prTask([owner], 'p1', { scopeId: 'main-scope', number: 7, url: URL })).toBe(owner);
	});

	it('skips an archived task', () => {
		const archived = task('old', {
			archived: {
				at: '2026-12-01T10:00:00.000Z',
				by: 'manual',
				status: 'done',
				worktree: 'removed',
			},
			pullRequests: { s1: ref() },
		});
		expect(prTask([archived], 'p1', { scopeId: 's1', number: 7, url: URL })).toBeNull();
		const live = task('live', { pullRequests: { other: ref() } });
		expect(prTask([archived, live], 'p1', { scopeId: 's1', number: 7, url: URL })).toBe(live);
	});

	it('skips a task of another project', () => {
		const foreign = task('foreign', { projectId: 'p2', pullRequests: { s1: ref() } });
		expect(prTask([foreign], 'p1', { scopeId: 's1', number: 7, url: URL })).toBeNull();
	});

	it('answers null without a URL when no scope matches', () => {
		const elsewhere = task('elsewhere', { pullRequests: { other: ref() } });
		expect(prTask([elsewhere], 'p1', { scopeId: 's1', number: 7 })).toBeNull();
		// An empty URL matches nothing, not even a PR recorded with an empty URL.
		const blank = task('blank', { pullRequests: { other: ref({ url: '' }) } });
		expect(prTask([blank], 'p1', { scopeId: 's1', number: 7, url: '' })).toBeNull();
	});

	it('answers null for another number in the same repo', () => {
		const other = task('other', {
			pullRequests: { s1: ref({ number: 8, url: 'https://github.com/o/r/pull/8' }) },
		});
		expect(prTask([other], 'p1', { scopeId: 's1', number: 7, url: URL })).toBeNull();
	});

	it('answers null for a task without pull requests or an empty list', () => {
		expect(prTask([task('plain')], 'p1', { scopeId: 's1', number: 7, url: URL })).toBeNull();
		expect(prTask([], 'p1', { scopeId: 's1', number: 7, url: URL })).toBeNull();
	});
});
