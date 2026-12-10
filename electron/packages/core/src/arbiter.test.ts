import { describe, expect, it } from 'vitest';
import {
	isArbiterRuling,
	isTaskReviewArbiter,
	parseRulings,
	resolveArbiter,
	rulingSummary,
	rulingTitle,
} from './arbiter';
import { autonomyReturnReasons } from './autonomy';
import { taskActions, reviewerActions } from './action-agents';
import { isSessionEvent } from './event-validation';
import { t } from './messages';
import type { AgentProviderId } from './settings';

/** Tests written from spec/autonomy#arbiter and its subsections, not from the implementation. */
const providers: readonly AgentProviderId[] = ['claude', 'codex'];
const all = { claude: true, codex: true };
const base = {
	providers,
	enabled: all,
	ready: all as Partial<Record<AgentProviderId, boolean>>,
	override: null,
	defaults: {
		claude: { model: 'claude-default', effort: 'medium' },
		codex: { model: 'codex-default', effort: 'high' },
	},
};

describe('who arbitrates (spec/autonomy#arbiter-who)', () => {
	it('1. the setting wins when set, whoever the sides are', () => {
		const choice = resolveArbiter({
			...base,
			author: 'claude',
			reviewer: 'codex',
			override: { provider: 'claude', model: 'opus-x', effort: 'low' },
		});
		expect(choice).toMatchObject({
			provider: 'claude',
			model: 'opus-x',
			effort: 'low',
			source: 'setting',
		});
	});
	it('2. otherwise a provider other than both the author’s and the reviewer’s, with its defaults', () => {
		// The reviewer ran a fresh session on the author's provider: the other provider is neither side.
		const choice = resolveArbiter({ ...base, author: 'claude', reviewer: 'claude' });
		expect(choice).toEqual({
			provider: 'codex',
			model: 'codex-default',
			effort: 'high',
			source: 'other',
		});
	});
	it('3. otherwise a provider other than the author’s', () => {
		const choice = resolveArbiter({ ...base, author: 'claude', reviewer: 'codex' });
		expect(choice).toMatchObject({ provider: 'codex', source: 'author-other' });
		expect(choice).not.toMatchObject({ provider: 'claude' });
	});
	it('4. otherwise a fresh session on the reviewer’s provider', () => {
		const choice = resolveArbiter({
			...base,
			author: 'claude',
			reviewer: 'claude',
			ready: { claude: true, codex: false },
		});
		expect(choice).toEqual({
			provider: 'claude',
			model: 'claude-default',
			effort: 'medium',
			source: 'reviewer',
		});
	});
	it('a provider other than the author’s that is disabled or signed out is not taken by rules 2 and 3', () => {
		expect(
			resolveArbiter({
				...base,
				author: 'claude',
				reviewer: 'claude',
				enabled: { claude: true, codex: false },
			})
		).toMatchObject({ provider: 'claude', source: 'reviewer' });
	});
	it('5. otherwise nobody: the failure text starts with `No arbiter is available:`', () => {
		// A worker's question no reviewer asked, and nobody else signed in.
		const none = resolveArbiter({
			...base,
			author: 'claude',
			reviewer: null,
			ready: { claude: true, codex: false },
		});
		expect(none).toHaveProperty('failure');
		const failure = (none as { failure: string }).failure;
		expect(failure.startsWith('No arbiter is available: ')).toBe(true);
		expect(failure).toBe('No arbiter is available: no agent is signed in.');
	});
	it('a provider that cannot read now (skip) is passed over, the setting’s too', () => {
		// The setting's provider is out of usage: the rules below decide.
		expect(
			resolveArbiter({
				...base,
				author: 'claude',
				reviewer: 'claude',
				override: { provider: 'codex', model: 'm', effort: null },
				skip: ['codex'],
			})
		).toMatchObject({ provider: 'claude', source: 'reviewer' });
		// Rule 2's provider is passed over.
		expect(
			resolveArbiter({ ...base, author: 'claude', reviewer: 'claude', skip: ['codex'] })
		).toMatchObject({ provider: 'claude', source: 'reviewer' });
		// Everyone is passed over: nobody, and the reason says why (spec/reviews#who).
		const none = resolveArbiter({
			...base,
			author: 'claude',
			reviewer: 'claude',
			skip: ['claude', 'codex'],
		});
		expect(none).toEqual({
			failure: 'No arbiter is available: every agent is out of usage or failed to start.',
		});
	});
});

