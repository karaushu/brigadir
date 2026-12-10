import { afterEach, expect, it } from 'vitest';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SessionStore, atomicJson } from '@brigadir/persistence';
import type { ReviewComment, TaskKey } from '@brigadir/core';
import {
	acceptFindings,
	arbiterFindingsText,
	findingRule,
	findingsText,
	requestRule,
} from './review-findings';

// spec/reviews#findings: a task's own reviewer runs checks in its synced tree; a crew reviewer's tree is not the worker's change.
it('tells only a reviewer whose tree is the change to run commands there', () => {
	expect(findingRule(true)).toContain('run commands that change no files');
	expect(findingRule(false)).not.toContain('run commands that change no files');
	expect(findingRule(false)).toContain('the files of your own tree are not this change');
	for (const own of [true, false]) expect(findingRule(own)).toContain('is not a finding');
});

// spec/reviews#requests: every code review traces the requests the change adds, whoever the reviewer is.
it('asks every code reviewer to trace the network requests of the change', () => {
	for (const own of [true, false]) {
		const rule = findingRule(own);
		expect(rule).toContain(requestRule);
		expect(rule).toContain('more than three requests at once');
		expect(rule).toContain('name every call site (path:line)');
		expect(rule).toContain('skip this when it touches none');
	}
});

// ── the arbiter (spec/autonomy#disputes) ──────────────────────────────────────

const arbiterCleanup: (() => Promise<unknown>)[] = [];
afterEach(async () => {
	for (const fn of arbiterCleanup.splice(0)) await fn();
});
const finding = (id: string, patch: Partial<ReviewComment> = {}): ReviewComment =>
	({
		id,
		version: 1,
		text: `Finding ${id}`,
		at: '2026-12-10T10:00:00.000Z',
		anchor: {
			scopeId: 's1',
			path: 'src/a.ts',
			side: 'new',
			blob: 'b'.repeat(40),
			start: 3,
			end: 4,
			quote: ['const a = 1;'],
			before: [],
			after: [],
			contextHash: 'h',
			symbolPath: null,
		},
		review: { reviewId: 'r1', round: 1, reviewer: 'Codex', open: 2 },
		...patch,
	}) as ReviewComment;
async function storeWith(comments: ReviewComment[]) {
	const root = await mkdtemp(join(tmpdir(), 'brigadir-arbiter-findings-'));
	arbiterCleanup.push(() => rm(root, { recursive: true, force: true }));
	const repo = join(root, 'repo');
	await mkdir(repo);
	await promisify(execFile)('git', ['init', '-q', '-b', 'main'], { cwd: repo });
	const store = await SessionStore.at(join(root, 'data'));
	const project = await store.addProject(repo);
	const task = await store.createTask(project.id, 'Client screen', 'claude', 'gui', 'Build it');
	const key: TaskKey = { projectId: task.projectId, id: task.id };
	await atomicJson(join(await store.taskDir(key), 'review.json'), {
		schemaVersion: 1,
		notes: [],
		comments,
	});
	const read = async () =>
		JSON.parse(await readFile(join(await store.taskDir(key), 'review.json'), 'utf8'))
			.comments as ReviewComment[];
	return { store, key, read };
}

it('the arbiter’s accept records acceptedBy arbiter and its reason, and resolves the thread', async () => {
	const s = await storeWith([finding('c1'), finding('c2'), finding('c3')]);
	await acceptFindings(
		s.store,
		s.key,
		['c1', 'c2'],
		new Map([
			['c1', 'Style only; the change may ship.'],
			['c2', 'The cache is cleared on logout already.'],
		])
	);
	const [c1, c2, c3] = await s.read();
	expect(c1).toMatchObject({
		resolvedVersion: 1,
		review: {
			accepted: true,
			acceptedBy: 'arbiter',
			acceptedReason: 'Style only; the change may ship.',
		},
	});
	expect(c2!.review).toMatchObject({
		accepted: true,
		acceptedBy: 'arbiter',
		acceptedReason: 'The cache is cleared on logout already.',
	});
	// A finding the arbiter did not accept stays as it was.
	expect(c3!.review!.accepted).toBeUndefined();
	expect(c3!.resolvedVersion).toBeUndefined();
});

it('the person’s Accept records no acceptedBy (spec/reviews#loop)', async () => {
	const s = await storeWith([finding('c1')]);
	await acceptFindings(s.store, s.key, ['c1']);
	const [c1] = await s.read();
	expect(c1!.review).toMatchObject({ accepted: true });
	expect(c1!.review!.acceptedBy).toBeUndefined();
	expect(c1!.review!.acceptedReason).toBeUndefined();
});

it('the batch of findings the arbiter ruled must be fixed carries its reason and offers no objection', () => {
	const text = arbiterFindingsText(
		[finding('c1'), finding('c2')],
		new Map([
			['c1', 'It refetches on every render.'],
			['c2', 'The error is swallowed.'],
		])
	);
	expect(text).toContain('Comment id c1');
	expect(text).toContain('Comment id c2');
	expect(text).toContain("The arbiter's reason: It refetches on every render.");
	expect(text).toContain("The arbiter's reason: The error is swallowed.");
	expect(text).not.toContain('review_reply');
	// The person's batch still offers the objection.
	expect(findingsText([finding('c1')])).toContain('review_reply');
});
