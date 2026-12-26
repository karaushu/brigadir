import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SessionStore, atomicJson } from '@brigadir/persistence';
import {
	defaultStopEntries,
	defaultStopList,
	isSessionEvent,
	presetTable,
	stopListOffSentence,
	stopListSentence,
	type AgentTask,
	type SessionEvent,
	type StopEntry,
} from '@brigadir/core';
import type { CrewProcessRole } from '@brigadir/orchestrator';
import { AutonomyLife } from './autonomy';
import { mcpTools } from './mcp';
import { sessionBrief } from './crew';

const cleanup: (() => Promise<unknown> | void)[] = [];
afterEach(async () => {
	for (const fn of cleanup.splice(0).reverse()) await fn();
});
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
async function until<T>(read: () => T | undefined, timeout = 5000): Promise<T> {
	const end = Date.now() + timeout;
	while (Date.now() < end) {
		const value = read();
		if (value !== undefined) return value;
		await delay(25);
	}
	throw new Error('Condition timed out');
}

async function setup() {
	const root = await mkdtemp(join(tmpdir(), 'brigadir-autonomy-test-'));
	cleanup.push(() => rm(root, { recursive: true, force: true }));
	await mkdir(join(root, 'repo'));
	const store = await SessionStore.at(join(root, 'data'));
	const project = await store.addProject(join(root, 'repo'));
	const task = await store.createTask(project.id, 'Test', 'claude');
	return { store, task };
}
type Setup = Awaited<ReturnType<typeof setup>>;
/** Writes Settings ▸ Autonomy into settings.json as main does (schema version, `settings` object). */
const writeAutonomy = (store: SessionStore, autonomy: Record<string, unknown>) =>
	atomicJson(join(store.root, 'settings.json'), { schemaVersion: 1, settings: { autonomy } });
async function life(
	{ store, task }: Setup,
	options: { eligible?: boolean; granted?: Set<string> } = {}
) {
	const events: SessionEvent[] = [];
	let current: AgentTask = await store.task(task);
	const value = new AutonomyLife({
		store,
		key: task,
		root: store.root,
		task: () => current,
		setTask: (next) => {
			current = next;
		},
		eligible: options.eligible ?? true,
		granted: () => options.granted ?? new Set(),
		emit: async (event) => {
			events.push(event);
		},
		stopping: () => false,
	});
	cleanup.push(() => value.close());
	await value.start();
	return { value, events, current: () => current };
}
const levels = (events: SessionEvent[]) =>
	events.filter((event) => event.kind === 'autonomy.level');
const told = async (store: SessionStore, setup: Setup) =>
	JSON.parse(await readFile(join(await store.taskDir(setup.task), 'autonomy.json'), 'utf8')) as {
		schemaVersion: number;
		told: { level: string; stopList: StopEntry[] };
	};

describe('the session brief states the level (spec/autonomy#change)', () => {
	it('without settings.json the task runs at Off and the brief lists no stop list', async () => {
		const s = await setup(),
			{ value } = await life(s);
		expect(value.level()).toBe('off');
		const brief = value.brief();
		expect(brief).toContain('Off');
		expect(brief).not.toContain(stopListSentence);
	});
	it('the global level reaches a task that follows it; above Off the brief lists the stop list', async () => {
		const s = await setup();
		await writeAutonomy(s.store, { level: 'full' });
		const { value } = await life(s);
		expect(value.level()).toBe('full');
		const brief = value.brief();
		expect(brief).toContain('Full');
		for (const entry of defaultStopList) expect(brief).toContain(entry);
		expect(brief).toContain(stopListSentence);
	});
	it("a task's own level wins over the global one", async () => {
		const s = await setup();
		await writeAutonomy(s.store, { level: 'full' });
		await s.store.updateTask(s.task, { autonomy: 'light' });
		const { value } = await life(s);
		expect(value.level()).toBe('light');
		expect(value.brief()).toContain('Light');
	});
	it('a task without a level of its own (CLI, main tree, worker, reviewer) gets no brief line and runs at Off', async () => {
		const s = await setup();
		await writeAutonomy(s.store, { level: 'full' });
		const { value } = await life(s, { eligible: false });
		expect(value.level()).toBe('off');
		expect(value.brief()).toBe('');
	});
	it('sessionBrief carries the autonomy text it is given', () => {
		const brief = sessionBrief(null, 'claude', { autonomy: 'AUTONOMY LINE' });
		expect(brief).toContain('AUTONOMY LINE');
		expect(sessionBrief(null, 'codex', { autonomy: 'AUTONOMY LINE' })).toContain('AUTONOMY LINE');
	});
});

