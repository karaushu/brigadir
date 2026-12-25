import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import type { PullRequestSummary, PullRequestsSnapshot } from '@brigadir/core';
import { PRLaterStore } from './pr-later';

let dir: string;
beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), 'brigadir-pr-later-'));
});
afterEach(() => rm(dir, { recursive: true, force: true }));

const pr = (number: number, headSha = 'abc1234') =>
	({
		number,
		url: `https://github.com/fixture/repo/pull/${number}`,
		headSha,
		state: 'OPEN',
	}) as PullRequestSummary;
const list = (...prs: PullRequestSummary[]) =>
	({
		auth: 'ready',
		viewer: 'me',
		repos: [{ scopeId: 'root', name: '.', repository: null, prs, error: null }],
	}) as PullRequestsSnapshot;
const marked = (value: PullRequestsSnapshot) =>
	value.repos[0]!.prs.filter((item) => item.later).map((item) => item.number);

it('marks a put-off PR in the lists until a push, the time or «Bring back» (spec/pull-requests-and-ci#pr-later)', async () => {
	let now = new Date(2026, 11, 10, 12).getTime();
	const store = new PRLaterStore(dir, () => now),
		shared = list(pr(1), pr(2));
	expect(await store.mark(shared)).toBe(shared);
	await store.set(pr(1), true);
	await store.set(pr(2), true);
	expect(marked(await store.mark(shared))).toEqual([1, 2]);
	// The read list is shared with other readers and is not changed.
	expect(marked(shared)).toEqual([]);
	expect(marked(await store.mark(list(pr(1, 'def5678'), pr(2))))).toEqual([2]);
	await store.set(pr(2), false);
	expect(marked(await store.mark(shared))).toEqual([1]);
	// It outlives a restart, and what is over leaves the file with the next change.
	expect(marked(await new PRLaterStore(dir, () => now).mark(shared))).toEqual([1]);
	now = new Date(2026, 11, 11, 5).getTime();
	expect(marked(await store.mark(shared))).toEqual([]);
	await store.set(pr(2), true);
	expect(Object.keys(JSON.parse(await readFile(join(dir, 'pr-later.json'), 'utf8')).items)).toEqual(
		[pr(2).url]
	);
});
