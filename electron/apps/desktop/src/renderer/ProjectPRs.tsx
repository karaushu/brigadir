/**
 * spec/pull-requests-and-ci#pr-queue: the PRs of the open projects as the queue reads them, the PR badge on a task card, and where the page of a PR in
 * the section sends its work.
 */
import { useEffect, useRef, useState } from 'react';
import {
	laterChoice,
	type PRQueueEntry,
	handedCount,
	isOpenPR,
	liveReviewTask,
	prKeyOf,
	prTask,
	reviewStarted,
	t,
	type AgentTask,
	type ForgeAuth,
	type Locale,
	type PRLocalReview,
	type PRMenuAction,
	type PRRefKey,
	type PullRequestSummary,
	type RepoPullRequests,
	prToken,
} from '@brigadir/core';
import { Glyph } from './ui/Glyph';
import { PRStateGlyph } from './ui/PRGlyphs';
import { resolveToast, showToast, toastError } from './ui/Toast';
import { ChecksGlyph } from './PullRequestPanel';
import { openReviewLaunch } from './ReviewLaunch';
import type { PRCodeHost } from './PRCode';
import type { OverviewLinks } from './PROverview';
import {
	askPRAgent,
	composeForPRAgent,
	deliverPrompt,
	giveFixes,
	openPRAgent,
	reviewWithPRAgent,
} from './pr-agent';
import { startConflicts } from './pr-conflicts';
import { handThreads } from './pr-hand';
import { showPRTab } from './pr-review';
import { selectSectionPR, sectionPR, sectionTask } from './pr-section';
import { canNudge, useNudge } from './NudgeDialog';
import { useWorkspace } from './store';
import p from './ProjectPRs.module.css';

export type BoardPR = {
	projectId: string;
	/** The repo's id in the project's main tree (spec/pull-requests-and-ci#review-drafts) — the key of its review file. */ scopeId: string;
	repo: string;
	pr: PullRequestSummary;
	local: PRLocalReview | null;
};
/** A repo of the board: the main tree's repo of one project (spec/pull-requests-and-ci#pr-queue). */
export type BoardRepo = RepoPullRequests & { projectId: string };
type BoardState = {
	items: BoardPR[];
	repos: BoardRepo[];
	auth: ForgeAuth;
	loaded: boolean;
	failed: boolean;
};

/**
 * PRs of the projects on the screen, read like the PR panel of the main tree (spec/pull-requests-and-ci#reading-and-refresh, cache spec/pull-requests-and-ci#pr-files) and the review state
 * of each from its review file. Read on open, on window focus and when main's PR watch says a project's list changed; nothing while the module is off (spec/settings-modules-and-onboarding#module-off).
 */
