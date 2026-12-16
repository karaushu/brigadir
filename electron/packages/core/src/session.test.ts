import { expect, it } from 'vitest';
import {
	affectsScopes,
	agentRunning,
	hostStatus,
	idleStopped,
	isBusy,
	isHostStatus,
	isSessionCommand,
	resumableSession,
	type EventRecord,
	type SessionEvent,
} from './session';
const record = (seq: number, event: SessionEvent): EventRecord => ({
	schemaVersion: 1,
	seq,
	at: '2026-09-23T00:00:00.000Z',
	event,
});
it('summarizes a host without its journal', () => {
	const records = [
		record(1, { kind: 'session.started', sessionId: 'a', modes: [], modeId: null, options: [] }),
		record(2, { kind: 'session.failed', message: 'x' }),
		record(3, { kind: 'session.started', sessionId: 'b', modes: [], modeId: null, options: [] }),
		record(4, { kind: 'turn.started', text: 'go' }),
	];
	expect(hostStatus(records, true)).toEqual({
		connected: true,
		seq: 4,
		started: 3,
		failed: 2,
		busy: true,
	});
	expect(hostStatus([], false)).toEqual({
		connected: false,
		seq: 0,
		started: null,
		failed: null,
		busy: false,
	});
	expect(
		hostStatus([...records, record(5, { kind: 'host.stopped', reason: 'x' })], false).busy
	).toBe(false);
	expect(isBusy(records)).toBe(true);
	expect(isBusy(records.slice(0, 3))).toBe(false);
	// A wave-1 host answers without `busy`; it still validates.
	expect(isHostStatus({ connected: true, seq: 4, started: 3, failed: 2 })).toBe(true);
	expect(isHostStatus({ connected: true, seq: 4, started: 3, failed: 2, busy: 1 })).toBe(false);
	expect(isHostStatus(hostStatus(records, true))).toBe(true);
	expect(isHostStatus({ connected: true, seq: '4', started: null, failed: null })).toBe(false);
});
it('refreshes scopes on lifecycle and checkpoints, not on streamed deltas', () => {
	expect(affectsScopes(null)).toBe(true);
	expect(affectsScopes(record(1, { kind: 'checkpoint.created', checkpoint: 1 }))).toBe(true);
	expect(affectsScopes(record(2, { kind: 'host.stopped', reason: 'shutdown' }))).toBe(true);
	expect(
		affectsScopes(
			record(3, {
				kind: 'message.delta',
				role: 'assistant',
				messageId: null,
				content: { kind: 'text', text: 'x' },
			})
		)
	).toBe(false);
});
it('treats only an idle stop of a started session as resumable (spec/architecture-and-platform#host-lifecycle)', () => {
	const started = record(1, {
			kind: 'session.started',
			sessionId: 'a',
			modes: [],
			modeId: null,
			options: [],
		}),
		turn = [
			record(2, { kind: 'turn.started', text: 'go' }),
			record(3, { kind: 'turn.completed', reason: 'end_turn' }),
		];
	expect(idleStopped([started, ...turn, record(4, { kind: 'host.stopped', reason: 'idle' })])).toBe(
		true
	);
	// Stop, a crash or a failed start keep the banner; a console-only host that came and went does not hide the idle stop.
	expect(
		idleStopped([started, ...turn, record(4, { kind: 'host.stopped', reason: 'shutdown' })])
	).toBe(false);
	expect(
		idleStopped([
			started,
			...turn,
			record(4, { kind: 'host.stopped', reason: 'idle' }),
			record(5, { kind: 'host.stopped', reason: 'console_closed' }),
		])
	).toBe(true);
	expect(
		idleStopped([
			started,
			...turn,
			record(4, { kind: 'host.stopped', reason: 'idle' }),
			record(5, { kind: 'session.failed', message: 'x' }),
		])
	).toBe(false);
	expect(
		idleStopped([
			started,
			...turn,
			record(4, { kind: 'host.stopped', reason: 'idle' }),
			record(5, { kind: 'session.started', sessionId: 'a', modes: [], modeId: null, options: [] }),
		])
	).toBe(false);
	// Without a started session there is nothing to resume: the Start banner stays.
	expect(idleStopped([record(1, { kind: 'host.stopped', reason: 'idle' })])).toBe(false);
	expect(idleStopped([])).toBe(false);
});
it('resumes only the last session, and only once it has had a turn (spec/agents-and-providers#acp-connection)', () => {
	const started = (seq: number, sessionId: string) =>
		record(seq, { kind: 'session.started', sessionId, modes: [], modeId: null, options: [] });
	const turn = (seq: number) => record(seq, { kind: 'turn.started', text: 'go' });
	expect(resumableSession([])).toBeNull();
	// The agent writes no transcript before its first prompt: a session without a turn cannot be loaded.
	expect(resumableSession([started(1, 'a')])).toBeNull();
	const first = started(1, 'a');
	expect(resumableSession([first, turn(2)])).toBe(first.event);
	// The last session counts; an earlier one with turns does not stand in for it.
	expect(resumableSession([first, turn(2), started(3, 'b')])).toBeNull();
	const second = started(3, 'b');
	expect(resumableSession([first, turn(2), second, turn(4)])).toBe(second.event);
	// A turn before the session does not belong to it.
	expect(resumableSession([turn(1), started(2, 'a')])).toBeNull();
	expect(resumableSession([turn(1)])).toBeNull();
	// Host stops, moves and checkpoints between them do not matter.
	const moved = started(1, 'a');
	const move = record(2, {
		kind: 'workspace.move',
		id: 'm1',
		by: 'autonomy',
		state: 'moved',
		repos: ['repo'],
	});
	expect(
		resumableSession([
			moved,
			move,
			record(3, { kind: 'host.stopped', reason: 'shutdown' }),
			record(4, { kind: 'checkpoint.created', checkpoint: 1 }),
		])
	).toBeNull();
	expect(
		resumableSession([
			moved,
			move,
			turn(3),
			record(4, { kind: 'checkpoint.created', checkpoint: 1 }),
			record(5, { kind: 'host.stopped', reason: 'idle' }),
		])
	).toBe(moved.event);
});
it('counts a session as live only until a host stops after it', () => {
	const started = record(1, {
		kind: 'session.started',
		sessionId: 'a',
		modes: [],
		modeId: null,
		options: [],
	});
	expect(agentRunning([started, record(2, { kind: 'turn.completed', reason: 'end_turn' })])).toBe(
		true
	);
	// The app quit yesterday; today a host came up only for the task's consoles (spec/task-window-workspace#restore-window): connected, without an agent.
	expect(
		agentRunning([
			started,
			record(2, { kind: 'host.stopped', reason: 'terminated' }),
			record(3, { kind: 'checkpoint.created', checkpoint: 1 }),
		])
	).toBe(false);
	expect(
		agentRunning([
			started,
			record(2, { kind: 'host.stopped', reason: 'terminated' }),
			record(3, { kind: 'session.started', sessionId: 'a', modes: [], modeId: null, options: [] }),
		])
	).toBe(true);
	expect(agentRunning([])).toBe(false);
});
it('accepts a standby prompt only as `standby: true` and never as a steer (spec/reviews#standby)', () => {
	const prompt = { kind: 'prompt', text: 'You check the work of `Developer`.' };
	expect(isSessionCommand(prompt)).toBe(true);
	expect(isSessionCommand({ ...prompt, standby: true })).toBe(true);
	// The first prompt of a worker carries its part's assignment id beside the mark.
	expect(isSessionCommand({ ...prompt, standby: true, assignment: 'part:task-1:1' })).toBe(true);
	for (const standby of [false, 'yes', 1, null])
		expect(isSessionCommand({ ...prompt, standby })).toBe(false);
	expect(isSessionCommand({ ...prompt, steer: true })).toBe(true);
	expect(isSessionCommand({ ...prompt, standby: true, steer: true })).toBe(false);
});

it('reports an active adapter installation to startup pollers only until it ends', () => {
	const records = [record(1, { kind: 'session.installing', provider: 'claude', active: true })];
	expect(hostStatus(records, true).installing).toBe(1);
	expect(isHostStatus(hostStatus(records, true))).toBe(true);
	expect(
		hostStatus([...records, record(2, { kind: 'host.stopped', reason: 'shutdown' })], false)
			.installing
	).toBeUndefined();
	records.push(record(2, { kind: 'session.installing', provider: 'claude', active: false }));
	expect(hostStatus(records, true).installing).toBeUndefined();
});
