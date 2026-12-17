import { afterEach, expect, it, vi } from 'vitest';
import type { PullRequestSummary, PullRequestsSnapshot, RepoPullRequests } from '@brigadir/core';
import { PRWatch, listSignature, type PRWatchDeps } from './pr-watch';

/**
 * spec/pull-requests-and-ci#pr-watch: a round reads each project's list one after another, hands every successful read to the triggers and
 * announces a list that differs from the project's last one.
 */
afterEach(() => vi.useRealTimers());

const pr = (number: number, more: Partial<PullRequestSummary> = {}) =>
	({
		number,
		title: `PR ${number}`,
		headSha: 'a'.repeat(40),
		checks: 'pass',
		...more,
	}) as PullRequestSummary;
const snapshot = (
	prs: PullRequestSummary[],
	repo: Partial<RepoPullRequests> = {}
): PullRequestsSnapshot => ({
	auth: 'ready',
	viewer: 'me',
	repos: [{ scopeId: 'root', name: 'one', repository: null, prs, error: null, ...repo }],
});
function watch(lists: Record<string, () => Promise<PullRequestsSnapshot> | PullRequestsSnapshot>) {
	const log: string[] = [];
	const state = { enabled: true, projects: Object.keys(lists) };
	const deps = {
		enabled: vi.fn(() => state.enabled),
		projects: vi.fn(async () => state.projects),
		list: vi.fn(async (id: string) => {
			log.push(`list ${id}`);
			const answer = lists[id];
			if (!answer) throw new Error('gone');
			return answer();
		}),
		read: vi.fn((id: string) => {
			log.push(`read ${id}`);
		}),
		changed: vi.fn((id: string) => {
			log.push(`changed ${id}`);
		}),
	} satisfies PRWatchDeps;
	return { watch: new PRWatch(deps), deps, log, state, lists };
}

it('reads each project in turn, hands every read to the triggers and announces each project the first time', async () => {
	const a = snapshot([pr(1)]),
		b = snapshot([pr(2)]);
	const { watch: prWatch, deps, log } = watch({ a: () => a, b: () => b });
	await prWatch.tick();
	expect(log).toEqual(['list a', 'read a', 'changed a', 'list b', 'read b', 'changed b']);
	expect(deps.read).toHaveBeenCalledWith('a', a);
	expect(deps.read).toHaveBeenCalledWith('b', b);
});

it('a project is read only after the one before it answered', async () => {
	let answer!: (value: PullRequestsSnapshot) => void;
	const { watch: prWatch, deps } = watch({
		a: () => new Promise<PullRequestsSnapshot>((resolve) => (answer = resolve)),
		b: () => snapshot([]),
	});
	const round = prWatch.tick();
	await vi.waitFor(() => expect(deps.list).toHaveBeenCalledTimes(1));
	await Promise.resolve();
	expect(deps.list).toHaveBeenCalledTimes(1);
	answer(snapshot([pr(1)]));
	await round;
	expect(deps.list.mock.calls.map(([id]) => id)).toEqual(['a', 'b']);
});

it('an unchanged list is handed to the triggers but not announced; a change in a PR, its checks, an error or the limit is', async () => {
	let current = snapshot([pr(1)]);
	const { watch: prWatch, deps } = watch({ a: () => current });
	await prWatch.tick();
	await prWatch.tick();
	expect(deps.read).toHaveBeenCalledTimes(2);
	expect(deps.changed).toHaveBeenCalledTimes(1);
	for (const next of [
		snapshot([pr(1, { headSha: 'b'.repeat(40) })]),
		snapshot([pr(1, { headSha: 'b'.repeat(40), checks: 'fail' })]),
		snapshot([pr(1, { headSha: 'b'.repeat(40), checks: 'fail' }), pr(2)]),
		snapshot([], { error: 'GitHub status could not be read.' }),
		snapshot([], { error: 'GitHub status could not be read.', limit: 1_800_000_000 }),
		{
			...snapshot([], { error: 'GitHub status could not be read.', limit: 1_800_000_000 }),
			auth: 'login' as const,
		},
	]) {
		current = next;
		const before = deps.changed.mock.calls.length;
		await prWatch.tick();
		expect(deps.changed.mock.calls.length).toBe(before + 1);
		await prWatch.tick();
		expect(deps.changed.mock.calls.length).toBe(before + 1);
	}
	expect(deps.read).toHaveBeenCalledTimes(2 + 12);
});

it('a failed list is skipped: nothing is handed on, and the last list stays the one to compare with', async () => {
	let fail = false;
	const same = snapshot([pr(1)]);
	const {
		watch: prWatch,
		deps,
		log,
	} = watch({
		a: () => (fail ? Promise.reject(new Error('network')) : same),
		b: () => snapshot([pr(2)]),
	});
	fail = true;
	await prWatch.tick();
	expect(log).toEqual(['list a', 'list b', 'read b', 'changed b']);
	fail = false;
	await prWatch.tick();
	expect(deps.changed.mock.calls.map(([id]) => id)).toEqual(['b', 'a']);
	fail = true;
	await prWatch.tick();
	fail = false;
	await prWatch.tick();
	expect(deps.changed.mock.calls.map(([id]) => id)).toEqual(['b', 'a']);
});

