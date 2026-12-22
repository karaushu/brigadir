import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SessionStore, atomicJson } from '@brigadir/persistence';
import {
	autonomyGapsText,
	isSessionEvent,
	planFeedbackPrompt,
	type AgentTask,
	type AutonomyLevel,
	type EventRecord,
	type PRRef,
	type PermissionRequest,
	type SessionEvent,
	type TokenHold,
} from '@brigadir/core';
import { AutonomyLife } from './autonomy';
import { AutonomyPoints } from './autonomy-points';
import type { PlanOutcome, PresentedPlan } from './task-review';
import type { TaskBudget } from './task-budget';

/**
 * spec/autonomy: the host's answers at a task's points, with fakes for the host around it — the plan that waits, its review's outcome,
 * the budget and the pull request. The level is a real AutonomyLife over a temporary store; every event it or the fakes emit goes into one
 * journal that the points read, as the host's `records`.
 */
const cleanup: (() => Promise<unknown> | void)[] = [];
afterEach(async () => {
	vi.useRealTimers();
	for (const fn of cleanup.splice(0).reverse()) await fn();
});
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
async function until<T>(read: () => T | undefined, timeout = 3000): Promise<T> {
	const end = Date.now() + timeout;
	while (Date.now() < end) {
		const value = read();
		if (value !== undefined) return value;
		await delay(10);
	}
	throw new Error('Condition timed out');
}
/** Lets queued promise chains of the points settle. */
const settle = () => delay(30);

const planRequest = (id: string): PermissionRequest => ({
	id,
	tool: {
		id: `tool-${id}`,
		title: 'Ready to code?',
		category: 'switch_mode',
	} as PermissionRequest['tool'],
	options: [
		{ id: 'allow', name: 'Yes, and auto-accept edits', kind: 'allow_always' },
		{ id: 'reject', name: 'No, keep planning', kind: 'reject_once' },
	],
});
const outcome = (patch: Partial<PlanOutcome> = {}): PlanOutcome => ({
	id: 'review-1',
	state: 'passed',
	approved: false,
	planId: 'plan-1',
	byArbiter: false,
	gaps: [],
	...patch,
});
/** A repo's scope id, as the snapshots name it. */
const SCOPE = 'a1b2c3d4e5f60718';
const pr: PRRef = {
	number: 7,
	url: 'https://github.com/acme/app/pull/7',
	title: 'Client details',
	state: 'OPEN',
	head: 'brigadir/client-details',
	base: 'main',
};