describe('a change reaches the next prompt (spec/autonomy#change)', () => {
	it('after the brief nothing changed: no notice; autonomy.json keeps what the agent was told', async () => {
		const s = await setup(),
			{ value } = await life(s);
		value.brief();
		await value.sessionStarted(true, true);
		expect(await value.note()).toBeNull();
		const doc = await told(s.store, s);
		expect(doc.schemaVersion).toBe(1);
		expect(doc.told.level).toBe('off');
	});
	it('a change of the global level: the notice heads the next prompt and the task journals it with scope global', async () => {
		const s = await setup(),
			{ value, events } = await life(s);
		value.brief();
		await value.sessionStarted(true, true);
		await writeAutonomy(s.store, { level: 'full' });
		const note = await value.note();
		expect(note?.text.startsWith('Autonomy is now Full:')).toBe(true);
		// A rise from Off lists the stop list with it.
		expect(note?.text).toContain(stopListSentence);
		expect(levels(events)).toEqual([
			{ kind: 'autonomy.level', level: 'full', by: 'person', scope: 'global' },
		]);
		for (const event of events) expect(isSessionEvent(event)).toBe(true);
		await value.noted(note!.view);
		expect(await value.note()).toBeNull();
		expect((await told(s.store, s)).told.level).toBe('full');
	});
	it('a change of the global level takes effect at once, without a prompt', async () => {
		const s = await setup(),
			{ value, events } = await life(s);
		value.brief();
		await value.sessionStarted(true, true);
		await writeAutonomy(s.store, { level: 'medium' });
		await until(() => (levels(events).length ? true : undefined));
		expect(value.level()).toBe('medium');
		expect(levels(events)).toEqual([
			{ kind: 'autonomy.level', level: 'medium', by: 'person', scope: 'global' },
		]);
	});
	it('the level of its project comes before the global one, and a change of it reaches the task (spec/autonomy#project-level)', async () => {
		const s = await setup();
		await writeAutonomy(s.store, { level: 'full', projects: { [s.task.projectId]: 'light' } });
		const { value, events } = await life(s);
		expect(value.level()).toBe('light');
		await writeAutonomy(s.store, { level: 'full', projects: { other: 'light' } });
		await until(() => (levels(events).length ? true : undefined));
		expect(value.level()).toBe('full');
	});
	it('a task with its own level keeps it: no notice and no journal entry when the global level changes', async () => {
		const s = await setup();
		await s.store.updateTask(s.task, { autonomy: 'light' });
		const { value, events } = await life(s);
		value.brief();
		await value.sessionStarted(true, true);
		await writeAutonomy(s.store, { level: 'full' });
		expect(await value.note()).toBeNull();
		expect(value.level()).toBe('light');
		expect(levels(events)).toEqual([]);
	});
	it('a task without a level of its own gets no notice and no journal entry', async () => {
		const s = await setup(),
			{ value, events } = await life(s, { eligible: false });
		value.brief();
		await value.sessionStarted(true, true);
		await writeAutonomy(s.store, { level: 'full' });
		expect(await value.note()).toBeNull();
		expect(levels(events)).toEqual([]);
	});
	it('a change of the stop list above Off reaches the agent with the new list and the sentence', async () => {
		const s = await setup();
		await writeAutonomy(s.store, { level: 'light' });
		const { value, events } = await life(s);
		value.brief();
		await value.sessionStarted(true, true);
		await writeAutonomy(s.store, { level: 'light', stopList: ['Deploy', 'Drop tables'] });
		const note = await value.note();
		expect(note?.text).toContain('Drop tables');
		expect(note?.text).toContain(stopListSentence);
		expect(note?.text).not.toContain('Autonomy is now');
		expect(levels(events)).toEqual([]);
	});
	it('a switch of the stop list above Off is a change: the next prompt lists the entry under `No need to ask before:` (spec/autonomy#stop-ask)', async () => {
		const s = await setup();
		await writeAutonomy(s.store, { level: 'full' });
		const { value, events } = await life(s);
		const brief = value.brief();
		expect(brief).not.toContain(stopListOffSentence);
		await value.sessionStarted(true, true);
		await writeAutonomy(s.store, {
			level: 'full',
			stopList: defaultStopEntries().map((entry) =>
				entry.text === 'Post or reply in Slack' ? { ...entry, ask: false } : entry
			),
		});
		const note = await value.note();
		expect(note).not.toBeNull();
		expect(note!.text).not.toContain('Autonomy is now');
		expect(note!.text).toContain(stopListSentence);
		expect(note!.text).toContain(stopListOffSentence);
		expect(note!.text.indexOf('- Post or reply in Slack')).toBeGreaterThan(
			note!.text.indexOf(stopListOffSentence)
		);
		expect(levels(events)).toEqual([]);
		await value.noted(note!.view);
		expect(await value.note()).toBeNull();
		expect(
			(await told(s.store, s)).told.stopList.find(
				(entry) => entry.text === 'Post or reply in Slack'
			)
		).toEqual({ text: 'Post or reply in Slack', ask: false });
	});
	it('the brief lists only the entries with Ask on, then the entries switched off (spec/autonomy#stop-ask)', async () => {
		const s = await setup();
		await writeAutonomy(s.store, {
			level: 'medium',
			stopList: [
				{ text: 'Merge a pull request', ask: true },
				{ text: 'Post or reply in Slack', ask: false },
			],
		});
		const { value } = await life(s);
		const brief = value.brief().split('\n');
		const sentence = brief.indexOf(stopListSentence),
			off = brief.indexOf(stopListOffSentence);
		expect(sentence).toBeGreaterThan(0);
		expect(off).toBeGreaterThan(sentence);
		expect(brief.slice(0, sentence)).toContain('- Merge a pull request');
		expect(brief.slice(0, sentence)).not.toContain('- Post or reply in Slack');
		expect(brief.slice(off + 1)).toEqual(['- Post or reply in Slack']);
	});
	it('reads an old autonomy.json whose stop list is plain strings: every switch on, so the same list is no change', async () => {
		const s = await setup();
		await writeAutonomy(s.store, { level: 'light' });
		await atomicJson(join(await s.store.taskDir(s.task), 'autonomy.json'), {
			schemaVersion: 1,
			told: { level: 'light', table: presetTable('light'), stopList: [...defaultStopList] },
		});
		const { value } = await life(s);
		value.brief();
		await value.sessionStarted(false, false);
		expect(await value.note()).toBeNull();
	});
	it('an old autonomy.json of plain strings, then a switch turned off: the next prompt tells the change', async () => {
		const s = await setup();
		await writeAutonomy(s.store, {
			level: 'light',
			stopList: [
				{ text: 'Deploy', ask: true },
				{ text: 'Release a version', ask: false },
			],
		});
		await atomicJson(join(await s.store.taskDir(s.task), 'autonomy.json'), {
			schemaVersion: 1,
			told: {
				level: 'light',
				table: presetTable('light'),
				stopList: ['Deploy', 'Release a version'],
			},
		});
		const { value } = await life(s);
		value.brief();
		await value.sessionStarted(false, false);
		const note = await value.note();
		expect(note?.text).not.toContain('Autonomy is now');
		expect(note?.text).toContain(stopListOffSentence);
		expect(note?.text).toContain('- Release a version');
	});
	it('reads an autonomy.json told before prComments existed: the table keeps its rows, so the same level is no change (spec/autonomy#data)', async () => {
		const s = await setup();
		await writeAutonomy(s.store, { level: 'full' });
		const { prComments: _, ...eleven } = presetTable('full');
		await atomicJson(join(await s.store.taskDir(s.task), 'autonomy.json'), {
			schemaVersion: 1,
			told: { level: 'full', table: eleven, stopList: defaultStopEntries() },
		});
		const { value } = await life(s);
		value.brief();
		await value.sessionStarted(false, false);
		expect(await value.note()).toBeNull();
	});
	it('an autonomy.json told before prComments existed, then a real change: the notice is a change, not the whole brief', async () => {
		const s = await setup();
		await writeAutonomy(s.store, { level: 'medium' });
		const { prComments: _, ...eleven } = presetTable('light');
		await atomicJson(join(await s.store.taskDir(s.task), 'autonomy.json'), {
			schemaVersion: 1,
			told: { level: 'light', table: eleven, stopList: defaultStopEntries() },
		});
		const { value } = await life(s);
		value.brief();
		await value.sessionStarted(false, false);
		const note = await value.note();
		expect(note?.text.startsWith('Autonomy is now Medium:')).toBe(true);
		// Light already listed the stop list: a rise from it does not list it again.
		expect(note?.text).not.toContain(stopListSentence);
	});
	it('a change of prComments alone tells a code-writing agent nothing (spec/autonomy#pr-comments)', async () => {
		const s = await setup();
		const custom = { ...presetTable('off') };
		await writeAutonomy(s.store, { level: 'custom', custom });
		const { value } = await life(s);
		value.brief();
		await value.sessionStarted(true, true);
		await writeAutonomy(s.store, { level: 'custom', custom: { ...custom, prComments: 'agent' } });
		expect(await value.note()).toBeNull();
	});
	it('a change of the Custom table counts as a change of the level', async () => {
		const s = await setup();
		const you = {
			plan: 'you',
			planDisputes: 'you',
			gaps: 'you',
			questions: 'you',
			hire: 'you',
			model: 'you',
			codeDisputes: 'you',
			workerQuestions: 'you',
			pullRequest: 'you',
			ci: 'you',
			budget: 'you',
		};
		await writeAutonomy(s.store, { level: 'custom', custom: you });
		const { value } = await life(s);
		value.brief();
		await value.sessionStarted(true, true);
		await writeAutonomy(s.store, { level: 'custom', custom: { ...you, pullRequest: 'agent' } });
		const note = await value.note();
		expect(note?.text.startsWith('Autonomy is now Custom:')).toBe(true);
	});
	it('a change made while the host was not running reaches the next prompt of a resumed session', async () => {
		const s = await setup();
		const first = await life(s);
		first.value.brief();
		await first.value.sessionStarted(true, true);
		first.value.close();
		await writeAutonomy(s.store, { level: 'medium' });
		const second = await life(s);
		second.value.brief();
		await second.value.sessionStarted(false, false);
		const note = await second.value.note();
		expect(note?.text.startsWith('Autonomy is now Medium:')).toBe(true);
	});
	it("the task's own level set while no host ran (task.json) reaches the next prompt of a resumed session", async () => {
		const s = await setup();
		const first = await life(s);
		first.value.brief();
		await first.value.sessionStarted(true, true);
		first.value.close();
		await s.store.updateTask(s.task, { autonomy: 'full' });
		const second = await life(s);
		second.value.brief();
		await second.value.sessionStarted(false, false);
		const note = await second.value.note();
		expect(note?.text.startsWith('Autonomy is now Full:')).toBe(true);
	});
	it('a resumed session with nothing kept whose system prompt carried the brief: no notice', async () => {
		const s = await setup();
		await writeAutonomy(s.store, { level: 'full' });
		const { value } = await life(s);
		value.brief();
		await value.sessionStarted(false, true);
		expect(await value.note()).toBeNull();
	});
	it("a resumed session with nothing kept and no system prompt gets the brief's autonomy lines with its next prompt, above Off", async () => {
		const s = await setup();
		await writeAutonomy(s.store, { level: 'full' });
		const { value } = await life(s);
		value.brief();
		await value.sessionStarted(false, false);
		const note = await value.note();
		expect(note?.text).toContain('Full');
		expect(note?.text).toContain(stopListSentence);
		await value.noted(note!.view);
		expect(await value.note()).toBeNull();
	});
	it('the same at Off: nothing to tell', async () => {
		const s = await setup(),
			{ value } = await life(s);
		value.brief();
		await value.sessionStarted(false, false);
		expect(await value.note()).toBeNull();
	});
	it('a fresh session reads the brief: no notice for what the brief already says', async () => {
		const s = await setup();
		const first = await life(s);
		first.value.brief();
		await first.value.sessionStarted(true, true);
		first.value.close();
		await writeAutonomy(s.store, { level: 'medium' });
		const second = await life(s);
		expect(second.value.brief()).toContain('Medium');
		await second.value.sessionStarted(true, true);
		expect(await second.value.note()).toBeNull();
	});
});

