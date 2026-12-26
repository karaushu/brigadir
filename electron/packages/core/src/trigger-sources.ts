import { isOpenPR, type PullRequestSummary as PR } from './pull-requests';
import type { TriggerFilters } from './bot-triggers';
import { isRecord } from './workspace';

export const notionEvents = [
	'New page',
	'Status changed to',
	'Assigned to me',
	'Assigned to {bot}',
	'Property changed',
] as const;
export type NotionEvent = (typeof notionEvents)[number];
export const isNotionId = (v: unknown): v is string =>
	typeof v === 'string' &&
	/^[a-f0-9]{8}-?[a-f0-9]{4}-?[a-f0-9]{4}-?[a-f0-9]{4}-?[a-f0-9]{12}$/i.test(v);
export type NotionDatabase = {
	id: string;
	name: string;
	properties: string[];
	statuses: { property: string; values: string[] }[];
};
export type NotionBaseline = {
	cursor: string;
	pages: Record<string, string>;
	/** Transitions per page at the inclusive cursor time. */
	revisions?: Record<string, number>;
};
/** spec/bots#issue-events */
export const issueEvents = ['Issue opened', 'Issue labeled'] as const;
export const isIssueEvent = (event: string) => issueEvents.some((x) => x === event);
export const githubEvents = [
	'PR opened',
	'Ready for review',
	'Review requested from you',
	'New commits',
	'PR merged',
	'PR closed',
	'CI failed',
	'CI passed',
	'CI failed twice in a row',
	'Changes requested',
	'New PR comment',
	'Merge conflict',
	...issueEvents,
] as const;
export type GithubEvent = (typeof githubEvents)[number];
export const slackTriggerEvents = [
	'Bot mentioned',
	'Direct message',
	'Message contains',
	'Reaction added',
] as const;
export type SlackTriggerEvent = (typeof slackTriggerEvents)[number];
export type SlackSignal = {
	key: string;
	channel: string;
	user: string;
	thread: string;
	mention: boolean;
	dm: boolean;
	text: string;
	emoji: string;
};
export type EventData = {
	notion?: { page: string; text: string };
	sourceProject?: string;
	slack?: SlackSignal;
	github?: {
		repo: string;
		number: number;
		url: string;
		author: string;
		title: string;
		/** A PR's. */ head?: string;
		checks?: string;
		/** An issue's: its text, cut, its labels and the one just added. */ text?: string;
		labels?: string[];
		label?: string;
	};
};
export type PRPoint = Pick<
	PR,
	'state' | 'headSha' | 'waiting' | 'checks' | 'reviewDecision' | 'comments' | 'merge'
> & { failed: boolean; run: number; closedAt?: string; commentAt?: string };
export type RepoBaseline = {
	repo: string;
	points: Record<string, PRPoint>;
	partial: boolean;
	offer: { number: number; url: string }[];
	since: string;
};
const items = (s?: string) =>
	s
		?.split(',')
		.map((x) => x.trim())
		.filter(Boolean) ?? [];
// * spans slashes too. Keep glob matching bounded even for many adjacent wildcards.
function branchMatches(pattern: string, branch: string) {
	let i = 0,
		j = 0,
		star = -1,
		start = 0;
	while (j < branch.length) {
		if (pattern[i] === '*') {
			star = i++;
			start = j;
		} else if (pattern[i] === '?' || pattern[i] === branch[j]) {
			i++;
			j++;
		} else if (star >= 0) {
			i = star + 1;
			j = ++start;
		} else return false;
	}
	return /^\**$/.test(pattern.slice(i));
}
export function matchesRepo(f: TriggerFilters, repo: string) {
	return (
		!f.repo || items(f.repo).some((x) => [repo, repo.split('/').at(-1)].includes(x.toLowerCase()))
	);
}
/** spec/bots#passed-over: the filter that turned an event away. */
export const triggerMisses = [
	'repo',
	'bot',
	'fromTasks',
	'branch',
	'author',
	'project',
	'startedBy',
	'list',
	'tag',
	'label',
] as const;
export type TriggerMiss = (typeof triggerMisses)[number];
/** The first filter this PR fails; null — it fits. */
export function githubMiss(
	f: TriggerFilters,
	repo: string,
	p: Pick<PR, 'author' | 'head' | 'botAuthor'>,
	fromTask: boolean,
	includeBots = false
): TriggerMiss | null {
	if (!matchesRepo(f, repo)) return 'repo';
	if (!includeBots && (p.botAuthor || /\[bot\]$/i.test(p.author))) return 'bot';
	if (f.fromTasks && !fromTask) return 'fromTasks';
	if (f.branch && !items(f.branch).some((x) => branchMatches(x, p.head))) return 'branch';
	return authorFits(f, p.author) ? null : 'author';
}
const listsAuthor = (f: TriggerFilters, author: string) =>
	items(f.authors).some((x) => x.replace(/^@/, '').toLowerCase() === author.toLowerCase());
