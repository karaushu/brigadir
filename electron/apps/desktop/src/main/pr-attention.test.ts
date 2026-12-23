import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type {
	AgentTask,
	PullRequestSummary,
	PullRequestsSnapshot,
	RepoPullRequests,
	TaskKey,
} from '@brigadir/core';
import { PRAttention } from './pr-attention';

/** spec/notifications-slack-notes-and-schedules#dock-badge: which tasks' PRs wait for the person, from the PR lists main reads. */
beforeEach(() => void vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const url = (number: number) => `https://github.com/acme/shop/pull/${number}`;
const pr = (number: number, extra: Partial<PullRequestSummary> = {}) =>
	({
		number,
		title: `PR ${number}`,
		url: url(number),
		state: 'OPEN',
		base: 'main',
		checks: 'pass',
		reviewers: [],
		merge: 'clean',
		reviewDecision: null,
		...extra,
	}) as PullRequestSummary;
const repo = (
	scopeId: string,
	prs: PullRequestSummary[],
	error: string | null = null
): RepoPullRequests => ({ scopeId, name: scopeId, repository: null, prs, error });
const list = (...repos: RepoPullRequests[]): PullRequestsSnapshot => ({
	auth: 'ready',
	viewer: 'me',
	repos,
});
const task = (number: number, status: AgentTask['status'] = 'done') =>
	({
		id: `t${number}`,
		projectId: 'p1',
		title: 'Cart',
		status,
		pullRequests: { root: { number, url: url(number), title: '', state: 'OPEN' } },
	}) as unknown as AgentTask;
function attention(tasks: AgentTask[]) {
	const state = { enabled: true, tasks };
	const waiting = vi.fn<(tasks: readonly TaskKey[]) => void>();
	const read = vi.fn(async (): Promise<readonly AgentTask[]> => state.tasks);
	const service = new PRAttention({ enabled: () => state.enabled, tasks: read, waiting }, 10);
	const settle = () => vi.advanceTimersByTimeAsync(10);
	const ids = () => waiting.mock.lastCall?.[0].map((key) => key.id);
	return { service, state, read, waiting, settle, ids };
}

it('matches the tasks after a list read and after an event', async () => {
	const h = attention([task(1), task(2)]);
	h.service.read('p1', list(repo('root', [pr(1), pr(2, { checks: 'pending' })])));
	await h.settle();
	expect(h.ids()).toEqual(['t1']);
	h.state.tasks = [task(1, 'working'), task(2)];
	h.service.refresh();
	h.service.refresh();
	await h.settle();
	expect(h.ids()).toEqual([]);
	expect(h.read).toHaveBeenCalledTimes(2);
});

it('does not read the tasks while no list has a PR', async () => {
	const h = attention([task(1)]);
	h.service.refresh();
	await h.settle();
	h.service.read('p1', list(repo('root', [])));
	await h.settle();
	expect(h.read).not.toHaveBeenCalled();
	expect(h.ids()).toEqual([]);
});

it('a repo whose read failed keeps its last PRs; the other repos take the new ones', async () => {
	const h = attention([task(1), task(2)]);
	h.service.read('p1', list(repo('root', [pr(1)]), repo('api', [pr(2)])));
	h.service.read('p1', list(repo('root', [], 'offline'), repo('api', [])));
	await h.settle();
	expect(h.ids()).toEqual(['t1']);
	h.service.read('p1', { ...list(), auth: 'error' });
	await h.settle();
	expect(h.ids()).toEqual(['t1']);
	// Signed out of GitHub: there is no list.
	h.service.read('p1', { ...list(repo('root', [])), auth: 'login' });
	await h.settle();
	expect(h.ids()).toEqual([]);
});

it('the module switched off counts nothing, and its old lists do not come back with it', async () => {
	const h = attention([task(1)]);
	h.service.read('p1', list(repo('root', [pr(1)])));
	await h.settle();
	h.state.enabled = false;
	h.service.refresh();
	await h.settle();
	expect(h.ids()).toEqual([]);
	h.state.enabled = true;
	h.service.refresh();
	await h.settle();
	expect(h.ids()).toEqual([]);
});

it("a window's newer read of the tasks wins over a slower one", async () => {
	const h = attention([]);
	let answer!: (tasks: AgentTask[]) => void;
	h.read.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
	h.service.read('p1', list(repo('root', [pr(1)])));
	await h.settle();
	h.service.tasks([task(1, 'completed')]);
	answer([task(1)]);
	await h.settle();
	expect(h.waiting).toHaveBeenCalledTimes(1);
	expect(h.ids()).toEqual([]);
});
