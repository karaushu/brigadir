import { afterEach, expect, it, vi } from 'vitest';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { SessionStore, atomicJson, readDocument } from '@brigadir/persistence';
import {
	builtinAgentTemplates,
	resolveCrew,
	templateLookup,
	type CrewTemplate,
	type CrewWorkerRecord,
	type EventRecord,
	type SessionEvent,
	type TaskKey,
} from '@brigadir/core';
import { CrewHost, type SelfReviewHooks } from './crew';
import {
	arbiterStandbyPrompt,
	arbiterTimeLimitMs,
	isArbiterRun,
	standbyPromptEnd,
	type ArbiterRun,
} from './arbiter';

/**
 * spec/reviews#standby, spec/autonomy#arbiter-session, spec/autonomy#arbiter-ruling: a reviewer's and an arbiter's session start with a standby
 * prompt marked as such, and an arbiter's round with no ruling 15 minutes after its prompt went out goes to the person, its turn stopped.
 * Worker hosts are never launched: the link to a worker answers like a started host and records every command.
 */
const run = promisify(execFile);
const cleanup: (() => Promise<unknown>)[] = [];
afterEach(async () => {
	vi.useRealTimers();
	for (const fn of cleanup.splice(0).reverse()) await fn();
});
const git = (cwd: string, ...args: string[]) =>
	run('git', args, {
		cwd,
		env: {
			...process.env,
			GIT_AUTHOR_NAME: 'T',
			GIT_AUTHOR_EMAIL: 't@x',
			GIT_COMMITTER_NAME: 'T',
			GIT_COMMITTER_EMAIL: 't@x',
		},
	});
const template: CrewTemplate = {
	schemaVersion: 1,
	id: 'standby-crew',
	name: 'Developer + Reviewer',
	builtin: false,
	root: {
		id: 'root',
		name: 'Foreman',
		template: 'foreman-default',
		agents: [
			{ id: 'developer', name: 'Developer', template: 'developer', checkedBy: ['reviewer'] },
			{ id: 'reviewer', name: 'Reviewer', template: 'reviewer' },
			{ id: 'arbiter-1', name: 'Arbiter', template: 'reviewer' },
		],
	},
};
type Command = { taskId: string; kind: string; text?: string; standby?: unknown };

