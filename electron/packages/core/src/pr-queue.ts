import { isOpenPR, putOff, recentlyClosed, type PullRequestSummary } from './pull-requests';
import { liveReviewTask, prTask, type PRLocalReview } from './pr-board';
import { prStage, stagePR, type TaskPR } from './pr-stage';
import { reviewEnded, reviewGroups, type ReviewerRow } from './pr-reviewer';
import type { AgentTask } from './workspace';

/** spec/pull-requests-and-ci#pr-queue: whose turn a pull request is. */
export type PRQueueGroup = 'needs' | 'progress' | 'waiting' | 'later' | 'drafts' | 'done';
export const prQueueOrder: readonly PRQueueGroup[] = [
	'needs',
	'progress',
	'waiting',
	'later',
	'drafts',
	'done',
];
/** spec/pull-requests-and-ci#pr-queue «Why»: what put the PR in its group. */
export type PRQueueReason =
	| { kind: 'bot'; row: ReviewerRow }
	/** The agent of the PR (spec/pull-requests-and-ci#pr-agent) or of its task waits for an answer, or works. */
	| { kind: 'question'; task: AgentTask }
	| { kind: 'agent'; task: AgentTask }
	/** A review started here and not sent. */
	| { kind: 'drafts'; count: number }
	| { kind: 'review' }
	| { kind: 'stage'; pr: TaskPR }
	| { kind: 'closed' };
export type PRQueueItem = {
	projectId: string;
	scopeId: string;
	pr: PullRequestSummary;
	local?: PRLocalReview | null;
};
export type PRQueueEntry<T extends PRQueueItem = PRQueueItem> = {
	item: T;
	group: PRQueueGroup;
	reason: PRQueueReason;
	/** The bot that follows this PR, also while something else gives the reason. */
	row: ReviewerRow | null;
};
export type PRQueueFacts = { tasks: readonly AgentTask[]; reviews: readonly ReviewerRow[] };

const working: readonly string[] = ['queued', 'preparing', 'working'];
const botRank = { needs: 0, progress: 1, waiting: 2, done: 3 } as const;
/** States of a bot that say nothing about whose turn it is. */
const silent: readonly string[] = ['paused', 'covered', 'draft', 'reviewed', 'stopped'];

/** The row that speaks for a PR several bots know: the one that needs the person first, a silent one last. */
export function queueReview(
	reviews: readonly ReviewerRow[],
	pr: Pick<PullRequestSummary, 'url'>
): ReviewerRow | null {
	const rank = (row: ReviewerRow) =>
		silent.includes(row.state) ? 9 : botRank[reviewGroups[row.state]];
	return (
		reviews
			.filter((row) => row.pr.url === pr.url && !reviewEnded(row.state))
			.sort((a, b) => rank(a) - rank(b))[0] ?? null
	);
}

