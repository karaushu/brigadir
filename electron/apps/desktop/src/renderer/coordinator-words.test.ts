import { expect, it } from 'vitest';
import type { AgentTask, DecisionCard, Project } from '@brigadir/core';
import { decisionOutcome, overviewRows, projectWords } from './coordinator-words';

const project = (id: string) => ({ id, name: id, path: `/${id}` }) as Project;
const task = (projectId: string, id: string, status: AgentTask['status']): AgentTask => ({
	id,
	projectId,
	title: id,
	status,
});
it('puts the projects that wait first and leaves out the quiet ones (spec/coordinator#all-projects)', () => {
	const rows = overviewRows(
		['quiet', 'busy', 'asks'].map(project),
		[task('quiet', 'a', 'backlog'), task('busy', 'b', 'working'), task('asks', 'c', 'needs-you')],
		() => 0,
		() => null,
		() => false,
		Date.now()
	);
	expect(rows.map((row) => row.project.id)).toEqual(['asks', 'busy']);
	expect(projectWords(rows[0]!.parts, null, 'en')).toEqual({ lead: 'Waits for you:', text: '«c»' });
	expect(projectWords(rows[1]!.parts, { lead: 'Goes well.', text: '' }, 'en').lead).toBe(
		'Goes well.'
	);
});
it('says how a decision ended (spec/coordinator#coordinator-decisions)', () => {
	const card = (extra: object) =>
		({ ask: 'question', state: 'answered', ...extra }) as DecisionCard;
	expect(decisionOutcome(card({ reply: 'Blue' }), 'en')).toBe('Blue');
	expect(decisionOutcome(card({ reply: null }), 'en')).toBe('Skipped');
	expect(decisionOutcome(card({ ask: 'plan', approved: true }), 'en')).toBe('Plan approved');
	expect(decisionOutcome(card({ state: 'withdrawn' }), 'en')).toBe(
		'The agent withdrew the question'
	);
});
