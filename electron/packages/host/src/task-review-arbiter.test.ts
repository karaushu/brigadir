import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SessionStore, atomicJson } from '@brigadir/persistence';
import {
	builtinAgentTemplates,
	resolveCrewAgent,
	templateLookup,
	isSessionEvent,
	type AutonomyAnswerer,
	type AutonomyPoint,
	type EventRecord,
	type ReviewBatch,
	type ReviewComment,
	type ReviewRun,
	type SessionEvent,
	type TaskKey,
} from '@brigadir/core';
import {
	TaskReviewLife,
	type PresentedPlan,
	type ReviewArbiterDeps,
	type StartReview,
	type TaskReviewDeps,
} from './task-review';
import type { ArbiterResolution } from './arbiter';

/**
 * spec/autonomy#disputes, spec/autonomy#arbiter-ruling: what a review's closure check leaves open goes to the arbiter when the task's level
 * gives the point away. Written from the spec: the test plays the reviewer's verdicts, the agent's turns and the arbiter's `rule` call, with
 * a stand-in for the crew host that runs the arbiter's session.
 */
const run = promisify(execFile);
const cleanup: (() => Promise<unknown>)[] = [];
afterEach(async () => {
	for (const fn of cleanup.splice(0).reverse()) await fn();
});
const tree = (c: string) => c.repeat(40);
const lookup = {
	lookup: templateLookup([...builtinAgentTemplates]),
	defaultProvider: 'codex' as const,
};
const reviewer = resolveCrewAgent(
	{ id: 'reviewer', name: 'Codex', template: 'reviewer', provider: 'codex' },
	lookup,
	[],
	false
);
const arbiterAgent = resolveCrewAgent(
	{ id: 'arbiter-1', name: 'Arbiter · Codex', template: 'reviewer', provider: 'codex' },
	lookup,
	[],
	false
);
const start = (patch: Partial<StartReview> = {}): StartReview => ({
	kind: 'startReview',
	reviewers: [reviewer],
	who: { kind: 'agent' },
	instructions: '',
	guidance: '',
	reviewer: { provider: 'codex', model: null, effort: null, source: 'other' },
	...patch,
});
type Opened = Parameters<
	Awaited<ReturnType<ReviewArbiterDeps['host']>>['host']['openArbiter']
>[0] & {
	text: string;
};

async function setup(patch: Partial<TaskReviewDeps> = {}, withArbiter = true) {
	const root = await mkdtemp(join(tmpdir(), 'brigadir-review-arbiter-'));
	cleanup.push(() => rm(root, { recursive: true, force: true }));
	const repo = join(root, 'repo');
	await mkdir(repo);
	await run('git', ['init', '-q', '-b', 'main'], { cwd: repo });
	const store = await SessionStore.at(join(root, 'data'));
	const project = await store.addProject(repo);
	const task = await store.createTask(project.id, 'Client screen', 'claude', 'gui', 'Build it');
	const key: TaskKey = { projectId: task.projectId, id: task.id };
	const records: EventRecord[] = [],
		batches: { text: string; batch: ReviewBatch }[] = [],
		planBatches: { text: string; batch: ReviewBatch }[] = [],
		prompts: string[] = [];
	const state = {
		busy: false,
		trees: [{ scopeId: 's1', tree: tree('a') }],
		checks: 0,
		stopped: 0,
		plan: null as PresentedPlan | null,
		/** Runs as a batch is handed to the agent, before the fake records it (what the review kept on disk by then). */
		onSubmit: null as (() => Promise<void>) | null,
	};
	/** The arbiter side: who answers the point, the arbiter the app resolves, and the session the crew host opens. */
	const arb = {
		answerer: 'arbiter' as AutonomyAnswerer,
		answers: [] as AutonomyPoint[],
		resolution: { agent: arbiterAgent, provider: 'codex' } as ArbiterResolution,
		resolved: 0,
		opened: [] as Opened[],
		cancelled: [] as string[],
		openFails: null as string | null,
		resolveThrows: null as string | null,
		/** The name the arbiter's node got in the crew. */
		joinedName: 'Arbiter · Codex 2',
		joinedFrom: [] as string[],
		/** What the crew host's `arbiterOpen` answers: a round of the review runs in it. */
		open: false,
	};
	// Not a fresh literal: the real crew host also offers `arbiterOpen`, which the hand-over asks after a restart.
	const arbiterHost = {
		openArbiter: async (input: Omit<Opened, 'text'>) => {
			if (arb.openFails) throw new Error(arb.openFails);
			arb.opened.push({ ...input, text: input.prompt('arb-1') });
			return {} as never;
		},
		cancelArbiter: async (reviewId: string) => {
			arb.cancelled.push(reviewId);
		},
		arbiterOpen: (_reviewId: string) => arb.open,
	};
	const arbiter: ReviewArbiterDeps = {
		answer: async (point) => {
			arb.answers.push(point);
			return arb.answerer;
		},
		level: () => 'light',
		resolve: async () => {
			arb.resolved++;
			if (arb.resolveThrows) throw new Error(arb.resolveThrows);
			return arb.resolution;
		},
		// The node joins the task's crew; the crew may rename it (`Arbiter · Codex 2` when the name is taken).
		host: async (agent) => {
			arb.joinedFrom.push(agent.name);
			return { host: arbiterHost, agent: { ...agent, name: arb.joinedName } };
		},
	};
	const host = {
		checkSelf: async () => {
			state.checks++;
		},
		replySelf: async () => {},
		stopSelf: async () => {
			state.stopped++;
		},
		selfTrees: async () => state.trees,
		cancelArbiter: async (reviewId: string) => {
			arb.cancelled.push(reviewId);
		},
		arbiterOpen: (_reviewId: string) => arb.open,
	};
	const emit = async (event: SessionEvent) => {
		// The journal takes only valid events (rule 2).
		if (
			(event.kind.startsWith('task-review.') || event.kind.startsWith('autonomy.')) &&
			!isSessionEvent(event)
		)
			throw new Error(`Invalid event ${JSON.stringify(event)}`);
		records.push({
			schemaVersion: 1,
			seq: records.length + 1,
			at: new Date().toISOString(),
			event,
		});
	};
	const deps: TaskReviewDeps = {
		store,
		key,
		emit,
		records: () => records,
		busy: () => state.busy,
		crew: async () => host,
		existing: () => host,
		settled: () => true,
		submitReview: async (text, batch) => {
			await state.onSubmit?.();
			batches.push({ text, batch });
		},
		resolve: async () => start(),
		changes: async () => 2,
		checkpoint: async () => {},
		prompt: async (text) => {
			prompts.push(text);
		},
		brief: async () => '',
		part: async () => null,
		planWaiting: () => state.plan,
		planFeedback: async (text, batch) => {
			if (!life.planBatchLive(batch.id)) return 'dropped';
			planBatches.push({ text, batch });
			state.plan = null;
			return 'answered';
		},
		dropBatch: async () => {},
		foreman: false,
		...(withArbiter ? { arbiter } : {}),
		...patch,
	};
	let life = new TaskReviewLife(deps);
	await life.load();
	/** The host stopped and started again: a fresh review life reads `task-review.json` and the journal. */
	const restart = async () => {
		life = new TaskReviewLife(deps);
		await life.load();
	};
	const doc = () => life.document();
	const verdict = (round: number, value: 'comments' | 'approved' | 'disputed') =>
		life.hooks().round(
			{
				round,
				scopeSnapshots: [{ scopeId: 's1', base: tree('0'), result: state.trees[0]!.tree }],
				verdicts: [
					{
						reviewerNodeId: 'review-1',
						reviewer: 'Codex',
						approved: value === 'approved',
						comments: 0,
						at: new Date().toISOString(),
					},
				],
			} as unknown as ReviewRun,
			value
		);
	const findings = async (list: Partial<ReviewComment>[]) => {
		const id = doc().review!.id;
		await atomicJson(join(await store.taskDir(key), 'review.json'), {
			schemaVersion: 1,
			notes: [],
			comments: list.map((item, index) => ({
				id: `c${index + 1}`,
				version: 1,
				text: `Finding ${index + 1}`,
				at: new Date().toISOString(),
				anchor: {
					scopeId: 's1',
					path: 'src/a.ts',
					side: 'new',
					blob: tree('b'),
					start: 1,
					end: 1,
					quote: ['x'],
					before: [],
					after: [],
					contextHash: 'h',
					symbolPath: null,
				},
				...item,
				review: { reviewId: id, round: 1, reviewer: 'Codex', ...item.review },
			})),
		});
	};
	const readFindings = async () =>
		JSON.parse(await readFile(join(await store.taskDir(key), 'review.json'), 'utf8'))
			.comments as ReviewComment[];
	const firstRead = async (n: number) => {
		await findings(Array.from({ length: n }, () => ({})));
		await verdict(1, 'comments');
		await life.hooks().submitReview(`batch of ${n}`, { id: 'batch-1', comments: [] });
	};
	const answer = async () => {
		const batch = doc().review!.batch!;
		await emit({ kind: 'turn.started', text: 'fix', review: { id: batch, comments: [] } });
		await emit({ kind: 'turn.completed', reason: 'end_turn' });
		await life.turnEnded();
	};
	/** The review's queued steps ran (a no-op step of the review's own queue). */
	const drain = () => life.batchTaken('none');
	const events = (kind: string) =>
		records.map((record) => record.event).filter((event) => event.kind === kind) as (SessionEvent &
			Record<string, unknown>)[];
	const reviewFile = async () => join(await store.taskDir(key), 'task-review.json');
	/** What `task-review.json` holds on disk now. */
	const onDisk = async () =>
		JSON.parse(await readFile(await reviewFile(), 'utf8')) as ReturnType<typeof doc>;
	/** The person changed the task's level (spec/autonomy#change). */
	const levelChanged = () =>
		emit({ kind: 'autonomy.level', level: 'full', by: 'person', scope: 'task' });
	/** The agent's session took the newest batch: its turn started with the batch, as the host journals it. */
	const taken = () => {
		const review = doc().review!;
		return emit({
			kind: 'turn.started',
			text: 'fix',
			review: { id: review.batch!, comments: [] },
			crew: { kind: 'review-comments', round: Math.max(1, review.round), comments: 1 },
		});
	};
	return {
		store,
		key,
		get life() {
			return life;
		},
		restart,
		onDisk,
		reviewFile,
		levelChanged,
		taken,
		doc,
		state,
		arb,
		records,
		batches,
		planBatches,
		prompts,
		verdict,
		findings,
		readFindings,
		firstRead,
		answer,
		drain,
		events,
		emit,
	};
}
type Setup = Awaited<ReturnType<typeof setup>>;

