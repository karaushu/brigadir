import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { t, type Locale, type UserQuestion } from '@brigadir/core';
import { AutonomyRow, AutonomyStartRow, type AutonomyFact } from './AutonomyRow';
import { GaugeGlyph, Glyph } from './ui/Glyph';
import { Question } from './ui/SessionInputs';

const row = (event: AutonomyFact, locale: Locale = 'en', open = false) =>
	renderToStaticMarkup(
		<AutonomyRow event={event} agent="Codex" locale={locale} open={open} onToggle={() => {}} />
	);
/** The row's text without tags and entities, as it reads. */
const text = (html: string) =>
	html
		.replace(/<[^>]+>/g, ' ')
		.replace(/&#x27;/g, "'")
		.replace(/&amp;/g, '&')
		.replace(/\s+/g, ' ')
		.trim();
const decided = (patch: Record<string, unknown>): AutonomyFact => ({
	kind: 'autonomy.decided',
	point: 'plan',
	by: 'host',
	level: 'full',
	summary: 'after the plan review',
	ref: { kind: 'plan', id: 'plan-1' },
	...patch,
});

describe('the gauge glyph (spec/autonomy#tile)', () => {
	it('is its own drawing, `data-glyph="gauge"`, at any share', () => {
		for (const share of [0, 0.2, 0.6, 1, 3 / 11]) {
			const html = renderToStaticMarkup(<GaugeGlyph size={16} share={share} />);
			expect(html).toContain('data-glyph="gauge"');
			expect(html).toContain('width="16"');
		}
		expect(renderToStaticMarkup(<Glyph name="gauge" size={13} />)).toContain('data-glyph="gauge"');
	});
	it('has no accent arc at Off and the filled arc in the accent above it', () => {
		expect(renderToStaticMarkup(<GaugeGlyph size={18} share={0} />)).not.toContain('--accent');
		for (const share of [0.2, 0.6, 1, 1 / 11])
			expect(renderToStaticMarkup(<GaugeGlyph size={18} share={share} />)).toContain(
				'var(--accent)'
			);
	});
	it('draws a different needle for each share', () => {
		const needles = [0, 0.2, 0.6, 1].map((share) =>
			renderToStaticMarkup(<GaugeGlyph size={18} share={share} />)
		);
		expect(new Set(needles).size).toBe(4);
	});
});

describe('the chat rows of autonomy (spec/autonomy#rows)', () => {
	it('a decision is a service row with the gauge glyph', () => {
		const html = row(decided({}));
		expect(html).toContain('data-glyph="gauge"');
		expect(html).toContain('data-autonomy-row="decided"');
	});
	it('plan approval: `plan approved by Brigadir · after the plan review`', () => {
		const html = text(row(decided({})));
		expect(html).toContain('plan approved by Brigadir');
		expect(html).toContain('after the plan review');
		expect(html.indexOf('plan approved by Brigadir')).toBeLessThan(
			html.indexOf('after the plan review')
		);
		expect(text(row(decided({}), 'uk'))).toContain(t('uk', 'plan approved by Brigadir'));
	});
	it('open findings: the arbiter’s row', () => {
		const html = text(
			row(
				decided({
					point: 'codeDisputes',
					by: 'arbiter',
					level: 'medium',
					summary: 'Codex · fix 2 · accept 1',
					ref: { kind: 'review', id: 'review-1', findings: ['f1', 'f2', 'f3'] },
				})
			)
		);
		expect(html).toMatch(/^arbiter\b/);
		expect(html).toContain('fix 2 · accept 1');
	});
	it('hiring and a model: `hired by Brigadir`, `chosen by Brigadir`', () => {
		expect(
			text(row(decided({ point: 'hire', summary: '2 workers', ref: { kind: 'hire', id: 'h' } })))
		).toContain('hired by Brigadir');
		expect(
			text(row(decided({ point: 'model', summary: 'gpt-5', ref: { kind: 'model', id: 'm' } })))
		).toContain('chosen by Brigadir');
	});
	it('a worker’s question, the pull request, CI and the budget have their words', () => {
		expect(
			text(
				row(
					decided({
						point: 'workerQuestions',
						by: 'arbiter',
						summary: 'Developer',
						ref: { kind: 'workerQuestion', id: 'q' },
					})
				)
			)
		).toContain('arbiter answered');
		expect(
			text(
				row(
					decided({
						point: 'pullRequest',
						by: 'agent',
						summary: '#12',
						ref: { kind: 'pullRequest', id: '12' },
					})
				)
			)
		).toContain('pull request');
		expect(
			text(
				row(
					decided({
						point: 'ci',
						by: 'agent',
						summary: '1 of 2 · build',
						ref: { kind: 'run', id: 'r' },
					})
				)
			)
		).toContain('CI fix');
		expect(
			text(row(decided({ point: 'budget', summary: '#13', ref: { kind: 'budget', id: 'b' } })))
		).toContain('stopped at the budget');
	});
	it('gaps and the agent’s question: `decided by <agent> · <topic>`', () => {
		for (const point of ['gaps', 'questions'] as const) {
			const html = text(
				row(
					decided({
						point,
						by: 'agent',
						summary: 'Which cache to use',
						ref: { kind: 'question', id: 'q1' },
					})
				)
			);
			expect(html).toMatch(/^decided by /);
			expect(html).toContain('Which cache to use');
		}
	});
	it('the agent’s own record unfolds to the decision and its reason', () => {
		const event = decided({
			point: null,
			by: 'agent',
			summary: 'Cache layer',
			ref: {
				kind: 'decision',
				topic: 'Cache layer',
				decision: 'Use the in-memory LRU.',
				reason: 'The ticket names no store.',
			},
		});
		const closed = row(event);
		expect(closed).toMatch(/^<details/);
		expect(closed).not.toMatch(/^<details[^>]* open/);
		expect(text(closed)).toMatch(/^decided by /);
		expect(text(closed)).toContain('Cache layer');
		const open = row(event, 'en', true);
		expect(open).toMatch(/^<details[^>]* open/);
		expect(text(open)).toContain('Use the in-memory LRU.');
		expect(text(open)).toContain('The ticket names no store.');
		expect(text(open)).toContain('Reason');
		expect(text(row(event, 'uk', true))).toContain(t('uk', 'Reason'));
		expect(text(row(event, 'uk'))).toContain(
			t('uk', 'decided by {agent}').replace('{agent}', 'Codex')
		);
		expect(text(closed)).toMatch(/^decided by Codex Cache layer/);
	});
	it('the pull request and a CI fix read from the ref’s parts, not the host’s English summary', () => {
		const pr = decided({
			point: 'pullRequest',
			by: 'agent',
			summary: 'pull request #12 opened by Codex',
			ref: { kind: 'pullRequest', id: '12', scopeId: 's1' },
		});
		expect(text(row(pr))).toBe('pull request #12 opened by Codex');
		expect(text(row(pr, 'uk'))).toBe(
			`${t('uk', 'pull request #{n}').replace('{n}', '12')} ${t('uk', 'opened by {agent}').replace('{agent}', 'Codex')}`
		);
		const ci = decided({
			point: 'ci',
			by: 'agent',
			summary: 'CI fix 1 of 2 · Build',
			ref: { kind: 'run', id: 'r1', attempt: 1, workflow: 'Build' },
		});
		expect(text(row(ci))).toBe('CI fix 1 of 2 · Build');
	});
	it('a decision that is not a record does not unfold', () => {
		expect(row(decided({}))).not.toContain('<details');
	});

	it('a change of the task’s level: `autonomy <level> · from now on`', () => {
		const html = text(row({ kind: 'autonomy.level', level: 'full', by: 'person', scope: 'task' }));
		expect(html).toBe('autonomy Full from now on');
		const uk = text(
			row({ kind: 'autonomy.level', level: 'medium', by: 'person', scope: 'task' }, 'uk')
		);
		expect(uk).toBe(
			`${t('uk', 'autonomy')} ${t('uk', 'Medium (autonomy)')} ${t('uk', 'from now on')}`
		);
		expect(row({ kind: 'autonomy.level', level: 'full', by: 'person', scope: 'task' })).toContain(
			'data-glyph="gauge"'
		);
	});
	it('a level the host lowered after a failed move into a worktree names Light', () => {
		const html = text(
			row({
				kind: 'autonomy.level',
				level: 'light',
				by: 'host',
				scope: 'task',
				reason: 'no-worktree',
			})
		);
		expect(html).toContain('autonomy Light');
		expect(html).not.toContain('from now on');
	});

	it('back to you: `<point> goes to you · <reason>`', () => {
		const cases = [
			['codeDisputes', 'no-arbiter', 'Open findings of a code review', 'no arbiter is available'],
			['plan', 'no-plan-review', 'Plan approval', 'no plan review'],
			['questions', 'stop-list', "The agent's question", 'the stop list'],
			['ci', 'ci-failed', 'A failed CI check', 'two CI fixes failed'],
		] as const;
		for (const [point, reason, name, why] of cases) {
			// Any autonomy fact with a point and a reason, the kinds of later slices included.
			const html = text(row({ kind: 'autonomy.returned', point, reason }));
			expect(html).toBe(`${name} goes to you · ${why}`);
		}
		expect(text(row({ kind: 'autonomy.returned', point: 'ci', reason: 'ci-failed' }, 'uk'))).toBe(
			`${t('uk', 'A failed CI check')} ${t('uk', 'goes to you')} · ${t('uk', 'two CI fixes failed')}`
		);
	});
	it('a fact with no point draws nothing', () => {
		expect(row({ kind: 'autonomy.something', reason: 'no-arbiter' })).toBe('');
	});

	it('the first row of a task with its own level: `autonomy <level>` (spec/autonomy#task-level)', () => {
		const html = renderToStaticMarkup(<AutonomyStartRow level="medium" locale="en" />);
		expect(text(html)).toBe('autonomy Medium');
		expect(html).toContain('data-glyph="gauge"');
		expect(text(renderToStaticMarkup(<AutonomyStartRow level="full" locale="uk" />))).toBe(
			`${t('uk', 'autonomy')} ${t('uk', 'Full (autonomy)')}`
		);
	});
});

describe('a question about a stop list entry (spec/autonomy#stop-list)', () => {
	const question = (stop?: string): UserQuestion => ({
		id: 'q1',
		question: 'Merge it?',
		header: 'Merge',
		options: [{ label: 'Yes', description: '' }],
		allowsFreeText: false,
		allowsMultiple: false,
		...(stop ? { stop } : {}),
	});
	const card = (q: UserQuestion, locale: Locale = 'en') =>
		renderToStaticMarkup(
			<Question
				question={q}
				locale={locale}
				disabled={false}
				answer={{ labels: [], text: '' }}
				onChange={() => {}}
				send={() => {}}
			/>
		);
	it('the header chip reads `Stop list` and the entry', () => {
		expect(text(card(question('Merge a pull request')))).toContain(
			'Stop list · Merge a pull request'
		);
		expect(text(card(question('Drop the staging bucket')))).toContain(
			'Stop list · Drop the staging bucket'
		);
	});
	it('a default entry shows in Ukrainian; the person’s own as written', () => {
		expect(text(card(question('Merge a pull request'), 'uk'))).toContain(
			'Стоп-список · Злити pull request'
		);
		expect(text(card(question('Deploy'), 'uk'))).toContain('Стоп-список · Деплоїти');
		expect(text(card(question('Видалити бакет'), 'uk'))).toContain('Стоп-список · Видалити бакет');
	});
	it('a question without `stop` has no chip', () => {
		expect(text(card(question()))).not.toContain('Stop list');
	});
});