it('a failing hand-off to the triggers is ignored: the change is announced and the round goes on', async () => {
	const { watch: prWatch, deps } = watch({
		a: () => snapshot([pr(1)]),
		b: () => snapshot([pr(2)]),
	});
	deps.read.mockImplementation(() => {
		throw new Error('triggers');
	});
	await expect(prWatch.tick()).resolves.toBeUndefined();
	expect(deps.changed.mock.calls.map(([id]) => id)).toEqual(['a', 'b']);
	deps.read.mockImplementation(() => Promise.reject(new Error('async triggers')));
	await expect(prWatch.tick()).resolves.toBeUndefined();
	expect(deps.list).toHaveBeenCalledTimes(4);
});

it('with the module off nothing runs, and turning it off mid-round stops the round', async () => {
	const {
		watch: prWatch,
		deps,
		state,
	} = watch({ a: () => snapshot([pr(1)]), b: () => snapshot([pr(2)]) });
	state.enabled = false;
	await prWatch.tick();
	expect(deps.projects).not.toHaveBeenCalled();
	expect(deps.list).not.toHaveBeenCalled();
	state.enabled = true;
	deps.read.mockImplementationOnce(() => {
		state.enabled = false;
	});
	await prWatch.tick();
	expect(deps.list.mock.calls.map(([id]) => id)).toEqual(['a']);
});

it('a tick while a round runs returns that round instead of starting another', async () => {
	let answer!: (value: PullRequestsSnapshot) => void;
	const { watch: prWatch, deps } = watch({
		a: () => new Promise<PullRequestsSnapshot>((resolve) => (answer = resolve)),
	});
	const first = prWatch.tick(),
		second = prWatch.tick();
	expect(second).toBe(first);
	await vi.waitFor(() => expect(deps.list).toHaveBeenCalledTimes(1));
	answer(snapshot([]));
	await first;
	expect(deps.projects).toHaveBeenCalledTimes(1);
	// The next tick after it ends is a new round.
	const third = prWatch.tick();
	expect(third).not.toBe(first);
	await vi.waitFor(() => expect(deps.list).toHaveBeenCalledTimes(2));
	answer(snapshot([]));
	await third;
});

it('forgets a project that is gone: when it is back, its list is announced again', async () => {
	const a = snapshot([pr(1)]);
	const { watch: prWatch, deps, state } = watch({ a: () => a, b: () => snapshot([]) });
	await prWatch.tick();
	state.projects = ['b'];
	await prWatch.tick();
	state.projects = ['a', 'b'];
	await prWatch.tick();
	expect(deps.changed.mock.calls.map(([id]) => id)).toEqual(['a', 'b', 'a']);
});

it('a project list that cannot be read is an empty round', async () => {
	const { watch: prWatch, deps } = watch({ a: () => snapshot([]) });
	deps.projects.mockRejectedValueOnce(new Error('workspace'));
	await expect(prWatch.tick()).resolves.toBeUndefined();
	expect(deps.list).not.toHaveBeenCalled();
});

it('start runs the first round after a few seconds, then every minute; a second start adds no timers and stop ends them', async () => {
	vi.useFakeTimers();
	const { watch: prWatch, deps } = watch({ a: () => snapshot([]) });
	prWatch.start();
	prWatch.start();
	await vi.advanceTimersByTimeAsync(4_999);
	expect(deps.projects).not.toHaveBeenCalled();
	await vi.advanceTimersByTimeAsync(1);
	expect(deps.projects).toHaveBeenCalledTimes(1);
	await vi.advanceTimersByTimeAsync(60_000 - 5_000);
	expect(deps.projects).toHaveBeenCalledTimes(2);
	await vi.advanceTimersByTimeAsync(60_000);
	expect(deps.projects).toHaveBeenCalledTimes(3);
	prWatch.stop();
	await vi.advanceTimersByTimeAsync(180_000);
	expect(deps.projects).toHaveBeenCalledTimes(3);
});

it('listSignature covers what a window shows and nothing it does not', () => {
	const base = snapshot([pr(1)], { label: 'client', partial: true });
	expect(listSignature(base)).toBe(listSignature(structuredClone(base)));
	expect(listSignature({ ...base, viewer: 'other' })).not.toBe(listSignature(base));
	for (const repo of [
		{ scopeId: 'other' },
		{ label: 'server' },
		{ partial: false },
		{ repository: { name: 'acme/one', url: 'https://github.com/acme/one', defaultBranch: 'main' } },
		{ prs: [pr(1, { title: 'Renamed' })] },
	])
		expect(listSignature({ ...base, repos: [{ ...base.repos[0]!, ...repo }] })).not.toBe(
			listSignature(base)
		);
	// The folder name is not part of the list GitHub answered.
	expect(listSignature({ ...base, repos: [{ ...base.repos[0]!, name: 'renamed' }] })).toBe(
		listSignature(base)
	);
});