export function useBoardPRs(projectIds: readonly string[], enabled: boolean, locale: Locale) {
	const [state, setState] = useState<BoardState>({
		items: [],
		repos: [],
		auth: 'ready',
		loaded: false,
		failed: false,
	});
	const revision = useRef(0),
		failedBefore = useRef(false),
		key = projectIds.join('\0');
	async function refresh(fresh = false): Promise<BoardPR[]> {
		const id = ++revision.current;
		if (!enabled || !projectIds.length) {
			setState({ items: [], repos: [], auth: 'ready', loaded: true, failed: false });
			return [];
		}
		const results = await Promise.allSettled(
			projectIds.map(async (projectId) => {
				const snapshot = await window.brigadir.readPullRequests(projectId, null, fresh);
				const refs = snapshot.repos.flatMap((repo) =>
					repo.prs.map((pr) => ({ scopeId: repo.scopeId, number: pr.number }))
				);
				const local = refs.length
					? await window.brigadir.readPullRequestReviewStates(projectId, refs).catch(() => ({}))
					: {};
				return {
					auth: snapshot.auth,
					repos: snapshot.repos.map((repo): BoardRepo => ({ ...repo, projectId })),
					items: snapshot.repos.flatMap((repo) =>
						repo.prs.map((pr): BoardPR => ({
							projectId,
							scopeId: repo.scopeId,
							repo: repo.name,
							pr,
							local:
								(local as Record<string, PRLocalReview>)[prKeyOf(repo.scopeId, pr.number)] ?? null,
						}))
					),
				};
			})
		);
		if (id !== revision.current) return [];
		const read = results.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []));
		const failed = !read.length;
		setState((previous) => ({
			items: failed ? previous.items : read.flatMap((value) => value.items),
			repos: failed ? previous.repos : read.flatMap((value) => value.repos),
			auth: read.find((value) => value.auth !== 'ready')?.auth ?? 'ready',
			loaded: true,
			failed,
		}));
		const text = t(locale, 'Could not load pull requests.');
		// spec/pull-requests-and-ci#pr-queue: one toast when reading stops working, not one a minute.
		if (failed && !failedBefore.current)
			toastError(text, {
				action: {
					label: t(locale, 'Retry'),
					run: () => {
						void refresh(true);
					},
				},
			});
		if (!failed) resolveToast(text);
		failedBefore.current = failed;
		return read.flatMap((value) => value.items);
	}
	const readFor = useRef(key);
	useEffect(() => {
		// spec/appearance#loading: the projects came after an empty first list — their PRs are not read yet, so the skeleton, not «0».
		if (!readFor.current && key && enabled)
			setState((previous) => ({ ...previous, loaded: false }));
		readFor.current = key;
		void refresh();
		if (!enabled) return;
		// spec/pull-requests-and-ci#pr-watch: focus reads through the 20 s cache; the minute read is main's, which says when a project's list changed.
		const focus = () => {
			void refresh();
		};
		window.addEventListener('focus', focus);
		const stop = window.brigadir.onPullRequestsChanged((projectId) => {
			if (projectIds.includes(projectId)) void refresh();
		});
		return () => {
			window.removeEventListener('focus', focus);
			stop();
		};
	}, [key, enabled]);
	return { ...state, refresh };
}

/** The main tree's hidden record of a project (spec/tasks#quick-tasks): the key the PR IPC writes with when no task stands behind the screen. */
const mainTrees = new Map<string, Promise<AgentTask>>();
export function mainTreeTask(projectId: string) {
	let task = mainTrees.get(projectId);
	if (!task) {
		task = window.brigadir.openMainTree(projectId);
		mainTrees.set(projectId, task);
		task.catch(() => mainTrees.delete(projectId));
	}
	return task;
}

/** The board item of a task's PR: the list knows the PR by its address, the task by its own repo id (spec/pull-requests-and-ci#review-drafts). */
export function taskPRItems(task: AgentTask, items: readonly BoardPR[]) {
	return Object.values(task.pullRequests ?? {})
		.filter((ref) => ref.state === 'OPEN')
		.map((ref) => ({
			ref,
			item:
				items.find((item) => item.projectId === task.projectId && item.pr.url === ref.url) ?? null,
		}));
}

/** spec/pull-requests-and-ci#pr-queue: the badge of a task's open PR (or draft) in the card's meta row; a click opens the review. */
export function TaskPRBadges({
	task,
	items,
	locale,
	review,
	missing,
}: {
	task: AgentTask;
	items: readonly BoardPR[];
	locale: Locale;
	review(item: BoardPR): void;
	/** The board has not read this PR yet (the first read of GitHub is still running): the host reads and opens it. */
	missing(task: AgentTask, url: string): void;
}) {
	const prs = taskPRItems(task, items).filter(({ item }) => !item || isOpenPR(item.pr));
	if (!prs.length) return null;
	const shown = prs.slice(0, 2);
	return (
		<>
			{shown.map(({ ref, item }) => {
				const pr = item?.pr;
				return (
					<button
						type="button"
						key={ref.url}
						className={p.badge}
						data-task-pr-badge={ref.number}
						title={t(locale, 'PR #{n} · Open the review').replace('{n}', String(ref.number))}
						onClick={(event) => {
							event.stopPropagation();
							if (item) review(item);
							else missing(task, ref.url);
						}}>
						<PRStateGlyph pr={pr ?? { state: 'OPEN' }} size={11} />#{ref.number}
						{item && reviewStarted(item.local) && <Glyph name="review" size={11} />}
						{pr && <ChecksGlyph state={pr.checks} locale={locale} size={11} />}
					</button>
				);
			})}
			{prs.length > shown.length && <span className={p.more}>+{prs.length - shown.length}</span>}
		</>
	);
}

