import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { SessionStore } from '@brigadir/persistence';
import type { AgentTask, TeamMember, TeamTalk } from '@brigadir/core';
import { teamWords } from '../../../../packages/host/src/team-words';
import { joinTeam, teamBrief, Teams } from './team';

const roots: string[] = [];
afterEach(async () => {
	for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});
type Reply = (prompt: string, member: TeamMember) => unknown;
const proposal = (prompt: string) => prompt.includes('Propose how to do this task');
async function setup(reply: Reply, picks = 1, extra: Partial<AgentTask> = {}) {
	const root = await mkdtemp(join(tmpdir(), 'brigadir-team-'));
	roots.push(root);
	const store = await SessionStore.at(root),
		project = await store.addProject(root);
	const created = await store.createTask(project.id, 'Do it', 'claude', 'gui', 'T', 'queued'),
		key = { projectId: project.id, id: created.id };
	let team = joinTeam(created, []);
	for (let n = 0; n < picks; n++)
		team = joinTeam({ ...created, team }, [
			{ name: 'Codex', provider: 'codex', model: null, effort: null },
		]);
	await store.updateTask(key, { team, ...extra });
	const turns = { any: false, busy: false },
		heard: { name: string; prompt: string }[] = [],
		deliver = vi.fn(async (_task: AgentTask, _plan: string | null, _joined: boolean) => 'file'),
		review = vi.fn(async () => true),
		waits = vi.fn(),
		writer = vi.fn(async () => {});
	const deps = {
		store: async () => store,
		open: async (_task: AgentTask, member: TeamMember) => ({
			ask: async (prompt: string) => {
				heard.push({ name: member.name, prompt });
				const value = await reply(prompt, member);
				return typeof value === 'string' ? value : JSON.stringify(value);
			},
			close: () => {},
		}),
		members: async () => [
			{ name: 'Claude', provider: 'claude' as const, model: null, effort: null },
		],
		brief: async () => 'Do it',
		language: () => 'English',
		turns: async () => turns,
		prepare: async () => {},
		writer,
		deliver,
		review,
		waits,
		changed: () => {},
	};
	const teams = new Teams(deps),
		last = async (): Promise<TeamTalk> => (await teams.talks(key)).at(-1)!,
		until = (state: TeamTalk['state']) =>
			vi.waitFor(async () => expect((await last()).state).toBe(state));
	return {
		teams,
		again: () => new Teams(deps),
		key,
		store,
		heard,
		deliver,
		review,
		waits,
		writer,
		last,
		until,
		turns,
	};
}