async function fixture() {
	const root = await mkdtemp(join(tmpdir(), 'brigadir-crew-standby-'));
	cleanup.push(() => rm(root, { recursive: true, force: true }));
	const repo = join(root, 'repo');
	await mkdir(repo, { recursive: true });
	await git(repo, 'init', '-q', '-b', 'main');
	await writeFile(join(repo, 'a.txt'), 'a\n');
	await git(repo, 'add', '-A');
	await git(repo, 'commit', '-q', '-m', 'init');
	const store = await SessionStore.at(join(root, 'data')),
		project = await store.addProject(repo);
	const spec = resolveCrew(template, {
		lookup: templateLookup([...builtinAgentTemplates]),
		defaultProvider: 'claude',
		now: new Date().toISOString(),
	});
	let task = await store.createTask(project.id, 'Split the work', 'claude');
	task = await store.updateTask(task, { crew: spec });
	const events: SessionEvent[] = [
		{ kind: 'crew.plan.resolved', id: 'plan', approved: true, parts: [] },
	];
	const commands: Command[] = [];
	const failed: { reviewId: string; failure: string }[] = [];
	const self = {
		point: () => 'pre-pr',
		rule: async () => ({ fix: 0, accept: 0 }),
		arbiterFailed: async (reviewId: string, failure: string) => {
			failed.push({ reviewId, failure });
		},
	} as unknown as SelfReviewHooks;
	/** A started worker host: status and snapshot say its session runs; every command is recorded. */
	const fakeLink = (key: TaskKey) => {
		let close!: () => void;
		const started: EventRecord = {
			schemaVersion: 1,
			seq: 1,
			at: '',
			event: { kind: 'session.started', sessionId: 's', modes: [], modeId: null, options: [] },
		};
		return {
			key,
			closed: new Promise<void>((done) => (close = done)),
			events: new Set<(record: EventRecord) => void>(),
			peer: {
				request: async (method: string, params: { kind?: string }) => {
					if (method === 'status')
						return { connected: true, seq: 1, started: 1, failed: null, busy: false };
					if (method === 'snapshot')
						return { key, records: [started], connected: true, issue: null };
					if (method === 'command') {
						commands.push({ taskId: key.id, ...(params as Omit<Command, 'taskId'>) });
						if (params.kind === 'shutdown') close();
					}
					return {};
				},
				close: () => close(),
			},
		};
	};
	const make = () => {
		const host = new CrewHost({
			store,
			key: task,
			context: {
				role: 'foreman',
				crewKey: task,
				spec,
				node: spec.root,
				parent: null,
				parentKey: null,
				isRoot: true,
			},
			services: {
				dataDir: store.root,
				mcpEntry: resolve('apps/desktop/out/services/mcp-relay'),
				runtime: process.execPath,
			},
			emit: async (event) => {
				events.push(event);
			},
			prompt: async () => {},
			records: () => events.map((event, seq) => ({ schemaVersion: 1, seq, at: '', event })),
			parent: () => null,
			self,
		});
		host['watchSlots'] = () => {};
		host['watchMerges'] = () => {};
		// As the real `spawn` and `link` do, the worker's link is kept by the host once connected.
		const linked = async (key: TaskKey) => {
			const existing = host['links'].get(`${key.projectId}/${key.id}`);
			if (existing) return existing;
			const link = fakeLink(key);
			host['links'].set(`${key.projectId}/${key.id}`, link as never);
			return link;
		};
		host['spawn'] = linked as never;
		host['link'] = linked as never;
		cleanup.push(() => host.stop());
		return host;
	};
	const workerKey = (worker: CrewWorkerRecord): TaskKey => ({
		projectId: task.projectId,
		id: worker.taskId,
	});
	const agent = (id: string) => spec.root.agents.find((item) => item.id === id)!;
	/** The first prompt `launchWorker` sends to the worker's host. */
	const firstPrompt = (worker: CrewWorkerRecord) =>
		commands.find((item) => item.taskId === worker.taskId && item.kind === 'prompt');
	const cancels = (worker: CrewWorkerRecord) =>
		commands.filter((item) => item.taskId === worker.taskId && item.kind === 'cancel');
	return { store, task, events, commands, failed, make, workerKey, agent, firstPrompt, cancels };
}
type Fixture = Awaited<ReturnType<typeof fixture>>;
const signal = () => new AbortController().signal;
/** Lets the host's queue finish what a timer started. */
const drained = (host: CrewHost) => host['serial'](async () => {});

/** An arbiter's round of a dispute, its session started (as its host would report it) — not yet sent its prompt. */
async function openArbiter(f: Fixture, host: CrewHost) {
	const opened = await host.openArbiter({
		agent: f.agent('arbiter-1'),
		kind: 'dispute',
		reviewId: 'review-1',
		point: 'pre-pr',
		prompt: (id) => `Settle the open findings (reviewId review-1, arbiterId ${id}).`,
	});
	const worker = (host['workers'] as CrewWorkerRecord[]).find(
		(item) => item.taskId === opened.taskId
	)!;
	return { opened, worker };
}

it('a reviewer of a member starts with the standby prompt, marked standby; the member’s own first prompt is not (spec/reviews#standby)', async () => {
	const f = await fixture();
	const host = f.make();
	await host.start();
	const created = (await host.tool(
		'create_worker_task',
		{ agent: 'Developer', title: 'Client details', prompt: 'Build the client details screen.' },
		signal()
	)) as { taskId: string };
	const workers = host['workers'] as CrewWorkerRecord[];
	const developer = workers.find((item) => item.taskId === created.taskId)!,
		reviewer = workers.find((item) => item.nodeId === 'reviewer')!;
	expect(reviewer.standby).toBe(true);
	expect(developer.standby).toBeUndefined();
	// The mark is kept: a restarted host reads it back.
	const saved = (await readDocument(join(await f.store.taskDir(f.task), 'crew-workers.json')))
		.workers as CrewWorkerRecord[];
	expect(saved.find((item) => item.taskId === reviewer.taskId)?.standby).toBe(true);
	const reviewerTask = await f.store.task(f.workerKey(reviewer));
	expect(reviewerTask.prompt).toContain(standbyPromptEnd);
	expect(reviewerTask.prompt).not.toMatch(/until then, wait/i);

	await host['launchWorker'](reviewer);
	await host['launchWorker'](developer);
	expect(f.firstPrompt(reviewer)).toMatchObject({
		text: reviewerTask.prompt,
		standby: true,
	});
	const work = f.firstPrompt(developer)!;
	expect(work.text).toBe('Build the client details screen.');
	expect(work).not.toHaveProperty('standby');
}, 30_000);