describe("the task's own level (spec/autonomy#change)", () => {
	it('setOwn writes task.json and journals autonomy.level with scope task; the same level again journals nothing', async () => {
		const s = await setup(),
			{ value, events, current } = await life(s);
		value.brief();
		await value.sessionStarted(true, true);
		await value.setOwn('full');
		expect((await s.store.task(s.task)).autonomy).toBe('full');
		expect(current().autonomy).toBe('full');
		expect(value.level()).toBe('full');
		await value.setOwn('full');
		await value.setOwn(null);
		expect((await s.store.task(s.task)).autonomy ?? null).toBeNull();
		expect(levels(events)).toEqual([
			{ kind: 'autonomy.level', level: 'full', by: 'person', scope: 'task' },
			{ kind: 'autonomy.level', level: null, by: 'person', scope: 'task' },
		]);
		for (const event of events) expect(isSessionEvent(event)).toBe(true);
	});
	it('a change of the own level heads the next prompt', async () => {
		const s = await setup(),
			{ value } = await life(s);
		value.brief();
		await value.sessionStarted(true, true);
		await value.setOwn('medium');
		const note = await value.note();
		expect(note?.text.startsWith('Autonomy is now Medium:')).toBe(true);
	});
});

describe('record_decision (spec/autonomy#decisions)', () => {
	it('journals autonomy.decided with by agent, point null, the level then and the topic as summary', async () => {
		const s = await setup();
		await writeAutonomy(s.store, { level: 'full' });
		const { value, events } = await life(s);
		const result = await value.record({
			topic: 'Date format of the export',
			decision: 'ISO 8601',
			reason: 'The importer reads it',
		});
		expect(result).toEqual({ recorded: true });
		expect(events).toEqual([
			{
				kind: 'autonomy.decided',
				point: null,
				by: 'agent',
				level: 'full',
				summary: 'Date format of the export',
				ref: {
					kind: 'decision',
					topic: 'Date format of the export',
					decision: 'ISO 8601',
					reason: 'The importer reads it',
				},
			},
		]);
		expect(isSessionEvent(events[0])).toBe(true);
	});
	it("records the task's level at the time of the call, a change of the global level included", async () => {
		const s = await setup(),
			{ value, events } = await life(s);
		await writeAutonomy(s.store, { level: 'medium' });
		await value.record({ topic: 'Naming', decision: 'camelCase', reason: 'As the rest' });
		expect(events.find((event) => event.kind === 'autonomy.decided')).toMatchObject({
			level: 'medium',
		});
	});
	it('is offered at every level: at Off it records with level off', async () => {
		const s = await setup(),
			{ value, events } = await life(s);
		await value.record({ topic: 'Naming', decision: 'camelCase', reason: 'As the rest' });
		expect(events[0]).toMatchObject({ kind: 'autonomy.decided', level: 'off', by: 'agent' });
	});
	it('refuses a topic over 200, a decision over 2000, a reason over 1000 characters or a missing field', async () => {
		const s = await setup(),
			{ value, events } = await life(s);
		const ok = { topic: 't', decision: 'd', reason: 'r' };
		for (const params of [
			{ ...ok, topic: 'x'.repeat(201) },
			{ ...ok, decision: 'x'.repeat(2001) },
			{ ...ok, reason: 'x'.repeat(1001) },
			{ topic: 't', decision: 'd' },
			{ ...ok, topic: '   ' },
			null,
		])
			await expect(value.record(params)).rejects.toThrow();
		expect(events).toEqual([]);
		await value.record({
			topic: 'x'.repeat(200),
			decision: 'y'.repeat(2000),
			reason: 'z'.repeat(1000),
		});
		expect(events).toHaveLength(1);
		expect(isSessionEvent(events[0])).toBe(true);
	});
});