describe('the ruling (spec/autonomy#arbiter-ruling)', () => {
	const ruling = (findingId: string, value: 'fix' | 'accept' = 'fix', reason = 'Real defect.') => ({
		findingId,
		ruling: value,
		reason,
	});
	it('takes one fix or accept with a reason per open finding', () => {
		expect(parseRulings([ruling('c1'), ruling('c2', 'accept', 'Harmless.')], ['c1', 'c2'])).toEqual(
			[ruling('c1'), ruling('c2', 'accept', 'Harmless.')]
		);
	});
	it('refuses a ruling on a finding that is not open in this review, in the spec’s words', () => {
		expect(() => parseRulings([ruling('c1'), ruling('c9')], ['c1'])).toThrow(
			'c9 is not an open finding of this review.'
		);
	});
	it('refuses a call that leaves an open finding without a ruling, naming the ids', () => {
		expect(() => parseRulings([ruling('c1')], ['c1', 'c2', 'c3'])).toThrow(
			'Rule on every open finding: c2, c3.'
		);
		expect(() => parseRulings([], ['c1'])).toThrow('Rule on every open finding: c1.');
	});
	it('takes only fix or accept', () => {
		expect(() =>
			parseRulings([{ findingId: 'c1', ruling: 'reject', reason: 'No.' }], ['c1'])
		).toThrow();
		expect(() => parseRulings([{ findingId: 'c1', reason: 'No.' }], ['c1'])).toThrow();
	});
	it('takes a reason of 1–1000 characters', () => {
		expect(parseRulings([ruling('c1', 'fix', 'x')], ['c1'])).toHaveLength(1);
		expect(parseRulings([ruling('c1', 'fix', 'x'.repeat(1000))], ['c1'])).toHaveLength(1);
		expect(() => parseRulings([ruling('c1', 'fix', '')], ['c1'])).toThrow();
		expect(() => parseRulings([ruling('c1', 'fix', 'x'.repeat(1001))], ['c1'])).toThrow();
		expect(() => parseRulings([{ findingId: 'c1', ruling: 'fix' }], ['c1'])).toThrow();
	});
	it('isArbiterRuling: the same shape, one ruling', () => {
		expect(isArbiterRuling(ruling('c1'))).toBe(true);
		expect(isArbiterRuling(ruling('c1', 'accept', 'x'.repeat(1000)))).toBe(true);
		expect(isArbiterRuling(ruling('c1', 'fix', ''))).toBe(false);
		expect(isArbiterRuling(ruling('c1', 'fix', 'x'.repeat(1001)))).toBe(false);
		expect(isArbiterRuling({ ...ruling('c1'), ruling: 'maybe' })).toBe(false);
		expect(isArbiterRuling({ ruling: 'fix', reason: 'r' })).toBe(false);
		expect(isArbiterRuling(null)).toBe(false);
	});
});

