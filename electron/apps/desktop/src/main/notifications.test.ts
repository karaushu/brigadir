import { it, expect, vi } from 'vitest';
import {
	defaultAutonomySettings,
	defaultNotificationPreferences,
	type AutonomyLevel,
	type AutonomySettings,
	type EventRecord,
	type NotificationPreferences,
	type SessionEvent,
	type SessionSnapshot,
	type TaskKey,
} from '@brigadir/core';
import { Notifications, phonePushKind, type Notice, type NoticeHandlers } from './notifications';
const key: TaskKey = { projectId: 'project', id: 'task' },
	other: TaskKey = { projectId: 'project', id: 'other' };
const request = {
	id: 'perm-1',
	tool: { id: 'tool', title: 'Write example' },
	options: [
		{ id: 'deny', name: 'Deny', kind: 'reject_once' },
		{ id: 'allow', name: 'Allow', kind: 'allow_once' },
	],
};
const record = (seq: number, event: SessionEvent): EventRecord => ({
	schemaVersion: 1,
	seq,
	at: '2026-09-18T00:00:00.000Z',
	event,
});
const snapshot = (records: EventRecord[]): SessionSnapshot => ({
	key,
	records,
	connected: true,
	issue: null,
});
function harness(
	preferences: NotificationPreferences = defaultNotificationPreferences,
	allowed = true,
	autonomy?: AutonomySettings
) {
	const logged: { kind: string; body: string }[] = [];
	const pushes: { type: string; task: string; key: string }[] = [];
	const shown: { notice: Notice; handlers: NoticeHandlers; closed: boolean }[] = [],
		sounds: string[] = [],
		removed: string[] = [],
		badges: number[] = [],
		opened: TaskKey[] = [],
		answers: { key: TaskKey; id: string; optionId: string }[] = [];
	const visibility = { active: false, task: null as TaskKey | null };
	const trigger = vi.fn();
	const service = new Notifications({
		trigger,
		gateway: {
			supported: () => true,
			show(notice, handlers) {
				const entry = { notice, handlers, closed: false };
				shown.push(entry);
				return {
					close: () => {
						entry.closed = true;
					},
				};
			},
			removeGroup(id) {
				removed.push(id);
			},
		},
		sounds: {
			play(name) {
				sounds.push(name);
			},
		},
		preferences: () => preferences,
		visibility: () => visibility,
		locale: () => 'en',
		allowed: async () => allowed,
		taskTitle: async () => 'Fixture task',
		answerPermission: async (key, id, optionId) => {
			answers.push({ key, id, optionId });
		},
		openTask: (key) => {
			opened.push(key);
		},
		badge: (count) => {
			badges.push(count);
		},
		push: (type, task, key) => pushes.push({ type, task, key }),
		log: (input) => logged.push({ kind: input.kind, body: input.body }),
		...(autonomy ? { autonomy: () => autonomy } : {}),
	});
	const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
	return {
		service,
		trigger,
		shown,
		sounds,
		removed,
		badges,
		opened,
		answers,
		visibility,
		settle,
		pushes,
		logged,
	};
}
it('spec/notifications-slack-notes-and-schedules#dock-badge: a PR that waits counts its task once, without a notice', async () => {
	const h = harness();
	h.service.seed(key, snapshot([]));
	h.service.setWaitingPRs([key, { projectId: key.projectId, id: 'other' }]);
	expect(h.badges.at(-1)).toBe(2);
	const before = h.badges.length;
	h.service.observe(key, record(1, { kind: 'permission.requested', request }));
	await h.settle();
	// The same task now also asks: still two tasks, and the badge is not sent again.
	expect(h.service.pendingTasks).toBe(2);
	expect(h.badges).toHaveLength(before);
	h.service.setWaitingPRs([]);
	expect(h.badges.at(-1)).toBe(1);
	expect(h.shown).toHaveLength(1);
});
it('buffers live events until the snapshot seeds the watermark and never replays the journal', async () => {
	const h = harness();
	h.service.observe(key, record(3, { kind: 'permission.requested', request }));
	h.service.observe(key, record(4, { kind: 'turn.completed', reason: 'end_turn' }));
	await h.settle();
	expect(h.shown).toHaveLength(0);
	expect(h.sounds).toEqual([]);
	h.service.seed(
		key,
		snapshot([
			record(1, { kind: 'turn.started', text: 'go' }),
			record(2, { kind: 'permission.requested', request: { ...request, id: 'old' } }),
			record(3, { kind: 'permission.requested', request }),
		])
	);
	await h.settle();
	// seq 3 is already in the journal; seq 4 arrived live and is the only notice.
	expect(h.shown.map((entry) => entry.notice.kind)).toEqual([]);
	expect(h.badges.at(-1)).toBe(1);
	h.service.observe(
		key,
		record(5, {
			kind: 'question.requested',
			question: {
				id: 'q1',
				question: 'Which?',
				header: 'Q',
				options: [],
				allowsFreeText: true,
				allowsMultiple: false,
			},
		})
	);
	// spec/autonomy#questions: a question's notice waits a moment, in case the level resolves it at once.
	await new Promise((resolve) => setTimeout(resolve, 800));
	await h.settle();
	expect(h.shown.map((entry) => entry.notice.id)).toEqual(['project/task/needs-you/q1']);
	expect(h.sounds).toEqual(['Ping']);
	h.service.observe(
		key,
		record(5, {
			kind: 'question.requested',
			question: {
				id: 'q1',
				question: 'Which?',
				header: 'Q',
				options: [],
				allowsFreeText: true,
				allowsMultiple: false,
			},
		})
	);
	await h.settle();
	expect(h.shown).toHaveLength(1);
	h.service.seed(key, snapshot([record(1, { kind: 'turn.started', text: 'go' })]));
	h.service.observe(key, record(2, { kind: 'permission.requested', request }));
	await h.settle();
	expect(h.shown).toHaveLength(1);
});
it('shows needs-you with one-time actions, revalidates stale actions and closes on resolution', async () => {
	const h = harness();
	h.service.seed(key, snapshot([]));
	h.service.observe(key, record(1, { kind: 'permission.requested', request }));
	await h.settle();
	const entry = h.shown[0]!;
	expect(entry.notice).toMatchObject({
		id: 'project/task/needs-you/perm-1',
		groupId: 'project/task',
		title: 'Fixture task',
		body: 'Write example · The agent is waiting for permission.',
		actions: { allow: 'Allow', deny: 'Deny' },
	});
	expect(h.badges.at(-1)).toBe(1);
	entry.handlers.allow();
	expect(h.answers).toEqual([{ key, id: 'perm-1', optionId: 'allow' }]);
	expect(entry.closed).toBe(true);
	h.service.observe(
		key,
		record(2, { kind: 'permission.resolved', id: 'perm-1', optionId: 'allow' })
	);
	expect(h.badges.at(-1)).toBe(0);
	h.service.observe(
		key,
		record(3, {
			kind: 'permission.requested',
			request: {
				...request,
				id: 'perm-2',
				options: [{ id: 'always', name: 'Always', kind: 'allow_always' }],
			},
		})
	);
	await h.settle();
	const second = h.shown[1]!;
	expect(second.notice.actions).toEqual({ allow: null, deny: null });
	h.service.observe(
		key,
		record(4, { kind: 'permission.resolved', id: 'perm-2', optionId: 'always' })
	);
	expect(second.closed).toBe(true);
	second.handlers.allow();
	expect(h.answers).toHaveLength(1);
	expect(h.opened).toEqual([key]);
	h.service.observe(
		key,
		record(5, { kind: 'permission.requested', request: { ...request, id: 'perm-3' } })
	);
	await h.settle();
	const third = h.shown[2]!;
	h.service.observe(key, record(6, { kind: 'host.stopped', reason: 'exit' }));
	expect(third.closed).toBe(true);
	expect(h.badges.at(-1)).toBe(0);
	third.handlers.deny();
	expect(h.answers).toHaveLength(1);
	expect(h.opened).toEqual([key, key]);
	h.service.observe(
		key,
		record(7, { kind: 'permission.requested', request: { ...request, id: 'perm-4' } })
	);
	await h.settle();
	h.shown[3]!.handlers.open();
	expect(h.removed).toEqual(['project/task']);
	expect(h.opened.at(-1)).toEqual(key);
	expect(h.shown[3]!.closed).toBe(true);
});
it("a root foreman's plan waits for the person: notice, sound and badge; a lead's plan resolved at once stays quiet", async () => {
	const h = harness();
	h.service.seed(key, snapshot([]));
	const plan = {
		id: 'plan-1',
		summary: 'Split',
		parts: [{ id: 'p1', title: 'Part', agent: 'Developer', prompt: 'go', files: [], scopes: [] }],
	};
	h.service.observe(key, record(1, { kind: 'crew.plan.requested', plan }));
	expect(h.badges.at(-1)).toBe(1);
	await new Promise((resolve) => setTimeout(resolve, 800));
	await h.settle();
	expect(h.shown.map((entry) => entry.notice)).toMatchObject([
		{
			id: 'project/task/needs-you/plan-1',
			kind: 'needs-you',
			body: 'The foreman proposes a split',
		},
	]);
	expect(h.sounds).toEqual(['Ping']);
	h.service.observe(
		key,
		record(2, { kind: 'crew.plan.resolved', id: 'plan-1', approved: true, parts: null })
	);
	expect(h.shown[0]!.closed).toBe(true);
	expect(h.badges.at(-1)).toBe(0);
	h.service.seed(other, snapshot([]));
	h.service.observe(
		other,
		record(2, { kind: 'crew.plan.requested', plan: { ...plan, id: 'lead-2' } })
	);
	h.service.observe(
		other,
		record(3, { kind: 'crew.plan.resolved', id: 'lead-2', approved: true, parts: null })
	);
	await new Promise((resolve) => setTimeout(resolve, 800));
	await h.settle();
	expect(h.shown).toHaveLength(1);
	expect(h.sounds).toEqual(['Ping']);
	expect(h.badges.at(-1)).toBe(0);
});
it("a worker's question the foreman left open at the end of its turn waits for the person; one answered in the turn does not (spec/crew#attention)", async () => {
	const h = harness();
	h.service.seed(key, snapshot([]));
	const question = {
		id: 'cq-1',
		workerTaskId: 'w',
		parentTaskId: 'task',
		callId: '1',
		agent: 'Credits',
		question: 'Which?',
		options: [],
		createdAt: '2026-10-09T00:00:00.000Z',
		escalateAt: '2026-10-09T00:05:00.000Z',
		state: 'pending' as const,
	};
	h.service.observe(key, record(1, { kind: 'crew.question.requested', question }));
	h.service.observe(key, record(2, { kind: 'turn.started', text: 'Worker asks' }));
	expect(h.badges.at(-1) ?? 0).toBe(0);
	h.service.observe(key, record(3, { kind: 'turn.completed', reason: 'end_turn' }));
	await h.settle();
	expect(h.shown.map((entry) => entry.notice)).toMatchObject([
		{
			id: 'project/task/needs-you/cq-1',
			kind: 'needs-you',
			body: 'A worker is waiting for your answer.',
		},
	]);
	expect(h.sounds).toEqual(['Ping']);
	expect(h.badges.at(-1)).toBe(1);
	h.service.observe(key, record(4, { kind: 'crew.question.escalated', id: 'cq-1' }));
	await h.settle();
	expect(h.shown).toHaveLength(1);
	h.service.observe(key, record(5, { kind: 'turn.started', text: 'yes' }));
	expect(h.badges.at(-1)).toBe(0);
	h.service.observe(
		key,
		record(6, { kind: 'crew.question.resolved', id: 'cq-1', answer: 'yes', answeredBy: 'foreman' })
	);
	expect(h.shown[0]!.closed).toBe(true);
	h.service.observe(key, record(7, { kind: 'turn.completed', reason: 'end_turn' }));
	await h.settle();
	expect(h.shown).toHaveLength(1);
	expect(h.badges.at(-1)).toBe(0);
});
it('applies suppression, scope and sound axes per task, coalesces turn notices and counts the badge across tasks', async () => {
	const h = harness({
		...defaultNotificationPreferences,
		mode: 'turn-ended',
		soundMode: 'turn-ended',
	});
	h.service.seed(key, snapshot([]));
	h.service.seed(other, snapshot([record(1, { kind: 'permission.requested', request })]));
	expect(h.badges.at(-1)).toBe(1);
	h.visibility.active = true;
	h.visibility.task = key;
	h.service.observe(key, record(1, { kind: 'turn.completed', reason: 'end_turn' }));
	await h.settle();
	expect(h.shown).toHaveLength(0);
	expect(h.sounds).toEqual([]);
	h.visibility.task = other;
	h.service.observe(key, record(2, { kind: 'turn.completed', reason: 'end_turn' }));
	await h.settle();
	expect(h.shown.map((entry) => entry.notice.id)).toEqual(['project/task/turn-ended']);
	expect(h.sounds).toEqual(['Tink']);
	h.service.observe(key, record(3, { kind: 'turn.completed', reason: 'end_turn' }));
	await h.settle();
	expect(h.shown).toHaveLength(2);
	expect(h.shown[0]!.closed).toBe(true);
	h.service.observe(key, record(4, { kind: 'turn.started', text: 'next' }));
	expect(h.shown[1]!.closed).toBe(true);
	h.service.observe(key, record(5, { kind: 'turn.completed', reason: 'cancelled' }));
	await h.settle();
	expect(h.shown).toHaveLength(2);
	h.service.observe(key, record(6, { kind: 'session.failed', message: 'boom' }));
	await h.settle();
	expect(h.shown.at(-1)!.notice).toMatchObject({
		id: 'project/task/failed',
		body: 'The session failed.',
	});
	expect(h.sounds).toEqual(['Tink', 'Tink', 'Basso']);
	h.service.observe(key, record(7, { kind: 'permission.requested', request }));
	await h.settle();
	expect(h.badges.at(-1)).toBe(2);
	h.service.detached(other);
	expect(h.badges.at(-1)).toBe(1);
	h.service.observe(
		other,
		record(2, { kind: 'permission.requested', request: { ...request, id: 'late' } })
	);
	await h.settle();
	expect(h.shown.filter((entry) => entry.notice.key?.id === 'other')).toHaveLength(0);
	h.service.seed(other, null);
	await h.settle();
	expect(h.shown.filter((entry) => entry.notice.key?.id === 'other')).toHaveLength(0);
	expect(h.badges.at(-1)).toBe(1);
});
it('delivers scope warnings once, never replays saved warnings and respects suppression and sound preferences', async () => {
	const event: SessionEvent = {
		kind: 'scope.violation',
		scopeId: '0123456789abcdef',
		name: '.',
		paths: ['read.txt'],
		checkpoint: 2,
	};
	const h = harness();
	h.service.seed(key, snapshot([record(1, event)]));
	await h.settle();
	expect(h.shown).toHaveLength(0);
	h.service.observe(key, record(2, { ...event, checkpoint: 3 }));
	h.service.observe(key, record(2, { ...event, checkpoint: 3 }));
	await h.settle();
	expect(h.shown).toHaveLength(1);
	expect(h.shown[0]!.notice).toMatchObject({
		kind: 'scope-violation',
		body: 'A read-only repo changed.',
		actions: { allow: null, deny: null },
	});
	expect(h.sounds).toEqual(['Basso']);
	expect(h.badges.at(-1)).toBe(0);
	h.visibility.active = true;
	h.visibility.task = key;
	h.service.observe(key, record(3, { ...event, checkpoint: 4 }));
	await h.settle();
	expect(h.shown).toHaveLength(1);
	expect(h.sounds).toHaveLength(1);
	const muted = harness({ ...defaultNotificationPreferences, mode: 'off', soundMode: 'off' });
	muted.service.seed(key, snapshot([]));
	muted.service.observe(key, record(1, event));
	await muted.settle();
	expect(muted.shown).toHaveLength(0);
	expect(muted.sounds).toHaveLength(0);
});
it('notifies only new structured rejection, coalesces its failure and closes on reset without journal replay', async () => {
	const h = harness(),
		rejection: SessionEvent = {
			kind: 'rate-limit.changed',
			status: 'rejected',
			window: 'five_hour',
			resetsAt: Date.now() / 1000 + 300,
		};
	h.service.seed(key, snapshot([]));
	h.service.observe(key, record(1, { ...rejection, status: 'allowed_warning' }));
	await h.settle();
	expect(h.shown).toHaveLength(0);
	expect(h.sounds).toHaveLength(0);
	h.service.observe(key, record(2, rejection));
	await h.settle();
	expect(h.shown).toHaveLength(1);
	expect(h.shown[0]!.notice.kind).toBe('rate-limited');
	expect(h.sounds).toEqual(['Basso']);
	h.service.observe(key, record(3, rejection));
	h.service.observe(key, record(4, { kind: 'session.failed', message: 'Rejected' }));
	await h.settle();
	expect(h.shown).toHaveLength(1);
	expect(h.sounds).toHaveLength(1);
	h.service.observe(
		key,
		record(5, {
			kind: 'rate-limit.expired',
			window: rejection.window,
			resetsAt: rejection.resetsAt!,
		})
	);
	expect(h.shown[0]!.closed).toBe(true);
	h.service.seed(key, snapshot([record(6, rejection)]));
	await h.settle();
	expect(h.shown).toHaveLength(1);
	const muted = harness({ ...defaultNotificationPreferences, mode: 'off', soundMode: 'off' });
	muted.service.seed(key, snapshot([]));
	muted.service.observe(key, record(1, rejection));
	await muted.settle();
	expect(muted.shown).toHaveLength(0);
	expect(muted.sounds).toHaveLength(0);
});
it('seeds the watermark from a journal too long to spread into Math.max', async () => {
	const h = harness(),
		records = Array.from({ length: 300_000 }, (_, index) =>
			record(index + 1, {
				kind: 'message.delta',
				role: 'assistant',
				messageId: null,
				content: { kind: 'text', text: 'x' },
			})
		);
	expect(() => h.service.seed(key, snapshot(records))).not.toThrow();
	h.service.observe(key, record(300_000, { kind: 'permission.requested', request }));
	await h.settle();
	expect(h.shown).toHaveLength(0);
	h.service.observe(key, record(300_001, { kind: 'permission.requested', request }));
	await h.settle();
	expect(h.shown).toHaveLength(1);
});
it('plays the in-app sound but shows nothing when macOS refuses notifications (spec/notifications-slack-notes-and-schedules#macos-permission)', async () => {
	const h = harness(defaultNotificationPreferences, false);
	h.service.seed(key, snapshot([]));
	h.service.observe(key, record(1, { kind: 'permission.requested', request }));
	await h.settle();
	expect(h.shown).toHaveLength(0);
	expect(h.sounds).toEqual(['Ping']);
	expect(h.badges.at(-1)).toBe(1);
});
// spec/chat-turns-plans-and-questions#background-commands: a failed background command notifies as a failure; a finished one only when the agent does not go on by itself.
it('background commands: failure notifies at once, success only when no turn follows, and never twice', async () => {
	vi.useFakeTimers();
	try {
		const h = harness({ ...defaultNotificationPreferences, mode: 'turn-ended' });
		h.service.seed(key, snapshot([record(1, { kind: 'turn.started', text: 'go' })]));
		h.service.observe(
			key,
			record(2, { kind: 'background.started', id: 'b1', toolId: 't1', name: 'Run the review' })
		);
		h.service.observe(key, record(3, { kind: 'turn.completed', reason: 'end_turn' }));
		await vi.runOnlyPendingTimersAsync();
		h.shown.length = 0;
		// Claude goes on by itself: its turn's end notifies, the command's end does not.
		h.service.observe(key, record(4, { kind: 'background.changed', id: 'b1', state: 'completed' }));
		h.service.observe(key, record(5, { kind: 'turn.started', text: '', origin: 'agent' }));
		await vi.advanceTimersByTimeAsync(6000);
		expect(h.shown).toHaveLength(0);
		h.service.observe(key, record(6, { kind: 'turn.completed', reason: 'end_turn' }));
		await vi.runOnlyPendingTimersAsync();
		expect(h.shown.map((entry) => entry.notice.body)).toEqual(['The turn ended.']);
		h.shown.length = 0;
		// Codex does not go on: after the wait, one notice that the command finished.
		h.service.observe(
			key,
			record(7, { kind: 'background.started', id: 'b2', toolId: 't2', name: 'pnpm storybook' })
		);
		h.service.observe(key, record(8, { kind: 'background.changed', id: 'b2', state: 'completed' }));
		await vi.advanceTimersByTimeAsync(4000);
		expect(h.shown).toHaveLength(0);
		await vi.advanceTimersByTimeAsync(2000);
		expect(h.shown.map((entry) => [entry.notice.kind, entry.notice.body])).toEqual([
			['turn-ended', 'The background command finished. pnpm storybook'],
		]);
		// A failure is a failure in any mode but «Never».
		const quiet = harness({ ...defaultNotificationPreferences, mode: 'needs-you' });
		quiet.service.seed(key, snapshot([]));
		quiet.service.observe(
			key,
			record(1, { kind: 'background.started', id: 'b3', toolId: null, name: 'exit 3' })
		);
		quiet.service.observe(
			key,
			record(2, { kind: 'background.changed', id: 'b3', state: 'failed' })
		);
		await vi.runOnlyPendingTimersAsync();
		expect(quiet.shown.map((entry) => [entry.notice.kind, entry.notice.body])).toEqual([
			['failed', 'The background command failed. exit 3'],
		]);
		// Stopped (by the person or with the host) is silent; a finished one in «Needs you» mode too.
		quiet.service.observe(
			key,
			record(3, { kind: 'background.started', id: 'b4', toolId: null, name: 'sleep' })
		);
		quiet.service.observe(
			key,
			record(4, { kind: 'background.changed', id: 'b4', state: 'stopped', reason: 'closed' })
		);
		quiet.service.observe(
			key,
			record(5, { kind: 'background.started', id: 'b5', toolId: null, name: 'ok' })
		);
		quiet.service.observe(
			key,
			record(6, { kind: 'background.changed', id: 'b5', state: 'completed' })
		);
		await vi.advanceTimersByTimeAsync(6000);
		expect(quiet.shown).toHaveLength(1);
	} finally {
		vi.useRealTimers();
	}
});

