import { afterEach, expect, it, vi } from 'vitest';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { SessionStore, atomicJson } from '@brigadir/persistence';
import {
	builtinAgentTemplates,
	builtinCrewTemplates,
	resolveCrew,
	reviewCrewTemplateId,
	templateLookup,
	type AutonomyAnswerer,
	type CrewQuestion,
	type CrewWorkerRecord,
	type EventRecord,
	type SessionEvent,
} from '@brigadir/core';
import { CrewHost } from './crew';
import type { ArbiterResolution } from './arbiter';

/**
 * spec/autonomy#worker-questions, spec/autonomy#change, spec/autonomy#arbiter-session: an escalated worker's question that waits for the person
 * goes to the arbiter once — whether the start-up recovery or the hand-over at the level's change sees it first — and again only after a later
 * change of the level once the arbiter could not take it.
 */
const cleanup: (() => Promise<unknown>)[] = [];
afterEach(async () => {
	for (const fn of cleanup.splice(0).reverse()) await fn();
});
const delay = (ms: number) => new Promise((done) => setTimeout(done, ms));
const reviewCrew = builtinCrewTemplates.find((item) => item.id === reviewCrewTemplateId)!;

async function crewWithQuestion() {
	const root = await mkdtemp(join(tmpdir(), 'brigadir-crew-arbiter-'));
	cleanup.push(() => rm(root, { recursive: true, force: true }));
	const repo = join(root, 'repo');
	await mkdir(repo, { recursive: true });
	const store = await SessionStore.at(join(root, 'data')),
		project = await store.addProject(repo);
	const spec = resolveCrew(reviewCrew, {
		lookup: templateLookup([...builtinAgentTemplates]),
		defaultProvider: 'claude',
		now: new Date().toISOString(),
	});
	let task = await store.createTask(project.id, 'Client screen', 'claude', 'gui', 'Build it');
	task = await store.updateTask(task, { crew: spec });
	const worker = await store.createTask(project.id, 'Notes', 'codex', 'gui', 'Notes part');
	const dir = await store.taskDir(task);
	const record: CrewWorkerRecord = {
		taskId: worker.id,
		nodeId: 'developer-1',
		name: 'Astra',
		title: 'Notes',
		createdAt: new Date().toISOString(),
		planPartId: null,
		// A worker that is no longer linked: the test needs no worker host.
		acceptedAt: new Date().toISOString(),
	};
	await atomicJson(join(dir, 'crew-workers.json'), { schemaVersion: 1, workers: [record] });
	const question: CrewQuestion = {
		id: 'q1',
		workerTaskId: worker.id,
		parentTaskId: task.id,
		callId: 'call-1',
		agent: 'Astra',
		question: 'Which store keeps the notes?',
		options: [],
		createdAt: new Date(Date.now() - 600_000).toISOString(),
		escalateAt: new Date(Date.now() - 300_000).toISOString(),
		state: 'escalated',
	};
	await atomicJson(join(dir, 'crew-questions.json'), {
		schemaVersion: 1,
		questions: [question],
	});
	const events: SessionEvent[] = [];
	const records = (): EventRecord[] =>
		events.map((event, index) => ({ schemaVersion: 1, seq: index + 1, at: '', event }));
	// The question escalated before the stop.
	events.push({ kind: 'crew.question.escalated', id: question.id });
	/** The arbiter side: resolving it is held until the test lets it go. */
	const arb = {
		answerer: 'arbiter' as AutonomyAnswerer,
		resolved: 0,
		release: [] as ((value: ArbiterResolution) => void)[],
	};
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
		records,
		parent: () => null,
		arbiter: {
			answer: async () => arb.answerer,
			level: () => 'full',
			resolve: () => {
				arb.resolved++;
				return new Promise<ArbiterResolution>((done) => arb.release.push(done));
			},
			adopt: async () => {
				throw new Error('No node in this test.');
			},
			emit: async (event) => {
				events.push(event);
			},
		},
	});
	host['watchSlots'] = () => {};
	cleanup.push(() => host.stop());
	const returned = () =>
		events.filter(
			(event) =>
				event.kind === 'autonomy.returned' &&
				event.ref?.kind === 'workerQuestion' &&
				event.ref.id === question.id
		);
	return { store, task, worker, host, events, arb, returned };
}
const noArbiter: ArbiterResolution = { failure: 'No arbiter is available: no agent is signed in.' };

it('an escalated question with no arbiter round goes to the arbiter once when both the start-up recovery and the hand-over see it', async () => {
	const c = await crewWithQuestion();
	await c.host.start();
	await c.host.arbiterHandOver();
	await delay(50);
	expect(c.arb.resolved).toBe(1);
	// The arbiter cannot take it: the question is the person's, journaled once.
	c.arb.release.shift()!(noArbiter);
	await delay(50);
	expect(c.returned()).toEqual([
		expect.objectContaining({ point: 'workerQuestions', reason: 'no-arbiter' }),
	]);
	// Another hand-over with no change of the level since sends nothing.
	await c.host.arbiterHandOver();
	await delay(50);
	expect(c.arb.resolved).toBe(1);
});

it('a question the arbiter could not take goes to it again after a later change of the level', async () => {
	const c = await crewWithQuestion();
	// The task host's start: the crew host, then the hand-over of what waits (spec/autonomy#change).
	await c.host.start();
	await c.host.arbiterHandOver();
	await delay(50);
	expect(c.arb.resolved).toBe(1);
	c.arb.release.shift()!(noArbiter);
	await vi.waitFor(() => expect(c.returned()).toHaveLength(1));
	// The return is journaled before the worker's status is written; only then can the question go again.
	await vi.waitFor(() => expect(c.host['toArbiter'].size).toBe(0));
	c.events.push({ kind: 'autonomy.level', level: 'full', by: 'person', scope: 'task' });
	await c.host.arbiterHandOver();
	await c.host.arbiterHandOver();
	await vi.waitFor(() => expect(c.arb.resolved).toBe(2));
	await delay(50);
	expect(c.arb.resolved).toBe(2);
	c.arb.release.shift()!(noArbiter);
	await vi.waitFor(() => expect(c.returned()).toHaveLength(2));
});

it('at a level that keeps worker questions with the person, neither the recovery nor the hand-over sends it', async () => {
	const c = await crewWithQuestion();
	c.arb.answerer = 'you';
	await c.host.start();
	c.events.push({ kind: 'autonomy.level', level: 'light', by: 'person', scope: 'task' });
	await c.host.arbiterHandOver();
	await delay(50);
	expect(c.arb.resolved).toBe(0);
	expect(c.returned()).toHaveLength(0);
});