const objection = {
	author: 'Task agent',
	text: 'It is deliberate.',
	at: '',
	round: 1,
	agent: true,
};
const insist = {
	author: 'Codex',
	text: 'Still refetches on focus.',
	at: '',
	round: 2,
	agent: false,
};
/** The first read found two findings, the agent fixed one and objected to the other, and the closure check left both open. */
async function disputed(
	s: Setup,
	point: StartReview['point'] = 'pre-pr',
	patch: Partial<StartReview> = {}
) {
	await s.life.start(start({ ...(point ? { point } : {}), ...patch } as Partial<StartReview>));
	await s.firstRead(2);
	await s.answer();
	await s.findings([
		{ review: { open: 2 } as never, replies: [objection, insist] },
		{ review: { introduced: 2, round: 2 } as never },
	]);
	await s.verdict(2, 'disputed');
}
const reading = async (s: Setup) =>
	vi.waitFor(() => {
		expect(s.doc().review!.arbiter?.state).toBe('reading');
		// The round is written first, then journaled, then its session opens.
		expect(s.arb.opened).toHaveLength(
			s.events('task-review.arbiter').filter((event) => event.state === 'started').length
		);
		expect(s.arb.opened.length).toBeGreaterThan(0);
	});

describe('open findings of a code review go to the arbiter (spec/autonomy#disputes)', () => {
	it('the closure check’s open findings start the arbiter’s round when the level gives it codeDisputes', async () => {
		const s = await setup();
		await disputed(s);
		await reading(s);
		const review = s.doc().review!;
		expect(review.state).toBe('yours');
		expect(s.arb.answers).toEqual(['codeDisputes']);
		// The resolved node joins the crew; the rows and the session use it as it joined (`Arbiter · Codex 2`).
		expect(s.arb.joinedFrom).toEqual(['Arbiter · Codex']);
		expect(review.arbiter).toMatchObject({
			round: 2,
			state: 'reading',
			provider: 'codex',
			name: 'Arbiter · Codex 2',
		});
		expect(s.events('task-review.arbiter')).toEqual([
			expect.objectContaining({
				id: review.id,
				state: 'started',
				provider: 'codex',
				arbiter: 'Arbiter · Codex 2',
			}),
		]);
		expect(s.arb.opened).toHaveLength(1);
		const opened = s.arb.opened[0]!;
		expect(opened).toMatchObject({ kind: 'dispute', reviewId: review.id, point: 'pre-pr' });
		expect(opened.agent.name).toBe('Arbiter · Codex 2');
		expect(opened.agent.id).toBe(arbiterAgent.id);
		// spec/autonomy#arbiter-session: the prompt names the dispute and both sides' words.
		expect(opened.text).toContain(`of task ${s.key.id} (reviewId ${review.id}, arbiterId arb-1).`);
		expect(opened.text).toMatch(/^Settle the open findings of the /);
		expect(opened.text).toContain(
			'For each finding decide: fix (the finding names a real defect the change must not ship with) or accept (the change may ship as it is). Judge only these findings; do not raise new ones.'
		);
		expect(opened.text).toContain('c1');
		expect(opened.text).toContain('c2');
		expect(opened.text).toContain('It is deliberate.');
		expect(opened.text).toContain('Still refetches on focus.');
		expect(opened.text).toContain('read_diff');
		expect(opened.text).toContain('rule(');
		// Nothing goes to the author meanwhile.
		expect(s.batches).toHaveLength(1);
	});

	it('`fix` sends the findings to the author as one batch with the arbiter’s reasons, then one more closure check', async () => {
		const s = await setup();
		await disputed(s);
		await reading(s);
		const id = s.doc().review!.id;
		const result = await s.life.hooks().rule!(id, [
			{ findingId: 'c1', ruling: 'fix', reason: 'The refetch on focus is a real defect.' },
			{ findingId: 'c2', ruling: 'fix', reason: 'The fix broke the empty state.' },
		]);
		// The ruling answers the call with its counts.
		expect(result).toMatchObject({ fix: 2, accept: 0 });
		const review = s.doc().review!;
		expect(review.state).toBe('fixing');
		expect(review.arbiter!.state).toBe('ruled');
		const batch = s.batches.at(-1)!;
		expect(batch.text).toMatch(
			/^The arbiter ruled that 2 findings must be fixed\. They are from the [^.]+\. Fix each one; /
		);
		expect(batch.text).toContain("The arbiter's reason: The refetch on focus is a real defect.");
		expect(batch.text).toContain("The arbiter's reason: The fix broke the empty state.");
		// Objecting again is not offered.
		expect(batch.text).not.toContain('review_reply');
		expect(batch.batch.comments.map((item) => item.id).sort()).toEqual(['c1', 'c2']);
		expect(s.events('task-review.arbiter').at(-1)).toMatchObject({
			state: 'ruled',
			arbiter: 'Arbiter · Codex 2',
			rulings: [
				// spec/autonomy#data: each ruling keeps its finding's text, so the row names it after the review is gone.
				{ findingId: 'c1', ruling: 'fix', title: 'Finding 1' },
				{ findingId: 'c2', ruling: 'fix', title: 'Finding 2' },
			],
		});
		expect(isSessionEvent(s.events('task-review.arbiter').at(-1))).toBe(true);
		// spec/autonomy#decisions: the ruling is a decision of the task.
		expect(s.events('autonomy.decided')).toEqual([
			expect.objectContaining({
				point: 'codeDisputes',
				by: 'arbiter',
				level: 'light',
				summary: 'arbiter · codex · fix 2',
				ref: { kind: 'review', id, findings: ['c1', 'c2'] },
				// spec/autonomy#decisions: the row `arbiter · <provider> · fix 2` is drawn from these in the interface language.
				parts: { provider: 'codex', fix: 2, accept: 0 },
			}),
		]);
		// The author fixes them; the reviewer checks closure once more and closes them.
		const checks = s.state.checks;
		await s.answer();
		expect(s.state.checks).toBe(checks + 1);
		await s.findings([{ review: { closed: 3 } as never }, { review: { closed: 3 } as never }]);
		await s.verdict(3, 'approved');
		expect(s.doc().review!.state).toBe('passed');
	});

	it('again as often as needed: what the next closure check leaves open goes to the arbiter again', async () => {
		const s = await setup();
		await disputed(s);
		await reading(s);
		const id = s.doc().review!.id;
		await s.life.hooks().rule!(id, [
			{ findingId: 'c1', ruling: 'fix', reason: 'Real.' },
			{ findingId: 'c2', ruling: 'fix', reason: 'Real too.' },
		]);
		await s.answer();
		await s.findings([
			{ review: { open: 3 } as never, replies: [{ ...insist, round: 3 }] },
			{ review: { closed: 3 } as never },
		]);
		await s.verdict(3, 'disputed');
		await vi.waitFor(() => expect(s.arb.opened).toHaveLength(2));
		expect(s.doc().review!.arbiter).toMatchObject({ round: 3, state: 'reading' });
		await expect(
			s.life.hooks().rule!(id, [{ findingId: 'c1', ruling: 'accept', reason: 'Fine now.' }])
		).resolves.toMatchObject({ accept: 1 });
		expect(s.doc().review!.state).toBe('accepted');
	});

	it('`accept` on every finding ends the review `accepted`, recorded as accepted by the arbiter with its reason', async () => {
		const s = await setup();
		await disputed(s);
		await reading(s);
		const id = s.doc().review!.id;
		const result = await s.life.hooks().rule!(id, [
			{ findingId: 'c1', ruling: 'accept', reason: 'Refetching on focus is intended here.' },
			{ findingId: 'c2', ruling: 'accept', reason: 'Cosmetic.' },
		]);
		expect(result).toMatchObject({ fix: 0, accept: 2 });
		expect(s.doc().review!.state).toBe('accepted');
		const [c1, c2] = await s.readFindings();
		expect(c1).toMatchObject({
			resolvedVersion: 1,
			review: {
				accepted: true,
				acceptedBy: 'arbiter',
				acceptedReason: 'Refetching on focus is intended here.',
			},
		});
		expect(c2!.review).toMatchObject({
			accepted: true,
			acceptedBy: 'arbiter',
			acceptedReason: 'Cosmetic.',
		});
		expect(s.events('task-review.finished').at(-1)).toMatchObject({ id, state: 'accepted' });
		expect(s.events('autonomy.decided').at(-1)).toMatchObject({
			by: 'arbiter',
			point: 'codeDisputes',
			summary: 'arbiter · codex · accept 2',
		});
		// Nothing more goes to the author.
		expect(s.batches).toHaveLength(1);
	});

	it('a fix on one and accept on another: when the fix closes, the review ends `accepted`, not `passed`', async () => {
		const s = await setup();
		await disputed(s);
		await reading(s);
		const id = s.doc().review!.id;
		await s.life.hooks().rule!(id, [
			{ findingId: 'c1', ruling: 'fix', reason: 'Real.' },
			{ findingId: 'c2', ruling: 'accept', reason: 'Fine.' },
		]);
		const batch = s.batches.at(-1)!;
		expect(batch.text).toMatch(
			/^The arbiter ruled that 1 finding must be fixed\. It is from the [^.]+\. Fix each one; /
		);
		expect(batch.batch.comments.map((item) => item.id)).toEqual(['c1']);
		expect((await s.readFindings())[1]!.review).toMatchObject({ acceptedBy: 'arbiter' });
		await s.answer();
		const [c1, c2] = await s.readFindings();
		await s.findings([
			{ ...c1, review: { ...c1!.review!, open: undefined, closed: 3 } as never },
			{ ...c2 } as never,
		]);
		await s.verdict(3, 'approved');
		expect(s.doc().review!.state).toBe('accepted');
	});

	it('a mid-task review the arbiter accepted tells the waiting agent to go on (spec/reviews#loop)', async () => {
		const s = await setup();
		await disputed(s, 'mid', { startedBy: 'agent' });
		await reading(s);
		await s.life.hooks().rule!(s.doc().review!.id, [
			{ findingId: 'c1', ruling: 'accept', reason: 'Fine.' },
			{ findingId: 'c2', ruling: 'accept', reason: 'Fine.' },
		]);
		expect(s.prompts).toContain(
			'The arbiter accepted the open findings of the mid-task review. Continue the task.'
		);
	});

	it('a review before the PR the agent started prompts it to open the pull request after the arbiter accepted', async () => {
		const s = await setup();
		await disputed(s, 'pre-pr', { startedBy: 'agent' });
		await reading(s);
		await s.life.hooks().rule!(s.doc().review!.id, [
			{ findingId: 'c1', ruling: 'accept', reason: 'Fine.' },
			{ findingId: 'c2', ruling: 'accept', reason: 'Fine.' },
		]);
		expect(s.prompts.some((text) => text.includes('Open the pull request'))).toBe(true);
	});

	it('the host refuses a ruling on a finding that is not open, and a call that leaves one without a ruling', async () => {
		const s = await setup();
		await disputed(s);
		await reading(s);
		const id = s.doc().review!.id;
		await expect(
			s.life.hooks().rule!(id, [
				{ findingId: 'c1', ruling: 'fix', reason: 'Real.' },
				{ findingId: 'c9', ruling: 'fix', reason: 'Real.' },
			])
		).rejects.toThrow('c9 is not an open finding of this review.');
		await expect(
			s.life.hooks().rule!(id, [{ findingId: 'c1', ruling: 'fix', reason: 'Real.' }])
		).rejects.toThrow('Rule on every open finding: c2.');
		// A refused call changes nothing: the arbiter still reads.
		expect(s.doc().review).toMatchObject({ state: 'yours', arbiter: { state: 'reading' } });
		expect(s.batches).toHaveLength(1);
	});

	it('at a level that keeps codeDisputes with the person, nothing goes to the arbiter', async () => {
		const s = await setup();
		s.arb.answerer = 'you';
		await disputed(s);
		await vi.waitFor(() => expect(s.arb.answers).toEqual(['codeDisputes']));
		await s.drain();
		expect(s.doc().review!.state).toBe('yours');
		expect(s.doc().review!.arbiter).toBeUndefined();
		expect(s.arb.resolved).toBe(0);
		expect(s.arb.opened).toHaveLength(0);
		expect(s.events('task-review.arbiter')).toHaveLength(0);
		expect(s.events('autonomy.returned')).toHaveLength(0);
	});

	it('without the arbiter dependency the open findings go to the person as before', async () => {
		const s = await setup({}, false);
		await disputed(s);
		await s.drain();
		expect(s.doc().review!.state).toBe('yours');
		expect(s.doc().review!.arbiter).toBeUndefined();
	});
});