it('sends the same notice to the paired phones as the task name and the kind, and nothing it would not show (spec/remote-access-and-mobile#phone)', async () => {
	const h = harness();
	h.service.seed(key, snapshot([record(1, { kind: 'turn.started', text: 'go' })]));
	await h.settle();
	h.service.observe(key, record(2, { kind: 'permission.requested', request }));
	await h.settle();
	expect(h.pushes).toEqual([
		{ type: 'permission', task: 'Fixture task', key: `${key.projectId}/${key.id}` },
	]);
	// The task is in front at the machine: no notice, no push.
	h.visibility.active = true;
	h.visibility.task = key;
	h.service.observe(
		key,
		record(3, { kind: 'permission.requested', request: { ...request, id: 'perm-2' } })
	);
	await h.settle();
	expect(h.pushes).toHaveLength(1);
});
it('names the kind of the wait on a phone’s lock screen and nothing for what a phone does not get (spec/remote-access-and-mobile#phone)', () => {
	expect(phonePushKind('needs-you', 'permission.requested')).toBe('permission');
	expect(phonePushKind('needs-you', 'question.requested')).toBe('question');
	expect(phonePushKind('needs-you', 'crew.question.escalated')).toBe('question');
	expect(phonePushKind('needs-you', 'crew.plan.requested')).toBe('plan');
	expect(phonePushKind('needs-you', 'task.proposal.requested')).toBe('needs-you');
	expect(phonePushKind('turn-ended', 'turn.completed')).toBe('done');
	expect(phonePushKind('failed', 'session.failed')).toBeNull();
	expect(phonePushKind('rate-limited', 'rate.limited')).toBeNull();
	expect(phonePushKind('scope-violation', 'scope.violation')).toBeNull();
});
it('spec/notifications-slack-notes-and-schedules#notification-center: logs every notice whatever «When» is, requests too, and lists the live requests with their one-time actions', async () => {
	const logged: { kind: string; body: string; read: boolean }[] = [];
	let changes = 0;
	const answers: string[] = [];
	const service = new Notifications({
		gateway: { supported: () => true, show: () => ({ close() {} }), removeGroup() {} },
		sounds: { play() {} },
		preferences: () => ({ ...defaultNotificationPreferences, mode: 'off' }),
		visibility: () => ({ active: false, task: null }),
		locale: () => 'en',
		allowed: async () => false,
		taskTitle: async () => 'Fixture task',
		answerPermission: async (_key, _id, optionId) => {
			answers.push(optionId);
		},
		openTask() {},
		badge() {},
		log: (input) => logged.push({ kind: input.kind, body: input.body, read: input.read }),
		pendingChanged: () => changes++,
	});
	service.seed(key, snapshot([]));
	service.observe(key, record(1, { kind: 'permission.requested', request }));
	await new Promise((resolve) => setTimeout(resolve, 0));
	const pending = service.pendingNotices();
	expect(pending).toMatchObject([
		{ kind: 'permission', task: key, allow: 'allow', deny: 'deny', title: 'Fixture task' },
	]);
	expect(pending[0]!.body).toBe('Write example · The agent is waiting for permission.');
	expect(changes).toBeGreaterThan(0);
	service.answer(pending[0]!.id, 'allow');
	await new Promise((resolve) => setTimeout(resolve, 0));
	expect(answers).toEqual(['allow']);
	service.observe(
		key,
		record(2, { kind: 'permission.resolved', id: 'perm-1', optionId: 'allow' } as SessionEvent)
	);
	service.observe(key, record(3, { kind: 'turn.completed', reason: 'end_turn' }));
	await new Promise((resolve) => setTimeout(resolve, 0));
	expect(service.pendingNotices()).toEqual([]);
	expect(logged).toEqual([
		{
			kind: 'permission',
			body: 'Write example · The agent is waiting for permission.',
			read: false,
		},
		{ kind: 'turn-ended', body: 'The turn ended.', read: false },
	]);
});
it('spec/notifications-slack-notes-and-schedules#notification-center: a page notification goes to the center even with «When» = Never', async () => {
	const logged: string[] = [];
	const service = new Notifications({
		gateway: { supported: () => true, show: () => ({ close() {} }), removeGroup() {} },
		sounds: { play() {} },
		preferences: () => ({ ...defaultNotificationPreferences, mode: 'off' }),
		visibility: () => ({ active: false, task: null }),
		locale: () => 'en',
		allowed: async () => true,
		taskTitle: async () => 'Fixture task',
		answerPermission: async () => {},
		openTask() {},
		badge() {},
		log: (input) => logged.push(`${input.kind}:${input.title}:${input.body}`),
	});
	expect(
		await service.page(
			key,
			{ id: 'p1', title: 'Order ready', body: 'stage · 2 new orders' },
			() => {}
		)
	).toBeNull();
	expect(logged).toEqual(['page:Order ready:stage · 2 new orders']);
});

