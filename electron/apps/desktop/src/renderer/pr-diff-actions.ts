import {
	t,
	type AgentTask,
	type Locale,
	type MessageKey,
	type PRDraft,
	type PRRefKey,
} from '@brigadir/core';
import type { PRDiffActions } from './PRThreads';
import { usePRReview } from './pr-review';
import { usePullRequests } from './PullRequests';
import { useWorkspace } from './store';
import { toastError } from './ui/Toast';

/** spec/pull-requests-and-ci#pr-threads: what a thread or a draft card does, wherever it stands — in the diff or in the list of an own PR's threads. */
export function usePRDiffActions({
	task,
	target,
	locale,
	path,
	onDeliver,
}: {
	task: AgentTask;
	target: PRRefKey;
	locale: Locale;
	/** The file a new comment is on. */ path: string;
	onDeliver?: ((text: string, to: AgentTask) => Promise<void>) | undefined;
}): PRDiffActions {
	const { busy, error, actions } = usePRReview(task, target),
		viewer = usePullRequests()?.data?.viewer ?? null,
		tasks = useWorkspace((state) => state.workspace?.tasks);
	// spec/pull-requests-and-ci#review-drafts: the drafts belong to the PR; a reply under an agent's draft goes to the review task that wrote it.
	const author = (draft: PRDraft) =>
		draft.taskId
			? tasks?.find(
					(item) =>
						item.projectId === task.projectId &&
						item.id === draft.taskId &&
						item.prReview?.mode === 'review'
				)
			: task.prReview?.mode === 'review'
				? task
				: undefined;
	/** spec/notifications-slack-notes-and-schedules#message-classes: each failed PR action is its own toast that names it; GitHub's raw answer stays out of the interface. */
	const named = async (done: Promise<boolean>, failure: MessageKey) => {
		const ok = await done;
		if (!ok) toastError(t(locale, failure));
		return ok;
	};
	const post = (input: Parameters<typeof actions.addDraft>[0], now: boolean) =>
		now
			? named(actions.commentNow(input), 'GitHub did not accept the comment.')
			: named(actions.addDraft(input), 'Could not save the draft.');
	return {
		viewer,
		busy,
		error,
		reply: (thread, body, now) =>
			post(
				{
					path: thread.path,
					side: thread.side,
					line: thread.line ?? 1,
					startLine: null,
					body,
					replyTo: thread.comments[0]!.databaseId,
				},
				now
			),
		resolve: async (thread, resolved) => {
			await named(
				actions.resolve(thread.id, resolved),
				resolved ? 'Could not resolve the thread.' : 'Could not reopen the thread.'
			);
		},
		comment: (range, body, now) =>
			post(
				{
					path,
					side: range.side === 'old' ? ('LEFT' as const) : ('RIGHT' as const),
					line: range.end,
					startLine: range.start < range.end ? range.start : null,
					body,
					replyTo: null,
				},
				now
			),
		editDraft: async (draft, body) => {
			await named(actions.editDraft(draft.id, body), 'Could not save the draft.');
		},
		removeDraft: async (draft) => {
			await named(actions.removeDraft(draft.id), 'Could not delete the draft.');
		},
		discuss: onDeliver
			? (draft, body) => {
					const to = author(draft);
					return to
						? named(
								actions.discuss(draft.id, body, (text) => onDeliver(text, to)),
								'Could not send the answer to the agent.'
							)
						: Promise.resolve(false);
				}
			: undefined,
		canDiscuss: (draft) => Boolean(author(draft)),
		openOnGitHub: (url) => {
			void window.brigadir
				.openPullRequestLink(task.projectId, task.id, target.scopeId, url)
				.catch(() => {});
		},
	};
}
