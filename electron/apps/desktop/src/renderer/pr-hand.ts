import {
	commentCount,
	proposalOf,
	t,
	type AgentTask,
	type Locale,
	type PRRefKey,
	type PRThread,
	type PullRequestDetail,
} from '@brigadir/core';
import { tellPRAgent } from './pr-agent';
import { markHanded } from './task-state';
import { toastError } from './ui/Toast';

/**
 * spec/pull-requests-and-ci#hand-to-agent: reviewers' threads go to the PR's agent as a message with an «N comments · #N» attachment.
 * What the agent suggested on a thread (spec/pull-requests-and-ci#pr-proposals) goes along: pressing the button approves it. False —
 * nothing went.
 */
export async function handThreads(
	task: AgentTask,
	ref: PRRefKey,
	detail: PullRequestDetail,
	threads: readonly PRThread[],
	locale: Locale
): Promise<boolean> {
	const proposals = await window.brigadir.readPullRequestProposals(task, ref).catch(() => null),
		plan = (thread: PRThread) => {
			const item = proposalOf(proposals, detail.headSha, thread);
			return item?.kind === 'change' ? item.text : null;
		},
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
		text = `Address the review from ${authors || 'the reviewers'} on PR #${ref.number} "${detail.summary.title}". Change the code where the comments ask for it; for the rest, draft a reply. Commit, and do not push: the person confirms the push.`;
	try {
		await tellPRAgent(task, ref, locale, text, {
			name: `${commentCount(locale, threads.length)} · #${ref.number}`,
			text: body,
		});
		markHanded(threads.map((thread) => thread.id));
		return true;
	} catch {
		toastError(t(locale, 'Could not hand the threads to the agent.'));
		return false;
	}
}