const autonomyQuestion = (id: string): SessionEvent => ({
	kind: 'question.requested',
	question: {
		id,
		question: 'Which date format?',
		header: 'Export',
		options: [],
		allowsFreeText: true,
		allowsMultiple: false,
	},
});
it('spec/autonomy#questions: a question the agent decides at its level never notifies; one that waits does', async () => {
	const h = harness();
	h.service.seed(key, snapshot([]));
	h.service.observe(key, record(1, autonomyQuestion('q-decided')));
	h.service.observe(
		key,
		record(2, { kind: 'question.resolved', id: 'q-decided', answer: null, by: 'autonomy' })
	);
	await new Promise((resolve) => setTimeout(resolve, 900));
	await h.settle();
	expect(h.shown).toEqual([]);
	expect(h.sounds).toEqual([]);
	expect(h.pushes).toEqual([]);
	// A question that reaches the person (a stop-list question at Full, or any below it) still notifies after the moment.
	h.service.observe(key, record(3, autonomyQuestion('q-waits')));
	await new Promise((resolve) => setTimeout(resolve, 900));
	await h.settle();
	expect(h.shown.map((entry) => entry.notice.id)).toEqual(['project/task/needs-you/q-waits']);
});
it('spec/autonomy#worktree: a task that could not move into a worktree tells the person it runs at Light', async () => {
	const h = harness();
	h.service.seed(key, snapshot([]));
	h.service.observe(
		key,
		record(1, {
			kind: 'autonomy.level',
			level: 'light',
			by: 'host',
			scope: 'task',
			reason: 'no-worktree',
		})
	);
	await h.settle();
	expect(h.shown.map((entry) => entry.notice)).toMatchObject([
		{
			kind: 'needs-you',
			body: expect.stringContaining(
				'The task could not move into a worktree and runs at Light autonomy.'
			) as unknown as string,
		},
	]);
	// The person's own change of the level tells nobody.
	h.service.observe(
		key,
		record(2, { kind: 'autonomy.level', level: 'full', by: 'person', scope: 'task' })
	);
	await h.settle();
	expect(h.shown).toHaveLength(1);
});
it('spec/autonomy#budget: the task stopped at its budget, with a draft pull request or without one, tells the person once', async () => {
	for (const event of [
		{
			kind: 'autonomy.decided',
			point: 'budget',
			by: 'host',
			level: 'full',
			summary: 'stopped at the budget · draft pull request #7',
			ref: { kind: 'pullRequest', id: '7' },
		},
		{
			kind: 'autonomy.returned',
			point: 'budget',
			reason: 'no-pull-request',
			level: 'full',
			ref: { kind: 'budget', id: 'b1' },
		},
	] as SessionEvent[]) {
		const h = harness();
		h.service.seed(key, snapshot([]));
		// The answer itself is no notice: the turns still run.
		h.service.observe(
			key,
			record(1, {
				kind: 'autonomy.decided',
				point: 'budget',
				by: 'host',
				level: 'full',
				summary: 'Finish turns, then stop',
				ref: { kind: 'budget', id: 'b1' },
			})
		);
		await h.settle();
		expect(h.shown).toEqual([]);
		h.service.observe(key, record(2, event));
		await h.settle();
		expect(h.shown.map((entry) => entry.notice)).toMatchObject([
			{
				kind: 'needs-you',
				body: expect.stringContaining('The task stopped at its budget.') as unknown as string,
			},
		]);
	}
});

