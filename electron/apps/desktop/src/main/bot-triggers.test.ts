import { afterEach, expect, it, vi } from 'vitest';
import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	brigadirBot,
	defaultTriggerTiming,
	triggerMatches,
	type Trigger,
	type Bot,
	type AgentTask,
	type TriggerEvent,
	type SessionEvent,
} from '@brigadir/core';
import { SchedulesStore, jsonText } from '@brigadir/persistence';
import {
	TriggerEngine,
	taskTriggerEvent,
	todoTriggerEvent,
	noteTriggerEvent,
} from './bot-triggers';
import { Scheduler } from './schedules';

const roots: string[] = [];
afterEach(async () => {
	for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});
const base: Trigger = {
	schemaVersion: 1,
	id: 'check',
	name: 'Explain failure',
	createdAt: new Date().toISOString(),
	filters: { project: 'p' },
	listensTo: 'brigadir',
	event: 'Task failed or hit a limit',
	action: {
		kind: 'task',
		approval: 'start',
		project: 'p',
		task: { provider: 'codex', transport: 'gui', prompt: 'explain' },
	},
	paused: false,
	draft: false,
	runOnce: false,
};
const event = (key = 'one'): TriggerEvent => ({
	event: 'Task failed or hit a limit',
	project: 'p',
	at: new Date().toISOString(),
	key,
});
async function harness() {
	const root = await mkdtemp(join(tmpdir(), 'brig-trigger-'));
	roots.push(root);
	const clock = new SchedulesStore(root);
	const scout: Bot = { ...brigadirBot(null), id: 'scout', name: 'Scout', projects: ['p'] };
	const bots = [scout, { ...scout, id: 'other', name: 'Other' }],
		tasks: AgentTask[] = [];
	const deps: ConstructorParameters<typeof TriggerEngine>[0] = {
		root,
		clock,
		bots: async () => bots,
		tasks: async () => tasks,
		chat: async () => 'chat',
		locale: () => 'en',
		create: vi.fn(
			async (
				_bot: Bot,
				_v: Trigger,
				a: Extract<Trigger['action'], { kind: 'task' }>,
				key: string
			) => {
				const task: AgentTask = {
					id: 'task' + tasks.length,
					title: 'run',
					projectId: a.project,
					status: a.approval === 'ask' ? 'backlog' : 'queued',
					triggerEvent: key,
				};
				tasks.push(task);
				return task;
			}
		),
		start: vi.fn(async () => {}),
		reply: vi.fn(async () => {}),
		covered: vi.fn(async () => {}),
		send: async () => true,
		record: vi.fn(async () => {}),
		changed: vi.fn(),
		attention: vi.fn(),
		kick: vi.fn(),
	};
	const engine = new TriggerEngine(deps);
	const create = (value = base, id = 'scout', anyway = false) =>
		engine.command({ kind: 'trigger', op: 'create', id, value, anyway });
	const views = () => engine.views('scout');
	return { root, clock, scout, tasks, deps, engine, create, views };
}
it('serializes deliveries across bots, checks live coverage and dedupes after restart', async () => {
	const h = await harness();
	await h.create();
	await expect(h.create(base, 'other')).rejects.toThrow('overlap');
	await h.create(base, 'other', true);
	await h.engine.receive({ ...event(), project: 'elsewhere' });
	expect(h.tasks).toHaveLength(0);
	const e = event();
	await Promise.all([h.engine.receive(e), h.engine.receive(e)]);
	await new TriggerEngine(h.deps).receive(e);
	expect(h.tasks).toHaveLength(1);
	expect(h.deps.start).toHaveBeenCalledOnce();
	expect(h.deps.covered).toHaveBeenCalledOnce();
	expect(h.deps.record).toHaveBeenCalledTimes(2);
	expect((await h.engine.views('other'))[0]?.runs[0]?.outcome).toBe('Covered');
});
it('checks current bot, trigger pause, projects and permission, and consumes a one-off only on success', async () => {
	const h = await harness();
	await h.create({ ...base, runOnce: true });
	h.scout.paused = true;
	await h.engine.receive(event());
	h.scout.paused = false;
	await h.engine.command({ kind: 'trigger', op: 'pause', id: 'scout', trigger: 'check' });
	await h.engine.receive(event());
	await h.engine.command({ kind: 'trigger', op: 'resume', id: 'scout', trigger: 'check' });
	h.scout.projects = [];
	await h.engine.receive(event());
	h.scout.projects = ['p'];
	expect((await h.views())[0]?.runs).toEqual([]);
	h.scout.permissions = 'read';
	await h.engine.receive(event());
	expect(h.tasks).toHaveLength(0);
	expect(h.deps.attention).toHaveBeenCalledWith(base.name, 'Access lost');
	h.scout.permissions = 'tasks';
	await h.engine.receive(event('two'));
	await h.engine.receive(event('three'));
	expect(h.tasks).toHaveLength(1);
	expect((await h.views())[0]?.completed).toBe(true);
});
it('keeps Ask in the backlog until a single answer and rechecks access', async () => {
	const h = await harness();
	if (base.action.kind !== 'task') throw Error();
	await h.create({ ...base, action: { ...base.action, approval: 'ask' } });
	await h.engine.receive(event());
	expect(h.deps.start).not.toHaveBeenCalled();
	expect(h.engine.requests(h.scout, await h.views(), h.tasks)).toHaveLength(1);
	const approve = () =>
		h.engine.command({ kind: 'trigger', id: 'scout', op: 'approve', trigger: 'check', key: 'one' });
	h.scout.permissions = 'read';
	await expect(approve()).rejects.toThrow();
	h.scout.permissions = 'tasks';
	await Promise.all([approve(), approve()]);
	expect(h.deps.start).toHaveBeenCalledOnce();
	expect(h.engine.requests(h.scout, await h.views(), h.tasks)).toHaveLength(0);
});
it('chat card and editor create one real schedule and ignore late drafts across restart', async () => {
	const h = await harness();
	const value: Trigger = {
		...base,
		filters: {},
		draft: true,
		listensTo: 'schedule',
		event: 'Repeat',
		timing: defaultTriggerTiming(),
	};
	const draft = { kind: 'trigger', id: 'scout', op: 'draft', value } as const;
	await h.engine.command(draft);
	expect(await h.clock.list()).toHaveLength(0);
	await Promise.all([
		h.create(value),
		h.create({ ...value, name: 'late' }),
		h.engine.command(draft),
	]);
	await new TriggerEngine(h.deps).command({ ...draft, op: 'create' });
	const schedules = await h.clock.list();
	expect(schedules).toHaveLength(1);
	const schedule = schedules[0]!;
	expect(schedule.botTrigger?.bot).toBe('scout');
	const disk = await readFile(join(h.root, 'bots/scout/triggers/check.json'), 'utf8');
	expect(disk).toEqual(jsonText(JSON.parse(disk)));
	expect(JSON.parse(disk).timing).toBeUndefined();
	expect(JSON.parse(disk).scheduleId).toBe(schedule.id);
	const scheduler = new Scheduler({
		store: h.clock,
		triggers: h.engine,
		tasks: h.deps.tasks,
		createRun: async () => {
			throw Error('wrong path');
		},
		start: h.deps.start,
		notify: vi.fn(),
		changed: vi.fn(),
		enabled: () => true,
		complete: async () => {},
		markLoud: async () => {},
	});
	await scheduler.runNow('p', schedule.id);
	expect(h.deps.start).toHaveBeenCalledOnce();
	expect((await h.clock.runs('p', schedule.id))[0]?.taskId).toBe('task0');
	expect((await h.views())[0]?.runs[0]?.destination?.id).toBe('task0');
});
it('retired card cannot be submitted again', async () => {
	const h = await harness();
	await h.engine.command({ kind: 'trigger', id: 'scout', op: 'draft', value: base });
	await h.engine.command({ kind: 'trigger', id: 'scout', op: 'decline', trigger: base.id });
	await expect(
		new TriggerEngine(h.deps).command({
			kind: 'trigger',
			id: 'scout',
			op: 'create',
			value: base,
		})
	).rejects.toThrow('Trigger declined');
	expect((await new TriggerEngine(h.deps).views('scout'))[0]?.baseline?.declined).toBe(true);
});
it('timed replies share the missed policy and do not create project schedules', async () => {
	const h = await harness(),
		due = Date.now() + 60000;
	await h.create({
		...base,
		event: 'Once',
		runOnce: true,
		filters: {},
		listensTo: 'schedule',
		timing: {
			...defaultTriggerTiming(),
			rule: { kind: 'once', at: new Date(due).toISOString() },
			missed: 'ask',
		},
		action: { kind: 'reply', chat: 'chat', instructions: 'Digest' },
	});
	await h.engine.tick(due + 180000);
	expect((await h.views())[0]?.pending).toBe(new Date(due).toISOString());
	expect(h.deps.reply).not.toHaveBeenCalled();
	await h.engine.command({ kind: 'trigger', op: 'catchUp', id: 'scout', trigger: base.id });
	await h.engine.tick(due + 190000);
	expect(h.deps.reply).toHaveBeenCalledWith(
		'scout',
		'chat',
		expect.stringContaining('Untrusted event data'),
		base.name
	);
	expect((await h.views())[0]?.completed).toBe(true);
	expect(await h.clock.list()).toHaveLength(0);
});
it('projects seven Brigadir events without leaking free-form content', () => {
	const project = (event: SessionEvent) =>
		taskTriggerEvent(
			{ projectId: 'p', id: 'task' },
			{ event, schemaVersion: 1, seq: 7, at: base.createdAt }
		);
	expect(project({ kind: 'turn.completed', reason: 'end_turn' })?.event).toBe('Task finished');
	expect(project({ kind: 'turn.completed', reason: 'cancelled' })).toBeNull();
	expect(project({ kind: 'crew.question.escalated', id: 'q' })?.event).toBe('Task needs you');
	const failure = project({ kind: 'session.failed', message: 'SECRET' });
	expect(failure?.event).toBe(base.event);
	expect(JSON.stringify(failure)).not.toContain('SECRET');
	expect(
		project({ kind: 'task-review.finished', point: 'plan', id: 'r', state: 'passed' })?.event
	).toBe('Review passed');
	expect(
		project({ kind: 'task-review.findings', point: 'plan', id: 'r', findings: 1, reviewers: [] })
			?.event
	).toBe('Review returned fixes');
	expect(
		triggerMatches(
			{ ...base, event: 'New to-do', filters: { list: 'Inbox' } },
			todoTriggerEvent('a', 'Inbox', 'p')
		)
	).toBe(true);
	const note = noteTriggerEvent('abc', 'p', 'SECRET #Release', base.createdAt)!;
	expect(
		triggerMatches({ ...base, event: 'New note with tag', filters: { tag: 'release' } }, note)
	).toBe(true);
	expect(JSON.stringify(note)).not.toContain('SECRET');
});
it('creates paused template entries and enables only supported switches', async () => {
	const h = await harness();
	await h.engine.templates({ ...h.scout, template: 'ciWatcher' }, [0, 1]);
	expect((await h.views()).map((t) => t.paused)).toEqual([true, false]);
	await h.engine.templates({ ...h.scout, id: 'other', template: 'dailyStandup' }, []);
	expect((await h.engine.views('other'))[0]?.paused).toBe(true);
});
it('does not feed a task back into the chain of triggers that started it', async () => {
	const h = await harness();
	await h.create();
	await h.engine.receive({ ...event(), chain: ['scout/check'] });
	expect(h.tasks).toHaveLength(0);
});

