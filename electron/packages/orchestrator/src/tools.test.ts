import { describe, expect, it } from 'vitest';
import {
	crewTools,
	humanToolsAllowed,
	isCrewProcessRole,
	toolAllowed,
	type CrewProcessRole,
} from './tools';

/** spec/autonomy#arbiter-session, spec/autonomy#arbiter-ruling: the arbiter reads the dispute and answers; it writes nothing and asks nobody. */
describe('the arbiter’s tools (spec/autonomy#arbiter-session)', () => {
	it('reads the diff, the plan and the sources, rules, and answers a worker’s question — nothing else', () => {
		expect([...crewTools('arbiter')].sort()).toEqual(
			['prompt_task', 'read_diff', 'read_plan', 'read_sources', 'rule'].sort()
		);
	});
	it('has no tool that writes, raises findings, hires, asks or posts', () => {
		for (const tool of [
			'submit_review',
			'submit_plan_review',
			'approve',
			'accept_task',
			'create_worker_task',
			'propose_plan',
			'hire_workers',
			'dismiss_worker',
			'request_model',
			'ask_foreman',
			'post_note',
		])
			expect(toolAllowed('arbiter', tool), tool).toBe(false);
		expect(humanToolsAllowed('arbiter')).toBe(false);
		expect(isCrewProcessRole('arbiter')).toBe(true);
	});
	it('`rule` is the arbiter’s tool alone', () => {
		const others: CrewProcessRole[] = ['foreman', 'lead', 'developer', 'reviewer', 'auto'];
		for (const role of others) expect(toolAllowed(role, 'rule'), role).toBe(false);
		expect(toolAllowed('arbiter', 'rule')).toBe(true);
	});
});