// spec/autonomy#disputes: while the arbiter reads the open findings, nothing asks the person.
const reviewVerified = (patch: Partial<Record<'arbiter' | 'point', unknown>> = {}) =>
	({
		kind: 'task-review.verified',
		id: 'r1',
		point: 'pre-pr',
		closed: 1,
		open: 2,
		introduced: 0,
		...patch,
	}) as SessionEvent;
it('spec/autonomy#disputes: a closure check that hands the findings to the arbiter gives no notice, no log entry, no sound, no phone push', async () => {
	for (const point of ['pre-pr', 'plan']) {
		const h = harness();
		h.service.seed(key, snapshot([]));
		h.service.observe(key, record(1, reviewVerified({ arbiter: true, point })));
		await h.settle();
		expect(h.shown, point).toEqual([]);
		expect(h.logged, point).toEqual([]);
		expect(h.sounds, point).toEqual([]);
		expect(h.pushes, point).toEqual([]);
		expect(
			h.badges.filter((count) => count > 0),
			point
		).toEqual([]);
	}
});
it('spec/autonomy#disputes: an arbiter that failed or is missing sends the review’s own notice once, logged as a review', async () => {
	// The review's own notice, as a closure check that hands the findings to the person sends it.
	const plain = harness();
	plain.service.seed(key, snapshot([]));
	plain.service.observe(key, record(1, reviewVerified()));
	await plain.settle();
	expect(plain.logged).toHaveLength(1);
	const reviewNotice = plain.logged[0]!;
	expect(reviewNotice.kind).toBe('review');
	expect(reviewNotice.body).toContain('Review findings remain open');
	for (const [point, reason] of [
		['codeDisputes', 'no-arbiter'],
		['codeDisputes', 'arbiter-failed'],
		['planDisputes', 'arbiter-failed'],
	] as const) {
		const h = harness();
		h.service.seed(key, snapshot([]));
		h.service.observe(key, record(1, reviewVerified({ arbiter: true })));
		await h.settle();
		h.service.observe(
			key,
			record(2, {
				kind: 'autonomy.returned',
				point,
				level: 'light',
				reason,
				ref: { kind: 'review', id: 'r1' },
			})
		);
		await h.settle();
		expect(
			h.shown.map((entry) => entry.notice.kind),
			`${point} ${reason}`
		).toEqual(['needs-you']);
		expect(h.shown[0]!.notice.body).toBe(reviewNotice.body);
		expect(h.logged, `${point} ${reason}`).toEqual([reviewNotice]);
		expect(h.sounds).toHaveLength(1);
	}
});

