import type { AgentProvider } from './agent';
import type { AgentProviderId } from './settings';
import { isRecord } from './workspace';
/**
 * spec/autonomy#arbiter: a fresh agent session that settles one thing — whether an open finding of a review must be fixed, or what the
 * answer to a worker's question is. Pure types, validators and rules; the host runs the session.
 */

/** spec/autonomy#arbiter-who: why this arbiter — the setting, a provider other than both sides, other than the author's, or the reviewer's own. */
export type ArbiterSource = 'setting' | 'other' | 'author-other' | 'reviewer';
export type ArbiterChoice = {
	provider: AgentProviderId;
	model: string | null;
	effort: string | null;
	source: ArbiterSource;
};
export const noArbiterPrefix = 'No arbiter is available:';
/**
 * spec/autonomy#arbiter-who: the rules of spec/reviews#who with one more condition — the setting (`arbiter`), else a provider other than the
 * author's and the reviewer's, else one other than the author's, else a fresh session on the reviewer's provider, else nobody. A provider
 * that cannot read now (`skip`) is passed over. Reads only settings, sign-in state and catalogs (rule 7).
 */
export function resolveArbiter(input: {
	/** The app's providers in its own order. */
	providers: readonly AgentProviderId[];
	author: AgentProviderId;
	/** The reviewer's provider; null for a worker's question that no reviewer asked. */
	reviewer: AgentProviderId | null;
	enabled: Record<AgentProviderId, boolean>;
	/** Installed and signed in; absent — not known. */
	ready: Partial<Record<AgentProviderId, boolean>>;
	override: { provider: AgentProviderId; model: string; effort: string | null } | null;
	defaults?: Partial<Record<AgentProviderId, { model: string | null; effort: string | null }>>;
	skip?: readonly AgentProviderId[];
}): ArbiterChoice | { failure: string } {
	const skip = new Set(input.skip ?? []);
	const own = (provider: AgentProviderId, source: ArbiterSource): ArbiterChoice => ({
		provider,
		model: input.defaults?.[provider]?.model ?? null,
		effort: input.defaults?.[provider]?.effort ?? null,
		source,
	});
	if (
		input.override &&
		input.enabled[input.override.provider] &&
		!skip.has(input.override.provider)
	)
		return { ...input.override, source: 'setting' };
	const signedIn = (provider: AgentProviderId) =>
		input.enabled[provider] && input.ready[provider] === true && !skip.has(provider);
	const both = input.providers.find(
		(provider) => provider !== input.author && provider !== input.reviewer && signedIn(provider)
	);
	if (both) return own(both, 'other');
	const other = input.providers.find((provider) => provider !== input.author && signedIn(provider));
	if (other) return own(other, 'author-other');
	const reviewer = input.reviewer;
	if (reviewer && input.ready[reviewer] !== false && !skip.has(reviewer))
		return own(reviewer, 'reviewer');
	return {
		failure:
			reviewer && skip.has(reviewer)
				? `${noArbiterPrefix} every agent is out of usage or failed to start.`
				: `${noArbiterPrefix} no agent is signed in.`,
	};
}
/** spec/autonomy#arbiter-who: the arbiter is named `Arbiter · <provider>`. */
export const arbiterName = (provider: AgentProvider) =>
	`Arbiter · ${provider === 'claude' ? 'Claude' : 'Codex'}`;
/** spec/autonomy#arbiter-session: the arbiter's crew node; its id marks it apart from the reviewers (`review-…`) of the same crew. */
export const arbiterNodePrefix = 'arbiter-';
export const isArbiterNodeId = (id: string) => id.startsWith(arbiterNodePrefix);
/** spec/autonomy#arbiter-session: the arbiter's worktree hangs off the task's branch as `<task branch>-arbiter`. */
export const arbiterBranchSlug = 'arbiter';
/** spec/autonomy#arbiter-session: its task's title. */
export const arbiterTaskTitle = 'settles a dispute';

// ── the ruling (spec/autonomy#arbiter-ruling) ─────────────────────────────────

export type ArbiterVerdict = 'fix' | 'accept';
/** `title` — the finding's text on one line, kept in the journal (spec/autonomy#data) so the row names it after its review is gone. */
export type ArbiterRuling = {
	findingId: string;
	ruling: ArbiterVerdict;
	reason: string;
	title?: string;
};
export const arbiterReasonLimit = 1000;
export const arbiterTitleLimit = 200;
export function isArbiterRuling(value: unknown): value is ArbiterRuling {
	return (
		isRecord(value) &&
		typeof value.findingId === 'string' &&
		value.findingId.length > 0 &&
		value.findingId.length <= 200 &&
		(value.ruling === 'fix' || value.ruling === 'accept') &&
		typeof value.reason === 'string' &&
		value.reason.trim().length > 0 &&
		value.reason.length <= arbiterReasonLimit &&
		(value.title === undefined ||
			(typeof value.title === 'string' &&
				value.title.trim().length > 0 &&
				value.title.length <= arbiterTitleLimit &&
				!/[\r\n]/.test(value.title)))
	);
}
/** A finding's text as a ruling's `title`: one line of at most 200 characters; none for an empty text. */
export function rulingTitle(text: string | null | undefined): string | undefined {
	const line = (text ?? '').replace(/\s+/g, ' ').trim();
	if (!line) return undefined;
	return line.length <= arbiterTitleLimit
		? line
		: `${line.slice(0, arbiterTitleLimit - 1).trimEnd()}…`;
}
/**
 * spec/autonomy#arbiter-ruling: `rule`'s `rulings`, checked against the review's open findings — one ruling per open finding, nothing else.
 * Throws the host's refusal (English, rule 12).
 */