describe('MCP tools (spec/autonomy#decisions, spec/autonomy#stop-list)', () => {
	type Listed = {
		name: string;
		description: string;
		inputSchema: {
			properties: Record<string, { type?: string; maxLength?: number; minLength?: number }>;
			required?: string[];
		};
	};
	const tool = (role: CrewProcessRole | null, name: string) =>
		(mcpTools(role).list.tools as Listed[]).find((listed) => listed.name === name);
	it('record_decision is a person tool of the solo, Auto and foreman agents only', () => {
		for (const role of [null, 'auto', 'foreman'] as const)
			expect(tool(role, 'record_decision')).toBeDefined();
		for (const role of ['lead', 'developer', 'reviewer'] as const)
			expect(tool(role, 'record_decision')).toBeUndefined();
	});
	it('record_decision takes topic ≤ 200, decision ≤ 2000, reason ≤ 1000, all required, and says when to use it', () => {
		const listed = tool(null, 'record_decision')!;
		expect(listed.inputSchema.properties.topic?.maxLength).toBe(200);
		expect(listed.inputSchema.properties.decision?.maxLength).toBe(2000);
		expect(listed.inputSchema.properties.reason?.maxLength).toBe(1000);
		expect([...(listed.inputSchema.required ?? [])].sort()).toEqual([
			'decision',
			'reason',
			'topic',
		]);
		expect(listed.description).toContain('a gap in the ticket');
		expect(listed.description).toContain('a question you were told to decide yourself');
		expect(listed.description).toContain('an assumption the work depends on');
	});
	it('ask_user takes an optional stop entry of 1–200 characters', () => {
		const listed = tool(null, 'ask_user')!;
		const stop = listed.inputSchema.properties.stop;
		expect(stop).toBeDefined();
		expect(stop?.maxLength).toBe(200);
		expect(stop?.minLength).toBe(1);
		expect(listed.inputSchema.required ?? []).not.toContain('stop');
	});
});

