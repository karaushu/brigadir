import type { EventRecord, SessionEvent } from './session';
export type RateLimitWindow = { window: string | null; resetsAt: number | null };
export function isRateReset(value: unknown): value is number | null {
	return (
		value === null ||
		(typeof value === 'number' &&
			Number.isFinite(value) &&
			value >= 0 &&
			value <= 8_640_000_000_000)
	);
}
/** Only rejected is a block. Warnings still permit normal work. Expiry is its own fact, never invented provider permission. */
export function reduceRateLimits(
	windows: readonly RateLimitWindow[],
	event: SessionEvent
): RateLimitWindow[] {
	if (event.kind === 'rate-limit.changed')
		return [
			...windows.filter((item) => item.window !== event.window),
			...(event.status === 'rejected' ? [{ window: event.window, resetsAt: event.resetsAt }] : []),
		];
	if (event.kind === 'rate-limit.expired')
		return windows.filter(
			(item) => item.window !== event.window || item.resetsAt !== event.resetsAt
		);
	// spec/tasks#hand-over: the limit was the agent's that left.
	if (event.kind === 'agent.changed') return [];
	return windows as RateLimitWindow[];
}
export function rateLimits(records: readonly EventRecord[]) {
	return records.reduce(
		(state, record) => reduceRateLimits(state, record.event),
		[] as RateLimitWindow[]
	);
}
/** A known deadline expires locally; unknown windows remain blocked until a structured update. */
export function blockedRateLimit(
	windows: readonly RateLimitWindow[],
	now = Date.now()
): { resetsAt: number | null } | null {
	const active = windows.filter((item) => item.resetsAt === null || item.resetsAt * 1000 > now);
	return active.length
		? {
				resetsAt: active.some((item) => item.resetsAt === null)
					? null
					: Math.max(...active.map((item) => item.resetsAt!)),
			}
		: null;
}
/** spec/agents-and-providers#limit-resume: a reset older than this (seconds) continues nothing by itself — the app was away too long. */
export const limitResumeWindow = 24 * 3600;
/** spec/agents-and-providers#limit-resume: the host's prompt to the agent after the reset. */
export const limitResumePrompt =
	'The subscription limit that interrupted your previous turn has reset. Continue the work from where it stopped. Check the current state of the files first: some of your last changes may be incomplete.';
/**
 * spec/pull-requests-and-ci#github-limit: a `gh` call stopped at GitHub's limit throws this text; the renderer reads the reset back from it
 * (an IPC error carries only its message). `resetsAt` is in unix seconds.
 */
export function githubLimitMessage(resetsAt: number) {
	return `GitHub API limit reached; resets at ${new Date(resetsAt * 1000).toISOString()}.`;
}
/** The reset of a GitHub limit error (unix seconds), or null for any other error. */
export function githubLimitReset(message: string): number | null {
	const match = /GitHub API limit reached; resets at (\d{4}-\d\d-\d\dT[\d:.]+Z)\./.exec(message);
	const at = match ? Date.parse(match[1]!) : NaN;
	return Number.isFinite(at) ? Math.round(at / 1000) : null;
}