async function harness(
	options: {
		level?: AutonomyLevel | null;
		global?: AutonomyLevel;
		custom?: Record<string, string>;
		budget?: boolean;
		/** spec/autonomy#change: the arbiter's hand-over (open findings, escalated questions); absent — none is passed. */
		handOverArbiter?: () => Promise<void>;
	} = {}
) {
	const root = await mkdtemp(join(tmpdir(), 'brigadir-points-test-'));
	cleanup.push(() => rm(root, { recursive: true, force: true }));
	await mkdir(join(root, 'repo'));
	const store = await SessionStore.at(join(root, 'data'));
	const project = await store.addProject(join(root, 'repo'));
	const key = await store.createTask(project.id, 'Client details', 'claude');
	if (options.global)
		await atomicJson(join(store.root, 'settings.json'), {
			schemaVersion: 1,
			settings: {
				autonomy: { level: options.global, ...(options.custom ? { custom: options.custom } : {}) },
			},
		});
	if (options.level !== undefined) await store.updateTask(key, { autonomy: options.level });
	const records: EventRecord[] = [];
	let points: AutonomyPoints | null = null;
	const emit = async (event: SessionEvent) => {
		records.push({
			schemaVersion: 1,
			seq: records.length + 1,
			at: new Date().toISOString(),
			event,
		});
		points?.observe(event);
	};
	let current: AgentTask = await store.task(key);
	const life = new AutonomyLife({
		store,
		key,
		root: store.root,
		task: () => current,
		setTask: (next) => {
			current = next;
		},
		eligible: true,
		granted: () => new Set(),
		emit,
		stopping: () => false,
	});
	cleanup.push(() => life.close());
	await life.start();
	const state = {
		busy: false,
		stopping: false,
		plan: null as PresentedPlan | null,
		outcome: null as PlanOutcome | null,
		pending: null as { id: string } | null,
		hold: null as TokenHold | null,
		membersWorking: false,
		/** Runs inside the members' look, before its answer (a raise of the budget meanwhile). */
		duringLook: null as (() => void) | null,
		publish: async (): Promise<{ scopeId: string; pr: PRRef }> => ({ scopeId: SCOPE, pr }),
	};
	const calls = {
		approved: [] as PresentedPlan[],
		gaps: [] as { plan: PresentedPlan; text: string }[],
		rejected: [] as PresentedPlan[],
		questions: 0,
		crew: 0,
		budgetDecided: [] as string[],
		published: [] as ({ provider: string; budget: number } | null)[],
		recorded: [] as { scopeId: string; pr: PRRef; decidedBefore: boolean }[],
	};
	const budget = {
		pending: () => state.pending,
		currentHold: () => state.hold,
		membersWorking: async () => {
			state.duringLook?.();
			return state.membersWorking;
		},
	} as unknown as TaskBudget;
	points = new AutonomyPoints({
		life,
		records: () => records,
		emit,
		stopping: () => state.stopping,
		busy: () => state.busy,
		planWaiting: () => state.plan,
		planOutcome: () => state.outcome,
		reviewSettled: async () => {},
		approvePlan: async (plan) => {
			if (state.plan?.id !== plan.id) return false;
			calls.approved.push(plan);
			state.plan = null;
			await emit(
				plan.kind === 'split'
					? { kind: 'crew.plan.resolved', id: plan.id, approved: true, parts: null }
					: { kind: 'permission.resolved', id: plan.id, optionId: 'allow' }
			);
			return true;
		},
		sendGaps: async (plan, text) => {
			calls.gaps.push({ plan, text });
			state.plan = null;
			await emit({ kind: 'permission.resolved', id: plan.id, optionId: 'reject' });
			await emit({
				kind: 'prompt.queued',
				prompt: {
					id: randomUUID(),
					command: { kind: 'prompt', text, crew: { kind: 'review-continue' } },
					attachments: [],
				},
			} as SessionEvent);
			return true;
		},
		rejectPlan: async (plan) => {
			calls.rejected.push(plan);
			state.plan = null;
			await emit({ kind: 'permission.resolved', id: plan.id, optionId: 'reject' });
		},
		handOverQuestions: async () => {
			calls.questions++;
		},
		handOverCrew: async () => {
			calls.crew++;
		},
		...(options.handOverArbiter ? { handOverArbiter: options.handOverArbiter } : {}),
		budget: options.budget === false ? null : budget,
		decideBudget: async (id) => {
			calls.budgetDecided.push(id);
			const asked = state.pending;
			state.pending = null;
			if (asked)
				state.hold = { id, provider: 'claude', tokens: 410_000, budget: 400_000, state: 'finish' };
			await emit({ kind: 'budget.decided', id, decision: 'finish' } as SessionEvent);
		},
		publishBudget: async (hold) => {
			calls.published.push(hold);
			return state.publish();
		},
		recordPullRequest: async (scopeId, value) => {
			calls.recorded.push({
				scopeId,
				pr: value,
				decidedBefore: records.some(
					({ event }) =>
						event.kind === 'autonomy.decided' &&
						event.point === 'budget' &&
						event.ref.kind === 'pullRequest'
				),
			});
		},
	});
	const value = points;
	cleanup.push(() => value.close());
	/** The agent presents a plan for approval; it waits for the person. */
	const present = async (id: string, revision = 1) => {
		state.plan = { kind: 'approval', id, revision, text: `# Plan ${revision}` };
		await emit({ kind: 'permission.requested', request: planRequest(id) });
		return state.plan;
	};
	const decided = (point?: string) =>
		records
			.map((record) => record.event)
			.filter(
				(event): event is Extract<SessionEvent, { kind: 'autonomy.decided' }> =>
					event.kind === 'autonomy.decided' && (point === undefined || event.point === point)
			);
	const returned = (point?: string) =>
		records
			.map((record) => record.event)
			.filter(
				(event): event is Extract<SessionEvent, { kind: 'autonomy.returned' }> =>
					event.kind === 'autonomy.returned' && (point === undefined || event.point === point)
			);
	return {
		store,
		key,
		life,
		points: value,
		state,
		calls,
		records,
		emit,
		present,
		decided,
		returned,
	};
}
type Harness = Awaited<ReturnType<typeof harness>>;
const valid = (h: Harness) => {
	for (const record of h.records)
		expect(isSessionEvent(record.event), record.event.kind).toBe(true);
};