const authorFits = (f: TriggerFilters, author: string) =>
	!f.authorMode || listsAuthor(f, author) === (f.authorMode === 'only');
/** An open issue as the trigger's minute read sees it; `labeled` — the labels it still has, each with the time it was added. */
export type IssueSummary = {
	number: number;
	title: string;
	url: string;
	author: string;
	botAuthor?: boolean;
	createdAt: string;
	text: string;
	labels: string[];
	labeled: { name: string; at: string }[];
};
/** spec/bots#issue-events: how far the repo's issues were read — the newest event's time and the events of that same second. */
export type IssueBaseline = { repo: string; cursor: string; at: string[] };
export type IssueChange = {
	issue: IssueSummary;
	event: (typeof issueEvents)[number];
	at: string;
	/** Stable across reads: the same event never fires twice. */ key: string;
	label?: string;
};
/** The first filter this event of an issue fails; null — it fits. A bot's issue passes only when the person listed that bot. */
export function issueMiss(
	f: TriggerFilters,
	repo: string,
	issue: Pick<IssueSummary, 'author' | 'botAuthor'>,
	labels: readonly string[]
): TriggerMiss | null {
	if (!matchesRepo(f, repo)) return 'repo';
	if (issue.botAuthor && !(f.authorMode === 'only' && listsAuthor(f, issue.author))) return 'bot';
	if (
		f.label &&
		!items(f.label).some((x) => labels.some((label) => label.toLowerCase() === x.toLowerCase()))
	)
		return 'label';
	return authorFits(f, issue.author) ? null : 'author';
}
/**
 * What happened to a repo's issues since `old`, the oldest first, by GitHub's own times. Without `old` nothing happened yet: the read
 * only sets where the next one starts.
 */
export function issueChanges(
	repo: string,
	old: IssueBaseline | undefined,
	issues: readonly IssueSummary[]
): { changes: IssueChange[]; baseline: IssueBaseline } {
	const all = issues
		.flatMap((issue): IssueChange[] => [
			{ issue, event: 'Issue opened', at: issue.createdAt, key: '' },
			...issue.labeled.map(({ name, at }) => ({
				issue,
				event: 'Issue labeled' as const,
				at,
				key: '',
				label: name,
			})),
		])
		.map((change) => ({
			...change,
			key: [
				'github',
				repo,
				change.issue.number,
				change.event,
				[change.label, change.at].filter(Boolean).join('-'),
			].join('/'),
		}))
		.sort((a, b) => a.at.localeCompare(b.at));
	const last = all.at(-1)?.at ?? '',
		cursor = old && old.cursor > last ? old.cursor : last;
	const at = all.filter((change) => change.at === cursor).map((change) => change.key);
	return {
		changes: old
			? all.filter(
					(change) =>
						change.at > old.cursor || (change.at === old.cursor && !old.at.includes(change.key))
				)
			: [],
		baseline: {
			repo,
			cursor,
			at: old?.cursor === cursor ? [...new Set([...old.at, ...at])] : at,
		},
	};
}
export const githubMatches = (...args: Parameters<typeof githubMiss>) =>
	githubMiss(...args) === null;