/**
 * spec/pull-requests-and-ci#pr-queue: where the page of a PR in the section sends its work. Its key is the main tree's hidden record, so drafts,
 * the summary and GitHub writes take the same path as from the main tree; everything for an agent goes to the PR's own one
 * (spec/pull-requests-and-ci#pr-agent).
 */
export function sectionHost({
	task,
	target,
	locale,
}: {
	task: AgentTask;
	target: PRRefKey;
	locale: Locale;
}): { code: PRCodeHost; links: OverviewLinks } {
	return {
		links: {
			openFile: () => {},
			resolveConflicts: (how) =>
				startConflicts({
					task,
					ref: target,
					how,
					locale,
					openTask: (item) => useWorkspace.getState().selectTask(item.projectId, item.id),
				}),
			handThreads: (detail, threads) => handThreads(task, target, detail, threads, locale),
			tellAgent: (text) => askPRAgent(task, target, locale, text),
			openPR: (ref) => selectSectionPR({ projectId: task.projectId, ...ref }),
		},
		code: {
			mainTree: true,
			onCompose: (text, _focus, _immediate, name, after) =>
				composeForPRAgent(task, target, locale, { name, text, after }),
			onDeliver: (text, to) => deliverPrompt(to, text),
			onAgentReview: (choice) => reviewWithPRAgent(task, target, locale, choice, true),
			onAgentFix: (sendComments) => giveFixes(task, target, locale, sendComments),
		},
	};
}

/** spec/pull-requests-and-ci#pr-later: main keeps it and says that the list changed, so every window and the phone move the row. */
async function putOffPR(item: BoardPR, on: boolean, locale: Locale) {
	try {
		await window.brigadir.putOffPullRequest(
			item.projectId,
			{ scopeId: item.scopeId, number: item.pr.number },
			on
		);
	} catch {
		toastError(t(locale, 'Could not put the pull request off.'));
		return;
	}
	if (on)
		showToast(t(locale, 'Put off until tomorrow or new commits'), {
			label: t(locale, 'Undo (toast)'),
			run: () => void putOffPR(item, false, locale),
		});
}
/** spec/pull-requests-and-ci#pr-row-menu on a row of the queue: main builds the menu, the answer runs what the page's own buttons run. */
export async function queueRowMenu(entry: PRQueueEntry<BoardPR>, locale: Locale, nudge: boolean) {
	const { item } = entry,
		later = laterChoice(entry),
		{ pr, projectId, scopeId } = item,
		ref = { scopeId, number: pr.number };
	let task: AgentTask, action: PRMenuAction | null;
	try {
		task = await mainTreeTask(projectId);
		action = await window.brigadir.pullRequestMenu(task, ref, {
			state: pr.state,
			head: pr.head,
			url: pr.url,
			...(later ? { later } : {}),
			...(nudge && canNudge(entry) ? { nudge } : {}),
		});
	} catch {
		toastError(t(locale, 'Could not open the menu.'));
		return;
	}
	if (action === 'review') {
		selectSectionPR(sectionPR(item));
		showPRTab(sectionTask(sectionPR(item)), ref, 'code');
	}
	if (action === 'agent-review')
		openReviewLaunch({
			projectId,
			scopeId,
			number: pr.number,
			title: pr.title,
			action: 'review',
			start: (choice) => reviewWithPRAgent(task, ref, locale, choice),
		});
	if (action === 'open-review') openPRAgent(sectionPR(item));
	if (action === 'conflicts') {
		const reason = await startConflicts({
			task,
			ref,
			how: 'manual',
			locale,
			openTask: (value) => useWorkspace.getState().selectTask(value.projectId, value.id),
		});
		if (reason) toastError(reason);
	}
	if (action?.startsWith('ask:'))
		useWorkspace
			.getState()
			.askBot(action.slice(4), prToken({ projectId, scopeId, number: pr.number }));
	if (action === 'nudge') useNudge.setState({ entry });
	if (action === 'later') void putOffPR(item, true, locale);
	if (action === 'not-later') void putOffPR(item, false, locale);
	if (action === 'github')
		void window.brigadir.openPullRequestPage(projectId, null, scopeId, pr.number).catch(() => {});
}