export function parseRulings(value: unknown, open: readonly string[]): ArbiterRuling[] {
	if (!Array.isArray(value) || !value.length)
		throw new Error(`Rule on every open finding: ${open.join(', ')}.`);
	const rulings: ArbiterRuling[] = [];
	for (const item of value) {
		const id = isRecord(item) && typeof item.findingId === 'string' ? item.findingId : '';
		if (!open.includes(id))
			throw new Error(`${id || '(no findingId)'} is not an open finding of this review.`);
		if (rulings.some((ruling) => ruling.findingId === id))
			throw new Error(`Rule once on each finding: ${id} has two rulings.`);
		const ruling = isRecord(item) ? item.ruling : undefined,
			reason = isRecord(item) && typeof item.reason === 'string' ? item.reason.trim() : '';
		if (ruling !== 'fix' && ruling !== 'accept')
			throw new Error(`The ruling on ${id} is fix or accept.`);
		if (!reason || reason.length > arbiterReasonLimit)
			throw new Error(`The ruling on ${id} needs a reason of 1–${arbiterReasonLimit} characters.`);
		rulings.push({ findingId: id, ruling, reason });
	}
	const missing = open.filter((id) => !rulings.some((ruling) => ruling.findingId === id));
	if (missing.length) throw new Error(`Rule on every open finding: ${missing.join(', ')}.`);
	return rulings;
}
export function rulingCounts(rulings: readonly Pick<ArbiterRuling, 'ruling'>[]) {
	return {
		fix: rulings.filter((item) => item.ruling === 'fix').length,
		accept: rulings.filter((item) => item.ruling === 'accept').length,
	};
}
/** spec/autonomy#decisions: the summary line of an arbiter's ruling (English, made by the host). */
export function rulingSummary(arbiter: string, rulings: readonly Pick<ArbiterRuling, 'ruling'>[]) {
	const { fix, accept } = rulingCounts(rulings);
	return [arbiter.toLowerCase(), fix ? `fix ${fix}` : '', accept ? `accept ${accept}` : '']
		.filter(Boolean)
		.join(' · ');
}

// ── the dispute on the review (spec/reviews#data) ─────────────────────────────

/**
 * spec/autonomy#disputes: the arbiter's round of the review that is in dispute — `reading` while it reads, `ruled` when its ruling is in,
 * `failed` (no arbiter, or it failed: the dispute is the person's, `failure` says why), `cancelled` when the person answered first.
 */
export type TaskReviewArbiter = {
	/** The review round whose closure check left the findings open. */
	round: number;
	state: 'reading' | 'ruled' | 'failed' | 'cancelled';
	name?: string;
	provider?: AgentProvider;
	failure?: string;
	/** The ruling, kept before its effects so a restart applies them (spec/autonomy#arbiter-ruling). */
	rulings?: ArbiterRuling[];
	/** spec/autonomy#change: the round started because the level rose while the findings waited for the person. */
	handover?: true;
	at: string;
};
export function isTaskReviewArbiter(value: unknown): value is TaskReviewArbiter {
	return (
		isRecord(value) &&
		Number.isSafeInteger(value.round) &&
		Number(value.round) >= 0 &&
		['reading', 'ruled', 'failed', 'cancelled'].includes(String(value.state)) &&
		(value.name === undefined || (typeof value.name === 'string' && value.name.length <= 200)) &&
		(value.provider === undefined || value.provider === 'claude' || value.provider === 'codex') &&
		(value.failure === undefined ||
			(typeof value.failure === 'string' && value.failure.length <= 2000)) &&
		(value.rulings === undefined ||
			(Array.isArray(value.rulings) &&
				value.rulings.length <= 200 &&
				value.rulings.every(isArbiterRuling))) &&
		(value.handover === undefined || value.handover === true) &&
		typeof value.at === 'string' &&
		value.at.length <= 64
	);
}
/** The arbiter reads now: the strip shows it, and the person's `Fix {n}` / `Accept` cancel its round. */
export const arbiterReading = (review: { state: string; arbiter?: TaskReviewArbiter } | null) =>
	!!review && review.state === 'yours' && review.arbiter?.state === 'reading';