/** spec/pull-requests-and-ci#pr-queue: the group and its reason, the first match; `null` — closed over 7 days ago. */
export function prQueueEntry<T extends PRQueueItem>(
	item: T,
	facts: PRQueueFacts,
	now = Date.now()
): PRQueueEntry<T> | null {
	const { pr, local } = item;
	const row = queueReview(facts.reviews, pr);
	const entry = (group: PRQueueGroup, reason: PRQueueReason): PRQueueEntry<T> => ({
		item,
		// spec/pull-requests-and-ci#pr-later: an agent's question is never put off with its PR.
		group: group === 'needs' && reason.kind !== 'question' && putOff(pr, now) ? 'later' : group,
		reason,
		row,
	});
	const stage = prStage(pr);
	if (!isOpenPR(pr)) {
		if (!recentlyClosed(pr, now)) return null;
		return entry('done', stage ? { kind: 'stage', pr: stagePR(pr, stage) } : { kind: 'closed' });
	}
	const task = prTask(facts.tasks, item.projectId, {
		scopeId: item.scopeId,
		number: pr.number,
		url: pr.url,
	});
	if (task?.status === 'needs-you') return entry('needs', { kind: 'question', task });
	if (task && working.includes(task.status)) return entry('progress', { kind: 'agent', task });
	const bot: PRQueueReason | null =
			row && !silent.includes(row.state) ? { kind: 'bot', row } : null,
		// What the bot says of its own review is more than «the agent works».
		agent = bot
			? null
			: liveReviewTask(facts.tasks, {
					projectId: item.projectId,
					scopeId: item.scopeId,
					number: pr.number,
				});
	if (agent?.status === 'needs-you') return entry('needs', { kind: 'question', task: agent });
	if (agent && working.includes(agent.status))
		return entry('progress', { kind: 'agent', task: agent });
	const byStage: PRQueueReason = { kind: 'stage', pr: stagePR(pr, stage!) };
	if (pr.state === 'DRAFT') return entry('drafts', byStage);
	if (bot && row) {
		const group = reviewGroups[row.state];
		if (group === 'needs') return entry('needs', bot);
		if (group === 'progress' || row.state === 'fixing') return entry('progress', bot);
	}
	if (local && (local.drafts > 0 || local.note))
		return entry('needs', { kind: 'drafts', count: local.drafts });
	if (pr.mine) {
		const yours =
			stage === 'conflict' ||
			stage === 'failed' ||
			stage === 'changes' ||
			stage === 'ready' ||
			(stage === 'blocked' && pr.merge === 'behind');
		return entry(yours ? 'needs' : 'waiting', byStage);
	}
	// The bot already asked the author, or waits for CI: its line says more than the stage.
	if (bot) return entry('waiting', bot);
	if (stage === 'conflict' || stage === 'failed') return entry('waiting', byStage);
	if (pr.waiting) return entry('needs', { kind: 'review' });
	return entry('waiting', byStage);
}

const time = (iso: string | null | undefined) => Date.parse(iso ?? '') || 0;
/** The queue in its groups' order, the freshest first in each; `done` by the time it closed. Empty groups stay out. */
export function prQueue<T extends PRQueueItem>(
	items: readonly T[],
	facts: PRQueueFacts,
	now = Date.now()
): { group: PRQueueGroup; entries: PRQueueEntry<T>[] }[] {
	const all = items.flatMap((item) => prQueueEntry(item, facts, now) ?? []);
	const at = ({ item: { pr }, group }: PRQueueEntry<T>) =>
		group === 'done' ? time(pr.closedAt) : time(pr.updatedAt);
	return prQueueOrder.flatMap((group) => {
		const entries = all.filter((entry) => entry.group === group).sort((a, b) => at(b) - at(a));
		return entries.length ? [{ group, entries }] : [];
	});
}
/** spec/pull-requests-and-ci#pr-later: what the row's menu offers. */
export const laterChoice = ({ group, reason }: Pick<PRQueueEntry, 'group' | 'reason'>) =>
	group === 'later' ? 'on' : group === 'needs' && reason.kind !== 'question' ? 'offer' : undefined;
/** spec/sidebar#rail-sections: the rail counts only what needs the person. */
export const queueNeeds = (
	groups: readonly { group: PRQueueGroup; entries: readonly unknown[] }[]
) => groups.find(({ group }) => group === 'needs')?.entries.length ?? 0;

/** spec/pull-requests-and-ci#pr-queue-idle: waits for others and did not move for a day. */
export const stuckAfterMs = 24 * 60 * 60 * 1000;
export function stuckEntries<T extends PRQueueItem>(
	entries: readonly PRQueueEntry<T>[],
	now = Date.now()
): PRQueueEntry<T>[] {
	return entries
		.filter(
			({ group, item: { pr } }) =>
				group === 'waiting' && time(pr.updatedAt) > 0 && now - time(pr.updatedAt) >= stuckAfterMs
		)
		.sort((a, b) => time(a.item.pr.updatedAt) - time(b.item.pr.updatedAt));
}
/** Closed on the local day of `now`. */
export function closedToday(pr: Pick<PullRequestSummary, 'closedAt'>, now = Date.now()) {
	return !!pr.closedAt && new Date(pr.closedAt).toDateString() === new Date(now).toDateString();
}