describe('when the arbiter cannot answer, the dispute is the person’s (spec/autonomy#arbiter-who, spec/autonomy#arbiter-ruling)', () => {
	it('no arbiter is available: the strip’s reason, `autonomy.returned` no-arbiter, and the review stays yours', async () => {
		const s = await setup();
		s.arb.resolution = { failure: 'No arbiter is available: no agent is signed in.' };
		await disputed(s);
		await vi.waitFor(() => expect(s.doc().review!.arbiter?.state).toBe('failed'));
		// The record of the return follows the document.
		await vi.waitFor(() => expect(s.events('autonomy.returned')).not.toHaveLength(0));
		const review = s.doc().review!;
		expect(review.state).toBe('yours');
		expect(review.arbiter!.failure).toBe('No arbiter is available: no agent is signed in.');
		expect(s.arb.opened).toHaveLength(0);
		expect(s.events('autonomy.returned')).toEqual([
			expect.objectContaining({
				point: 'codeDisputes',
				level: 'light',
				reason: 'no-arbiter',
				ref: { kind: 'review', id: review.id },
			}),
		]);
		expect(s.events('autonomy.decided')).toHaveLength(0);
		// The person still decides.
		await s.life.decide('fix');
		expect(s.doc().review!.state).toBe('fixing');
	});

	it('a resolution that fails reads as no arbiter, with the strip’s prefix', async () => {
		const s = await setup();
		s.arb.resolveThrows = 'the app window is gone';
		await disputed(s);
		await vi.waitFor(() => expect(s.doc().review!.arbiter?.state).toBe('failed'));
		// The record of the return follows the document.
		await vi.waitFor(() => expect(s.events('autonomy.returned')).not.toHaveLength(0));
		const review = s.doc().review!;
		expect(review.state).toBe('yours');
		expect(review.arbiter!.failure!.startsWith('No arbiter is available:')).toBe(true);
		expect(s.events('autonomy.returned')).toEqual([
			expect.objectContaining({ point: 'codeDisputes', reason: 'no-arbiter' }),
		]);
	});

	it('the arbiter failed (two turns without a ruling, or its session stopped): `autonomy.returned` arbiter-failed; a later rule is refused', async () => {
		const s = await setup();
		await disputed(s);
		await reading(s);
		const id = s.doc().review!.id;
		await s.life.hooks().arbiterFailed!(id, 'The arbiter ended two turns without a ruling.');
		const review = s.doc().review!;
		expect(review.state).toBe('yours');
		expect(review.arbiter).toMatchObject({ state: 'failed' });
		expect(s.events('task-review.arbiter').at(-1)).toMatchObject({ state: 'failed', id });
		expect(s.events('autonomy.returned')).toEqual([
			expect.objectContaining({ point: 'codeDisputes', reason: 'arbiter-failed' }),
		]);
		await expect(
			s.life.hooks().rule!(id, [
				{ findingId: 'c1', ruling: 'fix', reason: 'Real.' },
				{ findingId: 'c2', ruling: 'fix', reason: 'Real.' },
			])
		).rejects.toThrow(
			'Nothing waits for your ruling: the dispute was settled or handed to the person.'
		);
	});

	it('a session that does not start sends the dispute to the person as the arbiter failed', async () => {
		const s = await setup();
		s.arb.openFails = 'spawn failed';
		await disputed(s);
		await vi.waitFor(() => expect(s.doc().review!.arbiter?.state).toBe('failed'));
		// The record of the return follows the document.
		await vi.waitFor(() => expect(s.events('autonomy.returned')).not.toHaveLength(0));
		expect(s.doc().review!.state).toBe('yours');
		expect(s.events('autonomy.returned')).toEqual([
			expect.objectContaining({ point: 'codeDisputes', reason: 'arbiter-failed' }),
		]);
	});
});

