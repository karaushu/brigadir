import { expect, it } from 'vitest';
import {
	isTaskTeam,
	isTeamCommand,
	isTeamPick,
	namedMembers,
	readSharedPlan,
	teamAddress,
	teamAnswer,
	type TeamMember,
} from './index';

const member = (id: string, name: string): TeamMember => ({
	id,
	name,
	provider: 'claude',
	model: null,
	effort: null,
});
it('numbers members of the same name (spec/team#adding)', () => {
	const names = (...list: string[]) =>
		namedMembers(list.map((name, at) => member(`m${at}`, name))).map((item) => item.name);
	expect(names('Claude', 'Codex')).toEqual(['Claude', 'Codex']);
	expect(names('Claude', 'Codex', 'Claude')).toEqual(['Claude 1', 'Codex', 'Claude 2']);
	expect(names('Claude 1', 'Claude 2', 'Claude')).toEqual(['Claude 1', 'Claude 2', 'Claude 3']);
	expect(names('Claude 2')).toEqual(['Claude']);
});
it('sends a message to the named member (spec/team#words)', () => {
	const members = [member('a', 'Claude'), member('b', 'Codex 1'), member('c', 'Codex 12')];
	expect(teamAddress('@codex 12 why?', members)).toEqual({ to: 'c', text: 'why?' });
	expect(teamAddress('@Codex 1, why?', members)).toEqual({ to: 'b', text: 'why?' });
	expect(teamAddress('@Claudette why?', members)).toEqual({ to: null, text: '@Claudette why?' });
	expect(teamAddress('ask @Claude', members)).toEqual({ to: null, text: 'ask @Claude' });
	expect(teamAddress('@Claude', members)).toEqual({ to: null, text: '@Claude' });
});
it('reads the answers of agents (spec/team#talk)', () => {
	expect(teamAnswer('Here:\n```json\n{"say":"a"}\n```')).toEqual({ say: 'a' });
	expect(teamAnswer('no')).toBeNull();
	const members = [member('a', 'Claude'), member('b', 'Codex')];
	const shared = readSharedPlan(
		{
			plan: 'P',
			points: [
				{
					question: 'Q',
					settled: false,
					options: [
						{ by: 'claude', text: '1' },
						{ by: 'Codex', text: '2' },
						{ by: 'Nobody', text: '3' },
					],
				},
				{ question: 'One side', settled: false, options: [{ by: 'Claude', text: '1' }] },
			],
		},
		members
	);
	expect(shared?.points).toMatchObject([
		{ id: 'p1', settled: false, options: [{ by: 'a' }, { by: 'b' }] },
		{ id: 'p2', settled: true },
	]);
	expect(readSharedPlan({ say: 'x' }, members)).toBeNull();
});
it('checks what crosses to main', () => {
	expect(isTeamPick({ provider: 'codex', model: null, effort: null })).toBe(true);
	expect(isTeamPick({ crew: 'c', provider: 'codex' })).toBe(false);
	expect(isTeamCommand({ kind: 'answer', point: 'p1', option: -1 })).toBe(false);
	expect(isTeamCommand({ kind: 'say', text: ' ', to: null })).toBe(false);
	expect(isTaskTeam({ members: [member('a', 'A')], writer: 'b' })).toBe(false);
});
