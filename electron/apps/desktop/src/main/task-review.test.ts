import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SessionStore, atomicJson } from '@brigadir/persistence';
import {
	builtinAgentTemplates,
	resolveCrewAgent,
	taskReviewers,
	taskReviewRootId,
	taskReviewRootName,
	taskReviewSpec,
	templateLookup,
	type AgentCheck,
	type AgentProvider,
	type CrewWorkerRecord,
	type ProviderCatalog,
} from '@brigadir/core';
import { memberState, readTaskReview, rememberedReviewCrew, reviewerFor } from './task-review';

const run = promisify(execFile);
const cleanup: (() => Promise<unknown>)[] = [];
afterEach(async () => {
	for (const fn of cleanup.splice(0).reverse()) await fn();
});
const check = (provider: 'claude' | 'codex', signIn: AgentCheck['signIn'], found = true) =>
	({ provider, found, via: 'path', version: '1', signIn }) as AgentCheck;
const catalog = (model: string, effort: string): ProviderCatalog =>
	({
		options: [
			{
				id: 'model',
				name: 'Model',
				category: 'model',
				kind: 'select',
				description: null,
				value: model,
				choices: [{ value: model, name: model }],
			},
			{
				id: 'effort',
				name: 'Effort',
				category: 'thought_level',
				kind: 'select',
				description: null,
				value: effort,
				choices: [{ value: effort, name: effort }],
			},
		],
	}) as unknown as ProviderCatalog;

describe('who reviews, from the app’s state (spec/reviews#who)', () => {
	const base = {
		author: 'claude' as const,
		point: 'mid' as const,
		enabled: { claude: true, codex: true },
		actionAgents: {},
		catalogs: { codex: catalog('gpt-5.5', 'medium') },
	};
	it('another provider signed in: its catalog’s own model and effort', () => {
		expect(
			reviewerFor({ ...base, agents: [check('claude', 'signed-in'), check('codex', 'signed-in')] })
		).toEqual({ provider: 'codex', model: 'gpt-5.5', effort: 'medium', source: 'other' });
	});
	it('the other provider absent, signed out or not known: a fresh session of the task’s own', () => {
		for (const agents of [
			[check('claude', 'signed-in'), check('codex', 'signed-out')],
			[check('claude', 'signed-in'), check('codex', 'signed-in', false)],
			[check('claude', 'signed-in'), check('codex', 'unknown')],
			[],
		])
			expect(reviewerFor({ ...base, agents })).toMatchObject({
				provider: 'claude',
				source: 'same',
			});
	});
	it('the setting of the point wins: Plan review for the plan, Code reviews for the rest', () => {
		const actionAgents = {
			planReview: { provider: 'claude' as const, model: 'opus', name: 'Opus', effort: 'high' },
			taskReview: { provider: 'claude' as const, model: 'sonnet', name: 'Sonnet', effort: null },
		};
		const agents = [check('claude', 'signed-in'), check('codex', 'signed-in')];
		expect(reviewerFor({ ...base, agents, actionAgents })).toEqual({
			provider: 'claude',
			model: 'sonnet',
			effort: null,
			source: 'setting',
		});
		expect(reviewerFor({ ...base, point: 'plan', agents, actionAgents })).toMatchObject({
			model: 'opus',
			source: 'setting',
		});
	});
});