// spec/autonomy#plan: Brigadir's plan does not call the person.
const autonomyAt = (level: AutonomyLevel): AutonomySettings => ({
	...defaultAutonomySettings,
	level,
});
const planApproval = {
	id: 'plan-perm',
	tool: { id: 'exit-plan', title: 'Ready to code?', category: 'switch_mode' },
	options: [
		{ id: 'approve', name: 'Yes', kind: 'allow_once' },
		{ id: 'keep', name: 'No, keep planning', kind: 'reject_once' },
	],
};
const planPresented: SessionEvent = { kind: 'permission.requested', request: planApproval };
const planReviewStarted: SessionEvent = {
	kind: 'task-review.started',
	id: 'review-1',
	point: 'plan',
	startedBy: 'host',
	reviewers: ['Reviewer'],
};
const planReviewFinished = (
	state: 'passed' | 'accepted' | 'stopped' | 'failed' | 'outdated'
): SessionEvent => ({ kind: 'task-review.finished', id: 'review-1', point: 'plan', state });
const foremanSplit = {
	id: 'split-1',
	summary: 'Split',
	parts: [{ id: 'p1', title: 'Part', agent: 'Developer', prompt: 'go', files: [], scopes: [] }],
};
/** Nothing reached the person: no banner, no sound, no phone push, no center or Slack entry, no Dock badge, no «Needs you» row. */
function expectQuiet(h: ReturnType<typeof harness>) {
	expect(h.shown).toEqual([]);
	expect(h.sounds).toEqual([]);
	expect(h.pushes).toEqual([]);
	expect(h.logged).toEqual([]);
	expect(h.badges.at(-1) ?? 0).toBe(0);
	expect(h.service.pendingNotices()).toEqual([]);
}
function expectPlanNotice(h: ReturnType<typeof harness>, id = 'plan-perm') {
	expect(h.shown.map((entry) => entry.notice.id)).toEqual([`project/task/needs-you/${id}`]);
	expect(h.shown[0]!.notice.kind).toBe('needs-you');
	expect(h.badges.at(-1)).toBe(1);
	expect(h.service.pendingNotices().map((notice) => notice.id)).toEqual([`project/task/${id}`]);
}
async function withFakeTimers(run: () => Promise<void>) {
	vi.useFakeTimers();
	try {
		await run();
	} finally {
		vi.useRealTimers();
	}
}
it('spec/autonomy#plan: at Full a plan under its running review sends nothing, not after 15 s, and not after the approval', () =>
	withFakeTimers(async () => {
		const h = harness(defaultNotificationPreferences, true, autonomyAt('full'));
		h.service.seed(key, snapshot([]));
		h.service.observe(key, record(1, planPresented));
		h.service.observe(key, record(2, planReviewStarted));
		await vi.advanceTimersByTimeAsync(0);
		expectQuiet(h);
		await vi.advanceTimersByTimeAsync(16_000);
		expectQuiet(h);
		h.service.observe(
			key,
			record(3, { kind: 'permission.resolved', id: 'plan-perm', optionId: 'approve' })
		);
		h.service.observe(key, record(4, planReviewFinished('passed')));
		await vi.advanceTimersByTimeAsync(60_000);
		expectQuiet(h);
	}));