describe('plan approval at Full (spec/autonomy#plan)', () => {
	it('a plan whose plan review passed is approved with the option Approve plan would send, and the decision is journaled', async () => {
		const h = await harness({ level: 'full' });
		const plan = await h.present('plan-1');
		h.state.outcome = outcome();
		await h.points.plan();
		expect(h.calls.approved).toEqual([plan]);
		expect(h.decided()).toEqual([
			{
				kind: 'autonomy.decided',
				point: 'plan',
				by: 'host',
				level: 'full',
				summary: 'plan approved by Brigadir · after the plan review',
				ref: { kind: 'plan', id: 'plan-1' },
			},
		]);
		expect(h.returned()).toEqual([]);
		valid(h);
	});
	it("the root foreman's split is approved the same way (Start workers)", async () => {
		const h = await harness({ level: 'full' });
		const split: PresentedPlan = { kind: 'split', id: 'split-1', revision: 1, text: '# Split' };
		h.state.plan = split;
		await h.emit({
			kind: 'crew.plan.requested',
			plan: { id: 'split-1', summary: 'Split', parts: [] },
		} as unknown as SessionEvent);
		h.state.outcome = outcome({ planId: 'split-1' });
		await h.points.plan();
		expect(h.calls.approved).toEqual([split]);
		expect(h.decided('plan')).toMatchObject([{ by: 'host', ref: { kind: 'plan', id: 'split-1' } }]);
	});
	it('a review that ended accepted by the arbiter is approved too', async () => {
		const h = await harness({ level: 'full' });
		await h.present('plan-1');
		h.state.outcome = outcome({ state: 'accepted', byArbiter: true });
		await h.points.plan();
		expect(h.calls.approved).toHaveLength(1);
		expect(h.decided('plan')).toHaveLength(1);
	});
	it('a review the person accepted is not the arbiter’s: the plan waits for the person', async () => {
		const h = await harness({ level: 'full' });
		await h.present('plan-1');
		h.state.outcome = outcome({ state: 'accepted', byArbiter: false });
		await h.points.plan();
		expect(h.calls.approved).toEqual([]);
		expect(h.decided()).toEqual([]);
	});
	it('a review still running holds the approval until it ends', async () => {
		const h = await harness({ level: 'full' });
		await h.present('plan-1');
		for (const state of ['reading', 'fixing', 'verifying', 'yours'] as const) {
			h.state.outcome = outcome({ state });
			await h.points.plan();
		}
		expect(h.calls.approved).toEqual([]);
		expect(h.decided()).toEqual([]);
		expect(h.returned()).toEqual([]);
	});
	it('below Full the plan is the person’s, whatever its review says', async () => {
		for (const level of ['off', 'light', 'medium'] as const) {
			const h = await harness({ level });
			await h.present('plan-1');
			h.state.outcome = outcome();
			await h.points.plan();
			expect(h.calls.approved, level).toEqual([]);
			expect(h.decided(), level).toEqual([]);
			expect(h.returned(), level).toEqual([]);
		}
	});
	it('a presentation the person answered — a message of theirs queued after it — is the person’s', async () => {
		const h = await harness({ level: 'full' });
		await h.present('plan-1');
		await h.emit({
			kind: 'prompt.queued',
			prompt: {
				id: randomUUID(),
				command: { kind: 'prompt', text: 'Keep the old header.' },
				attachments: [],
			},
		} as SessionEvent);
		h.state.outcome = outcome();
		await h.points.plan();
		expect(h.calls.approved).toEqual([]);
		expect(h.decided()).toEqual([]);
	});
	it('a presentation the person answered — a turn of theirs started after it (chat, edits) — is the person’s', async () => {
		const h = await harness({ level: 'full' });
		await h.present('plan-1');
		await h.emit({ kind: 'turn.started', text: 'Why two screens?' } as SessionEvent);
		h.state.outcome = outcome();
		await h.points.plan();
		expect(h.calls.approved).toEqual([]);
		expect(h.decided()).toEqual([]);
	});
	it('a plan presented after the person’s Plan further… is a new presentation: approved once its review passes', async () => {
		const h = await harness({ level: 'full' });
		await h.present('plan-1');
		await h.emit({ kind: 'permission.resolved', id: 'plan-1', optionId: 'reject' });
		await h.emit({ kind: 'turn.started', text: planFeedbackPrompt('Split the screen in two.') });
		await h.present('plan-2', 2);
		h.state.outcome = outcome({ planId: 'plan-2' });
		await h.points.plan();
		expect(h.calls.approved.map((plan) => plan.id)).toEqual(['plan-2']);
	});
	it('the agent’s own service turns after the presentation are not the person’s answer', async () => {
		const h = await harness({ level: 'full' });
		await h.present('plan-1');
		await h.emit({
			kind: 'turn.started',
			text: 'review batch',
			crew: { kind: 'review-continue' },
		} as SessionEvent);
		h.state.outcome = outcome();
		await h.points.plan();
		expect(h.calls.approved).toHaveLength(1);
	});
	it('the global level counts: a task that follows Full gets its plan approved', async () => {
		const h = await harness({ global: 'full' });
		await h.present('plan-1');
		h.state.outcome = outcome();
		await h.points.plan();
		expect(h.calls.approved).toHaveLength(1);
	});
});

