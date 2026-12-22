import {
	commentCount,
	proposalOf,
	prTask,
	t,
	type AgentTask,
	type Locale,
	type PRRefKey,
	type PRThread,
	type PullRequestDetail,
} from '@brigadir/core';
import { deliverPrompt } from './pr-agent';
import type { QuickTaskRequest } from './QuickTask';
import { useWorkspace } from './store';
import { markHanded } from './task-state';
import { showToast, toastError } from './ui/Toast';

/**
 * spec/pull-requests-and-ci#hand-to-agent: reviewers' threads on one's own PR go to the PR's task as a message with an «N comments · #N»
 * attachment; without that task — a quick task on the PR branch from the main tree, else a fix task. What the agent suggested on a
 * thread (spec/pull-requests-and-ci#pr-proposals) goes along: pressing the button approves it. False — nothing went.
 */
export async function handThreads({
	task,
	ref,
	detail,
	threads,
	locale,
	mainTree,
	quickTask,
	fix,
	openTask,
}: {
	task: AgentTask;
	ref: PRRefKey;
	detail: PullRequestDetail;
	threads: readonly PRThread[];
	locale: Locale;
	mainTree: boolean;
	quickTask?: ((request: Omit<QuickTaskRequest, 'projectId'>) => void) | undefined;
	/** The fix task over the review's drafts, in a task that is not the PR's own. */ fix?:
		(() => Promise<boolean>) | undefined;
	openTask(task: AgentTask): void;
}): Promise<boolean> {
	// The task's PR record may have just appeared (recordPullRequest): look the PR's task up in the fresh workspace.
	await useWorkspace.getState().load();
	const owner = prTask(useWorkspace.getState().workspace?.tasks ?? [], task.projectId, {
			...ref,
			url: detail.summary.url,
		}),
		proposals = await window.brigadir.readPullRequestProposals(task, ref).catch(() => null),
		plan = (thread: PRThread) => {
			const item = proposalOf(proposals, detail.headSha, thread);
			return item?.kind === 'change' ? item.text : null;
		},
		label = `${commentCount(locale, threads.length)} · #${ref.number}`,
		ids = threads.map((thread) => thread.id),
		authors = [
			...new Set(threads.map((thread) => thread.comments[0]?.author).filter(Boolean)),
		].join(', '),
		body = threads
			.map((thread) => {
				const said = thread.comments
						.map((comment) => `  ${comment.author}: ${comment.body.replace(/\n/g, '\n  ')}`)
						.join('\n'),
					agreed = plan(thread);
				return `- ${thread.path}:${thread.line ?? '?'}\n${said}${agreed ? `\n  Plan the author agreed to: ${agreed.replace(/\n/g, '\n  ')}` : ''}`;
			})
			.join('\n'),
		text = `Address the review from ${authors || 'the reviewers'} on PR #${ref.number} "${detail.summary.title}". Change the code where the comments ask for it; for the rest, draft a reply. Do not push: the person confirms the push.`;
	if (mainTree && !owner) {
		quickTask?.({
			scopeId: ref.scopeId,
			title: t(locale, 'Reply to the review #{n}').replace('{n}', String(ref.number)),
			prompt: text,
			branch: detail.summary.head,
			context: [
				{ icon: 'github', label, text: body },
				{
					icon: 'pr-branch',
					label: `PR #${ref.number} · ${detail.summary.head}`,
					text: `Pull request #${ref.number}: ${detail.summary.head} → ${detail.summary.base}.`,
				},
			],
			onStarted: () => markHanded(ids),
		});
		return true;
	}
	try {
		if (owner) {
			await deliverPrompt(owner, text, { name: label, text: body });
			showToast(
				t(locale, '{n} handed to the agent').replace('{n}', commentCount(locale, threads.length)),
				owner.id === task.id && owner.projectId === task.projectId
					? undefined
					: { label: t(locale, 'Open'), run: () => openTask(owner) }
			);
		} else {
			if (!fix) throw new Error('No task takes the threads');
			for (const thread of threads) {
				const agreed = plan(thread);
				await window.brigadir.addPullRequestDraft(task, ref, {
					path: thread.path,
					side: thread.side,
					line: thread.line ?? 1,
					startLine: null,
					body: [
						...thread.comments.map((comment) => `${comment.author}: ${comment.body}`),
						...(agreed ? [`Plan the author agreed to: ${agreed}`] : []),
					].join('\n'),
					replyTo: thread.comments[0]!.databaseId,
				});
			}
			if (!(await fix())) return false;
		}
		markHanded(ids);
		return true;
	} catch {
		toastError(t(locale, 'Could not hand the threads to the agent.'));
		return false;
	}
}
