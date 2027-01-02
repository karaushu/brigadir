import { app } from 'electron';
import { SessionStore } from '@brigadir/persistence';
import {
	isOpenPR,
	prMenuIcons,
	selectLocale,
	t,
	type AgentTask,
	type Bot,
	type Locale,
	type MessageKey,
	type NativeMenuItem,
	type PRMenuAction,
	type PRMenuRow,
	type PRRefKey,
	type PRReviewDraft,
	type PullRequestDetail,
	type TaskKey,
} from '@brigadir/core';
import { askBotItems } from './ask-bot-menu';
import type { ClientUi } from './client-ui';
import type { Client } from './clients';

export type PRMenuState = {
	watch?: 'active' | 'paused' | undefined;
	/** What the row shows: the PR's state, its head branch and its page. */
	pr: PRMenuRow;
	/** Drafts of this PR's review on disk (spec/pull-requests-and-ci#review-drafts): «Continue review» instead of «Start review». */
	drafts: number;
	/** GitHub says the PR conflicts with its base and the PR branch takes a push (the «Merging» card's split, spec/pull-requests-and-ci#resolve-conflicts). */
	conflicts: boolean;
	/** This task reviews this PR (spec/pull-requests-and-ci#review-with-agent): no agent review, as with the button. */
	reviewsThis: boolean;
	/** spec/bots#ask-bot: the bots of the PR's project. */ bots?: NativeMenuItem[];
	/** The PR has an agent (spec/pull-requests-and-ci#pr-agent): its chat instead of a first review. */
	liveReview: boolean;
};

/**
 * spec/appearance#evolution-redesign: the right-click menu of a PR list row. An open PR: review, the agent's review in a submenu, the
 * conflict when there is one, a bot to ask; then GitHub and the two copies. A merged or closed PR: a bot, GitHub and the copies only.
 * The copies finish where the menu shows (spec/remote-access-and-mobile#client-ui-seam), like every other copy item of a menu.
 */
export function prMenuTemplate(locale: Locale, state: PRMenuState): NativeMenuItem[] {
	const item = (id: keyof typeof prMenuIcons, label: MessageKey, extra = {}) => ({
		id,
		label: t(locale, label),
		icon: prMenuIcons[id],
		...extra,
	});
	const page: NativeMenuItem[] = [
		item('github', 'Open on GitHub'),
		item('copy-link', 'Copy link', { copy: state.pr.url }),
		item('copy-branch', 'Copy branch name', { copy: state.pr.head }),
	];
	const ask = state.bots?.length ? [item('ask', 'Ask a bot', { submenu: state.bots })] : [];
	if (!isOpenPR(state.pr)) return [...ask, ...(ask.length ? [null] : []), ...page];
	return [
		item('review', state.drafts > 0 ? 'Continue review' : 'Start review'),
		...(state.reviewsThis
			? []
			: [
					state.liveReview
						? item('open-review', 'Open the agent’s chat')
						: item('agent-review', 'Review with an agent'),
				]),
		...ask,
		...(state.watch
			? [
					state.watch === 'paused'
						? item('resume-reviews', 'Resume reviews')
						: item('pause-reviews', 'Pause reviews'),
					item('stop-watching', 'Stop watching'),
				]
			: []),
		...(state.conflicts ? [item('conflicts', 'Resolve conflicts (action)')] : []),
		...(state.pr.later === 'offer' ? [item('later', 'Not now')] : []),
		...(state.pr.later === 'on' ? [item('not-later', 'Bring back')] : []),
		...(state.pr.nudge ? [item('nudge', 'Remind in Slack')] : []),
		null,
		...page,
	];
}

/** The «Merging» card's condition (PROverview): a conflict, and a branch this person can push the merge into. */
export const resolvable = (detail: PullRequestDetail) =>
	(detail.mergeable === 'CONFLICTING' || detail.mergeState === 'DIRTY') &&
	detail.canPush &&
	!detail.crossRepository;

export type PRMenuSource = {
	lastDetail(
		projectId: string,
		taskId: string | null,
		scopeId: string,
		number: number
	): Promise<PullRequestDetail | null>;
	detail(
		projectId: string,
		taskId: string | null,
		scopeId: string,
		number: number
	): Promise<PullRequestDetail>;
	readDraft(key: TaskKey, scopeId: string, number: number): Promise<PRReviewDraft>;
	/** spec/pull-requests-and-ci#review-with-agent: whether the PR's agent of this PR is live in the project. */
	agentOf(key: TaskKey, ref: PRRefKey): Promise<AgentTask | null>;
};
/** How long a menu waits for a PR nobody has opened yet; past it the menu shows without «Resolve conflicts». */
export const prMenuDetailWait = 500;

export class PRMenus {
	constructor(
		readonly dataDir: string | undefined,
		readonly ui: ClientUi,
		readonly source: PRMenuSource,
		readonly locale: () => Locale = () => selectLocale(app.getLocale()),
		readonly wait = prMenuDetailWait
	) {}
	/** The bots, once they are read. */ bots?: () => Promise<Bot[]>;
	private async conflicts(key: TaskKey, ref: PRRefKey) {
		const known = await this.source
			.lastDetail(key.projectId, key.id, ref.scopeId, ref.number)
			.catch(() => null);
		let timer: ReturnType<typeof setTimeout> | undefined;
		const detail =
			known ??
			(await Promise.race([
				this.source.detail(key.projectId, key.id, ref.scopeId, ref.number).catch(() => null),
				new Promise<null>((resolve) => {
					timer = setTimeout(() => resolve(null), this.wait);
				}),
			]));
		clearTimeout(timer);
		return detail ? resolvable(detail) : false;
	}
	async show(
		client: Client,
		key: TaskKey,
		ref: PRRefKey,
		pr: PRMenuRow,
		watch?: { paused: boolean; run(op: 'stop' | 'resume' | 'pause'): Promise<void> }
	): Promise<PRMenuAction | null> {
		const open = isOpenPR(pr);
		const [drafts, conflicts, task, liveReview] = open
			? await Promise.all([
					this.source
						.readDraft(key, ref.scopeId, ref.number)
						.then((review) => review.drafts.length)
						.catch(() => 0),
					this.conflicts(key, ref),
					SessionStore.at(this.dataDir)
						.then((store) => store.task(key))
						.catch((): AgentTask | null => null),
					this.source
						.agentOf(key, ref)
						.then(Boolean)
						.catch(() => false),
				])
			: [0, false, null, false];
		const reviewsThis = task?.prReview?.mode === 'review' && task.prReview.number === ref.number;
		const result = await this.ui.menu(
			client,
			prMenuTemplate(this.locale(), {
				pr,
				drafts,
				conflicts,
				reviewsThis,
				liveReview,
				bots: askBotItems(
					this.locale(),
					(await this.bots?.().catch(() => [])) ?? [],
					key.projectId
				),
				watch: watch ? (watch.paused ? 'paused' : 'active') : undefined,
			})
		);
		if (
			watch &&
			(result === 'pause-reviews' || result === 'resume-reviews' || result === 'stop-watching')
		) {
			await watch.run(
				result === 'stop-watching' ? 'stop' : result === 'pause-reviews' ? 'pause' : 'resume'
			);
			return null;
		}
		return result as PRMenuAction | null;
	}
}