describe('the decision row (spec/autonomy#rows, spec/autonomy#decisions)', () => {
	it('summarizes a ruling as `arbiter · <provider> · fix 2 · accept 1`', () => {
		const rulings = [{ ruling: 'fix' }, { ruling: 'accept' }, { ruling: 'fix' }] as const;
		expect(rulingSummary('arbiter · codex', rulings)).toBe('arbiter · codex · fix 2 · accept 1');
		// The arbiter's name `Arbiter · Codex` reads the same in the row.
		expect(rulingSummary('Arbiter · Codex', rulings)).toBe('arbiter · codex · fix 2 · accept 1');
	});
	it('`the arbiter failed` is a reason a point goes back to the person (spec/autonomy#decisions)', () => {
		expect(autonomyReturnReasons).toContain('no-arbiter');
		expect(autonomyReturnReasons).toContain('arbiter-failed');
	});
	it('the arbiter’s row words have Ukrainian text (rule 8)', () => {
		for (const key of [
			'the arbiter failed',
			'arbiter reading',
			'cancelled by you',
			'answered by the arbiter',
		] as const) {
			expect(t('uk', key), key).toBeTruthy();
			expect(t('uk', key), key).not.toBe(key);
		}
	});
});

describe('the review keeps the arbiter’s latest round (spec/reviews#data)', () => {
	const round = { round: 2, state: 'reading', at: '2026-12-10T10:00:00.000Z' };
	it('accepts each state, with an optional name, provider and failure', () => {
		for (const state of ['reading', 'ruled', 'failed', 'cancelled'])
			expect(isTaskReviewArbiter({ ...round, state }), state).toBe(true);
		expect(
			isTaskReviewArbiter({
				...round,
				state: 'failed',
				name: 'Arbiter · Codex',
				provider: 'codex',
				failure: 'No arbiter is available: no agent is signed in.',
			})
		).toBe(true);
	});
	it('refuses other states, providers and a missing round or time', () => {
		expect(isTaskReviewArbiter({ ...round, state: 'started' })).toBe(false);
		expect(isTaskReviewArbiter({ ...round, provider: 'gemini' })).toBe(false);
		expect(isTaskReviewArbiter({ state: 'reading', at: round.at })).toBe(false);
		expect(isTaskReviewArbiter({ round: 2, state: 'reading' })).toBe(false);
		expect(isTaskReviewArbiter({ ...round, failure: 'x'.repeat(2001) })).toBe(false);
	});
});

