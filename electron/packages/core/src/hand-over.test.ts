import { expect, it } from 'vitest';
import { canHandOver, handOverPlan, handOverPlanText } from './hand-over';
import { promptQueue } from './prompt-queue';
import {
	currentAgentRecords,
	resumableSession,
	type EventRecord,
	type SessionEvent,
} from './session';
import { memberTokens, ownTokens, sumTokens, tokenTally } from './task-tokens';
import type { AgentTask } from './workspace';

const records = (events: SessionEvent[]): EventRecord[] =>
	events.map((event, index) => ({
		schemaVersion: 1,
		seq: index + 1,
		at: new Date(100000 + index).toISOString(),
		event,
	}));
const changed: SessionEvent = { kind: 'agent.changed', from: 'claude', provider: 'codex' },
	started: SessionEvent = {
		kind: 'session.started',
		sessionId: 'old',
		options: [],
		modes: [],
		modeId: null,
	} as SessionEvent,
	turn: SessionEvent = { kind: 'turn.started', text: 'go' },
	usage = (input: number): SessionEvent =>
		({ kind: 'turn.usage', input, cacheWrite: 0, output: 0, cacheRead: 0 }) as SessionEvent;

it('never resumes the session of the agent that left and forgets its limit (spec/tasks#hand-over)', () => {
	const before: SessionEvent[] = [
		started,
		turn,
		{ kind: 'rate-limit.changed', status: 'rejected', window: 'five_hour', resetsAt: 200 },
		{ kind: 'session.failed', message: 'limit' },
	];
	expect(resumableSession(records(before))).not.toBeNull();
	expect(promptQueue(records(before))).toMatchObject({ limitCut: true });
	const after = records([...before, changed]);
	expect(resumableSession(after)).toBeNull();
	expect(promptQueue(after)).toMatchObject({ limitCut: false, rateLimits: [] });
	expect(currentAgentRecords(after)).toHaveLength(1);
});
it('keeps used tokens with the agent that used them, there and back (spec/tasks#hand-over)', () => {
	const back: SessionEvent = { kind: 'agent.changed', from: 'codex', provider: 'claude' };
	const sum = (events: SessionEvent[], provider: 'claude' | 'codex') =>
		Object.fromEntries(
			sumTokens(
				memberTokens({ id: 'task', provider, tokens: ownTokens(tokenTally(records(events))) })
			).providers.map((item) => [item.provider, item.tokens])
		);
	const once = [turn, usage(100), changed, turn, usage(7)];
	expect(sum(once, 'codex')).toEqual({ claude: 100, codex: 7 });
	expect(sum([...once, back, turn, usage(5)], 'claude')).toEqual({ claude: 105, codex: 7 });
});
it('gives the next agent the checklist with its states', () => {
	const plan = records([
		{
			kind: 'plan.changed',
			entries: [
				{ text: 'Client', priority: 'medium', status: 'completed' },
				{ text: 'Refunds', priority: 'medium', status: 'in_progress' },
			],
		},
	]);
	expect(handOverPlan(plan)).toEqual({ done: 1, total: 2 });
	expect(handOverPlanText(plan)).toBe('Steps:\n- [x] Client\n- [ ] Refunds (in progress)');
	expect(handOverPlanText([])).toBeNull();
});
it('is offered only to a task of one agent that has worked', () => {
	const task = {
		id: 'task',
		projectId: 'project',
		title: 'Task',
		status: 'rate-limited',
		provider: 'claude',
	} as AgentTask;
	expect(canHandOver(task)).toBe(true);
	for (const patch of [
		{ transport: 'terminal' },
		{ crewTaskId: 'root' },
		{ status: 'backlog' },
		{ status: 'queued' },
		{ archived: {} },
		{ team: { members: [], writer: 'writer' } },
	])
		expect(canHandOver({ ...task, ...patch } as AgentTask)).toBe(false);
});
