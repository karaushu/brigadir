import { describe, expect, it } from 'vitest';
import {
	builtinAgentTemplates,
	builtinCrewTemplates,
	reviewCrewTemplateId,
	type CrewLibrary,
} from '@brigadir/core';
import { hireReviewers, resolveReviewCrew, reviewGuidance, withReviewers } from './review-crew';

const library: CrewLibrary = {
	agents: [...builtinAgentTemplates],
	crews: [...builtinCrewTemplates],
	issues: [],
	hiddenCrews: [],
};

describe('a PR review by a crew (spec/pull-requests-and-ci#review-crew)', () => {
	it('resolves the built-in Review crew: the foreman leads Astra (Codex) and Opus (Claude)', () => {
		const crew = resolveReviewCrew(library, reviewCrewTemplateId, 'claude');
		expect(crew.templateId).toBe('review');
		expect(crew.root.role).toBe('foreman');
		expect(crew.root.agents.map((agent) => [agent.name, agent.role, agent.provider])).toEqual([
			['Astra', 'reviewer', 'codex'],
			['Opus', 'reviewer', 'claude'],
		]);
		expect(crew.root.agents[0]!.requestedChoices.configOptions).toMatchObject({
			model: 'astra',
		});
	});
	it('refuses a crew the library does not have and a foreman without agents', () => {
		expect(() => resolveReviewCrew(library, 'gone', 'claude')).toThrow('unavailable');
		const lonely: CrewLibrary = {
			...library,
			crews: [
				{
					schemaVersion: 1,
					id: 'alone',
					name: 'Alone',
					builtin: false,
					root: { id: 'root', name: 'Foreman', template: 'foreman-default' },
				},
			],
		};
		expect(() => resolveReviewCrew(lonely, 'alone', 'claude')).toThrow('no reviewers');
	});
	it('has the PR’s agent hire every reviewer over the whole PR and leave each finding once', () => {
		const { agents } = resolveReviewCrew(library, reviewCrewTemplateId, 'claude').root,
			text = hireReviewers(agents);
		expect(text).toContain('`Astra`, `Opus`');
		expect(text).toContain('in one hire_workers call');
		expect(text).toContain('do not split the files between them');
		expect(text).toContain('word for word into each prompt');
		expect(text).toContain('`— Astra, Opus`');
		expect(hireReviewers([])).toBe('');
	});
	it('puts the reviewers before the roles the agent hires from; a role of the same name gives way', () => {
		const { agents } = resolveReviewCrew(library, reviewCrewTemplateId, 'claude').root,
			own = { ...agents[0]!, id: 'own', name: 'Opus' },
			tester = { ...agents[0]!, id: 'tester', name: 'Tester' };
		expect(withReviewers([own, tester], agents).map((role) => role.name)).toEqual([
			'Astra',
			'Opus',
			'Tester',
		]);
		expect(withReviewers([own, tester], []).map((role) => role.name)).toEqual(['Opus', 'Tester']);
	});
});

describe('review notes and instructions in the prompt (spec/pull-requests-and-ci#review-launch)', () => {
	it('puts the project notes first and the person’s text as typed after them', () => {
		const text = reviewGuidance(
			{ source: 'text', text: 'Migrations must be reversible.' },
			'Look at the race in sync.ts',
			'.',
			'abc123'
		);
		expect(text).toBe(
			'\n\nReview notes of this project:\nMigrations must be reversible.\n\nInstructions from the person for this review:\nLook at the race in sync.ts'
		);
	});
	it('sends the agent to REVIEW.md at the merge base, and adds nothing without notes', () => {
		expect(reviewGuidance({ source: 'file' }, '', 'apps/mobile', 'abc123')).toContain(
			'`git -C apps/mobile show abc123:REVIEW.md`'
		);
		expect(reviewGuidance(undefined, '   ', '.', 'abc123')).toBe('');
	});
});