it('spec/autonomy#plan: at Full a plan with no review started gets its Needs you after 15 s', () =>
	withFakeTimers(async () => {
		const h = harness(defaultNotificationPreferences, true, autonomyAt('full'));
		h.service.seed(key, snapshot([]));
		h.service.observe(key, record(1, planPresented));
		await vi.advanceTimersByTimeAsync(14_000);
		expectQuiet(h);
		await vi.advanceTimersByTimeAsync(1_100);
		expectPlanNotice(h);
		expect(h.sounds).toEqual(['Ping']);
		expect(h.logged.map((entry) => entry.kind)).toEqual(['permission']);
	}));
it('spec/autonomy#plan: at Full a plan review that ends stopped or failed hands the plan to the person at once', async () => {
	for (const state of ['stopped', 'failed'] as const)
		await withFakeTimers(async () => {
			const h = harness(defaultNotificationPreferences, true, autonomyAt('full'));
			h.service.seed(key, snapshot([]));
			h.service.observe(key, record(1, planPresented));
			h.service.observe(key, record(2, planReviewStarted));
			await vi.advanceTimersByTimeAsync(3_000);
			expectQuiet(h);
			h.service.observe(key, record(3, planReviewFinished(state)));
			await vi.advanceTimersByTimeAsync(0);
			expectPlanNotice(h);
		});
});
it('spec/autonomy#plan: at Full a passed plan review left unapproved for 15 s notifies; approved within 15 s it does not', async () => {
	await withFakeTimers(async () => {
		const h = harness(defaultNotificationPreferences, true, autonomyAt('full'));
		h.service.seed(key, snapshot([]));
		h.service.observe(key, record(1, planPresented));
		h.service.observe(key, record(2, planReviewStarted));
		await vi.advanceTimersByTimeAsync(20_000);
		h.service.observe(key, record(3, planReviewFinished('passed')));
		await vi.advanceTimersByTimeAsync(14_000);
		expectQuiet(h);
		await vi.advanceTimersByTimeAsync(1_100);
		expectPlanNotice(h);
	});
	await withFakeTimers(async () => {
		const h = harness(defaultNotificationPreferences, true, autonomyAt('full'));
		h.service.seed(key, snapshot([]));
		h.service.observe(key, record(1, planPresented));
		h.service.observe(key, record(2, planReviewStarted));
		await vi.advanceTimersByTimeAsync(20_000);
		h.service.observe(key, record(3, planReviewFinished('passed')));
		await vi.advanceTimersByTimeAsync(5_000);
		h.service.observe(
			key,
			record(4, { kind: 'permission.resolved', id: 'plan-perm', optionId: 'approve' })
		);
		await vi.advanceTimersByTimeAsync(60_000);
		expectQuiet(h);
	});
});
it('spec/autonomy#plan: a review that passes soon after the presentation still gets its full 15 s for the approval', () =>
	withFakeTimers(async () => {
		// The review starts within 15 s of the presentation, so that wait no longer applies; the 15 s run from `passed`.
		const h = harness(defaultNotificationPreferences, true, autonomyAt('full'));
		h.service.seed(key, snapshot([]));
		h.service.observe(key, record(1, planPresented));
		await vi.advanceTimersByTimeAsync(1_000);
		h.service.observe(key, record(2, planReviewStarted));
		await vi.advanceTimersByTimeAsync(9_000);
		h.service.observe(key, record(3, planReviewFinished('passed')));
		// 15.5 s after the presentation, 5.5 s after `passed`: the plan is still Brigadir's to approve.
		await vi.advanceTimersByTimeAsync(5_500);
		expectQuiet(h);
		h.service.observe(
			key,
			record(4, { kind: 'permission.resolved', id: 'plan-perm', optionId: 'approve' })
		);
		await vi.advanceTimersByTimeAsync(60_000);
		expectQuiet(h);
	}));