describe('a plan with no plan review waits for the person (spec/autonomy#plan, spec/autonomy#rows)', () => {
	it('no review at all: the plan is not approved and the first presentation journals plan goes to you · no plan review', async () => {
		const h = await harness({ level: 'full' });
		await h.present('plan-1');
		await h.points.plan();
		expect(h.calls.approved).toEqual([]);
		expect(h.returned()).toEqual([
			{
				kind: 'autonomy.returned',
				point: 'plan',
				reason: 'no-plan-review',
				level: 'full',
				ref: { kind: 'plan', id: 'plan-1' },
			},
		]);
		valid(h);
		// The next presentation before an approval journals nothing new.
		await h.emit({ kind: 'permission.resolved', id: 'plan-1', optionId: 'reject' });
		await h.present('plan-2', 2);
		await h.points.plan();
		expect(h.returned()).toHaveLength(1);
	});
	it('after an approval, the next plan with no review journals it again', async () => {
		const h = await harness({ level: 'full' });
		await h.present('plan-1');
		await h.points.plan();
		expect(h.returned()).toHaveLength(1);
		// The person approves it.
		await h.emit({ kind: 'permission.resolved', id: 'plan-1', optionId: 'allow' });
		h.state.plan = null;
		await h.present('plan-2', 1);
		await h.points.plan();
		expect(h.returned()).toHaveLength(2);
		expect(h.returned()[1]!.ref).toEqual({ kind: 'plan', id: 'plan-2' });
	});
	it('a review that was stopped or failed, or one that read an older approved plan, is no plan review', async () => {
		for (const patch of [
			{ state: 'stopped' },
			{ state: 'failed' },
			{ state: 'passed', approved: true },
		] as Partial<PlanOutcome>[]) {
			const h = await harness({ level: 'full' });
			await h.present('plan-1');
			h.state.outcome = outcome(patch);
			await h.points.plan();
			expect(h.calls.approved, JSON.stringify(patch)).toEqual([]);
			expect(h.returned(), JSON.stringify(patch)).toMatchObject([
				{ point: 'plan', reason: 'no-plan-review' },
			]);
		}
	});
	it('below Full a plan with no review journals nothing: it is the person’s anyway', async () => {
		const h = await harness({ level: 'medium' });
		await h.present('plan-1');
		await h.points.plan();
		expect(h.returned()).toEqual([]);
	});
});

