import { test, expect } from 'vitest';
import {
	blockedRateLimit,
	reduceRateLimits,
	isRateReset,
	rateLimits,
	githubLimitMessage,
	githubLimitReset,
} from './rate-limit';
import { promptQueue } from './prompt-queue';
import type { SessionEvent, EventRecord } from './session';
const records = (events: SessionEvent[]): EventRecord[] =>
	events.map((event, index) => ({
		schemaVersion: 1,
		seq: index + 1,
		at: new Date(100000 + index).toISOString(),
		event,
	}));
const rejected: SessionEvent = {
	kind: 'rate-limit.changed',
	status: 'rejected',
	window: 'five_hour',
	resetsAt: 200,
};
const queued: SessionEvent = {
	kind: 'prompt.queued',
	prompt: {
		id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
		command: { kind: 'prompt', text: 'next' },
		attachments: [],
	},
};
test('uses only structured rejection, keeps independent windows and never invents an unknown reset', () => {
	let limits = reduceRateLimits([], rejected);
	expect(blockedRateLimit(limits, 100000)).toEqual({ resetsAt: 200 });
	expect(blockedRateLimit(limits, 200000)).toBeNull();
	limits = reduceRateLimits(limits, { ...rejected, window: 'weekly', resetsAt: null });
	expect(blockedRateLimit(limits, 300000)).toEqual({ resetsAt: null });
	limits = reduceRateLimits(limits, { ...rejected, status: 'allowed', window: 'five_hour' });
	expect(blockedRateLimit(limits, 100000)).toEqual({ resetsAt: null });
	limits = reduceRateLimits(limits, { ...rejected, status: 'allowed_warning', window: 'weekly' });
	expect(limits).toEqual([]);
	expect(isRateReset(Infinity)).toBe(false);
	expect(isRateReset(-1)).toBe(false);
	expect(isRateReset(1e30)).toBe(false);
});
test('an old expiry cannot clear a newer rejection and queued recovery does not undo an explicit pause', () => {
	expect(
		reduceRateLimits([{ window: 'five_hour', resetsAt: 300 }], {
			kind: 'rate-limit.expired',
			window: 'five_hour',
			resetsAt: 200,
		})
	).toEqual([{ window: 'five_hour', resetsAt: 300 }]);
	const expiry: SessionEvent = { kind: 'rate-limit.expired', window: 'five_hour', resetsAt: 200 };
	const events: SessionEvent[] = [
		rejected,
		{ kind: 'session.failed', message: 'Adapter ended the turn' },
		expiry,
	];
	expect(promptQueue(records(events)).paused).toBe(false);
	expect(rateLimits(records(events))).toEqual([]);
	expect(promptQueue(records([{ kind: 'queue.paused' }, ...events])).paused).toBe(true);
	expect(
		promptQueue(records([queued, { kind: 'session.failed', message: 'Ordinary failure' }])).paused
	).toBe(true);
	expect(
		promptQueue(
			records([
				queued,
				{ ...rejected, status: 'allowed_warning' },
				{ kind: 'session.failed', message: 'Ordinary failure' },
			])
		).paused
	).toBe(true);
});
/** spec/pull-requests-and-ci#github-limit: an IPC error carries only its message, so the reset makes a round trip through the text. */
test('reads the reset of a GitHub limit back from its error text, and nothing from any other error', () => {
	const resetsAt = 1_797_000_123;
	expect(githubLimitReset(githubLimitMessage(resetsAt))).toBe(resetsAt);
	// The text arrives wrapped by IPC.
	expect(
		githubLimitReset(
			`Error invoking remote method 'prs:list': Error: ${githubLimitMessage(resetsAt)}`
		)
	).toBe(resetsAt);
	for (const other of [
		'',
		'GitHub status could not be read.',
		'API rate limit already exceeded for user ID 1.',
		'GitHub API limit reached; resets at soon.',
		'GitHub API limit reached; resets at 2026-99-99T99:99:99.000Z.',
	])
		expect(githubLimitReset(other), other).toBeNull();
});
test('a turn is cut by the limit only when it fails while a window is rejected, until the next turn (spec/agents-and-providers#limit-resume)', () => {
	const failed: SessionEvent = { kind: 'session.failed', message: 'limit' },
		started: SessionEvent = { kind: 'turn.started', text: 'go' };
	const cut = (events: SessionEvent[]) => promptQueue(records(events)).limitCut ?? false;
	expect(cut([started, rejected, failed])).toBe(true);
	expect(cut([started, failed])).toBe(false);
	expect(cut([started, rejected, { ...failed, reason: 'auth' }])).toBe(false);
	expect(cut([started, rejected, { kind: 'turn.completed', reason: 'cancelled' }])).toBe(false);
	expect(cut([started, rejected, failed, started])).toBe(false);
	expect(promptQueue(records([{ kind: 'limit.resume', on: false }, started])).limitResume).toBe(
		false
	);
});