it('spec/autonomy#plan: at Full a plan that goes to the person (autonomy.returned) notifies at once', () =>
	withFakeTimers(async () => {
		const h = harness(defaultNotificationPreferences, true, autonomyAt('full'));
		h.service.seed(key, snapshot([]));
		h.service.observe(key, record(1, planPresented));
		h.service.observe(key, record(2, planReviewStarted));
		await vi.advanceTimersByTimeAsync(1_000);
		expectQuiet(h);
		h.service.observe(
			key,
			record(3, {
				kind: 'autonomy.returned',
				point: 'plan',
				level: 'full',
				reason: 'no-plan-review',
			})
		);
		await vi.advanceTimersByTimeAsync(0);
		expectPlanNotice(h);
		await vi.advanceTimersByTimeAsync(60_000);
		expect(h.shown).toHaveLength(1);
	}));
it('spec/autonomy#plan: at Off and Medium the plan for approval notifies at once, as before', async () => {
	for (const level of ['off', 'medium'] as const)
		await withFakeTimers(async () => {
			const h = harness(defaultNotificationPreferences, true, autonomyAt(level));
			h.service.seed(key, snapshot([]));
			h.service.observe(key, record(1, planPresented));
			h.service.observe(key, record(2, planReviewStarted));
			await vi.advanceTimersByTimeAsync(0);
			expectPlanNotice(h);
		});
});
it("spec/autonomy#plan: the task's own level from its autonomy.level facts decides, not Settings", async () => {
	// Settings at Off, the task's journal sets Full: the plan is Brigadir's.
	await withFakeTimers(async () => {
		const h = harness(defaultNotificationPreferences, true, autonomyAt('off'));
		h.service.seed(
			key,
			snapshot([
				record(1, {
					kind: 'autonomy.level',
					level: 'full',
					by: 'person',
					scope: 'task',
					start: true,
				}),
			])
		);
		h.service.observe(key, record(2, planPresented));
		h.service.observe(key, record(3, planReviewStarted));
		await vi.advanceTimersByTimeAsync(20_000);
		expectQuiet(h);
	});
	// Settings at Full, the task's own level Off: the plan is the person's at once.
	await withFakeTimers(async () => {
		const h = harness(defaultNotificationPreferences, true, autonomyAt('full'));
		h.service.seed(key, snapshot([]));
		h.service.observe(
			key,
			record(1, { kind: 'autonomy.level', level: 'off', by: 'person', scope: 'task' })
		);
		h.service.observe(key, record(2, planPresented));
		h.service.observe(key, record(3, planReviewStarted));
		await vi.advanceTimersByTimeAsync(0);
		expectPlanNotice(h);
	});
});
it('spec/autonomy#plan: at Full a permission that is not a plan for approval notifies at once', () =>
	withFakeTimers(async () => {
		const h = harness(defaultNotificationPreferences, true, autonomyAt('full'));
		h.service.seed(key, snapshot([]));
		h.service.observe(key, record(1, planReviewStarted));
		h.service.observe(key, record(2, { kind: 'permission.requested', request }));
		await vi.advanceTimersByTimeAsync(0);
		expect(h.shown.map((entry) => entry.notice.id)).toEqual(['project/task/needs-you/perm-1']);
		expect(h.badges.at(-1)).toBe(1);
		expect(h.service.pendingNotices().map((notice) => notice.kind)).toEqual(['permission']);
	}));