describe('gaps in the ticket at Full (spec/autonomy#gaps)', () => {
	const gaps = [
		{ id: 'g1', text: 'No empty state for a client without orders', where: 'CRM-412 · Orders' },
	];
	it('a review with gaps only sends them as a batch of their own: the plan is answered with its reject option, the decision journaled', async () => {
		const h = await harness({ level: 'full' });
		const plan = await h.present('plan-1');
		h.state.outcome = outcome({ gaps });
		await h.points.plan();
		expect(h.calls.approved).toEqual([]);
		expect(h.calls.gaps).toEqual([{ plan, text: autonomyGapsText(gaps) }]);
		expect(h.decided()).toMatchObject([
			{
				point: 'gaps',
				by: 'agent',
				level: 'full',
				ref: { kind: 'review', id: 'review-1' },
				parts: { count: gaps.length },
			},
		]);
		expect(h.decided()[0]!.handover).toBeUndefined();
		valid(h);
	});
	it('the plan presented again after the gaps’ turn began is approved; the gaps go once', async () => {
		const h = await harness({ level: 'full' });
		await h.present('plan-1');
		h.state.outcome = outcome({ gaps });
		await h.points.plan();
		await h.emit({
			kind: 'turn.started',
			text: autonomyGapsText(gaps),
			crew: { kind: 'review-continue' },
		} as SessionEvent);
		await h.present('plan-2', 2);
		await h.points.plan();
		expect(h.calls.gaps).toHaveLength(1);
		expect(h.calls.approved.map((plan) => plan.id)).toEqual(['plan-2']);
		expect(h.decided().map((event) => event.point)).toEqual(['gaps', 'plan']);
	});
	it('a plan presented again before the gaps’ turn began is sent back once more with its reject option', async () => {
		const h = await harness({ level: 'full' });
		await h.present('plan-1');
		h.state.outcome = outcome({ gaps });
		await h.points.plan();
		// The agent kept planning in the same turn: a new plan before the gaps reached it.
		const early = await h.present('plan-2', 2);
		await h.points.plan();
		expect(h.calls.rejected).toEqual([early]);
		expect(h.calls.approved).toEqual([]);
		expect(h.calls.gaps).toHaveLength(1);
		// The gaps' turn runs, and the plan it presents is approved.
		await h.emit({
			kind: 'turn.started',
			text: autonomyGapsText(gaps),
			crew: { kind: 'review-continue' },
		} as SessionEvent);
		await h.present('plan-3', 3);
		await h.points.plan();
		expect(h.calls.approved.map((plan) => plan.id)).toEqual(['plan-3']);
		expect(h.calls.rejected).toHaveLength(1);
	});
	it('gaps that went with the findings’ batch: the revised plan is approved once its review passes', async () => {
		const h = await harness({ level: 'full' });
		expect(await h.points.gapsToAuthor({ id: 'review-1', gaps: 1 })).toBe(true);
		await h.present('plan-2', 2);
		h.state.outcome = outcome({ gaps });
		await h.points.plan();
		expect(h.calls.gaps).toEqual([]);
		expect(h.calls.approved.map((plan) => plan.id)).toEqual(['plan-2']);
		expect(h.decided().map((event) => event.point)).toEqual(['gaps', 'plan']);
	});
	it('gapsToAuthor: at Full the gaps go with the first batch, journaled once with by agent and the review', async () => {
		const h = await harness({ level: 'full' });
		expect(h.points.gapsSent('review-1')).toBe(false);
		expect(await h.points.gapsToAuthor({ id: 'review-1', gaps: 2 })).toBe(true);
		expect(await h.points.gapsToAuthor({ id: 'review-1', gaps: 2 })).toBe(true);
		expect(h.decided()).toEqual([
			{
				kind: 'autonomy.decided',
				point: 'gaps',
				by: 'agent',
				level: 'full',
				summary: expect.stringContaining('2') as unknown as string,
				ref: { kind: 'review', id: 'review-1' },
				// spec/autonomy#decisions: `count` — the gaps sent; the row is drawn from it in the interface language.
				parts: { count: 2 },
			},
		]);
		expect(h.points.gapsSent('review-1')).toBe(true);
		expect(h.points.gapsSent('review-2')).toBe(false);
		valid(h);
	});
	it('gapsToAuthor: below Full the gaps stay the person’s and nothing is journaled', async () => {
		for (const level of ['off', 'light', 'medium'] as const) {
			const h = await harness({ level });
			expect(await h.points.gapsToAuthor({ id: 'review-1', gaps: 1 }), level).toBe(false);
			expect(h.decided(), level).toEqual([]);
		}
	});
	it('a Custom table that keeps the plan with the person and gives the gaps to the agent sends the gaps, approves nothing', async () => {
		const points = [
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
		];
		const custom = Object.fromEntries(
			points.map((point) => [point, point === 'gaps' ? 'agent' : 'you'])
		);
		const h = await harness({ global: 'custom', custom });
		const plan = await h.present('plan-1');
		h.state.outcome = outcome({ gaps });
		await h.points.plan();
		expect(h.calls.gaps).toEqual([{ plan, text: autonomyGapsText(gaps) }]);
		expect(h.decided().map((event) => event.point)).toEqual(['gaps']);
		// The plan presented again stays the person's; with no plan review nothing goes back either: it was never given away.
		await h.emit({
			kind: 'turn.started',
			text: autonomyGapsText(gaps),
			crew: { kind: 'review-continue' },
		} as SessionEvent);
		await h.present('plan-2', 2);
		await h.points.plan();
		h.state.outcome = null;
		await h.points.plan();
		expect(h.calls.approved).toEqual([]);
		expect(h.calls.rejected).toEqual([]);
		expect(h.returned()).toEqual([]);
	});
	it('below Full a passed review with gaps sends nothing to the author', async () => {
		const h = await harness({ level: 'medium' });
		await h.present('plan-1');
		h.state.outcome = outcome({ gaps });
		await h.points.plan();
		expect(h.calls.gaps).toEqual([]);
		expect(h.calls.approved).toEqual([]);
		expect(h.decided()).toEqual([]);
	});
});

