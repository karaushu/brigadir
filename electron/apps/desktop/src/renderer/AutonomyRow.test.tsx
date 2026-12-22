import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
	emptyTaskReviewView,
	gapCount,
	stopCard,
	stopCardTask,
	stopCardTitle,
	t,
	workerCount,
	type Locale,
	type TaskReviewView,
	type UserQuestion,
} from '@brigadir/core';
import {
	AutonomyRow,
	AutonomyStartRow,
	autonomyRowText,
	reviewFindingTexts,
	type AutonomyFact,
	type AutonomyRuling,
} from './AutonomyRow';
import { GaugeGlyph, Glyph } from './ui/Glyph';
import { PermissionCard, Question } from './ui/SessionInputs';

const row = (
	event: AutonomyFact,
	locale: Locale = 'en',
	open = false,
	ruling: AutonomyRuling | null = null
) =>
	renderToStaticMarkup(
		<AutonomyRow
			event={event}
			agent="Codex"
			locale={locale}
			open={open}
			onToggle={() => {}}
			ruling={ruling}
		/>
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
			expect(html).toBe(`${name} goes to you ${why}`);
		}
		expect(text(row({ kind: 'autonomy.returned', point: 'ci', reason: 'ci-failed' }, 'uk'))).toBe(
			`${t('uk', 'A failed CI check')} ${t('uk', 'goes to you')} ${t('uk', 'two CI fixes failed')}`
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

describe('commands Brigadir holds (spec/autonomy#stop-guard)', () => {
	const card = (locale: Locale) =>
		text(
			renderToStaticMarkup(
				<PermissionCard
					request={{
						id: 'p',
						tool: {
							id: 't',
							name: stopCard.tool,
							title: stopCardTitle(['Merge a pull request', 'Deploy']),
							input: 'gh pr merge 1 && make deploy',
						},
						options: [
							{ id: 'allow', name: 'Allow', kind: 'allow_once' },
							{ ...stopCardTask, kind: 'allow_once' },
							{ id: 'deny', name: 'Deny', kind: 'reject_once' },
						],
					}}
					locale={locale}
					disabled={false}
					send={() => {}}
				/>
			)
		);
	it('the card names the entries and shows the whole command, in the person’s language', () => {
		expect(card('en')).toContain('Permission: Stop list · Merge a pull request · Deploy');
		expect(card('en')).toContain('make deploy');
		const uk = card('uk');
		expect(uk).toContain('Стоп-список · Злити pull request · Деплоїти');
		expect(uk).toContain('Дозволити');
		expect(uk).toContain('Дозволити в цій задачі');
		expect(uk).toContain('Відмовити');
	});
	it('a session that is not held says so', () => {
		const event = { kind: 'autonomy.unguarded' };
		expect(autonomyRowText(event, 'Codex', 'en')).toBe(
			'Commands are not held in this session the stop list is only an instruction'
		);
		expect(
			text(
				renderToStaticMarkup(
					<AutonomyRow event={event} agent="Codex" locale="uk" open={false} onToggle={() => {}} />
				)
			)
		).toContain('Команди в цій сесії не затримуються');
	});
});

describe('rows drawn from parts in the interface language (spec/autonomy#decisions, spec/autonomy#rows, rule 8)', () => {
	const hire = (count: number, summary = `hired by Brigadir · ${count} workers`) =>
		decided({ point: 'hire', summary, ref: { kind: 'hire', id: 'h1' }, parts: { count } });
	it('hiring: `hired by Brigadir · 2 workers`, in English and Ukrainian', () => {
		expect(text(row(hire(2)))).toBe('hired by Brigadir 2 workers');
		expect(text(row(hire(1, 'hired by Brigadir · 1 worker')))).toBe('hired by Brigadir 1 worker');
		expect(text(row(hire(2), 'uk'))).toBe(`${t('uk', 'hired by Brigadir')} 2 воркери`);
	});
	it('the worker count has the four Ukrainian forms (rule 9)', () => {
		const word = (count: number) =>
			text(row(hire(count), 'uk'))
				.split(' ')
				.at(-1);
		expect(word(1)).toBe('воркер');
		expect(word(21)).toBe('воркер');
		expect(word(3)).toBe('воркери');
		expect(word(22)).toBe('воркери');
		expect(word(5)).toBe('воркерів');
		expect(word(11)).toBe('воркерів');
		expect(workerCount('uk', 1.5)).toBe('1,5 воркера');
		expect(
			new Set([1, 3, 5, 1.5].map((count) => workerCount('uk', count).split(' ')[1])).size
		).toBe(4);
		expect(workerCount('en', 1)).toBe('1 worker');
		expect(workerCount('en', 4)).toBe('4 workers');
	});
	it('gaps: `decided by <agent> · <n> gaps in the ticket`', () => {
		const gaps = decided({
			point: 'gaps',
			by: 'agent',
			summary: '2 gaps in the ticket',
			ref: { kind: 'review', id: 'r1' },
			parts: { count: 2 },
		});
		expect(text(row(gaps))).toBe('decided by Codex 2 gaps in the ticket');
		expect(text(row(gaps, 'uk'))).toBe(
			`${t('uk', 'decided by {agent}').replace('{agent}', 'Codex')} ${t('uk', '{gaps} in the ticket').replace('{gaps}', gapCount('uk', 2))}`
		);
	});
	it('a model: `model <model> · chosen by Brigadir`', () => {
		const model = decided({
			point: 'model',
			summary: 'model GPT-6 Luna · chosen by Brigadir',
			ref: { kind: 'model', id: 'm1' },
			parts: { name: 'GPT-6 Luna' },
		});
		// The spec's row names the model between `model` and `chosen by Brigadir`.
		expect(text(row(model))).toBe('model GPT-6 Luna · chosen by Brigadir');
		expect(text(row(model, 'uk'))).toBe(
			t('uk', 'model {model} · chosen by Brigadir').replace('{model}', 'GPT-6 Luna')
		);
		expect(text(row(model, 'uk'))).not.toContain('chosen by Brigadir');
	});
	it('the model row keeps `· chosen by Brigadir` right after the model, the empty label taking the rest of the row', () => {
		const model = decided({
			point: 'model',
			summary: 'model GPT-6 Luna · chosen by Brigadir',
			ref: { kind: 'model', id: 'm1' },
			parts: { name: 'GPT-6 Luna' },
		});
		expect(row(model)).toMatch(
			/<small>model<\/small><span[^>]*>GPT-6 Luna<\/span><small>· chosen by Brigadir<\/small><span[^>]*><\/span><\/div>$/
		);
		const [before, after] = t('uk', 'model {model} · chosen by Brigadir')
			.split('{model}')
			.map((part) => part.trim());
		expect(row(model, 'uk')).toMatch(
			new RegExp(
				`<small>${before}</small><span[^>]*>GPT-6 Luna</span><small>${after}</small><span[^>]*></span></div>$`
			)
		);
		// Other rows keep their quiet words at the end, with no empty label after them.
		expect(row(decided({}))).toMatch(/<small>after the plan review<\/small><\/div>$/);
	});
	it('a worker’s question: `arbiter answered <worker>`', () => {
		const answered = decided({
			point: 'workerQuestions',
			by: 'arbiter',
			summary: 'arbiter answered Developer 2',
			ref: { kind: 'workerQuestion', id: 'q1' },
			parts: { name: 'Developer 2' },
		});
		expect(text(row(answered))).toBe('arbiter answered Developer 2');
		expect(text(row(answered, 'uk'))).toBe(`${t('uk', 'arbiter answered')} Developer 2`);
	});
	it('open findings: `arbiter · <provider> · fix 2 · accept 1`', () => {
		const ruled = decided({
			point: 'codeDisputes',
			by: 'arbiter',
			summary: 'arbiter · codex · fix 2 · accept 1',
			ref: { kind: 'review', id: 'r1', findings: ['f1', 'f2', 'f3'] },
			parts: { provider: 'codex', fix: 2, accept: 1 },
		});
		expect(text(row(ruled))).toBe('arbiter Codex fix 2 · accept 1');
		expect(text(row(ruled, 'uk'))).toBe(
			`${t('uk', 'arbiter')} Codex ${t('uk', 'fix {n}').replace('{n}', '2')} · ${t('uk', 'accept {n}').replace('{n}', '1')}`
		);
		expect(text(row(ruled, 'uk'))).not.toContain('fix');
		const fixOnly = decided({
			point: 'planDisputes',
			by: 'arbiter',
			summary: 'arbiter · claude · fix 3',
			ref: { kind: 'review', id: 'r2', findings: ['f1', 'f2', 'f3'] },
			parts: { provider: 'claude', fix: 3, accept: 0 },
		});
		expect(text(row(fixOnly))).toBe('arbiter Claude fix 3');
	});
	it('plan approval reads in Ukrainian, its quiet words included', () => {
		expect(text(row(decided({}), 'uk'))).toBe(
			`${t('uk', 'plan approved by Brigadir')} ${t('uk', 'after the plan review')}`
		);
	});
	it('the budget: `stopped at the budget · Finish turns, then stop`, then `· draft pull request #<n>`', () => {
		const answer = decided({
			point: 'budget',
			summary: 'Finish turns, then stop',
			ref: { kind: 'budget', id: 'b1' },
		});
		expect(text(row(answer))).toBe('stopped at the budget Finish turns, then stop');
		expect(text(row(answer, 'uk'))).toBe(
			`${t('uk', 'stopped at the budget')} ${t('uk', 'Finish turns, then stop')}`
		);
		const draft = decided({
			point: 'budget',
			summary: 'stopped at the budget · draft pull request #7',
			ref: { kind: 'pullRequest', id: '7' },
		});
		expect(text(row(draft))).toBe('stopped at the budget draft pull request #7');
		expect(text(row(draft, 'uk'))).toBe(
			`${t('uk', 'stopped at the budget')} ${t('uk', 'draft pull request #{n}').replace('{n}', '7')}`
		);
	});
	it('the person’s Ukrainian sees no English of the host’s summary where parts exist', () => {
		for (const event of [
			hire(5),
			decided({
				point: 'codeDisputes',
				by: 'arbiter',
				summary: 'arbiter · codex · fix 1',
				ref: { kind: 'review', id: 'r1', findings: ['f1'] },
				parts: { provider: 'codex', fix: 1, accept: 0 },
			}),
			decided({
				point: 'gaps',
				by: 'agent',
				summary: '3 gaps in the ticket',
				ref: { kind: 'review', id: 'r1' },
				parts: { count: 3 },
			}),
		])
			expect(text(row(event, 'uk'))).not.toMatch(/workers?|gaps?|fix|accept|hired/);
	});
});

describe('a journal written before parts (spec/autonomy#decisions)', () => {
	it('the summary’s known shapes are read back into parts, so the row reads in the interface language', () => {
		const old = (patch: Record<string, unknown>) => text(row(decided(patch), 'uk'));
		expect(
			old({
				point: 'hire',
				summary: 'hired by Brigadir · 5 workers',
				ref: { kind: 'hire', id: 'h' },
			})
		).toBe(`${t('uk', 'hired by Brigadir')} 5 воркерів`);
		expect(
			old({
				point: 'gaps',
				by: 'agent',
				summary: '1 gap in the ticket',
				ref: { kind: 'review', id: 'r' },
			})
		).toContain(t('uk', '{gaps} in the ticket').replace('{gaps}', gapCount('uk', 1)));
		expect(
			old({
				point: 'model',
				summary: 'model gpt-5 · chosen by Brigadir',
				ref: { kind: 'model', id: 'm' },
			})
		).toBe(t('uk', 'model {model} · chosen by Brigadir').replace('{model}', 'gpt-5'));
		// An old model row reads as a new one with parts does, in both languages.
		const oldModel = decided({
				point: 'model',
				summary: 'model gpt-5 · chosen by Brigadir',
				ref: { kind: 'model', id: 'm' },
			}),
			newModel = decided({
				point: 'model',
				summary: 'model gpt-5 · chosen by Brigadir',
				ref: { kind: 'model', id: 'm' },
				parts: { name: 'gpt-5' },
			});
		for (const locale of ['en', 'uk'] as const)
			expect(text(row(oldModel, locale))).toBe(text(row(newModel, locale)));
		expect(text(row(oldModel))).toBe('model gpt-5 · chosen by Brigadir');
		expect(
			old({
				point: 'workerQuestions',
				by: 'arbiter',
				summary: 'arbiter answered Developer',
				ref: { kind: 'workerQuestion', id: 'q' },
			})
		).toBe(`${t('uk', 'arbiter answered')} Developer`);
		expect(
			old({
				point: 'codeDisputes',
				by: 'arbiter',
				summary: 'arbiter · codex · fix 2 · accept 1',
				ref: { kind: 'review', id: 'r', findings: ['a', 'b', 'c'] },
			})
		).toBe(
			`${t('uk', 'arbiter')} Codex ${t('uk', 'fix {n}').replace('{n}', '2')} · ${t('uk', 'accept {n}').replace('{n}', '1')}`
		);
	});
	it('a summary of another shape is shown as written', () => {
		expect(
			text(
				row(
					decided({
						point: 'hire',
						summary: 'Brigadir took the crew as proposed',
						ref: { kind: 'hire', id: 'h' },
					})
				)
			)
		).toBe('hired by Brigadir Brigadir took the crew as proposed');
	});
});

describe('the arbiter’s row unfolds to its ruling (spec/autonomy#rows)', () => {
	const ruled = decided({
		point: 'codeDisputes',
		by: 'arbiter',
		summary: 'arbiter · claude · fix 1 · accept 1',
		ref: { kind: 'review', id: 'r1', findings: ['f1', 'f2'] },
		parts: { provider: 'claude', fix: 1, accept: 1 },
	});
	const ruling: AutonomyRuling = {
		provider: 'claude',
		rulings: [
			{ findingId: 'f1', ruling: 'fix', reason: 'The export drops the time zone.' },
			{ findingId: 'f2', ruling: 'accept', reason: 'A naming taste, not a defect.' },
		],
	};
	it('shows the provider, and folds while closed', () => {
		const closed = row(ruled, 'en', false, ruling);
		expect(closed).toMatch(/^<details/);
		expect(closed).not.toMatch(/^<details[^>]* open/);
		expect(text(closed)).toBe('arbiter Claude fix 1 · accept 1');
		expect(text(closed)).not.toContain('The export drops the time zone.');
	});
	it('unfolds to each finding: its ruling as the shared tag, the finding, then the arbiter’s reason with no prefix (board A3)', () => {
		const html = row(ruled, 'en', true, ruling);
		const open = text(html);
		expect(open).toContain('The export drops the time zone.');
		expect(open).toContain('A naming taste, not a defect.');
		expect(open).not.toContain('Reason');
		// One block per ruling: the tag (`fix` accent, `accept` neutral), the finding's text, the reason.
		const block = (ruling: string) =>
			text(
				new RegExp(`<div[^>]*data-ruling="${ruling}"[^>]*>.*?</span></div>`).exec(html)?.[0] ?? ''
			);
		expect(block('fix')).toBe('fix f1 The export drops the time zone.');
		expect(block('accept')).toBe('accept f2 A naming taste, not a defect.');
		expect(html).toMatch(/data-ruling="fix"[^>]*><span[^>]*data-tag="accent"[^>]*>fix<\/span>/);
		expect(html).toMatch(
			/data-ruling="accept"[^>]*><span[^>]*data-tag="neutral"[^>]*>accept<\/span>/
		);
		const uk = row(ruled, 'uk', true, ruling);
		expect(uk).toMatch(new RegExp(`data-tag="accent"[^>]*>${t('uk', 'fix')}</span>`));
		expect(uk).toMatch(new RegExp(`data-tag="neutral"[^>]*>${t('uk', 'accept')}</span>`));
		expect(text(uk)).not.toContain(t('uk', 'Reason'));
	});
	it('a finding the task’s reviews no longer keep reads as the ruling’s title; without one, its id', () => {
		const titled: AutonomyRuling = {
			provider: 'claude',
			rulings: [
				{ findingId: 'f1', ruling: 'fix', reason: 'Real.', title: 'Refetches on focus' },
				{ findingId: 'f2', ruling: 'accept', reason: 'Fine.' },
			],
		};
		// No task: no review at hand, as when the review left the 20 a task keeps.
		const open = text(row(ruled, 'en', true, titled));
		expect(open).toContain('fix Refetches on focus Real.');
		expect(open).toContain('accept f2 Fine.');
		expect(open).not.toContain('fix f1');
	});
	it('the provider is a second quiet word after `arbiter`; the counts stay at the row’s end', () => {
		for (const html of [row(ruled), row(ruled, 'en', false, ruling)]) {
			expect(html).toMatch(/<small>arbiter<\/small><small>Claude<\/small>/);
			// No main label text: both words are quiet, the counts follow.
			expect(html).toMatch(
				/<small>Claude<\/small><span[^>]*><\/span><small>fix 1 · accept 1<\/small>/
			);
		}
		expect(row(ruled, 'uk')).toMatch(
			new RegExp(`<small>${t('uk', 'arbiter')}</small><small>Claude</small>`)
		);
	});
	it('without the ruling in the journal the row does not unfold', () => {
		expect(row(ruled)).not.toContain('<details');
		expect(text(row(ruled))).toBe('arbiter Claude fix 1 · accept 1');
	});
});

describe('the level a task started with (spec/autonomy#task-level)', () => {
	it('`autonomy.level` with start reads `autonomy <level>`, not a change', () => {
		const start = {
			kind: 'autonomy.level',
			level: 'medium',
			by: 'person',
			scope: 'task',
			start: true,
		};
		expect(text(row(start))).toBe('autonomy Medium');
		expect(text(row(start, 'uk'))).toBe(`${t('uk', 'autonomy')} ${t('uk', 'Medium (autonomy)')}`);
		expect(row(start)).toContain('data-glyph="gauge"');
	});
});

describe('find matches the rows as they read (spec/autonomy#rows, spec/chat#find-in-view)', () => {
	const events: AutonomyFact[] = [
		decided({}),
		decided({
			point: 'hire',
			summary: 'hired by Brigadir · 3 workers',
			ref: { kind: 'hire', id: 'h' },
			parts: { count: 3 },
		}),
		decided({
			point: 'codeDisputes',
			by: 'arbiter',
			summary: 'arbiter · codex · fix 2 · accept 1',
			ref: { kind: 'review', id: 'r', findings: ['a', 'b', 'c'] },
			parts: { provider: 'codex', fix: 2, accept: 1 },
		}),
		decided({
			point: 'pullRequest',
			by: 'agent',
			summary: 'pull request #12 opened by Codex',
			ref: { kind: 'pullRequest', id: '12', scopeId: 's1' },
		}),
		decided({
			point: 'model',
			summary: 'model GPT-6 Luna · chosen by Brigadir',
			ref: { kind: 'model', id: 'm' },
			parts: { name: 'GPT-6 Luna' },
		}),
		{ kind: 'autonomy.level', level: 'full', by: 'person', scope: 'task' },
		{ kind: 'autonomy.level', level: 'medium', by: 'person', scope: 'task', start: true },
		{ kind: 'autonomy.returned', point: 'ci', reason: 'ci-failed', level: 'full' },
	];
	it('the find text is the row’s text, in English and Ukrainian', () => {
		for (const locale of ['en', 'uk'] as const)
			for (const event of events)
				expect(autonomyRowText(event, 'Codex', locale), JSON.stringify(event)).toBe(
					text(row(event, locale))
				);
	});
	it('the agent’s own record is found by its decision and reason too', () => {
		const record = decided({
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
		const found = autonomyRowText(record, 'Codex', 'uk');
		expect(found).toContain('Use the in-memory LRU.');
		expect(found).toContain('The ticket names no store.');
		expect(found).toContain(t('uk', 'decided by {agent}').replace('{agent}', 'Codex'));
	});
	const disputeRow = decided({
		point: 'codeDisputes',
		by: 'arbiter',
		summary: 'arbiter · claude · fix 1 · accept 1',
		ref: { kind: 'review', id: 'r', findings: ['f1', 'f2'] },
		parts: { provider: 'claude', fix: 1, accept: 1 },
	});
	const titledRuling: AutonomyRuling = {
		provider: 'claude',
		rulings: [
			{ findingId: 'f1', ruling: 'fix', reason: 'Real.', title: 'Refetches on focus' },
			{ findingId: 'f2', ruling: 'accept', reason: 'Fine.' },
		],
	};
	it('the arbiter’s row is found by its findings’ texts: the review’s current text, else the ruling’s title', () => {
		const current = new Map([
			['f1', 'Refetches on every focus of the window'],
			['f2', 'The helper name is vague'],
		]);
		const withReview = autonomyRowText(disputeRow, 'Codex', 'en', titledRuling, current);
		expect(withReview).toContain('Refetches on every focus of the window');
		expect(withReview).toContain('The helper name is vague');
		expect(withReview).not.toContain('Refetches on focus ');
		const gone = autonomyRowText(disputeRow, 'Codex', 'uk', titledRuling, new Map());
		expect(gone).toContain('Refetches on focus');
		expect(autonomyRowText(disputeRow, 'Codex', 'uk', titledRuling)).toContain(
			'Refetches on focus'
		);
	});
	it('reviewFindingTexts collects the findings of every review the task keeps and the code review’s comments', () => {
		const view = {
			...emptyTaskReviewView,
			past: [{ id: 'old', findings: [{ id: 'p1', text: 'Plan misses deletes' }] }],
			review: { id: 'now', findings: [{ id: 'p2', text: 'A retry races' }] },
			comments: [{ id: 'c1', text: 'Refetches on focus' }],
		} as unknown as TaskReviewView;
		const texts = reviewFindingTexts(view);
		expect(texts.get('p1')).toBe('Plan misses deletes');
		expect(texts.get('p2')).toBe('A retry races');
		expect(texts.get('c1')).toBe('Refetches on focus');
		expect(reviewFindingTexts(emptyTaskReviewView).size).toBe(0);
	});
	it('the arbiter’s row is found by its unfolded rulings', () => {
		const found = autonomyRowText(
			decided({
				point: 'codeDisputes',
				by: 'arbiter',
				summary: 'arbiter · claude · fix 1',
				ref: { kind: 'review', id: 'r', findings: ['f1'] },
				parts: { provider: 'claude', fix: 1, accept: 0 },
			}),
			'Codex',
			'uk',
			{
				provider: 'claude',
				rulings: [{ findingId: 'f1', ruling: 'fix', reason: 'Breaks the import.' }],
			}
		);
		expect(found).toContain('Breaks the import.');
		expect(found).toContain(t('uk', 'fix'));
	});
});