it('spec/autonomy#plan: a reattach at Full keeps a plan under its running review out of the badge and the center', () =>
	withFakeTimers(async () => {
		const h = harness(defaultNotificationPreferences, true, autonomyAt('full'));
		const held = record(1, planPresented);
		h.service.seed(key, snapshot([held, record(2, planReviewStarted)]));
		await vi.advanceTimersByTimeAsync(20_000);
		expectQuiet(h);
		expect(h.trigger).not.toHaveBeenCalled();
		// Still held, not dropped: the review failing hands it to the person.
		h.service.observe(key, record(3, planReviewFinished('failed')));
		await vi.advanceTimersByTimeAsync(0);
		expect(h.trigger).toHaveBeenCalledWith(key, held, 'needs-you');
		expectPlanNotice(h);
	}));
it("spec/autonomy#plan: at Full a root foreman's split under a running plan review is held the same way", () =>
	withFakeTimers(async () => {
		const h = harness(defaultNotificationPreferences, true, autonomyAt('full'));
		h.service.seed(key, snapshot([]));
		h.service.observe(key, record(1, { kind: 'crew.plan.requested', plan: foremanSplit }));
		h.service.observe(key, record(2, planReviewStarted));
		await vi.advanceTimersByTimeAsync(1_000);
		expectQuiet(h);
		await vi.advanceTimersByTimeAsync(20_000);
		expectQuiet(h);
		h.service.observe(key, record(3, planReviewFinished('stopped')));
		await vi.advanceTimersByTimeAsync(0);
		expectPlanNotice(h, 'split-1');
		expect(h.shown[0]!.notice.body).toBe('The foreman proposes a split');
	}));
it('suppresses Task finished until pending questions and permissions are resolved', () => {
	const h = harness();
	const end: SessionEvent = { kind: 'turn.completed', reason: 'end_turn' };
	h.service.seed(key, snapshot([record(1, autonomyQuestion('q'))]));
	h.service.observe(key, record(2, end));
	h.service.observe(
		key,
		record(3, { kind: 'question.resolved', id: 'q', answer: null, by: 'autonomy' })
	);
	h.service.observe(key, record(4, { kind: 'permission.requested', request }));
	h.service.observe(key, record(5, end));
	h.service.observe(
		key,
		record(6, { kind: 'permission.resolved', id: request.id, optionId: 'allow' })
	);
	h.service.observe(key, record(7, { kind: 'turn.completed', reason: 'cancelled' }));
	h.service.observe(key, record(8, end));
	expect(h.trigger.mock.calls.filter((call) => call[2] === 'turn-ended')).toEqual([
		[key, record(8, end), 'turn-ended'],
	]);
});