describe('what the window reads (spec/reviews#strip, spec/reviews#before-pr)', () => {
	async function task() {
		const root = await mkdtemp(join(tmpdir(), 'brigadir-main-review-'));
		cleanup.push(() => rm(root, { recursive: true, force: true }));
		const repo = join(root, 'repo');
		await mkdir(repo);
		await run('git', ['init', '-q', '-b', 'main'], { cwd: repo });
		const store = await SessionStore.at(join(root, 'data'));
		const project = await store.addProject(repo);
		const created = await store.createTask(project.id, 'T', 'claude', 'gui', 'T');
		return { store, key: { projectId: created.projectId, id: created.id } };
	}
	it('reads a version-2 record with its past reviews and the findings of each', async () => {
		const { store, key } = await task();
		const review = (id: string, point: 'mid' | 'pre-pr', state: string) => ({
			id,
			point,
			target: { taskId: key.id },
			startedBy: point === 'mid' ? 'agent' : 'person',
			who: { kind: 'agent' },
			instructions: '',
			guidance: '',
			startedAt: '2026-01-01T00:00:00.000Z',
			state,
			round: 2,
			passes: 1,
			reviewers: ['Codex'],
			trees: [],
		});
		await atomicJson(join(await store.taskDir(key), 'task-review.json'), {
			schemaVersion: 2,
			proposal: null,
			review: review('r2', 'pre-pr', 'yours'),
			past: [review('r1', 'mid', 'passed')],
		});
		const finding = (id: string, reviewId: string, marks: Record<string, unknown>) => ({
			id,
			version: 1,
			text: id,
			at: '',
			anchor: { scopeId: 's1', path: 'src/a.ts', start: 4 },
			review: { reviewId, round: 1, reviewer: 'Codex', ...marks },
			replies: [{ author: 'Codex', text: 'Still there.', at: '', round: 2, agent: false }],
			sent: true,
		});
		const view = await readTaskReview(store, key, async () => ({
			comments: [
				finding('a', 'r1', { closed: 2 }),
				finding('b', 'r2', { open: 2 }),
				finding('c', 'other', {}),
			] as never,
		}));
		expect(view.review).toMatchObject({ id: 'r2', state: 'yours' });
		expect(view.past.map((item) => item.id)).toEqual(['r1']);
		expect(view.comments.map((item) => [item.id, item.reviewId, item.state])).toEqual([
			['a', 'r1', 'fixed'],
			['b', 'r2', 'open'],
		]);
		expect(view.comments[1]!.reason).toBe('Still there.');
		expect(view.beforePR).toBe('running');
	});
	it('a reviewer that approved with a remark shows it; a remark is never a finding (spec/reviews#remark)', () => {
		const verdict = (approved: boolean, note?: string) => ({
			reviewerNodeId: 'n1',
			reviewer: 'Codex',
			approved,
			comments: approved ? 0 : 1,
			at: '2026-01-01T00:00:00.000Z',
			...(note ? { note } : {}),
		});
		const run = (item: ReturnType<typeof verdict>) =>
			({ verdicts: [item], state: 'approved', round: 1, dispatched: ['n1'] }) as never;
		const review = { state: 'passed' } as never;
		expect(
			memberState(review, run(verdict(true, 'Ran shout("Ann"): HELLO, ANN.')), 'n1', null, [])
		).toEqual({
			state: 'approved',
			findings: 0,
			since: '2026-01-01T00:00:00.000Z',
			note: 'Ran shout("Ann"): HELLO, ANN.',
		});
		expect(memberState(review, run(verdict(true)), 'n1', null, [])).not.toHaveProperty('note');
	});
	it("a reviewer's count while the person decides is its open findings, the task line's count; after Accept it reads accepted (spec/reviews#surfaces)", () => {
		const verdict = {
			reviewerNodeId: 'n1',
			reviewer: 'Codex',
			approved: false,
			comments: 2,
			at: '2026-01-01T00:00:00.000Z',
		};
		const run = { verdicts: [verdict], state: 'done', round: 2, dispatched: ['n1'] } as never;
		const filed = [{ state: 'fixed' as const }, { state: 'open' as const }];
		expect(memberState({ state: 'yours' } as never, run, 'n1', null, filed)).toMatchObject({
			state: 'open',
			findings: 1,
		});
		expect(memberState({ state: 'fixing' } as never, run, 'n1', null, filed)).toMatchObject({
			state: 'findings',
			findings: 2,
		});
		expect(memberState({ state: 'accepted' } as never, run, 'n1', null, filed)).toMatchObject({
			state: 'accepted',
		});
		expect(memberState({ state: 'stopped' } as never, run, 'n1', 'failed', filed)).toMatchObject({
			state: 'stopped',
		});
		expect(memberState({ state: 'reading' } as never, null, 'n1', 'failed', [])).toMatchObject({
			state: 'failed',
		});
	});
	/** A task whose mid-task review counts two reviewers, Codex and Claude, each with its own task; the first read went out to both. */
	async function reviewed(review: Record<string, unknown>) {
		const { store, key } = await task();
		const agent = (provider: AgentProvider, name: string) =>
			resolveCrewAgent(
				{ id: 'reviewer', name, template: 'reviewer', provider },
				{ lookup: templateLookup([...builtinAgentTemplates]), defaultProvider: provider },
				[],
				false
			);
		const reviewers = taskReviewers([agent('codex', 'Codex'), agent('claude', 'Claude')]);
		await store.updateTask(key, { reviewCrew: taskReviewSpec('claude', reviewers) });
		const workers: CrewWorkerRecord[] = [];
		for (const node of reviewers) {
			const worker = await store.createTask(key.projectId, 'reviews the changes', node.provider);
			workers.push({
				taskId: worker.id,
				nodeId: node.id,
				name: node.name,
				title: 'reviews the changes',
				createdAt: '2026-01-01T00:00:00.000Z',
				planPartId: null,
			});
		}
		const dir = await store.taskDir(key);
		await atomicJson(join(dir, 'crew-workers.json'), { schemaVersion: 1, workers });
		await atomicJson(join(dir, 'crew-reviews.json'), {
			schemaVersion: 1,
			reviews: [
				{
					reviewId: 'run-1',
					taskId: key.id,
					nodeId: taskReviewRootId,
					name: taskReviewRootName,
					title: 'T',
					reportSeq: 1,
					reportHash: 'h',
					scopeSnapshots: [],
					round: 1,
					reviewerNodeIds: reviewers.map((node) => node.id),
					dispatched: reviewers.map((node) => node.id),
					verdicts: [],
					state: 'cancelled',
					createdAt: '2026-01-01T00:00:00.000Z',
				},
			],
		});
		await atomicJson(join(dir, 'task-review.json'), {
			schemaVersion: 2,
			proposal: null,
			review: {
				id: 'm1',
				point: 'mid',
				target: { taskId: key.id },
				startedBy: 'agent',
				who: { kind: 'agent' },
				instructions: '',
				guidance: '',
				startedAt: '2026-01-01T00:00:00.000Z',
				state: 'reading',
				round: 1,
				passes: 0,
				reviewers: reviewers.map((node) => node.name),
				trees: [],
				...review,
			},
			past: [],
		});
		const view = await readTaskReview(store, key, async () => ({ comments: [] }));
		return { view, workers };
	}
	it('a review that ended without a result keeps its reviewers: the silent one reads no-result, the other stopped (spec/reviews#no-result)', async () => {
		const { view, workers } = await reviewed({
			state: 'failed',
			failure: 'Codex ended two turns without a verdict.',
			noResult: ['Codex'],
			finishedAt: '2026-01-01T00:05:00.000Z',
		});
		expect(view.review).toMatchObject({ state: 'failed', noResult: ['Codex'] });
		expect(view.members.map((member) => [member.name, member.provider, member.state])).toEqual([
			['Codex', 'codex', 'no-result'],
			['Claude', 'claude', 'stopped'],
		]);
		// Each row still leads to its reviewer's log.
		expect(view.members.map((member) => member.taskId)).toEqual(
			workers.map((worker) => worker.taskId)
		);
	});
	it('a review that did not start counts no reviewer, whatever an earlier review left in the crew (spec/reviews#surfaces)', async () => {
		const { view } = await reviewed({
			state: 'failed',
			failure: 'No reviewer is available: no agent is signed in.',
			finishedAt: '2026-01-01T00:00:00.000Z',
		});
		expect(view.review).toMatchObject({ state: 'failed' });
		expect(view.members).toEqual([]);
		// The same crew under a review that runs has its rows: the empty list above is the failed start, not the fixture.
		const running = await reviewed({ state: 'reading' });
		expect(running.view.members.map((member) => member.name)).toEqual(['Codex', 'Claude']);
	});
	it('a reviewer cut off by a review that ended without a result reads stopped, not starting or did not start (spec/reviews#no-result)', () => {
		const failed = { state: 'failed', noResult: ['Codex'] } as never;
		const run = (verdicts: unknown[]) =>
			({ verdicts, state: 'cancelled', round: 1, dispatched: ['n1', 'n2'] }) as never;
		expect(memberState(failed, run([]), 'n1', 'done', [])).toEqual({
			state: 'stopped',
			findings: 0,
			since: null,
		});
		expect(memberState(failed, null, 'n1', null, [])).toMatchObject({ state: 'stopped' });
		// Its session ended with the stop: still stopped.
		expect(memberState(failed, run([]), 'n1', 'failed', [])).toMatchObject({ state: 'stopped' });
		// Another reviewer's verdict is not this one's.
		const other = {
			reviewerNodeId: 'n2',
			reviewer: 'Claude',
			approved: true,
			comments: 0,
			at: '2026-01-01T00:00:00.000Z',
		};
		expect(memberState(failed, run([other]), 'n1', 'done', [])).toMatchObject({ state: 'stopped' });
	});
	it('Create PR during a mid-task review expands that review instead of starting one', async () => {
		const { store, key } = await task();
		await atomicJson(join(await store.taskDir(key), 'task-review.json'), {
			schemaVersion: 2,
			proposal: null,
			review: {
				id: 'm1',
				point: 'mid',
				target: { taskId: key.id },
				startedBy: 'agent',
				who: { kind: 'agent' },
				instructions: '',
				guidance: '',
				startedAt: '2026-01-01T00:00:00.000Z',
				state: 'reading',
				round: 1,
				passes: 0,
				reviewers: ['Codex'],
				trees: [],
			},
			past: [],
		});
		expect((await readTaskReview(store, key, async () => ({ comments: [] }))).beforePR).toBe(
			'running'
		);
	});
	it('a task without changes needs no review before the PR', async () => {
		const { store, key } = await task();
		expect((await readTaskReview(store, key, async () => ({ comments: [] }))).beforePR).toBe(
			'covered'
		);
	});
});

describe('a crew remembered for code reviews (spec/reviews#who)', () => {
	it('counts as no crew once the library has hidden or lost it', () => {
		const library = {
			crews: [{ id: 'mine' }, { id: 'default' }] as never,
			hiddenCrews: ['default'],
		};
		expect(rememberedReviewCrew(library, 'mine')).toBe('mine');
		expect(rememberedReviewCrew(library, 'default')).toBeNull();
		expect(rememberedReviewCrew(library, 'tests')).toBeNull();
		expect(rememberedReviewCrew(library, null)).toBeNull();
	});
});