describe('the person answers while the arbiter reads (spec/autonomy#disputes)', () => {
	it('`Fix {n}` cancels the arbiter’s round and the person’s answer stands; a later rule is refused', async () => {
		const s = await setup();
		await disputed(s);
		await reading(s);
		const id = s.doc().review!.id;
		await s.life.decide('fix');
		const review = s.doc().review!;
		expect(review.state).toBe('fixing');
		expect(review.arbiter!.state).toBe('cancelled');
		expect(s.arb.cancelled).toContain(id);
		expect(s.events('task-review.arbiter').at(-1)).toMatchObject({ state: 'cancelled', id });
		expect(s.batches.at(-1)!.text).toContain('The person asks you to fix');
		await expect(
			s.life.hooks().rule!(id, [
				{ findingId: 'c1', ruling: 'accept', reason: 'Fine.' },
				{ findingId: 'c2', ruling: 'accept', reason: 'Fine.' },
			])
		).rejects.toThrow(
			'Nothing waits for your ruling: the dispute was settled or handed to the person.'
		);
		expect(s.doc().review!.state).toBe('fixing');
		expect(s.events('autonomy.decided')).toHaveLength(0);
	});

	it('`Accept` cancels it too; the findings are the person’s accepted ones, with no acceptedBy', async () => {
		const s = await setup();
		await disputed(s);
		await reading(s);
		const id = s.doc().review!.id;
		await s.life.decide('accept');
		expect(s.doc().review!.state).toBe('accepted');
		expect(s.doc().review!.arbiter!.state).toBe('cancelled');
		expect(s.arb.cancelled).toContain(id);
		for (const item of await s.readFindings()) {
			expect(item.review).toMatchObject({ accepted: true });
			expect(item.review!.acceptedBy).toBeUndefined();
		}
		await expect(
			s.life.hooks().rule!(id, [
				{ findingId: 'c1', ruling: 'fix', reason: 'Real.' },
				{ findingId: 'c2', ruling: 'fix', reason: 'Real.' },
			])
		).rejects.toThrow('Nothing waits for your ruling');
	});
});