// ── slice B: who answers, the decisions and the return to the person, the worktree rule ──

describe('who answers a point of the task (spec/autonomy#points)', () => {
	it('answer reads the task’s level: Full gives the plan and the budget to Brigadir, the questions and gaps to the agent', async () => {
		const s = await setup();
		await writeAutonomy(s.store, { level: 'full' });
		const { value } = await life(s);
		expect(value.current('plan')).toBe('host');
		expect(value.current('budget')).toBe('host');
		expect(value.current('questions')).toBe('agent');
		expect(value.current('gaps')).toBe('agent');
		expect(value.current('hire')).toBe('host');
		expect(value.current('model')).toBe('host');
	});
	it('at Medium the plan, gaps, questions and budget stay with the person; hire and model are Brigadir’s', async () => {
		const s = await setup();
		await s.store.updateTask(s.task, { autonomy: 'medium' });
		const { value } = await life(s);
		expect(value.current('plan')).toBe('you');
		expect(value.current('gaps')).toBe('you');
		expect(value.current('questions')).toBe('you');
		expect(value.current('budget')).toBe('you');
		expect(value.current('hire')).toBe('host');
		expect(value.current('model')).toBe('host');
	});
	it('a task without a level of its own asks the person at every point', async () => {
		const s = await setup();
		await writeAutonomy(s.store, { level: 'full' });
		const { value } = await life(s, { eligible: false });
		for (const point of ['plan', 'questions', 'hire', 'model', 'budget'] as const)
			expect(value.current(point)).toBe('you');
		expect(value.needsWorktree()).toBe(false);
	});
	it('answer reads a change of the global level the watcher has not read yet', async () => {
		const s = await setup(),
			{ value } = await life(s);
		expect(value.current('questions')).toBe('you');
		await writeAutonomy(s.store, { level: 'full' });
		expect(await value.answer('questions')).toBe('agent');
	});
});