it('a reviewer of the task’s own changes starts with the standby prompt, marked standby (spec/reviews#standby)', async () => {
	const f = await fixture();
	const host = f.make();
	await host.start();
	host['checksSelf'] = () => true;
	const reviewer = await host['ensureReviewer'](f.agent('reviewer'));
	expect(reviewer.standby).toBe(true);
	const reviewerTask = await f.store.task(f.workerKey(reviewer));
	expect(reviewerTask.prompt).toContain(standbyPromptEnd);
	await host['launchWorker'](reviewer);
	expect(f.firstPrompt(reviewer)).toMatchObject({ text: reviewerTask.prompt, standby: true });
}, 30_000);

it('an arbiter starts with the standby prompt, marked standby, and its round’s prompt follows unmarked (spec/autonomy#arbiter-session)', async () => {
	const f = await fixture();
	const host = f.make();
	await host.start();
	const { opened, worker } = await openArbiter(f, host);
	expect(worker.standby).toBe(true);
	expect((await f.store.task(f.workerKey(worker))).prompt).toBe(arbiterStandbyPrompt);
	await host['launchWorker'](worker);
	expect(f.firstPrompt(worker)).toMatchObject({ text: arbiterStandbyPrompt, standby: true });
	// The session runs: the round's prompt goes out, as work, with the time it went out kept.
	await f.store.setStatus(f.workerKey(worker), 'working');
	await host['serial'](() => host['dispatchArbiters']());
	const round = f.commands.filter(
		(item) => item.taskId === worker.taskId && item.kind === 'prompt'
	);
	expect(round).toHaveLength(2);
	expect(round[1]!.text).toContain(`arbiterId ${opened.id}`);
	expect(round[1]).not.toHaveProperty('standby');
	const saved = (await readDocument(join(await f.store.taskDir(f.task), 'crew-arbiters.json')))
		.arbiters as ArbiterRun[];
	expect(saved.find((item) => item.id === opened.id)).toMatchObject({ dispatched: true });
	expect(typeof saved.find((item) => item.id === opened.id)?.dispatchedAt).toBe('string');
}, 30_000);

it('a round with no ruling when the time limit passes stops the arbiter’s turn and goes to the person (spec/autonomy#arbiter-ruling)', async () => {
	const f = await fixture();
	const host = f.make();
	await host.start();
	const { opened, worker } = await openArbiter(f, host);
	await f.store.setStatus(f.workerKey(worker), 'working');
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
	await host['serial'](() => host['dispatchArbiters']());
	await vi.advanceTimersByTimeAsync(arbiterTimeLimitMs - 1000);
	await drained(host);
	expect(f.cancels(worker)).toEqual([]);
	expect(f.failed).toEqual([]);
	await vi.advanceTimersByTimeAsync(1000);
	await drained(host);
	expect(f.cancels(worker)).toHaveLength(1);
	expect(f.failed).toEqual([{ reviewId: 'review-1', failure: expect.any(String) }]);
	expect(f.failed[0]!.failure.length).toBeGreaterThan(0);
	const runNow = (host['arbiters'] as ArbiterRun[]).find((item) => item.id === opened.id)!;
	expect(runNow.state).toBe('failed');
	// The round is the person's now: a ruling after it is refused.
	await expect(
		host['arbiterTool'](worker, 'rule', { reviewId: 'review-1', rulings: [] })
	).rejects.toThrow();
}, 30_000);

it('a ruling before the time limit leaves the arbiter alone when the limit passes (spec/autonomy#arbiter-ruling)', async () => {
	const f = await fixture();
	const host = f.make();
	await host.start();
	const { opened, worker } = await openArbiter(f, host);
	await f.store.setStatus(f.workerKey(worker), 'working');
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
	await host['serial'](() => host['dispatchArbiters']());
	await vi.advanceTimersByTimeAsync(5 * 60_000);
	await host['arbiterTool'](worker, 'rule', { reviewId: 'review-1', rulings: [] });
	await vi.advanceTimersByTimeAsync(arbiterTimeLimitMs);
	await drained(host);
	expect(f.cancels(worker)).toEqual([]);
	expect(f.failed).toEqual([]);
	expect((host['arbiters'] as ArbiterRun[]).find((item) => item.id === opened.id)!.state).toBe(
		'ruled'
	);
}, 30_000);