describe('open findings of the plan review (spec/reviews#plan-loop, spec/autonomy#disputes)', () => {
	const plan = (revision: number): PresentedPlan => ({
		kind: 'approval',
		id: `plan-${revision}`,
		revision,
		text: `# Client notes\n\n- read notes\n- step ${revision}`,
	});
	const present = async (s: Setup, value: PresentedPlan) => {
		s.state.plan = value;
		await s.life.planPresented(value);
	};
	const fid = (s: Setup, n: number) => s.doc().review!.findings![n]!.id;
	/** Two findings; the author revises; the closure check leaves the second open. */
	const planDisputed = async (s: Setup) => {
		await present(s, plan(1));
		await s.life.hooks().planVerdict('Codex', 1, {
			findings: [
				{ kind: 'missed', text: 'Edit and delete are missing', where: 'CRM-412 · Notes' },
				{ kind: 'left-open', text: 'Two saves at once overwrite each other' },
			],
		});
		await s.verdict(1, 'comments');
		await s.emit({
			kind: 'turn.started',
			text: 'revise',
			review: { id: s.doc().review!.batch!, comments: [] },
		});
		await s.life.reply(fid(s, 1), 'The store already serializes saves');
		await present(s, plan(2));
		await s.life.hooks().planVerdict('Codex', 2, {
			findings: [{ replyTo: fid(s, 1), text: 'A retry after a failed save still races' }],
		});
		await s.verdict(2, 'disputed');
	};

	it('the open findings go to the arbiter when the level gives it planDisputes', async () => {
		const s = await setup();
		await planDisputed(s);
		await reading(s);
		expect(s.arb.answers).toEqual(['planDisputes']);
		expect(s.arb.opened[0]).toMatchObject({ kind: 'dispute', point: 'plan' });
		const text = s.arb.opened[0]!.text;
		expect(text).toContain(fid(s, 1));
		expect(text).toContain('The store already serializes saves');
		expect(text).toContain('A retry after a failed save still races');
		expect(text).toContain('read_plan');
		// The closed finding is not in dispute.
		await expect(
			s.life.hooks().rule!(s.doc().review!.id, [
				{ findingId: fid(s, 0), ruling: 'fix', reason: 'Real.' },
				{ findingId: fid(s, 1), ruling: 'fix', reason: 'Real.' },
			])
		).rejects.toThrow(`${fid(s, 0)} is not an open finding of this review.`);
	});

	it('`fix` answers the plan with the arbiter’s batch: its reasons, no objection offered', async () => {
		const s = await setup();
		await planDisputed(s);
		await reading(s);
		const before = s.planBatches.length;
		await s.life.hooks().rule!(s.doc().review!.id, [
			{ findingId: fid(s, 1), ruling: 'fix', reason: 'A retry really races.' },
		]);
		expect(s.doc().review!.state).toBe('fixing');
		expect(s.planBatches).toHaveLength(before + 1);
		const text = s.planBatches.at(-1)!.text;
		expect(text).toMatch(/^The arbiter ruled that 1 finding .*must be fixed/);
		expect(text).toContain('A retry really races.');
		expect(text).not.toContain('review_reply');
		expect(s.events('autonomy.decided').at(-1)).toMatchObject({
			point: 'planDisputes',
			by: 'arbiter',
		});
		// spec/autonomy#data: a plan finding's text is kept as the ruling's title too.
		const ruled = s.events('task-review.arbiter').at(-1) as { rulings: { title?: string }[] };
		const finding = s.doc().review!.findings!.find((item) => item.id === fid(s, 1))!;
		expect(ruled.rulings[0]!.title).toBe(finding.text.replace(/\s+/g, ' ').trim());
		expect(isSessionEvent(ruled)).toBe(true);
	});

	it('`accept` closes the review `accepted` with the arbiter’s mark and reason; the plan keeps waiting for approval', async () => {
		const s = await setup();
		await planDisputed(s);
		await reading(s);
		await s.life.hooks().rule!(s.doc().review!.id, [
			{ findingId: fid(s, 1), ruling: 'accept', reason: 'The store serializes saves.' },
		]);
		const review = s.doc().review!;
		expect(review.state).toBe('accepted');
		expect(review.findings![1]).toMatchObject({
			accepted: true,
			acceptedBy: 'arbiter',
			acceptedReason: 'The store serializes saves.',
		});
		expect(review.plan!.approved).toBeFalsy();
		expect(s.state.plan).not.toBeNull();
	});

	it('the person’s answer while the arbiter reads the plan dispute cancels its round', async () => {
		const s = await setup();
		await planDisputed(s);
		await reading(s);
		await s.life.decide('accept');
		expect(s.doc().review!.state).toBe('accepted');
		expect(s.doc().review!.arbiter!.state).toBe('cancelled');
		expect(s.arb.cancelled).toContain(s.doc().review!.id);
	});

	it('the plan’s closure check that hands the findings to the arbiter journals `arbiter: true`, asking the level once', async () => {
		const s = await setup();
		await planDisputed(s);
		await reading(s);
		await s.drain();
		const verified = s.events('task-review.verified');
		expect(verified).toHaveLength(1);
		expect(verified[0]).toMatchObject({ point: 'plan', arbiter: true });
		expect(isSessionEvent(verified[0])).toBe(true);
		expect(s.arb.answers).toEqual(['planDisputes']);
	});
	it('a plan dispute the level keeps with the person journals no `arbiter`', async () => {
		const s = await setup();
		s.arb.answerer = 'you';
		await planDisputed(s);
		await vi.waitFor(() => expect(s.arb.answers).toEqual(['planDisputes']));
		await s.drain();
		const verified = s.events('task-review.verified');
		expect(verified).toHaveLength(1);
		expect(verified[0]).toMatchObject({ point: 'plan' });
		expect(verified[0]).not.toHaveProperty('arbiter');
	});
	it('no arbiter for a plan dispute: `autonomy.returned` with planDisputes and no-arbiter', async () => {
		const s = await setup();
		s.arb.resolution = { failure: 'No arbiter is available: no agent is signed in.' };
		await planDisputed(s);
		await vi.waitFor(() => expect(s.doc().review!.arbiter?.state).toBe('failed'));
		// The record of the return follows the document.
		await vi.waitFor(() => expect(s.events('autonomy.returned')).not.toHaveLength(0));
		expect(s.events('autonomy.returned')).toEqual([
			expect.objectContaining({ point: 'planDisputes', reason: 'no-arbiter' }),
		]);
		expect(s.doc().review!.state).toBe('yours');
	});
});

