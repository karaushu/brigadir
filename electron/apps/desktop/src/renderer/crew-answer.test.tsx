import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { CrewQuestion, EventRecord } from '@brigadir/core';
import { CrewAnswerRow, CrewEventRow } from './Crew';
const question: CrewQuestion = {
	id: '00000000-0000-4000-8000-000000000001',
	workerTaskId: '00000000-0000-4000-8000-000000000002',
	parentTaskId: '00000000-0000-4000-8000-000000000003',
	callId: 'call-1',
	agent: 'Reviewer',
	question: 'Keep the legacy orderId alias?',
	options: [],
	createdAt: '2026-10-02T10:00:00.000Z',
	escalateAt: '2026-10-02T10:05:00.000Z',
	state: 'answered',
};
const noop = () => {};
it('folds the answer to a crew question into one plate with the question (spec/chat#tool-calls)', () => {
	const html = renderToStaticMarkup(
		<CrewAnswerRow
			question={question}
			answer={'Yes, keep it.\n- Remove in wave 2.'}
			answeredBy="foreman"
			foreman
			locale="uk"
			open={false}
			onToggle={noop}
		/>
	);
	expect(html).toMatch(/^<details[^>]*data-crew-row="answer"/);
	expect(html).not.toContain(' open=""');
	const head = /<summary[\s\S]*<\/summary>/
		.exec(html)![0]
		.replace(/<svg[\s\S]*?<\/svg>/g, '')
		.replace(/<[^>]+>/g, '');
	expect(head).toBe('питанняРевʼюер · Keep the legacy orderId alias?відповів бригадир');
	expect(html).toContain('<p>Yes, keep it.\n- Remove in wave 2.</p>');
	expect(
		renderToStaticMarkup(
			<CrewAnswerRow
				question={question}
				answer="Yes"
				answeredBy="human"
				foreman
				locale="en"
				open
				onToggle={noop}
			/>
		)
	).toContain('answered by you');
});
it('shows an interrupted answer as a plate without a disclosure', () => {
	const html = renderToStaticMarkup(
		<CrewAnswerRow
			question={question}
			answer={null}
			answeredBy={null}
			foreman
			locale="en"
			open={false}
			onToggle={noop}
		/>
	);
	expect(html).not.toContain('<details');
	expect(html).toContain('Interrupted');
});
it('says the agent answered in a task without a foreman (spec/crew#ask-foreman)', () => {
	const html = renderToStaticMarkup(
		<CrewAnswerRow
			question={question}
			answer="Yes"
			answeredBy="foreman"
			foreman={false}
			locale="en"
			open={false}
			onToggle={noop}
		/>
	);
	expect(html).toContain('answered by the agent');
	expect(html).not.toContain('answered by the foreman');
});
it('says the arbiter answered a question nobody answered (spec/autonomy#worker-questions)', () => {
	const props = {
		question,
		answer: 'Keep the alias until wave 2.',
		answeredBy: 'arbiter' as const,
		foreman: true,
		open: false,
		onToggle: noop,
	};
	const en = renderToStaticMarkup(<CrewAnswerRow {...props} locale="en" />);
	expect(en).toContain('answered by the arbiter');
	expect(en).not.toContain('answered by the foreman');
	expect(en).not.toContain('answered by you');
	expect(renderToStaticMarkup(<CrewAnswerRow {...props} locale="uk" />)).toContain(
		'відповів арбітр'
	);
	// In a task without a foreman the arbiter is still named.
	expect(renderToStaticMarkup(<CrewAnswerRow {...props} foreman={false} locale="en" />)).toContain(
		'answered by the arbiter'
	);
});

it('a watched PR’s new commits read as a service row, not the person’s message (spec/pull-requests-and-ci#review-watch)', () => {
	const record: EventRecord = {
		schemaVersion: 1,
		seq: 1,
		at: '2026-12-14T10:00:00.000Z',
		event: {
			kind: 'turn.started',
			text: 'Pull request #7 got new commits: …',
			crew: { kind: 'pr-commits', pr: 7, from: 'a'.repeat(40), to: 'b'.repeat(40) },
		},
	};
	const row = (locale: 'en' | 'uk') =>
		renderToStaticMarkup(
			<CrewEventRow
				record={record}
				locale={locale}
				tasks={[]}
				pendingQuestions={[]}
				disabled={false}
				send={noop}
			/>
		);
	const html = row('en');
	expect(html).toMatch(/^<div[^>]*data-crew-row="pr-commits"/);
	const text = html.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, '');
	expect(text).toBe(`new commitsPR #7 · ${'a'.repeat(7)}..${'b'.repeat(7)}`);
	expect(html).not.toContain('Pull request #7 got new commits');
	expect(row('uk')).toContain('нові коміти');
});