it('gives the writer the plan once nobody objects (spec/team#talk)', async () => {
	const { teams, key, store, heard, deliver, until, last, review } = await setup(
		(prompt, member) =>
			proposal(prompt)
				? { summary: `${member.name} way`, plan: `Plan of ${member.name}` }
				: { say: 'Fine', objections: [] }
	);
	expect(await teams.hold(key)).toBe(true);
	await until('agreed');
	await vi.waitFor(() => expect(deliver).toHaveBeenCalled());
	expect(deliver.mock.calls[0]![1]).toContain('Plan of Claude');
	expect((await last()).entries.map((entry) => [entry.kind, entry.text])).toEqual(
		expect.arrayContaining([
			['proposal', 'Claude way'],
			['proposal', 'Codex way'],
			['say', 'Fine'],
		])
	);
	// The one that writes is not asked when nobody objects.
	expect(heard.filter((item) => item.name === 'Claude')).toHaveLength(1);
	expect((await store.task(key)).team?.stage).toBe('code');
	// The launch comes again and is not held any more; after the code the partners review it, once.
	expect(await teams.hold(key)).toBe(false);
	await teams.turnEnded(key);
	await teams.turnEnded(key);
	expect(review).toHaveBeenCalledTimes(1);
	expect((await store.task(key)).team?.stage).toBe('review');
});
it('leaves to the person what the agents did not settle (spec/team#decision)', async () => {
	const { teams, key, store, deliver, until, last, waits, heard } = await setup(
		(prompt, member) => {
			if (proposal(prompt)) return { summary: 's', plan: 'p' };
			if (prompt.includes('The talk is over')) return { say: 'Done', plan: 'Final' };
			if (member.name === 'Codex')
				return { say: 'No', objections: [{ question: 'Order?', option: 'At once' }] };
			return {
				say: 'I keep mine',
				plan: 'Shared',
				points: [
					{
						question: 'Order?',
						settled: false,
						options: [
							{ by: 'Claude', text: 'One by one' },
							{ by: 'Codex', text: 'At once' },
						],
					},
					{ question: 'Name?', settled: true, options: [] },
				],
			};
		}
	);
	await teams.hold(key);
	await until('yours');
	await vi.waitFor(() => expect(waits).toHaveBeenCalledTimes(1));
	expect(await store.task(key)).toMatchObject({ status: 'needs-you', team: { stage: 'yours' } });
	expect((await last()).round).toBe(3);
	expect(deliver).not.toHaveBeenCalled();
	await vi.waitFor(() => expect(teams.talking(key)).toBe(false));
	await teams.command(key, { kind: 'answer', point: 'p1', option: 1 });
	await until('agreed');
	expect(heard.at(-1)!.prompt).toContain('- Order?: At once');
	await vi.waitFor(() => expect(deliver.mock.calls[0]![1]).toContain('Final'));
});
it('goes on without an agent that fails, and stops when the writer does (spec/team#failures)', async () => {
	const one = await setup((prompt, member) => {
		if (member.name === 'Codex 1') throw new Error('No sign-in');
		return proposal(prompt) ? { summary: 's', plan: 'p' } : { say: 'ok', objections: [] };
	}, 2);
	await one.teams.hold(one.key);
	await one.until('agreed');
	expect((await one.last()).out).toEqual([{ member: expect.any(String), reason: 'No sign-in' }]);
	const two = await setup((prompt, member) =>
		member.name === 'Claude' ? 'no json at all' : { summary: 's', plan: 'p' }
	);
	await two.teams.hold(two.key);
	await two.until('failed');
	await vi.waitFor(async () => expect((await two.store.task(two.key)).status).toBe('failed'));
	await two.teams.command(two.key, { kind: 'skip' });
	expect(two.deliver).toHaveBeenCalledWith(expect.anything(), null, false);
});
it('hears the person, all or one, and stops at once (spec/team#words)', async () => {
	let release = () => {};
	const gate = new Promise<void>((resolve) => (release = resolve));
	const { teams, key, store, until, last, heard } = await setup(async (prompt, member) => {
		if (prompt.includes('writes to you only')) return { say: 'Only me' };
		if (proposal(prompt)) return { summary: 's', plan: 'p' };
		if (member.name === 'Codex') {
			await gate;
			return { say: 'ok', objections: [] };
		}
		return { say: 'Added', plan: 'With tests', points: [] };
	});
	await teams.hold(key);
	await until('arguing');
	const codex = (await last()).members.find((member) => member.name === 'Codex')!;
	await teams.command(key, { kind: 'say', text: 'Why?', to: codex.id });
	await vi.waitFor(async () =>
		expect((await last()).entries.some((entry) => entry.text === 'Only me')).toBe(true)
	);
	await teams.command(key, { kind: 'say', text: 'Add tests', to: null });
	release();
	await until('agreed');
	const writers = heard.filter((item) => item.name === 'Claude').map((item) => item.prompt);
	expect(writers.some((prompt) => prompt.includes('The person: Add tests'))).toBe(true);
	expect(writers.some((prompt) => prompt.includes('Why?'))).toBe(false);
	expect((await last()).plan).toBe('With tests');

	const other = await setup(() => new Promise(() => {}));
	await other.teams.hold(other.key);
	await other.until('proposing');
	await other.teams.command(other.key, { kind: 'stop' });
	expect((await other.last()).state).toBe('stopped');
	expect((await other.store.task(other.key)).status).toBe('interrupted');
	expect(await other.teams.hold(other.key)).toBe(false);
	void store;
});
it('takes up what the person wrote during the proposals or the writer’s answer, though nobody objects (spec/team#talk)', async () => {
	let release = () => {};
	const gate = new Promise<void>((resolve) => (release = resolve));
	let writes = 0;
	const talk = await setup(async (prompt, member) => {
		if (proposal(prompt)) {
			await gate;
			return { summary: 's', plan: 'p' };
		}
		if (member.name === 'Codex') return { say: 'ok', objections: [] };
		if (!writes++)
			await talk.teams.command(talk.key, { kind: 'say', text: 'And the docs', to: null });
		return { say: 'Added', plan: `Plan ${writes}`, points: [] };
	});
	await talk.teams.hold(talk.key);
	await talk.until('proposing');
	await talk.teams.command(talk.key, { kind: 'say', text: 'Add tests', to: null });
	release();
	await talk.until('agreed');
	const prompts = (name: string) =>
		talk.heard
			.filter((item) => item.name === name && !proposal(item.prompt))
			.map((item) => item.prompt);
	expect(prompts('Claude')).toHaveLength(2);
	expect(prompts('Claude')[0]).toContain('The person: Add tests');
	expect(prompts('Claude')[1]).toContain('The person: And the docs');
	expect(prompts('Codex')[0]).toContain('The person: Add tests');
	expect((await talk.last()).plan).toBe('Plan 2');
	// The writer and the reviewers get the words themselves too: the plan alone would look like it argues with the task's text.
	await vi.waitFor(() => expect(talk.deliver).toHaveBeenCalled());
	expect(talk.deliver.mock.calls[0]![1]).toMatch(/it decides\.\n\n- Add tests\n- And the docs\n/);
	expect(await teamWords(talk.store, talk.key)).toContain(
		'<person_words>\n- Add tests\n- And the docs\n</person_words>'
	);
});
it('takes in an agent on the way and waits for the running turn (spec/team#joining)', async () => {
	const { teams, key, store, turns, until, last, deliver } = await setup(
		(prompt) => (proposal(prompt) ? { summary: 's', plan: 'p' } : { say: 'ok', objections: [] }),
		0,
		{ team: null }
	);
	Object.assign(turns, { any: true, busy: true });
	await teams.command(key, {
		kind: 'add',
		pick: { provider: 'claude', model: null, effort: null },
	});
	expect((await store.task(key)).team?.members.map((member) => member.name)).toEqual([
		'Claude 1',
		'Claude 2',
	]);
	await until('waiting');
	await vi.waitFor(() => expect(teams.talking(key)).toBe(false));
	turns.busy = false;
	await teams.turnEnded(key);
	await until('agreed');
	expect((await last()).joined).toBe(true);
	await vi.waitFor(() =>
		expect(deliver).toHaveBeenCalledWith(expect.anything(), expect.any(String), true)
	);
	// The code has begun: another writer is refused, a partner may leave.
	const [writer, partner] = (await store.task(key)).team!.members;
	await expect(teams.command(key, { kind: 'writer', member: partner!.id })).rejects.toThrow(
		'stays'
	);
	await expect(teams.command(key, { kind: 'remove', member: writer!.id })).rejects.toThrow('stays');
	await teams.command(key, { kind: 'remove', member: partner!.id });
	expect((await store.task(key)).team).toBeNull();
});
it('goes on after a restart with what was said (spec/team#talk)', async () => {
	let hang = true;
	const { teams, again, key, store, heard, until } = await setup((prompt) => {
		if (proposal(prompt)) return { summary: 'said before', plan: 'p' };
		return hang ? new Promise(() => {}) : { say: 'ok', objections: [] };
	});
	await teams.hold(key);
	await until('arguing');
	// Two proposals and the partner's question of the first round: nothing of the first run is still on its way.
	await vi.waitFor(() => expect(heard).toHaveLength(3));
	teams.closeAll();
	hang = false;
	heard.length = 0;
	await again().restore([await store.task(key)]);
	await until('agreed');
	expect(heard).toHaveLength(1);
	expect(heard[0]!.prompt).toContain('said before');
});
it('changes the writer before the code (spec/team#roles)', async () => {
	const { teams, key, store, writer } = await setup(() => ({ summary: 's', plan: 'p' }));
	const codex = (await store.task(key)).team!.members[1]!;
	await teams.command(key, { kind: 'writer', member: codex.id });
	expect(writer).toHaveBeenCalledWith(key, codex);
	expect((await store.task(key)).team?.writer).toBe(codex.id);
});
it('tells a newcomer the task and the end of its conversation (spec/team#joining)', () => {
	const record = (event: unknown, seq: number) =>
		({ schemaVersion: 1, seq, at: '', event }) as never;
	const brief = teamBrief(
		{ title: 'T', prompt: 'Do it' },
		[
			record({ kind: 'turn.started', text: 'Do it' }, 1),
			record(
				{
					kind: 'message.delta',
					role: 'assistant',
					messageId: 'm',
					content: { kind: 'text', text: 'Half ' },
				},
				2
			),
			record(
				{
					kind: 'message.delta',
					role: 'assistant',
					messageId: 'm',
					content: { kind: 'text', text: 'done' },
				},
				3
			),
		],
		[{ input: { kind: 'text', text: 'body' }, path: '', attachment: { name: 'a.md' } }]
	);
	expect(brief).toContain('Agent: Half done');
	expect(brief).toContain('File «a.md»:\nbody');
});