describe('a change of the level hands the open findings over (spec/autonomy#change, spec/autonomy#decisions)', () => {
	/** The closure check left the findings open at a level that kept them with the person. */
	const waiting = async () => {
		const s = await setup();
		s.arb.answerer = 'you';
		await disputed(s);
		await vi.waitFor(() => expect(s.arb.answers).toEqual(['codeDisputes']));
		await s.drain();
		expect(s.doc().review).toMatchObject({ state: 'yours' });
		expect(s.doc().review!.arbiter).toBeUndefined();
		return s;
	};

	it('a rise of the level after the findings went to the person starts the arbiter’s round, marked handover', async () => {
		const s = await waiting();
		s.arb.answerer = 'arbiter';
		await s.levelChanged();
		await s.life.handOver();
		const review = s.doc().review!;
		expect(s.arb.opened).toHaveLength(1);
		expect(s.arb.opened[0]).toMatchObject({ kind: 'dispute', reviewId: review.id });
		expect(review.arbiter).toMatchObject({ round: 2, state: 'reading', handover: true });
		// spec/reviews#data: the mark is kept on disk.
		expect((await s.onDisk()).review!.arbiter).toMatchObject({ handover: true });
		// spec/autonomy#change: the arbiter's answer to what waited journals its decision with `handover`.
		await s.life.hooks().rule!(review.id, [
			{ findingId: 'c1', ruling: 'fix', reason: 'Real.' },
			{ findingId: 'c2', ruling: 'accept', reason: 'Fine.' },
		]);
		expect(s.events('autonomy.decided')).toEqual([
			expect.objectContaining({
				point: 'codeDisputes',
				by: 'arbiter',
				handover: true,
				ref: { kind: 'review', id: review.id, findings: ['c1', 'c2'] },
			}),
		]);
	});

	it('the round the closure check starts by itself is no hand-over', async () => {
		const s = await setup();
		await disputed(s);
		await reading(s);
		expect(s.doc().review!.arbiter!.handover).toBeUndefined();
		await s.life.hooks().rule!(s.doc().review!.id, [
			{ findingId: 'c1', ruling: 'accept', reason: 'Fine.' },
			{ findingId: 'c2', ruling: 'accept', reason: 'Fine.' },
		]);
		expect(s.events('autonomy.decided')).toHaveLength(1);
		expect(s.events('autonomy.decided')[0]!.handover).toBeUndefined();
	});

	it('a level that still keeps the findings with the person starts nothing', async () => {
		const s = await waiting();
		await s.levelChanged();
		await s.life.handOver();
		expect(s.arb.resolved).toBe(0);
		expect(s.arb.opened).toHaveLength(0);
		expect(s.doc().review!.arbiter).toBeUndefined();
		expect(s.events('task-review.arbiter')).toHaveLength(0);
	});

	it('a hand-over twice starts one round', async () => {
		const s = await waiting();
		s.arb.answerer = 'arbiter';
		await s.levelChanged();
		s.arb.open = true;
		await Promise.all([s.life.handOver(), s.life.handOver()]);
		expect(s.arb.opened).toHaveLength(1);
		expect(s.events('task-review.arbiter')).toHaveLength(1);
	});
});

describe('findings the arbiter could not take go to it again only after a later change of the level (spec/autonomy#change)', () => {
	it('no arbiter: a hand-over without a newer level starts nothing; after a change it starts again, marked handover', async () => {
		const s = await setup();
		// A change of the level before the round failed does not count.
		await s.levelChanged();
		s.arb.resolution = { failure: 'No arbiter is available: no agent is signed in.' };
		await disputed(s);
		await vi.waitFor(() => expect(s.doc().review!.arbiter?.state).toBe('failed'));
		// The record of the return follows the document.
		await vi.waitFor(() => expect(s.events('autonomy.returned')).not.toHaveLength(0));
		expect(s.events('autonomy.returned')).toHaveLength(1);
		s.arb.resolution = { agent: arbiterAgent, provider: 'codex' };
		const resolved = s.arb.resolved;
		await s.life.handOver();
		expect(s.arb.resolved).toBe(resolved);
		expect(s.arb.opened).toHaveLength(0);
		expect(s.doc().review!.arbiter).toMatchObject({ state: 'failed' });
		// The person raised the level again.
		await s.levelChanged();
		await s.life.handOver();
		expect(s.arb.opened).toHaveLength(1);
		const review = s.doc().review!;
		expect(review.arbiter).toMatchObject({ round: 2, state: 'reading', handover: true });
		await s.life.hooks().rule!(review.id, [
			{ findingId: 'c1', ruling: 'accept', reason: 'Fine.' },
			{ findingId: 'c2', ruling: 'accept', reason: 'Fine.' },
		]);
		expect(s.events('autonomy.decided')).toEqual([expect.objectContaining({ handover: true })]);
	});

	it('the arbiter failed: the same — again only after a change of the level', async () => {
		const s = await setup();
		await disputed(s);
		await reading(s);
		const id = s.doc().review!.id;
		await s.life.hooks().arbiterFailed!(id, 'The arbiter ended two turns without a ruling.');
		expect(s.events('autonomy.returned')).toEqual([
			expect.objectContaining({ reason: 'arbiter-failed' }),
		]);
		await s.life.handOver();
		expect(s.arb.opened).toHaveLength(1);
		await s.levelChanged();
		await s.life.handOver();
		expect(s.arb.opened).toHaveLength(2);
		expect(s.doc().review!.arbiter).toMatchObject({ state: 'reading' });
	});

	it('a change of the level to one that keeps the findings with the person starts nothing', async () => {
		const s = await setup();
		s.arb.resolution = { failure: 'No arbiter is available: no agent is signed in.' };
		await disputed(s);
		await vi.waitFor(() => expect(s.doc().review!.arbiter?.state).toBe('failed'));
		// The record of the return follows the document.
		await vi.waitFor(() => expect(s.events('autonomy.returned')).not.toHaveLength(0));
		s.arb.resolution = { agent: arbiterAgent, provider: 'codex' };
		s.arb.answerer = 'you';
		await s.levelChanged();
		await s.life.handOver();
		expect(s.arb.opened).toHaveLength(0);
		expect(s.doc().review!.arbiter).toMatchObject({ state: 'failed' });
	});
});