describe('a change of the level is heard (spec/autonomy#change)', () => {
	it('onChange runs after the task’s own level changes the table, and not for the same level', async () => {
		const s = await setup(),
			{ value } = await life(s);
		let heard = 0;
		const off = value.onChange(() => heard++);
		await value.setOwn('full');
		expect(heard).toBe(1);
		await value.setOwn('full');
		expect(heard).toBe(1);
		off();
		await value.setOwn('light');
		expect(heard).toBe(1);
	});
	it('onChange runs after a change of the global level the task follows', async () => {
		const s = await setup(),
			{ value } = await life(s);
		let heard = 0;
		value.onChange(() => heard++);
		await writeAutonomy(s.store, { level: 'full' });
		await until(() => (heard > 0 ? true : undefined));
		expect(value.level()).toBe('full');
	});
	it('a task with its own level does not hear a change of the global one', async () => {
		const s = await setup();
		await s.store.updateTask(s.task, { autonomy: 'light' });
		const { value } = await life(s);
		let heard = 0;
		value.onChange(() => heard++);
		await writeAutonomy(s.store, { level: 'full' });
		await value.answer('plan');
		await delay(150);
		expect(heard).toBe(0);
	});
});

describe('decisions without the person and the return to the person (spec/autonomy#decisions, spec/autonomy#rows)', () => {
	it('decided journals autonomy.decided with the level of the moment; handover only when set', async () => {
		const s = await setup();
		await writeAutonomy(s.store, { level: 'full' });
		const { value, events } = await life(s);
		await value.decided({
			point: 'plan',
			by: 'host',
			summary: 'plan approved by Brigadir · after the plan review',
			ref: { kind: 'plan', id: 'p1' },
		});
		await value.decided({
			point: 'hire',
			by: 'host',
			summary: 'hired by Brigadir · 2 workers',
			ref: { kind: 'hire', id: 'h1' },
			handover: true,
		});
		expect(events).toEqual([
			{
				kind: 'autonomy.decided',
				point: 'plan',
				by: 'host',
				level: 'full',
				summary: 'plan approved by Brigadir · after the plan review',
				ref: { kind: 'plan', id: 'p1' },
			},
			{
				kind: 'autonomy.decided',
				point: 'hire',
				by: 'host',
				level: 'full',
				summary: 'hired by Brigadir · 2 workers',
				ref: { kind: 'hire', id: 'h1' },
				handover: true,
			},
		]);
		for (const event of events) expect(isSessionEvent(event)).toBe(true);
	});
	it('returned journals autonomy.returned {point, reason, level, ref?}', async () => {
		const s = await setup();
		await writeAutonomy(s.store, { level: 'full' });
		const { value, events } = await life(s);
		await value.returned('plan', 'no-plan-review', { kind: 'plan', id: 'p1' });
		await value.returned('budget', 'no-pull-request');
		expect(events).toEqual([
			{
				kind: 'autonomy.returned',
				point: 'plan',
				reason: 'no-plan-review',
				level: 'full',
				ref: { kind: 'plan', id: 'p1' },
			},
			{ kind: 'autonomy.returned', point: 'budget', reason: 'no-pull-request', level: 'full' },
		]);
		for (const event of events) expect(isSessionEvent(event)).toBe(true);
	});
});

