import { expect, it } from 'vitest';
import {
	coordinatorAway,
	coordinatorSummaryPrompt,
	isCoordinatorFacts,
	parseCoordinatorSummary,
	type CoordinatorFacts,
	type CoordinatorTaskFact,
} from './coordinator-summary';

const facts = (...tasks: CoordinatorTaskFact[]): CoordinatorFacts => [
	{ id: 'p1', name: 'b2c', backlog: 2, tasks },
];
const at = (hour: number) => new Date(Date.UTC(2026, 0, 1, hour)).toISOString();

it('tells what finished and what began to wait, and nothing after a short break (spec/coordinator#while-away)', () => {
	const before = {
		at: at(8),
		facts: facts(
			{ id: 'a', title: 'A', state: 'progress' },
			{ id: 'b', title: 'B', state: 'waits', why: 'question' },
			{ id: 'c', title: 'C', state: 'completed' },
			{ id: 'd', title: 'D', state: 'waits', why: 'plan' }
		),
	};
	const now = facts(
		{ id: 'a', title: 'A', state: 'completed' },
		{ id: 'b', title: 'B', state: 'waits', why: 'question' },
		{ id: 'c', title: 'C', state: 'completed' },
		{ id: 'd', title: 'D', state: 'waits', why: 'pr-ready' },
		{ id: 'e', title: 'E', state: 'progress' }
	);
	expect(coordinatorAway(before, now, Date.parse(at(9)))).toEqual([
		{ kind: 'waits', project: 'p1', id: 'd', title: 'D', why: 'pr-ready' },
		{ kind: 'completed', project: 'p1', id: 'a', title: 'A' },
	]);
	expect(coordinatorAway(before, now, Date.parse(at(9)) - 1)).toEqual([]);
	expect(coordinatorAway(null, now, Date.parse(at(9)))).toEqual([]);
});
it('takes the answer of the agent only for known projects and within the limits (spec/coordinator#all-projects)', () => {
	const known = facts({ id: 'a', title: 'A', state: 'progress' });
	const said = (value: unknown) => `Here:\n\`\`\`json\n${JSON.stringify(value)}\n\`\`\``;
	expect(
		parseCoordinatorSummary(
			said({
				title: 'b2c waits',
				text: 'x'.repeat(500),
				projects: [
					{ id: 'p1', lead: 'Two\nthings.', text: 'A' },
					{ id: 'other', lead: 'No', text: '' },
					'broken',
				],
			}),
			known
		)
	).toEqual({
		title: 'b2c waits',
		text: `${'x'.repeat(219)}…`,
		projects: { p1: { lead: 'Two things.', text: 'A' } },
	});
	for (const bad of [null, 'no json', '{broken}', said({ text: 'no title' })])
		expect(parseCoordinatorSummary(bad, known)).toBeNull();
});
it('gives the agent the titles and never the ids of tasks', () => {
	const prompt = coordinatorSummaryPrompt(
		facts({ id: 'secret-id', title: 'Fix login', state: 'waits', why: 'plan' }),
		'Ukrainian'
	);
	expect(prompt).toContain('Fix login');
	expect(prompt).not.toContain('secret-id');
	expect(prompt).toContain('in Ukrainian');
});
it('refuses facts of another shape', () => {
	expect(isCoordinatorFacts(facts({ id: 'a', title: 'A', state: 'waits', why: 'plan' }))).toBe(
		true
	);
	expect(isCoordinatorFacts([{ id: 'p1', name: 'b2c', backlog: 0, tasks: [{ id: 'a' }] }])).toBe(
		false
	);
	expect(isCoordinatorFacts({})).toBe(false);
});
