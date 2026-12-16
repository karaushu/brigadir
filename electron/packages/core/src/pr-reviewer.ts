import type { Bot } from './bots';
import type { PullRequestSummary as PR } from './pull-requests';
import { prPasses } from './pr-board';
import { githubMatches } from './trigger-sources';
import { isRecord } from './workspace';
import type { TaskKey } from './session';

// spec/bots#pr-reviewer-settings
export const reviewerDefaults = {
	waiting: true,
	fromTasks: true,
	other: false,
	authorMode: 'everyone',
	authors: '',
	includeBots: false,
	where: 'quick',
	crew: '',
	watch: true,
	direct: false,
	hand: true,
	request: 'ask',
	authorDM: false,
	verified: '',
	requireChecks: true,
	allowNone: false,
	concurrent: 2,
	rounds: 3,
	budget: 500000,
	days: 7,
	needs: true,
	dm: false,
	stopped: true,
};
export type ReviewerSettings = typeof reviewerDefaults;
export function isReviewerSettings(v: unknown): v is ReviewerSettings {
	return (
		isRecord(v) &&
		Object.keys(v).length === Object.keys(reviewerDefaults).length &&
		Object.entries(reviewerDefaults).every(([key, d]) => {
			const x = v[key];
			return (
				typeof x === typeof d &&
				(typeof x !== 'string' || x.length <= 2000) &&
				(typeof x !== 'number' ||
					(Number.isSafeInteger(x) &&
						x >= (key === 'budget' ? 1000 : 1) &&
						x <= (key === 'budget' ? 1000000000 : 365)))
			);
		}) &&
		['only', 'except', 'everyone'].includes(String(v.authorMode)) &&
		['never', 'ask', 'auto'].includes(String(v.request)) &&
		['quick', 'worktree'].includes(String(v.where))
	);
}
export function reviewerSettings(bot: Pick<Bot, 'settings'>): ReviewerSettings {
	return isReviewerSettings(bot.settings) ? bot.settings : reviewerDefaults;
}
export function takesPR(s: ReviewerSettings, pr: PR, fromTask: boolean) {
	return (
		pr.state === 'OPEN' &&
		!!pr.headSha &&
		(s.includeBots || !(pr.botAuthor || /\[bot\]$/i.test(pr.author))) &&
		((s.waiting && prPasses(pr, 'waiting')) ||
			(s.fromTasks && fromTask) ||
			(s.other &&
				githubMatches(
					{ authorMode: s.authorMode, authors: s.authors },
					'',
					pr,
					fromTask,
					s.includeBots
				)))
	);
}
export function feedbackRoute(s: ReviewerSettings, mine: boolean, live: boolean) {
	return live ? (s.hand ? 'task' : 'draft') : mine ? 'person' : 'github';
}
export function directComments(bot: Bot, project: string, global: string, route: string) {
	return (
		global === 'agent' &&
		route === 'github' &&
		bot.template === 'prReviewer' &&
		!bot.paused &&
		bot.permissions !== 'read' &&
		bot.projects.includes(project) &&
		reviewerSettings(bot).direct
	);
}
export function requestChanges(s: ReviewerSettings, allowed: boolean, verifiedBlocking: boolean) {
	return !verifiedBlocking || s.request === 'never'
		? 'never'
		: s.request === 'auto' && allowed && s.direct
			? 'auto'
			: 'ask';
}
export type ReadyFacts = {
	reviewed: string | null;
	blocking: number;
	decision: boolean;
	drafts: number;
	reviewing: boolean;
	handoff: boolean;
	queued: boolean;
};
export function readyForReview(pr: PR, s: ReviewerSettings, f: ReadyFacts) {
	return (
		pr.state === 'OPEN' &&
		!!pr.headSha &&
		pr.headSha === f.reviewed &&
		!f.blocking &&
		!f.decision &&
		!f.drafts &&
		!f.reviewing &&
		!f.handoff &&
		!f.queued &&
		(pr.checks === 'pass' ||
			(pr.checks === 'none' ? s.allowNone : !s.requireChecks && pr.checks !== 'fail')) &&
		!!pr.merge &&
		pr.merge !== 'conflict' &&
		pr.merge !== 'unknown' &&
		!pr.otherChanges &&
		(pr.reviewDecision !== 'CHANGES_REQUESTED' || !!pr.ownChanges)
	);
}
export const reviewGroups = {
	ready: 'needs',
	waiting: 'needs',
	drafts: 'needs',
	call: 'needs',
	budget: 'needs',
	failed: 'needs',
	timeout: 'needs',
	offer: 'needs',
	request: 'needs',
	queued: 'progress',
	reviewing: 'progress',
	checking: 'progress',
	fixing: 'waiting',
	author: 'waiting',
	ci: 'waiting',
	checks: 'waiting',
	conflict: 'waiting',
	draft: 'waiting',
	paused: 'waiting',
	covered: 'waiting',
	merged: 'done',
	closed: 'done',
	reviewed: 'done',
	stopped: 'done',
} as const;
export type ReviewState = keyof typeof reviewGroups;
export function reviewEnded(state: ReviewState) {
	return state === 'closed' || state === 'merged' || state === 'stopped';
}
export function supervisesReview(state: ReviewState) {
	return !reviewEnded(state) && state !== 'covered' && state !== 'offer';
}
export type ReviewerRow = {
	bot: string;
	name: string;
	repo: string;
	scopeId: string;
	projectId: string;
	pr: PR;
	task: TaskKey | null;
	state: ReviewState;
	at: string;
	rounds: number;
	limit: number;
	days: number;
	reviewed: string | null;
	open: number;
	fixed: number;
	comments: number;
	drafts: number;
	watcher?: string;
};
export const reviewActions = [
	'pause',
	'resume',
	'stop',
	'again',
	'keep',
	'claim',
	'follow',
] as const;
export type SupervisionAction = {
	kind: 'review';
	id: string;
	repo: string;
	number: number;
	head: string;
	op: (typeof reviewActions)[number];
};