describe('a ref fits the journal (spec/autonomy#decisions)', () => {
	it('a ref id longer than 200 characters is cut, so the decision and the return still journal', async () => {
		const s = await setup();
		await writeAutonomy(s.store, { level: 'full' });
		const { value, events } = await life(s);
		const long = 'r'.repeat(260);
		await value.decided({
			point: 'model',
			by: 'host',
			summary: 'model GPT-6 Luna · chosen by Brigadir',
			ref: { kind: 'model', id: long },
		});
		await value.returned('questions', 'stop-list', { kind: 'question', id: long });
		expect(events).toHaveLength(2);
		for (const event of events) {
			expect(isSessionEvent(event)).toBe(true);
			expect((event as { ref: { id: string } }).ref.id).toBe(long.slice(0, 200));
		}
	});
});

describe('the worktree rule (spec/autonomy#worktree)', () => {
	it('needsWorktree: Medium, Full, or a Custom table where the agent opens the pull request', async () => {
		const s = await setup(),
			{ value } = await life(s);
		expect(value.needsWorktree()).toBe(false);
		await value.setOwn('light');
		expect(value.needsWorktree()).toBe(false);
		await value.setOwn('medium');
		expect(value.needsWorktree()).toBe(true);
		await value.setOwn('full');
		expect(value.needsWorktree()).toBe(true);
	});
	it('a Custom table where pullRequest is Agent needs a worktree; one where it is You does not', async () => {
		const table = (pullRequest: string) =>
			Object.fromEntries(
				[
					'plan',
					'planDisputes',
					'gaps',
					'questions',
					'hire',
					'model',
					'codeDisputes',
					'workerQuestions',
					'pullRequest',
					'ci',
					'budget',
				].map((point) => [point, point === 'pullRequest' ? pullRequest : 'you'])
			);
		const s = await setup();
		await writeAutonomy(s.store, { level: 'custom', custom: table('agent') });
		const { value } = await life(s);
		expect(value.needsWorktree()).toBe(true);
		await writeAutonomy(s.store, { level: 'custom', custom: table('you') });
		await value.answer('plan');
		expect(value.needsWorktree()).toBe(false);
	});
	it('a failed move leaves the task at Light as its own level, journals the host’s change with no-worktree, and is heard', async () => {
		const s = await setup();
		await writeAutonomy(s.store, { level: 'full' });
		const { value, events, current } = await life(s);
		let heard = 0;
		value.onChange(() => heard++);
		await value.lowerForWorktree();
		expect(events).toEqual([
			{ kind: 'autonomy.level', level: 'light', by: 'host', scope: 'task', reason: 'no-worktree' },
		]);
		expect(isSessionEvent(events[0])).toBe(true);
		expect((await s.store.task(s.task)).autonomy).toBe('light');
		expect(current().autonomy).toBe('light');
		expect(value.level()).toBe('light');
		expect(value.needsWorktree()).toBe(false);
		expect(heard).toBe(1);
		// Light needs no worktree: lowering again changes nothing.
		await value.lowerForWorktree();
		expect(events).toHaveLength(1);
	});
	it('a task at a level that needs no worktree, or without a level of its own, is not lowered', async () => {
		const s = await setup();
		await writeAutonomy(s.store, { level: 'light' });
		const { value, events } = await life(s);
		await value.lowerForWorktree();
		expect(events).toEqual([]);
		const t = await setup();
		await writeAutonomy(t.store, { level: 'full' });
		const other = await life(t, { eligible: false });
		await other.value.lowerForWorktree();
		expect(other.events).toEqual([]);
		expect((await t.store.task(t.task)).autonomy ?? null).toBeNull();
	});
});

it('an entry allowed in this task reaches the agent with its next prompt', async () => {
	const prepared = await setup();
	await writeAutonomy(prepared.store, { level: 'full' });
	const granted = new Set<string>(),
		{ value } = await life(prepared, { granted });
	value.brief();
	await value.sessionStarted(true, true);
	expect(await value.note()).toBeNull();
	granted.add('Deploy');
	const note = await value.note();
	expect(note?.text).toContain('No need to ask before:\n- Deploy');
	await value.noted(note!.view);
	expect(await value.note()).toBeNull();
});