describe('a lower level takes nothing back; a restart makes good what the stop cut (spec/autonomy#change, spec/autonomy#arbiter-session)', () => {
	it('a round the review started but the crew host never opened starts again, even at a level that keeps the point with the person', async () => {
		const s = await setup();
		await disputed(s);
		await reading(s);
		const id = s.doc().review!.id;
		await s.restart();
		expect(s.doc().review!.arbiter).toMatchObject({ state: 'reading', round: 2 });
		s.arb.answerer = 'you';
		s.arb.open = false;
		await s.life.handOver();
		expect(s.arb.opened).toHaveLength(2);
		expect(s.arb.opened[1]).toMatchObject({ kind: 'dispute', reviewId: id });
		expect(s.doc().review).toMatchObject({
			state: 'yours',
			arbiter: { state: 'reading', round: 2 },
		});
		// The round goes on: its ruling is taken.
		await expect(
			s.life.hooks().rule!(id, [
				{ findingId: 'c1', ruling: 'accept', reason: 'Fine.' },
				{ findingId: 'c2', ruling: 'accept', reason: 'Fine.' },
			])
		).resolves.toMatchObject({ accept: 2 });
	});

	it('a round the crew host still runs is left as it is', async () => {
		const s = await setup();
		await disputed(s);
		await reading(s);
		await s.restart();
		s.arb.answerer = 'you';
		s.arb.open = true;
		await s.life.handOver();
		expect(s.arb.opened).toHaveLength(1);
		expect(s.doc().review!.arbiter).toMatchObject({ state: 'reading' });
		expect(s.events('task-review.arbiter')).toHaveLength(1);
	});

	it('a round started as a hand-over keeps the mark when it starts again', async () => {
		const s = await setup();
		s.arb.answerer = 'you';
		await disputed(s);
		await vi.waitFor(() => expect(s.arb.answers).toHaveLength(1));
		await s.drain();
		s.arb.answerer = 'arbiter';
		await s.levelChanged();
		await s.life.handOver();
		await s.restart();
		s.arb.answerer = 'you';
		await s.life.handOver();
		expect(s.arb.opened).toHaveLength(2);
		expect(s.doc().review!.arbiter).toMatchObject({ state: 'reading', handover: true });
		await s.life.hooks().rule!(s.doc().review!.id, [
			{ findingId: 'c1', ruling: 'accept', reason: 'Fine.' },
			{ findingId: 'c2', ruling: 'accept', reason: 'Fine.' },
		]);
		expect(s.events('autonomy.decided').at(-1)).toMatchObject({ handover: true });
	});
});

describe('a ruling kept before its effects (spec/autonomy#arbiter-session, spec/reviews#data)', () => {
	/** The arbiter's ruling reached `task-review.json`, and the host stopped before its effects. */
	const keptRuling = async (
		s: Setup,
		rulings: { findingId: string; ruling: 'fix' | 'accept'; reason: string }[]
	) => {
		const file = await s.onDisk();
		await atomicJson(await s.reviewFile(), {
			...file,
			review: {
				...file.review!,
				arbiter: { ...file.review!.arbiter!, state: 'ruled', rulings },
			},
		});
		await s.restart();
	};

	it('`rule` keeps its rulings in task-review.json before their effects', async () => {
		const s = await setup();
		await disputed(s);
		await reading(s);
		const rulings = [
			{ findingId: 'c1', ruling: 'fix' as const, reason: 'Real.' },
			{ findingId: 'c2', ruling: 'accept' as const, reason: 'Fine.' },
		];
		let atDelivery: unknown;
		s.state.onSubmit = async () => {
			atDelivery = (await s.onDisk()).review!.arbiter;
		};
		await s.life.hooks().rule!(s.doc().review!.id, rulings);
		expect(atDelivery).toMatchObject({ state: 'ruled', round: 2, rulings });
		expect((await s.onDisk()).review!.arbiter).toMatchObject({ state: 'ruled', rulings });
		// A restart reads the ruling back.
		await s.restart();
		expect(s.doc().review!.arbiter).toMatchObject({ state: 'ruled', rulings });
	});

	it('`accept` kept before its effects: the hand-over ends the review accepted by the arbiter, once', async () => {
		const s = await setup();
		await disputed(s);
		await reading(s);
		const id = s.doc().review!.id;
		await keptRuling(s, [
			{ findingId: 'c1', ruling: 'accept', reason: 'Intended.' },
			{ findingId: 'c2', ruling: 'accept', reason: 'Cosmetic.' },
		]);
		s.arb.answerer = 'you';
		await s.life.handOver();
		expect(s.doc().review!.state).toBe('accepted');
		const [c1, c2] = await s.readFindings();
		expect(c1!.review).toMatchObject({
			accepted: true,
			acceptedBy: 'arbiter',
			acceptedReason: 'Intended.',
		});
		expect(c2!.review).toMatchObject({
			accepted: true,
			acceptedBy: 'arbiter',
			acceptedReason: 'Cosmetic.',
		});
		expect(s.events('task-review.finished')).toEqual([
			expect.objectContaining({ id, state: 'accepted' }),
		]);
		// No new round of the arbiter, nothing to the author.
		expect(s.arb.opened).toHaveLength(1);
		expect(s.batches).toHaveLength(1);
		await s.life.handOver();
		expect(s.events('task-review.finished')).toHaveLength(1);
		expect(s.batches).toHaveLength(1);
		expect(s.doc().review!.state).toBe('accepted');
	});

	it('`fix` kept before its effects: the hand-over sends the arbiter’s batch once', async () => {
		const s = await setup();
		await disputed(s);
		await reading(s);
		await keptRuling(s, [
			{ findingId: 'c1', ruling: 'fix', reason: 'The refetch is a real defect.' },
			{ findingId: 'c2', ruling: 'accept', reason: 'Fine.' },
		]);
		await s.life.handOver();
		const review = s.doc().review!;
		expect(review.state).toBe('fixing');
		expect(s.batches).toHaveLength(2);
		const batch = s.batches.at(-1)!;
		expect(batch.text).toMatch(/^The arbiter ruled that 1 finding must be fixed\. /);
		expect(batch.text).toContain("The arbiter's reason: The refetch is a real defect.");
		expect(batch.batch.comments.map((item) => item.id)).toEqual(['c1']);
		expect(review.batch).toBe(batch.batch.id);
		expect((await s.readFindings())[1]!.review).toMatchObject({ acceptedBy: 'arbiter' });
		// The session took the batch; another hand-over sends nothing more.
		await s.taken();
		await s.life.handOver();
		expect(s.batches).toHaveLength(2);
		expect(s.events('task-review.finished')).toHaveLength(0);
	});

	it('a fix batch recorded but never handed to the author is sent after a restart, once', async () => {
		const s = await setup();
		await disputed(s);
		await reading(s);
		// The host stops as the batch goes out.
		s.state.onSubmit = async () => {
			throw new Error('host stopped');
		};
		await s.life.hooks().rule!(s.doc().review!.id, [
			{ findingId: 'c1', ruling: 'fix', reason: 'Real.' },
			{ findingId: 'c2', ruling: 'fix', reason: 'Real too.' },
		]).catch(() => {});
		s.state.onSubmit = null;
		expect(s.batches).toHaveLength(1);
		await s.restart();
		const recorded = s.doc().review!;
		expect(recorded).toMatchObject({ state: 'fixing', arbiter: { state: 'ruled' } });
		await s.life.handOver();
		expect(s.batches).toHaveLength(2);
		expect(s.batches[1]!.batch.id).toBe(recorded.batch);
		expect(s.batches[1]!.text).toMatch(/^The arbiter ruled that 2 findings must be fixed\. /);
		await s.taken();
		await s.life.handOver();
		expect(s.batches).toHaveLength(2);
	});
});

