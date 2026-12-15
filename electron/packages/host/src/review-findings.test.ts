import { afterEach, expect, it } from 'vitest';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SessionStore, atomicJson } from '@brigadir/persistence';
import type { EventRecord, ReviewComment, SessionEvent, TaskKey } from '@brigadir/core';
import {
	acceptFindings,
	arbiterFindingsText,
	checkProgress,
	findingRule,
	findingsText,
	pointerText,
	requestRule,
	verdictReminder,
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

// ── a check in its reviewer's journal (spec/crew#reviewer, spec/crew#no-verdict) ──

/** A journal: the events in order, numbered from 1 as the task journal numbers them. */
const journal = (...events: SessionEvent[]): EventRecord[] =>
	events.map((event, index) => ({
		schemaVersion: 1,
		seq: index + 1,
		at: '2026-12-10T10:00:00.000Z',
		event,
	}));
/** The same journal with more events after it. */
const then = (records: EventRecord[], ...events: SessionEvent[]) =>
	journal(...records.map((record) => record.event), ...events);
const checkText = (reviewId: string) =>
	`Check task t1 of \`Developer\` (reviewId ${reviewId}, round 1 of 2).\nRead the report.`;
const started = (text: string): SessionEvent => ({ kind: 'turn.started', text });
const completed = (reason = 'end_turn'): SessionEvent => ({ kind: 'turn.completed', reason });
const failed: SessionEvent = { kind: 'session.failed', message: 'The agent stopped' };
const stopped: SessionEvent = { kind: 'host.stopped', reason: 'signal' };
const queued = (id: string, text: string): SessionEvent =>
	({
		kind: 'prompt.queued',
		prompt: { id, command: { kind: 'prompt', text }, attachments: [] },
	}) as SessionEvent;

it('a check that never reached its reviewer has no sends, no end and no running turn (spec/crew#reviewer)', () => {
	expect(checkProgress([], 'r1')).toEqual({
		sends: 0,
		queued: false,
		end: null,
		silent: 0,
		busy: false,
	});
	// Turns of the reviewer that are not this check do not count as its sends.
	expect(
		checkProgress(
			journal(started('Wait for a report.'), completed(), started(checkText('r2'))),
			'r1'
		)
	).toMatchObject({ sends: 0, end: null, silent: 0 });
});

it('a check whose turn still runs has no end and keeps the reviewer busy (spec/crew#reviewer)', () => {
	expect(checkProgress(journal(started(checkText('r1'))), 'r1')).toEqual({
		sends: 1,
		queued: false,
		end: null,
		silent: 0,
		busy: true,
	});
});

it('a turn that ended by itself is silence, whatever its stop reason but cancelled (spec/crew#no-verdict)', () => {
	for (const reason of ['end_turn', 'max_tokens', 'refusal'])
		expect(checkProgress(journal(started(checkText('r1')), completed(reason)), 'r1')).toEqual({
			sends: 1,
			queued: false,
			end: 'silent',
			silent: 1,
			busy: false,
		});
});

it('a turn that was cancelled, failed or cut off with its host is lost, never silence (spec/crew#reviewer)', () => {
	for (const end of [completed('cancelled'), failed, stopped])
		expect(checkProgress(journal(started(checkText('r1')), end), 'r1')).toEqual({
			sends: 1,
			queued: false,
			end: 'lost',
			silent: 0,
			busy: false,
		});
});

it('reads the end of the last turn of the check and counts every turn that ended by itself (spec/crew#no-verdict)', () => {
	const silentThenLost = journal(
		started(checkText('r1')),
		completed(),
		started(checkText('r1')),
		completed('cancelled')
	);
	expect(checkProgress(silentThenLost, 'r1')).toMatchObject({ sends: 2, end: 'lost', silent: 1 });
	const lostThenSilent = journal(
		started(checkText('r1')),
		stopped,
		started(checkText('r1')),
		completed()
	);
	expect(checkProgress(lostThenSilent, 'r1')).toMatchObject({ sends: 2, end: 'silent', silent: 1 });
	const lostThenRunning = journal(started(checkText('r1')), failed, started(checkText('r1')));
	expect(checkProgress(lostThenRunning, 'r1')).toMatchObject({
		sends: 2,
		end: null,
		silent: 0,
		busy: true,
	});
	// Another check of the same reviewer, before or after, changes nothing for this one.
	const between = journal(
		started(checkText('r0')),
		completed(),
		started(checkText('r1')),
		completed('cancelled'),
		started(checkText('r2')),
		completed()
	);
	expect(checkProgress(between, 'r1')).toMatchObject({ sends: 1, end: 'lost', silent: 0 });
	expect(checkProgress(between, 'r2')).toMatchObject({ sends: 1, end: 'silent', silent: 1 });
});

it('the reminder’s turn is a turn of the check: a second silent end is counted (spec/crew#no-verdict)', () => {
	for (const plan of [false, true]) {
		const reminded = journal(
			started(checkText('r1')),
			completed(),
			started(verdictReminder('r1', 't1', plan))
		);
		expect(checkProgress(reminded, 'r1')).toMatchObject({
			sends: 2,
			end: null,
			silent: 1,
			busy: true,
		});
		expect(checkProgress(then(reminded, completed()), 'r1')).toMatchObject({
			sends: 2,
			end: 'silent',
			silent: 2,
			busy: false,
		});
	}
});

it('a check waits in the queue until it starts or is taken out (spec/crew#reviewer)', () => {
	const waiting = journal(started('Wait for a report.'), queued('q1', checkText('r1')));
	expect(checkProgress(waiting, 'r1')).toMatchObject({ sends: 0, queued: true, end: null });
	// Another check in the queue is not this one.
	expect(checkProgress(waiting, 'r2')).toMatchObject({ sends: 0, queued: false });
	// Taken out of the queue unread.
	expect(checkProgress(then(waiting, { kind: 'prompt.removed', id: 'q1' }), 'r1')).toMatchObject({
		sends: 0,
		queued: false,
	});
	// Removing another prompt leaves it waiting.
	expect(checkProgress(then(waiting, { kind: 'prompt.removed', id: 'q2' }), 'r1')).toMatchObject({
		queued: true,
	});
	// The queued check started: it no longer waits.
	expect(
		checkProgress(
			journal(queued('q1', checkText('r1')), started(checkText('r1')), completed('cancelled')),
			'r1'
		)
	).toMatchObject({ sends: 1, queued: false, end: 'lost' });
	// Sent again after a lost turn and waiting behind another turn.
	expect(
		checkProgress(
			journal(
				started(checkText('r1')),
				completed('cancelled'),
				started('What did you find?'),
				queued('q2', checkText('r1'))
			),
			'r1'
		)
	).toMatchObject({ sends: 1, queued: true, end: 'lost', busy: true });
	// The reminder waits in the queue the same way.
	expect(
		checkProgress(
			journal(
				started(checkText('r1')),
				completed(),
				queued('q3', verdictReminder('r1', 't1', false))
			),
			'r1'
		)
	).toMatchObject({ sends: 1, queued: true, end: 'silent', silent: 1 });
});

it('the reviewer is busy while its newest turn of any kind has no end (spec/crew#no-verdict)', () => {
	// The check ended by itself and the person writes in the reviewer's chat.
	const chatting = journal(started(checkText('r1')), completed(), started('What did you find?'));
	expect(checkProgress(chatting, 'r1')).toMatchObject({
		sends: 1,
		end: 'silent',
		silent: 1,
		busy: true,
	});
	for (const end of [completed(), completed('cancelled'), failed, stopped])
		expect(checkProgress(then(chatting, end), 'r1')).toMatchObject({
			sends: 1,
			end: 'silent',
			silent: 1,
			busy: false,
		});
});

it('the reminder carries the check’s mark and names the verdict tools of its review (spec/crew#no-verdict)', () => {
	const code = verdictReminder('r-42', 'task-7', false);
	expect(code).toContain('(reviewId r-42');
	expect(code).toContain('task-7');
	expect(code).toContain('approve');
	expect(code).toContain('submit_review');
	expect(code).not.toContain('submit_plan_review');
	const plan = verdictReminder('r-42', 'task-7', true);
	expect(plan).toContain('(reviewId r-42');
	expect(plan).toContain('task-7');
	expect(plan).toContain('approve');
	expect(plan).toContain('submit_plan_review');
	expect(plan).not.toContain('submit_review');
});

it('a submodule pointer reads as the one line git prints for it (spec/crew#reports)', () => {
	const commit = 'c'.repeat(40);
	expect(pointerText(commit)).toBe(`Subproject commit ${commit}`);
});