export function existingMatch(event: string, p: PR) {
	if (!isOpenPR(p)) return false;
	switch (event) {
		case 'PR opened':
			return true;
		case 'Ready for review':
			return p.state === 'OPEN';
		case 'Review requested from you':
			return p.waiting;
		case 'CI failed':
			return p.checks === 'fail';
		case 'CI passed':
			return p.checks === 'pass';
		case 'Changes requested':
			return p.reviewDecision === 'CHANGES_REQUESTED';
		case 'Merge conflict':
			return p.merge === 'conflict';
		case 'New PR comment':
			return p.recentComments?.some((x) => !x.bot && !x.fromTask) ?? false;
		default:
			return false;
	}
}
// spec/bots#trigger-sources. Pending checks carry the last terminal result through to the next attempt.
export function githubChanges(old: PRPoint | undefined, p: PR) {
	const { state, headSha, waiting, checks, reviewDecision, comments, merge } = p;
	const events: GithubEvent[] = [];
	const headChanged = !!(old?.headSha && headSha && headSha !== old.headSha);
	const terminal = checks === 'pass' || checks === 'fail';
	const changed = terminal && (checks !== old?.checks || headChanged);
	const run = (old?.run ?? 0) + Number(changed);
	const commentAt = p.recentComments?.at(-1)?.at ?? old?.commentAt;
	const comment = p.recentComments
		?.filter((x) => !x.bot && !x.fromTask && (!old?.commentAt || x.at > old.commentAt))
		.at(-1);
	const point: PRPoint = {
		state,
		waiting,
		checks,
		reviewDecision,
		comments,
		failed: terminal ? checks === 'fail' : !!old?.failed,
		...(merge ? { merge } : {}),
		...(headSha ? { headSha } : {}),
		run,
		...(p.closedAt ? { closedAt: p.closedAt } : {}),
		...(commentAt ? { commentAt } : {}),
	};
	if (isOpenPR(p)) {
		if (!old || old.state === 'CLOSED') events.push('PR opened');
		if (old?.state === 'DRAFT' && state === 'OPEN') events.push('Ready for review');
		if (waiting && !old?.waiting) events.push('Review requested from you');
		if (headChanged) events.push('New commits');
		if (reviewDecision === 'CHANGES_REQUESTED' && old?.reviewDecision !== reviewDecision)
			events.push('Changes requested');
		if (merge === 'conflict' && old?.merge !== 'conflict') events.push('Merge conflict');
	}
	if (old && state !== old.state) {
		if (state === 'MERGED') events.push('PR merged');
		if (state === 'CLOSED') events.push('PR closed');
	}
	if (old && comments > old.comments && comment) events.push('New PR comment');
	if (changed && (old || isOpenPR(p))) {
		events.push(checks === 'fail' ? 'CI failed' : 'CI passed');
		if (checks === 'fail' && old?.failed) events.push('CI failed twice in a row');
	}
	return { point, events, comment: comment?.id };
}
export function slackSignal(
	payload: Record<string, unknown>,
	botUser: string | null
): SlackSignal | null {
	const e = payload.event;
	if (
		!isRecord(e) ||
		e.bot_id ||
		e.subtype ||
		typeof e.user !== 'string' ||
		!e.user ||
		e.user === botUser
	)
		return null;
	const reaction = e.type === 'reaction_added';
	if (!reaction && e.type !== 'app_mention' && e.type !== 'message') return null;
	const item = reaction ? e.item : e;
	if (
		!isRecord(item) ||
		(reaction && item.type !== 'message') ||
		typeof item.channel !== 'string' ||
		typeof item.ts !== 'string'
	)
		return null;
	const text = typeof e.text === 'string' ? e.text : '';
	const emoji = reaction && typeof e.reaction === 'string' ? e.reaction : '';
	if (reaction && !emoji) return null;
	// Slack delivers the same mention under two event IDs.
	const id = reaction ? (payload.event_id ?? e.event_ts) : item.ts;
	if (typeof id !== 'string') return null;
	return {
		key: ['slack', payload.team_id ?? '', item.channel, id].join('/'),
		channel: item.channel,
		user: e.user,
		thread: typeof item.thread_ts === 'string' ? item.thread_ts : item.ts,
		mention: e.type === 'app_mention' || !!(botUser && text.includes('<@' + botUser + '>')),
		dm: e.channel_type === 'im',
		text,
		emoji,
	};
}
export function slackMatches(event: string, f: TriggerFilters, s: SlackSignal) {
	if ((f.channel && f.channel !== s.channel) || (f.people && !items(f.people).includes(s.user)))
		return false;
	if (s.emoji)
		return event === 'Reaction added' && (!f.emoji || f.emoji.replace(/^:|:$/g, '') === s.emoji);
	return event === 'Bot mentioned'
		? s.mention
		: event === 'Direct message'
			? s.dm
			: event === 'Message contains' &&
				!!f.phrase &&
				s.text.toLowerCase().includes(f.phrase.toLowerCase());
}