describe('the closure check says whether the arbiter takes the open findings (spec/autonomy#disputes, spec/reviews#data)', () => {
	it('the level gives codeDisputes to the arbiter: `task-review.verified` carries `arbiter: true`, asked once', async () => {
		const s = await setup();
		await disputed(s);
		await reading(s);
		await s.drain();
		const verified = s.events('task-review.verified');
		expect(verified).toHaveLength(1);
		expect(verified[0]).toMatchObject({ open: 1, introduced: 1, arbiter: true });
		expect(isSessionEvent(verified[0])).toBe(true);
		// The closure check asked the level once; the round it started asked nothing more.
		expect(s.arb.answers).toEqual(['codeDisputes']);
		// The verified event goes into the journal before the arbiter's round starts.
		const kinds = s.records.map((record) => record.event.kind);
		expect(kinds.indexOf('task-review.verified')).toBeLessThan(
			kinds.indexOf('task-review.arbiter')
		);
	});
	it('each closure check asks the level once: a second one that leaves findings open asks again, once', async () => {
		const s = await setup();
		await disputed(s);
		await reading(s);
		const id = s.doc().review!.id;
		await s.life.hooks().rule!(id, [
			{ findingId: 'c1', ruling: 'fix', reason: 'Real.' },
			{ findingId: 'c2', ruling: 'fix', reason: 'Real too.' },
		]);
		await s.answer();
		await s.findings([
			{ review: { open: 3 } as never, replies: [{ ...insist, round: 3 }] },
			{ review: { closed: 3 } as never },
		]);
		await s.verdict(3, 'disputed');
		await vi.waitFor(() => expect(s.arb.opened).toHaveLength(2));
		await s.drain();
		expect(s.arb.answers).toEqual(['codeDisputes', 'codeDisputes']);
		const verified = s.events('task-review.verified');
		expect(verified).toHaveLength(2);
		for (const event of verified) expect(event).toMatchObject({ arbiter: true });
	});
	it('the level keeps codeDisputes with the person: no `arbiter` field', async () => {
		const s = await setup();
		s.arb.answerer = 'you';
		await disputed(s);
		await vi.waitFor(() => expect(s.arb.answers).toEqual(['codeDisputes']));
		await s.drain();
		expect(s.arb.answers).toEqual(['codeDisputes']);
		const verified = s.events('task-review.verified');
		expect(verified).toHaveLength(1);
		expect(verified[0]).toMatchObject({ open: 1, introduced: 1 });
		expect(verified[0]).not.toHaveProperty('arbiter');
	});
	it('without the arbiter dependency: no `arbiter` field', async () => {
		const s = await setup({}, false);
		await disputed(s);
		await s.drain();
		const verified = s.events('task-review.verified');
		expect(verified).toHaveLength(1);
		expect(verified[0]).not.toHaveProperty('arbiter');
	});
	it('the level’s answer fails: no `arbiter` field, the findings stay with the person, no round starts', async () => {
		let asked = 0;
		const s = await setup({
			arbiter: {
				answer: async () => {
					asked++;
					throw new Error('the level could not be read');
				},
				level: () => 'light',
				resolve: async () => {
					throw new Error('not reached');
				},
				host: async () => {
					throw new Error('not reached');
				},
			},
		});
		await disputed(s);
		await vi.waitFor(() => expect(asked).toBe(1));
		await s.drain();
		expect(asked).toBe(1);
		const verified = s.events('task-review.verified');
		expect(verified).toHaveLength(1);
		expect(verified[0]).not.toHaveProperty('arbiter');
		expect(s.doc().review).toMatchObject({ state: 'yours' });
		expect(s.doc().review!.arbiter).toBeUndefined();
		expect(s.events('task-review.arbiter')).toHaveLength(0);
	});
	it('the arbiter’s resolution fails after the level gave it the findings: `arbiter: true`, then `autonomy.returned` hands them to the person', async () => {
		const s = await setup();
		s.arb.resolveThrows = 'the app window is gone';
		await disputed(s);
		await vi.waitFor(() => expect(s.doc().review!.arbiter?.state).toBe('failed'));
		// The record of the return follows the document.
		await vi.waitFor(() => expect(s.events('autonomy.returned')).not.toHaveLength(0));
		await s.drain();
		expect(s.arb.answers).toEqual(['codeDisputes']);
		const verified = s.events('task-review.verified');
		expect(verified).toHaveLength(1);
		expect(verified[0]).toMatchObject({ arbiter: true });
		const kinds = s.records.map((record) => record.event.kind);
		expect(kinds.indexOf('task-review.verified')).toBeLessThan(kinds.indexOf('autonomy.returned'));
		expect(s.events('autonomy.returned')).toEqual([
			expect.objectContaining({ point: 'codeDisputes', reason: 'no-arbiter' }),
		]);
	});
	it('no open findings: no `arbiter` field and the level is not asked', async () => {
		const s = await setup();
		await s.life.start(start({ point: 'pre-pr' }));
		await s.firstRead(2);
		await s.answer();
		await s.findings([{ review: { closed: 2 } as never }, { review: { closed: 2 } as never }]);
		await s.verdict(2, 'approved');
		await s.drain();
		expect(s.doc().review!.state).toBe('passed');
		const verified = s.events('task-review.verified');
		expect(verified).toHaveLength(1);
		expect(verified[0]).toMatchObject({ open: 0, introduced: 0 });
		expect(verified[0]).not.toHaveProperty('arbiter');
		expect(s.arb.answers).toEqual([]);
	});
});