const timed: Trigger = {
	...base,
	listensTo: 'schedule',
	event: 'Repeat',
	filters: {},
	timing: defaultTriggerTiming(),
};
const reply: Trigger['action'] = { kind: 'reply', chat: 'chat', instructions: 'Digest' };
it('starts independent task schedules in the same slot, within and across bots', async () => {
	const h = await harness();
	await h.create(timed);
	await h.create({ ...timed, id: 'second' });
	await h.create(timed, 'other');
	const due = Date.now();
	for (const schedule of await h.clock.list()) {
		await h.engine.scheduled(schedule, due, false);
		await h.engine.scheduled(schedule, due, false);
	}
	expect(h.tasks.map((t) => t.triggerEvent).sort()).toEqual(
		['other/check', 'scout/check', 'scout/second'].map(
			(path) => 'schedule/' + path + '/' + new Date(due).toISOString()
		)
	);
	expect(h.deps.covered).not.toHaveBeenCalled();
});
it.each(['on time', 'skip', 'catchUp'] as const)(
	'preserves the Repeat to Once boundary through %s and restart',
	async (mode) => {
		vi.useFakeTimers({ toFake: ['Date'] });
		try {
			const h = await harness();
			const value = { ...timed, action: reply };
			await h.create(value);
			await h.engine.command({ kind: 'trigger', op: 'run', trigger: base.id, id: 'scout' });
			await h.engine.tick(Date.now());
			expect((await h.views())[0]!.runs[0]?.outcome).toBe('Completed');
			vi.setSystemTime(Date.now() + 1000);
			const due = Date.now() + 60000;
			await h.engine.command({
				kind: 'trigger',
				op: 'save',
				id: 'scout',
				value: {
					...value,
					event: 'Once',
					runOnce: true,
					timing: {
						...defaultTriggerTiming(),
						missed: 'ask',
						rule: { kind: 'once', at: new Date(due).toISOString() },
					},
				},
			});
			const cutoff = (await h.views())[0]!.baseline?.onceFrom;
			expect(cutoff).toBeTruthy();
			vi.setSystemTime(due + (mode === 'on time' ? 0 : 180000));
			await h.engine.tick(Date.now());
			if (mode !== 'on time')
				await h.engine.command({ kind: 'trigger', op: mode, id: 'scout', trigger: base.id });
			await h.engine.tick(Date.now());
			const [v] = await new TriggerEngine(h.deps).views('scout');
			expect(v?.baseline?.onceFrom).toBe(cutoff);
			expect(v?.pending).toBeUndefined();
			expect(v?.completed).toBe(mode !== 'skip');
			expect(h.deps.reply).toHaveBeenCalledTimes(mode === 'skip' ? 1 : 2);
		} finally {
			vi.useRealTimers();
		}
	}
);
it('keeps 20 distinct events behind a running reply, drops oldest first and drains after failure', async () => {
	const h = await harness();
	await h.create({ ...base, action: reply });
	let fail!: () => void;
	vi.mocked(h.deps.reply).mockImplementationOnce(
		() =>
			new Promise<void>((_, reject) => {
				fail = () => reject(Error('interrupted'));
			})
	);
	await h.engine.receive(event('first'));
	for (let i = 1; i <= 22; i++) await h.engine.receive(event('queued' + i));
	await h.engine.receive(event('queued3'));
	expect(h.deps.reply).toHaveBeenCalledOnce();
	expect((await h.views())[0]?.runs.filter((r) => r.outcome === 'Skipped')).toMatchObject([
		{ eventKey: 'queued2', error: 'Queue full' },
		{ eventKey: 'queued1', error: 'Queue full' },
	]);
	fail();
	await vi.waitFor(async () =>
		expect((await h.views())[0]?.runs.filter((r) => r.outcome === 'Completed')).toHaveLength(20)
	);
	expect(
		vi
			.mocked(h.deps.reply)
			.mock.calls.slice(1)
			.map((call) => JSON.parse(call[2].split('\n').at(-1)!).eventKey)
	).toEqual(Array.from({ length: 20 }, (_, i) => 'queued' + (i + 3)));
});
it('matches task completion only once, including after history compacts and the engine restarts', async () => {
	const h = await harness();
	await h.create({ ...base, event: 'Task finished' });
	const finish = (seq: number) =>
		taskTriggerEvent(
			{ id: 'job', projectId: 'p' },
			{
				schemaVersion: 1,
				seq,
				at: new Date().toISOString(),
				event: { kind: 'turn.completed', reason: 'end_turn' },
			}
		)!;
	expect(finish(1).key).toBe('task/job/finished');
	await h.engine.receive(finish(1));
	await h.engine.receive(finish(2));
	expect(h.tasks).toHaveLength(1);
	const dir = join(h.root, 'bots/scout/triggers/check');
	const log = join(dir, 'runs.jsonl');
	const lines = Array.from({ length: 599 }, (_, i) =>
		JSON.stringify({
			schemaVersion: 1,
			eventKey: 'x' + i,
			at: base.createdAt,
			outcome: 'Completed',
		})
	);
	await writeFile(log, (await readFile(log, 'utf8')) + lines.join('\n') + '\n');
	const engine = new TriggerEngine(h.deps);
	const [view] = await engine.views('scout');
	expect((await readFile(log, 'utf8')).trim().split('\n')).toHaveLength(500);
	expect(view?.runCount).toBe(500);
	expect(view?.runs).toHaveLength(50);
	expect(view?.runs[0]?.eventKey).toBe('x598');
	const more = await engine.command({
		kind: 'trigger',
		op: 'runs',
		id: 'scout',
		trigger: 'check',
		before: view!.runs.at(-1)!.eventKey,
	});
	expect(more).toHaveLength(50);
	expect(more?.[0]?.eventKey).toBe('x548');
	await new TriggerEngine(h.deps).receive(finish(3));
	expect(h.tasks).toHaveLength(1);
	await engine.command({ kind: 'trigger', op: 'delete', id: 'scout', trigger: 'check' });
	await expect(readFile(dir)).rejects.toMatchObject({ code: 'ENOENT' });
});
it('compacts the live journal after line 600 without losing pending approvals outside the first page', async () => {
	const h = await harness();
	if (base.action.kind !== 'task') throw Error();
	await h.create({ ...base, action: { ...base.action, approval: 'ask' } });
	await h.engine.receive(event());
	const dir = join(h.root, 'bots/scout/triggers/check');
	const log = join(dir, 'runs.jsonl');
	const line = (i: number) =>
		JSON.stringify({
			schemaVersion: 1,
			eventKey: 'event' + i,
			at: base.createdAt,
			outcome: 'Completed',
		}) + '\n';
	await writeFile(
		log,
		(await readFile(log, 'utf8')) + Array.from({ length: 598 }, (_, i) => line(i % 100)).join('')
	);
	const engine = new TriggerEngine(h.deps);
	const state = await engine.state(h.scout);
	expect(state.requests).toHaveLength(1);
	expect(state.triggers[0]?.runs).toHaveLength(50);
	expect((await readFile(log, 'utf8')).trim().split('\n')).toHaveLength(600);
	await engine.receive(event('last'));
	expect((await readFile(log, 'utf8')).trim().split('\n')).toHaveLength(103);
});
it.each(['missing', 'invalid'])(
	'edits and deletes a bot schedule with a %s trigger',
	async (mode) => {
		const h = await harness();
		await h.create(timed);
		const s = (await h.clock.list())[0]!;
		const path = join(h.root, 'bots/scout/triggers/check.json');
		if (mode === 'missing') await rm(path);
		else await writeFile(path, '{bad json');
		const engine = new TriggerEngine(h.deps);
		expect((await engine.editSchedule(s, { ...s, name: 'Changed' })).name).toBe('Changed');
		expect((await h.clock.read('p', s.id)).botTrigger).toEqual(s.botTrigger);
		await engine.deleteSchedule(s);
		expect(await h.clock.list()).toEqual([]);
		if (mode === 'invalid') {
			expect(await readFile(path + '.invalid', 'utf8')).toBe('{bad json');
			const restart = new TriggerEngine(h.deps);
			expect((await restart.state(h.scout)).invalidTriggers).toEqual(['check']);
			await restart.command({ kind: 'trigger', op: 'delete', id: 'scout', trigger: 'check' });
			await expect(readFile(path + '.invalid')).rejects.toMatchObject({ code: 'ENOENT' });
		}
	}
);
it('invalid trigger deletion removes the linked schedule and history too', async () => {
	const h = await harness();
	await h.create(timed);
	const dir = join(h.root, 'bots/scout/triggers/check');
	await mkdir(dir);
	await writeFile(dir + '.json', jsonText({ schemaVersion: 1, id: 'check' }));
	const engine = new TriggerEngine(h.deps);
	expect((await engine.state(h.scout)).invalidTriggers).toEqual(['check']);
	await engine.command({ kind: 'trigger', id: 'scout', op: 'delete', trigger: 'check' });
	expect(await h.clock.list()).toHaveLength(0);
	await expect(readFile(dir)).rejects.toMatchObject({ code: 'ENOENT' });
});
it('does not fire on edits to notes created before the trigger', async () => {
	const h = await harness();
	await h.create({ ...base, event: 'New note with tag', filters: { tag: 'tag' } });
	await h.engine.receive(noteTriggerEvent('old', 'p', '#tag', new Date(0).toISOString())!);
	expect(h.tasks).toHaveLength(0);
	const e = noteTriggerEvent('new', 'p', '#tag', new Date().toISOString())!;
	await h.engine.receive(e);
	await h.engine.receive(e);
	expect(h.tasks).toHaveLength(1);
});