it('a round sent again counts its limit from the newer prompt (spec/autonomy#arbiter-ruling)', async () => {
	const f = await fixture();
	const host = f.make();
	await host.start();
	const { opened, worker } = await openArbiter(f, host);
	await f.store.setStatus(f.workerKey(worker), 'working');
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
	await host['serial'](() => host['dispatchArbiters']());
	await vi.advanceTimersByTimeAsync(10 * 60_000);
	// Its prompt was never taken (a restart found it so): it goes out again 10 minutes later.
	const runNow = (host['arbiters'] as ArbiterRun[]).find((item) => item.id === opened.id)!;
	runNow.dispatched = false;
	await host['serial'](() => host['dispatchArbiters']());
	await vi.advanceTimersByTimeAsync(arbiterTimeLimitMs - 10 * 60_000 + 1000);
	await drained(host);
	expect(f.cancels(worker)).toEqual([]);
	expect(f.failed).toEqual([]);
	await vi.advanceTimersByTimeAsync(10 * 60_000);
	await drained(host);
	expect(f.cancels(worker)).toHaveLength(1);
	expect(f.failed).toHaveLength(1);
}, 30_000);

it('a restart keeps the limit from when the round’s prompt went out, not from the restart (spec/autonomy#arbiter-ruling)', async () => {
	const f = await fixture();
	const first = f.make();
	await first.start();
	const { opened, worker } = await openArbiter(f, first);
	await f.store.setStatus(f.workerKey(worker), 'working');
	await first['serial'](() => first['dispatchArbiters']());
	await first.stop();
	// The arbiter's turn of the round runs; the prompt went out 14 minutes before the restart.
	const writer = await f.store.writer(f.workerKey(worker));
	await writer.append({ kind: 'turn.started', text: arbiterStandbyPrompt });
	await writer.append({ kind: 'turn.completed', reason: 'end_turn' });
	await writer.append({ kind: 'turn.started', text: `Settle (arbiterId ${opened.id}).` });
	await writer.close();
	const file = join(await f.store.taskDir(f.task), 'crew-arbiters.json'),
		doc = await readDocument(file),
		runs = doc.arbiters as ArbiterRun[];
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
	runs.find((item) => item.id === opened.id)!.dispatchedAt = new Date(
		Date.now() - arbiterTimeLimitMs + 60_000
	).toISOString();
	await atomicJson(file, { ...doc, arbiters: runs });
	f.commands.length = 0;

	const second = f.make();
	await second.start();
	await drained(second);
	// Nothing was sent again: the round's turn still runs.
	expect(f.commands.filter((item) => item.kind === 'prompt')).toEqual([]);
	await vi.advanceTimersByTimeAsync(59_000);
	await drained(second);
	expect(f.cancels(worker)).toEqual([]);
	expect(f.failed).toEqual([]);
	await vi.advanceTimersByTimeAsync(2_000);
	await drained(second);
	expect(f.cancels(worker)).toHaveLength(1);
	expect(f.failed).toEqual([{ reviewId: 'review-1', failure: expect.any(String) }]);
}, 30_000);

it('reads an arbiter round written before `dispatchedAt` and checks the field (spec/autonomy#arbiter-ruling)', () => {
	const runValue: ArbiterRun = {
		id: 'a1',
		kind: 'dispute',
		reviewId: 'r1',
		nodeId: 'arbiter-1',
		taskId: 't1',
		name: 'Arbiter',
		provider: 'codex',
		scopeSnapshots: [],
		prompt: 'Settle it (arbiterId a1).',
		dispatched: true,
		turns: 0,
		state: 'open',
		createdAt: '2026-01-01T00:00:00.000Z',
	};
	expect(isArbiterRun(runValue)).toBe(true);
	expect(isArbiterRun({ ...runValue, dispatchedAt: '2026-01-01T00:01:00.000Z' })).toBe(true);
	for (const dispatchedAt of [1, null, true])
		expect(isArbiterRun({ ...runValue, dispatchedAt })).toBe(false);
});