describe('the task budget at Full (spec/autonomy#budget)', () => {
	const reached = (id = 'budget-1'): SessionEvent =>
		({
			kind: 'budget.reached',
			id,
			provider: 'claude',
			tokens: 410_000,
			budget: 400_000,
			estimated: false,
		}) as SessionEvent;
	it('the budget question is answered Finish turns, then stop, and the decision is journaled with the budget ref', async () => {
		const h = await harness({ level: 'full' });
		h.state.busy = true;
		h.state.pending = { id: 'budget-1' };
		await h.emit(reached());
		await until(() => (h.decided('budget').length ? true : undefined));
		expect(h.calls.budgetDecided).toEqual(['budget-1']);
		expect(h.decided('budget')).toEqual([
			{
				kind: 'autonomy.decided',
				point: 'budget',
				by: 'host',
				level: 'full',
				summary: 'Finish turns, then stop',
				ref: { kind: 'budget', id: 'budget-1' },
			},
		]);
		// The decision is journaled before the card is answered.
		const at = (kind: string) => h.records.findIndex((record) => record.event.kind === kind);
		expect(at('autonomy.decided')).toBeLessThan(at('budget.decided'));
		// The turn still runs: nothing is published yet.
		await settle();
		expect(h.calls.published).toEqual([]);
		valid(h);
	});
	it('the same budget question answered again (a hand-over, a restart in between) journals its decision once', async () => {
		const h = await harness({ level: 'full' });
		h.state.busy = true;
		h.state.pending = { id: 'budget-1' };
		await h.emit(reached());
		await until(() => (h.decided('budget').length ? true : undefined));
		// The card is still pending as a host stopped between the journal and the answer would find it.
		h.state.pending = { id: 'budget-1' };
		await h.points.budgetReached('budget-1');
		expect(h.decided('budget')).toHaveLength(1);
		expect(h.calls.budgetDecided).toEqual(['budget-1', 'budget-1']);
	});
	it('below Full the budget question waits for the person', async () => {
		for (const level of ['off', 'light', 'medium'] as const) {
			const h = await harness({ level });
			h.state.pending = { id: 'budget-1' };
			await h.emit(reached());
			await settle();
			expect(h.calls.budgetDecided, level).toEqual([]);
			expect(h.decided(), level).toEqual([]);
		}
	});
	it('when the turns have ended, a draft pull request opens and the decision names it; the task stays held', async () => {
		const h = await harness({ level: 'full' });
		h.state.busy = true;
		h.state.pending = { id: 'budget-1' };
		await h.emit(reached());
		await until(() => (h.decided('budget').length ? true : undefined));
		h.state.busy = false;
		await h.emit({ kind: 'turn.completed', reason: 'end_turn' } as SessionEvent);
		await until(() => (h.decided('budget').length === 2 ? true : undefined));
		expect(h.calls.published).toEqual([{ provider: 'claude', budget: 400_000 }]);
		// The decision is journaled before the pull request is recorded.
		expect(h.calls.recorded).toEqual([{ scopeId: SCOPE, pr, decidedBefore: true }]);
		expect(h.decided('budget')[1]).toEqual({
			kind: 'autonomy.decided',
			point: 'budget',
			by: 'host',
			level: 'full',
			summary: 'stopped at the budget · draft pull request #7',
			ref: { kind: 'pullRequest', id: '7', scopeId: SCOPE, url: pr.url },
		});
		// Held at its budget: the hold the answer set still stands.
		expect(h.state.hold?.state).toBe('finish');
		// Another turn's end publishes nothing more.
		await h.emit({ kind: 'turn.completed', reason: 'end_turn' } as SessionEvent);
		await settle();
		expect(h.calls.published).toHaveLength(1);
		expect(h.returned()).toEqual([]);
		valid(h);
	});
	it('the turns of the members count: while a member works nothing is published; the host looks again every 15 seconds', async () => {
		const h = await harness({ level: 'full' });
		h.state.pending = { id: 'budget-1' };
		h.state.membersWorking = true;
		await h.emit(reached());
		await until(() => (h.decided('budget').length ? true : undefined));
		await settle();
		expect(h.calls.published).toEqual([]);
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		// A fresh look while the member works sets the 15-second look under the fake clock.
		await h.points.budgetStop();
		expect(h.calls.published).toEqual([]);
		h.state.membersWorking = false;
		await vi.advanceTimersByTimeAsync(14_900);
		expect(h.calls.published).toEqual([]);
		await vi.advanceTimersByTimeAsync(200);
		vi.useRealTimers();
		await until(() => (h.calls.published.length ? true : undefined));
		await until(() => (h.decided('budget').length === 2 ? true : undefined));
		expect(h.decided('budget')[1]!.ref).toMatchObject({ kind: 'pullRequest', id: '7' });
	});
	it('a budget raised before the turns ended publishes nothing', async () => {
		const h = await harness({ level: 'full' });
		h.state.busy = true;
		h.state.pending = { id: 'budget-1' };
		await h.emit(reached());
		await until(() => (h.decided('budget').length ? true : undefined));
		// The person raises the budget: the hold is lifted.
		h.state.hold = null;
		h.state.busy = false;
		await h.emit({ kind: 'turn.completed', reason: 'end_turn' } as SessionEvent);
		await settle();
		expect(h.calls.published).toEqual([]);
		expect(h.decided('budget')).toHaveLength(1);
		expect(h.returned()).toEqual([]);
	});
	it('two looks at once (a hand-over and a turn’s end) publish once', async () => {
		const h = await harness({ level: 'full' });
		h.state.busy = true;
		h.state.pending = { id: 'budget-1' };
		await h.emit(reached());
		await until(() => (h.decided('budget').length ? true : undefined));
		h.state.busy = false;
		let release = () => {};
		h.state.publish = () =>
			new Promise((resolve) => {
				release = () => resolve({ scopeId: SCOPE, pr });
			});
		await Promise.all([
			h.points.budgetStop(),
			h.points.budgetStop(),
			h.points.handOver(),
			(async () => {
				await settle();
				release();
			})(),
		]);
		await settle();
		expect(h.calls.published).toHaveLength(1);
		expect(h.decided('budget').filter((event) => event.ref.kind === 'pullRequest')).toHaveLength(1);
	});
	it('a budget raised while the host looked at the members’ turns publishes nothing', async () => {
		const h = await harness({ level: 'full' });
		h.state.busy = true;
		h.state.pending = { id: 'budget-1' };
		await h.emit(reached());
		await until(() => (h.decided('budget').length ? true : undefined));
		h.state.busy = false;
		h.state.duringLook = () => {
			h.state.hold = null;
		};
		await h.points.budgetStop();
		await settle();
		expect(h.calls.published).toEqual([]);
		expect(h.returned()).toEqual([]);
	});
	it('a commit, push or pull request that fails journals budget goes to you · no pull request', async () => {
		const h = await harness({ level: 'full' });
		h.state.publish = async () => {
			throw new Error('git push failed');
		};
		h.state.pending = { id: 'budget-1' };
		await h.emit(reached());
		await until(() => (h.returned().length ? true : undefined));
		expect(h.returned()).toEqual([
			{
				kind: 'autonomy.returned',
				point: 'budget',
				reason: 'no-pull-request',
				level: 'full',
				ref: { kind: 'budget', id: 'budget-1' },
			},
		]);
		expect(h.decided('budget').map((event) => event.ref.kind)).toEqual(['budget']);
		expect(h.calls.recorded).toEqual([]);
		// Once: a later turn's end does not try again.
		await h.emit({ kind: 'turn.completed', reason: 'end_turn' } as SessionEvent);
		await settle();
		expect(h.calls.published).toHaveLength(1);
		valid(h);
	});
	it('a stopping host answers nothing', async () => {
		const h = await harness({ level: 'full' });
		h.state.stopping = true;
		h.state.pending = { id: 'budget-1' };
		await h.emit(reached());
		await settle();
		expect(h.calls.budgetDecided).toEqual([]);
	});
});

