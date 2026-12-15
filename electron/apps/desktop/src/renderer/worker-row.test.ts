import { expect, it } from 'vitest';
import { t, type TaskReviewMember } from '@brigadir/core';
import { currentReviewerRows, reviewCardShown, reviewerState } from './worker-row';

const member = (state: TaskReviewMember['state'], findings = 2): TaskReviewMember => ({
	name: 'Codex 2',
	provider: 'codex',
	taskId: 'r1',
	state,
	findings,
	since: null,
});
const of = (state: TaskReviewMember['state'], findings?: number) =>
	reviewerState({ members: [member(state, findings)] }, 'r1', 'en');

it("a reviewer row says the current review's state, never its task title (spec/reviews#surfaces)", () => {
	expect(of('reading')).toEqual({ state: 'Review' });
	expect(of('findings')).toEqual({ state: '2 findings · waits' });
	expect(of('open', 1)).toEqual({ state: '1 finding open', stateTone: 'amber' });
	expect(of('approved')).toEqual({ state: 'Approved' });
	expect(of('accepted')).toEqual({ state: 'Accepted' });
	expect(of('stopped')).toEqual({ state: 'Review stopped' });
	expect(of('failed')).toEqual({ state: 'Review did not start' });
	expect(reviewerState({ members: [member('accepted')] }, 'r1', 'uk')).toEqual({
		state: 'Прийнято',
	});
	expect(reviewerState({ members: [] }, 'r1', 'en')).toEqual({});
});

it('the reviewer that gave no verdict reads No result, apart from one that did not start (spec/reviews#no-result)', () => {
	for (const locale of ['en', 'uk'] as const) {
		const state = (value: TaskReviewMember['state']) =>
			reviewerState({ members: [member(value)] }, 'r1', locale);
		// The red tone is what the sidebar turns into the failed glyph: the reviewer's own task ended its turns by itself.
		expect(state('no-result'), locale).toEqual({
			state: t(locale, 'No result'),
			stateTone: 'red',
		});
		// Only the silent reviewer is red: one that did not start or was stopped keeps its own glyph.
		expect(state('failed'), locale).toEqual({ state: t(locale, 'Review did not start') });
		expect(state('stopped'), locale).toEqual({ state: t(locale, 'Review stopped') });
	}
	expect(t('uk', 'No result')).not.toBe(t('en', 'No result'));
});

it("only the current review's reviewers keep rows; workers stay (spec/reviews#surfaces)", () => {
	const row = (id: string, reviewer?: true) => ({
		task: { id, projectId: 'p', title: id, status: 'done' as const },
		...(reviewer ? { reviewer } : {}),
	});
	const rows = [row('w'), row('r1', true), row('r2', true)];
	expect(currentReviewerRows(rows, [{ taskId: 'r2' }]).map((item) => item.task.id)).toEqual([
		'w',
		'r2',
	]);
	// A review that did not start counts no reviewer: an earlier one's rows go.
	expect(currentReviewerRows(rows, []).map((item) => item.task.id)).toEqual(['w']);
});

it('a solo task keeps its reviewer card only while the current review counts reviewers (spec/reviews#surfaces)', () => {
	const reviewerRow = { task: { id: 'r1' }, reviewer: true };
	// The last review did not start: no reviewer counted, no card with `0`.
	expect(reviewCardShown({}, currentReviewerRows([], []))).toBe(false);
	expect(reviewCardShown({}, [reviewerRow])).toBe(true);
	// A crew's card stays without rows.
	expect(reviewCardShown({ crew: {} }, [])).toBe(true);
});