describe('the journal (spec/autonomy#data)', () => {
	const id = 'review-1';
	const arbiter = (patch: Record<string, unknown> = {}) => ({
		kind: 'task-review.arbiter',
		id,
		point: 'pre-pr',
		state: 'started',
		arbiter: 'Arbiter · Codex',
		provider: 'codex',
		...patch,
	});
	it('`task-review.arbiter` validates in each state, with rulings and a failure', () => {
		for (const state of ['started', 'ruled', 'failed', 'cancelled'])
			expect(isSessionEvent(arbiter({ state })), state).toBe(true);
		expect(
			isSessionEvent(
				arbiter({
					state: 'ruled',
					rulings: [
						{ findingId: 'c1', ruling: 'fix', reason: 'Breaks the cache.' },
						{ findingId: 'c2', ruling: 'accept', reason: 'Style only.' },
					],
				})
			)
		).toBe(true);
		expect(isSessionEvent(arbiter({ point: 'plan', state: 'failed', failure: 'Stopped.' }))).toBe(
			true
		);
	});
	it('a `ruled` round’s rulings carry `title`: the finding’s text on one line, up to 200 characters (spec/autonomy#data)', () => {
		const ruled = (title: unknown) =>
			isSessionEvent(
				arbiter({
					state: 'ruled',
					rulings: [{ findingId: 'c1', ruling: 'fix', reason: 'Breaks the cache.', title }],
				})
			);
		expect(ruled('Refetches on focus')).toBe(true);
		expect(ruled('x'.repeat(200))).toBe(true);
		expect(ruled('x'.repeat(201))).toBe(false);
		expect(ruled('two\nlines')).toBe(false);
		expect(ruled('')).toBe(false);
		expect(ruled('   ')).toBe(false);
		expect(ruled(7)).toBe(false);
		// A journal from before `title` stays valid.
		expect(isArbiterRuling({ findingId: 'c1', ruling: 'accept', reason: 'Style.' })).toBe(true);
	});
	it('rulingTitle makes the finding’s text one line of at most 200 characters, none for an empty text', () => {
		expect(rulingTitle('  Refetches\non   focus ')).toBe('Refetches on focus');
		expect(rulingTitle('x'.repeat(200))).toBe('x'.repeat(200));
		const long = rulingTitle(`${'word '.repeat(80)}end`)!;
		expect(long.length).toBeLessThanOrEqual(200);
		expect(long).not.toMatch(/[\r\n]/);
		expect(isArbiterRuling({ findingId: 'c1', ruling: 'fix', reason: 'r', title: long })).toBe(
			true
		);
		expect(rulingTitle('')).toBeUndefined();
		expect(rulingTitle('  \n ')).toBeUndefined();
		expect(rulingTitle(null)).toBeUndefined();
		expect(rulingTitle(undefined)).toBeUndefined();
	});
	it('`task-review.arbiter` refuses bad shapes', () => {
		expect(isSessionEvent(arbiter({ state: 'reading' }))).toBe(false);
		expect(isSessionEvent(arbiter({ provider: 'gemini' }))).toBe(false);
		expect(isSessionEvent(arbiter({ point: 'somewhere' }))).toBe(false);
		expect(isSessionEvent(arbiter({ arbiter: undefined }))).toBe(false);
		expect(isSessionEvent(arbiter({ id: undefined }))).toBe(false);
		expect(
			isSessionEvent(
				arbiter({ state: 'ruled', rulings: [{ findingId: 'c1', ruling: 'drop', reason: 'r' }] })
			)
		).toBe(false);
		expect(
			isSessionEvent(
				arbiter({ state: 'ruled', rulings: [{ findingId: 'c1', ruling: 'fix', reason: '' }] })
			)
		).toBe(false);
		expect(isSessionEvent(arbiter({ state: 'failed', failure: 'x'.repeat(2001) }))).toBe(false);
	});
	it('`autonomy.returned` takes `no-arbiter` and `arbiter-failed`; an unknown reason is refused', () => {
		for (const reason of ['no-arbiter', 'arbiter-failed'])
			for (const point of ['codeDisputes', 'planDisputes', 'workerQuestions'])
				expect(
					isSessionEvent({
						kind: 'autonomy.returned',
						point,
						level: 'light',
						reason,
						ref: { kind: 'review', id },
					}),
					`${point} ${reason}`
				).toBe(true);
		expect(
			isSessionEvent({
				kind: 'autonomy.returned',
				point: 'codeDisputes',
				level: 'full',
				reason: 'arbiter-failed',
			})
		).toBe(true);
		expect(
			isSessionEvent({
				kind: 'autonomy.returned',
				point: 'codeDisputes',
				level: 'light',
				reason: 'arbiter-tired',
			})
		).toBe(false);
	});
	it('`autonomy.decided` by the arbiter with a review ref and its findings validates', () => {
		expect(
			isSessionEvent({
				kind: 'autonomy.decided',
				point: 'codeDisputes',
				by: 'arbiter',
				level: 'light',
				summary: 'arbiter · codex · fix 2 · accept 1',
				ref: { kind: 'review', id, findings: ['c1', 'c2', 'c3'] },
			})
		).toBe(true);
	});
	it('`crew.question.resolved` takes `answeredBy: arbiter` (spec/crew#ask-foreman)', () => {
		const resolved = (answeredBy: unknown) => ({
			kind: 'crew.question.resolved',
			id: 'q1',
			answer: 'Keep the alias.',
			answeredBy,
		});
		for (const by of ['foreman', 'human', 'arbiter', null])
			expect(isSessionEvent(resolved(by)), String(by)).toBe(true);
		expect(isSessionEvent(resolved('reviewer'))).toBe(false);
	});
});

describe('the setting (spec/autonomy#arbiter-who)', () => {
	it('`arbiter` is an action of Customize per action ▸ Reviews', () => {
		expect(taskActions).toContain('arbiter');
		expect(reviewerActions).toContain('arbiter');
	});
});
