import { expect, it } from 'vitest';
import {
	crewReportDone,
	crewReviewRounds,
	crewReviewStep,
	isCrewPartBrief,
	isCrewTurnMarker,
	isCrewWorkerRecord,
	isReviewRun,
} from './crew-runtime';
import { isSessionEvent } from './event-validation';

const record = {
	taskId: 'task-1',
	nodeId: 'developer',
	name: 'Developer',
	title: 'Client details',
	createdAt: '2026-01-01T00:00:00.000Z',
	planPartId: null,
};

const run = {
	reviewId: 'r1',
	taskId: 'task-1',
	nodeId: 'developer',
	name: 'Developer',
	title: 'Client details',
	reportSeq: 3,
	reportHash: 'h',
	scopeSnapshots: [],
	round: 1,
	reviewerNodeIds: ['reviewer'],
	dispatched: [],
	verdicts: [],
	state: 'comments',
	createdAt: '2026-01-01T00:00:00.000Z',
};

it('loads a worker record written before the part kept its prompt and rounds, and checks the new fields (spec/crew#files)', () => {
	expect(isCrewWorkerRecord(record)).toBe(true);
	expect(isCrewWorkerRecord({ ...record, rounds: 2, limitTold: true })).toBe(true);
	expect(isCrewWorkerRecord({ ...record, rounds: -1 })).toBe(false);
	expect(isCrewWorkerRecord({ ...record, rounds: 1.5 })).toBe(false);
	expect(isCrewWorkerRecord({ ...record, limitTold: 'yes' })).toBe(false);
	expect(isReviewRun(run)).toBe(true);
	expect(isReviewRun({ ...run, part: 2 })).toBe(true);
	expect(isReviewRun({ ...run, part: 0 })).toBe(false);
});

it('loads a worker record written before standby, and accepts `standby` only as true (spec/reviews#standby)', () => {
	expect(isCrewWorkerRecord(record)).toBe(true);
	expect(isCrewWorkerRecord({ ...record, standby: true })).toBe(true);
	for (const standby of [false, 'true', 1, null])
		expect(isCrewWorkerRecord({ ...record, standby })).toBe(false);
});

it('loads a review run written before reviewers were reminded, and checks the reminded reviewers (spec/crew#no-verdict)', () => {
	expect(isReviewRun(run)).toBe(true);
	expect(isReviewRun({ ...run, reminded: [] })).toBe(true);
	expect(isReviewRun({ ...run, dispatched: ['reviewer'], reminded: ['reviewer'] })).toBe(true);
	expect(
		isReviewRun({
			...run,
			reviewerNodeIds: ['reviewer', 'second'],
			reminded: ['reviewer', 'second'],
		})
	).toBe(true);
	for (const reminded of [
		'reviewer',
		{ reviewer: true },
		true,
		1,
		null,
		[1],
		['reviewer', null],
		[''],
		[{}],
	])
		expect(isReviewRun({ ...run, reminded })).toBe(false);
});

it('calls a report done only when the task is done after an end_turn (spec/crew#reports)', () => {
	expect(crewReportDone('done', 'end_turn')).toBe(true);
	expect(crewReportDone('done', 'max_tokens')).toBe(false);
	expect(crewReportDone('done', 'max_turn_requests')).toBe(false);
	expect(crewReportDone('done', 'refusal')).toBe(false);
	expect(crewReportDone('interrupted', 'cancelled')).toBe(false);
	expect(crewReportDone('rate-limited', 'end_turn')).toBe(false);
	expect(crewReportDone('needs-you', 'end_turn')).toBe(false);
	expect(crewReportDone('failed', null)).toBe(false);
});

it('opens a round while the part has rounds left, tells the parent once at the limit, and sends the rest up (spec/crew#review-limit)', () => {
	const step = (rounds: number, limitTold = false, done = true, files = 1) =>
		crewReviewStep({ done, files, rounds, limitTold });
	expect(crewReviewRounds).toBe(2);
	expect(step(0)).toBe('review');
	expect(step(1)).toBe('review');
	expect(step(2)).toBe('limit');
	expect(step(3)).toBe('limit');
	expect(step(3, true)).toBe('report');
	expect(step(0, false, false)).toBe('report');
	expect(step(0, false, true, 0)).toBe('report');
	// A report that is not done spends nothing, even past the limit.
	expect(step(5, false, false)).toBe('report');
});

it('checks the part brief a member keeps for its reviewers (spec/crew#workers)', () => {
	const brief = { schemaVersion: 1, part: 2, prompt: 'Build it.' };
	expect(isCrewPartBrief(brief)).toBe(true);
	expect(isCrewPartBrief({ ...brief, acceptance: 'Tests pass.', clipped: true })).toBe(true);
	expect(isCrewPartBrief({ ...brief, prompt: 'x'.repeat(100_001) })).toBe(false);
	expect(isCrewPartBrief({ ...brief, acceptance: 'x'.repeat(20_001) })).toBe(false);
	expect(isCrewPartBrief({ ...brief, part: 0 })).toBe(false);
});

it('the pr-commits turn marker carries the PR and the two heads (spec/pull-requests-and-ci#review-watch)', () => {
	const marker = { kind: 'pr-commits', pr: 7, from: 'abcdef1', to: '1234567890abcdef' };
	expect(isCrewTurnMarker(marker)).toBe(true);
	expect(isCrewTurnMarker({ ...marker, from: 'a'.repeat(40), to: 'b'.repeat(64) })).toBe(true);
	for (const bad of [
		{ kind: 'pr-commits' },
		{ ...marker, pr: 0 },
		{ ...marker, pr: '7' },
		{ ...marker, pr: 1.5 },
		{ ...marker, from: 'abc' },
		{ ...marker, from: 'ABCDEF1' },
		{ ...marker, to: 'main' },
		{ ...marker, to: 'b'.repeat(65) },
		{ kind: 'pr-commits', pr: 7, from: 'abcdef1' },
		{ ...marker, extra: true },
	])
		expect(isCrewTurnMarker(bad)).toBe(false);
	expect(isSessionEvent({ kind: 'turn.started', text: 'Review', crew: marker })).toBe(true);
	expect(
		isSessionEvent({ kind: 'turn.started', text: 'Review', crew: { ...marker, to: 'nope' } })
	).toBe(false);
});