describe('a change of the level hands over what waits (spec/autonomy#change)', () => {
	it('a plan waiting at Light with a passed review is approved when the level rises to Full, marked handover', async () => {
		const h = await harness({ level: 'light' });
		await h.present('plan-1');
		h.state.outcome = outcome();
		h.points.start();
		await settle();
		expect(h.calls.approved).toEqual([]);
		await h.life.setOwn('full');
		await until(() => (h.calls.approved.length ? true : undefined));
		await until(() => (h.decided('plan').length ? true : undefined));
		expect(h.decided('plan')).toEqual([
			{
				kind: 'autonomy.decided',
				point: 'plan',
				by: 'host',
				level: 'full',
				summary: 'plan approved by Brigadir · after the plan review',
				ref: { kind: 'plan', id: 'plan-1' },
				handover: true,
			},
		]);
		valid(h);
	});
	it('the questions and the crew’s cards are handed over at the change, and at the host’s start', async () => {
		const h = await harness({ level: 'light' });
		h.points.start();
		await until(() => (h.calls.questions && h.calls.crew ? true : undefined));
		const before = { questions: h.calls.questions, crew: h.calls.crew };
		await h.life.setOwn('full');
		await until(() =>
			h.calls.questions > before.questions && h.calls.crew > before.crew ? true : undefined
		);
	});
	it('a budget question waiting at Medium is answered when the level rises to Full, marked handover', async () => {
		const h = await harness({ level: 'medium' });
		h.state.busy = true;
		h.state.pending = { id: 'budget-1' };
		await h.emit({
			kind: 'budget.reached',
			id: 'budget-1',
			provider: 'claude',
			tokens: 410_000,
			budget: 400_000,
			estimated: false,
		} as SessionEvent);
		h.points.start();
		await settle();
		expect(h.calls.budgetDecided).toEqual([]);
		await h.life.setOwn('full');
		await until(() => (h.decided('budget').length ? true : undefined));
		expect(h.calls.budgetDecided).toEqual(['budget-1']);
		expect(h.decided('budget')[0]).toMatchObject({
			summary: 'Finish turns, then stop',
			ref: { kind: 'budget', id: 'budget-1' },
			handover: true,
		});
	});
	it('a change made while no host ran is handed over when the host starts', async () => {
		// The plan waited; then main wrote the person's new level into task.json and the journal while no host ran.
		const h = await harness({ level: 'full' });
		await h.present('plan-1');
		h.state.outcome = outcome();
		await h.emit({ kind: 'autonomy.level', level: 'full', by: 'person', scope: 'task' });
		h.points.start();
		await until(() => (h.decided('plan').length ? true : undefined));
		expect(h.calls.approved.map((plan) => plan.id)).toEqual(['plan-1']);
		expect(h.decided('plan')[0]!.handover).toBe(true);
	});
	it('a lower level takes nothing back: a decision already given stays', async () => {
		const h = await harness({ level: 'full' });
		await h.present('plan-1');
		h.state.outcome = outcome();
		h.points.start();
		await until(() => (h.calls.approved.length ? true : undefined));
		await h.life.setOwn('off');
		await settle();
		expect(h.calls.approved).toHaveLength(1);
		expect(h.calls.rejected).toEqual([]);
		expect(h.decided('plan')).toHaveLength(1);
	});
});

