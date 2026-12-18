import { describe, expect, it } from 'vitest';
import type { AgentTask, PRRef } from '@brigadir/core';
import { prOwnerTask } from './pr-agent';

// spec/pull-requests-and-ci#review-modal: «Hand to the agent to fix» goes to the PR's task — not archived, in the project, with this PR
// among its pull requests (the same repo and number, or the same URL) — whoever opened the PR and wherever the modal was opened.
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

describe('prOwnerTask', () => {
	it('finds the task with the same repo and number', () => {
		const owner = task('owner', { pullRequests: { s1: ref() } });
		const tasks = [task('plain'), owner];
		expect(prOwnerTask(tasks, 'p1', { scopeId: 's1', number: 7 }, URL)).toBe(owner);
		expect(prOwnerTask(tasks, 'p1', { scopeId: 's1', number: 7 })).toBe(owner);
	});

	it('finds the task by the PR URL when the PR is shown from another tree', () => {
		const owner = task('owner', { pullRequests: { 'worktree-scope': ref() } });
		expect(prOwnerTask([owner], 'p1', { scopeId: 'main-scope', number: 7 }, URL)).toBe(owner);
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
		expect(prOwnerTask([archived], 'p1', { scopeId: 's1', number: 7 }, URL)).toBeNull();
		const live = task('live', { pullRequests: { other: ref() } });
		expect(prOwnerTask([archived, live], 'p1', { scopeId: 's1', number: 7 }, URL)).toBe(live);
	});

	it('skips a task of another project', () => {
		const foreign = task('foreign', { projectId: 'p2', pullRequests: { s1: ref() } });
		expect(prOwnerTask([foreign], 'p1', { scopeId: 's1', number: 7 }, URL)).toBeNull();
	});

	it('answers null without a URL when no scope matches', () => {
		const elsewhere = task('elsewhere', { pullRequests: { other: ref() } });
		expect(prOwnerTask([elsewhere], 'p1', { scopeId: 's1', number: 7 })).toBeNull();
		// An empty URL matches nothing, not even a PR recorded with an empty URL.
		const blank = task('blank', { pullRequests: { other: ref({ url: '' }) } });
		expect(prOwnerTask([blank], 'p1', { scopeId: 's1', number: 7 }, '')).toBeNull();
	});

	it('answers null for another number in the same repo', () => {
		const other = task('other', {
			pullRequests: { s1: ref({ number: 8, url: 'https://github.com/o/r/pull/8' }) },
		});
		expect(prOwnerTask([other], 'p1', { scopeId: 's1', number: 7 }, URL)).toBeNull();
	});

	it('answers null for a task without pull requests or an empty list', () => {
		expect(prOwnerTask([task('plain')], 'p1', { scopeId: 's1', number: 7 }, URL)).toBeNull();
		expect(prOwnerTask([], 'p1', { scopeId: 's1', number: 7 }, URL)).toBeNull();
	});
});