describe('the arbiter’s hand-over at a change of the level (spec/autonomy#change, spec/autonomy#arbiter-session)', () => {
	it('runs at the host’s start and at each change of the level', async () => {
		let arbiter = 0;
		const h = await harness({
			level: 'light',
			handOverArbiter: async () => {
				arbiter++;
			},
		});
		h.points.start();
		await until(() => (arbiter >= 1 ? true : undefined));
		const before = arbiter;
		await h.life.setOwn('full');
		await until(() => (arbiter > before ? true : undefined));
		const after = arbiter;
		await h.points.handOver();
		expect(arbiter).toBeGreaterThan(after);
	});
	it('one that fails stops nothing that follows it: a waiting budget question is still answered', async () => {
		let arbiter = 0;
		const h = await harness({
			level: 'medium',
			handOverArbiter: async () => {
				arbiter++;
				throw new Error('the crew host is gone');
			},
		});
		h.state.busy = true;
		h.state.pending = { id: 'budget-1' };
		await h.emit({
			kind: 'budget.reached',
			id: 'budget-1',
			provider: 'claude',
			tokens: 410_000,
			budget: 400_000,
			estimated: false,
		} as SessionEvent);
		h.points.start();
		await settle();
		await h.life.setOwn('full');
		await until(() => (h.decided('budget').length ? true : undefined));
		expect(arbiter).toBeGreaterThanOrEqual(2);
		expect(h.calls.budgetDecided).toEqual(['budget-1']);
		expect(h.decided('budget')[0]).toMatchObject({ handover: true });
	});
	it('a host without it hands over the rest as before', async () => {
		const h = await harness({ level: 'light' });
		await expect(h.points.handOver()).resolves.toBeUndefined();
		expect(h.calls.questions).toBe(1);
		expect(h.calls.crew).toBe(1);
	});
});
