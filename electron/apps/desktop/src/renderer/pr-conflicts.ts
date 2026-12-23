import {
	isMessageKey,
	resolveConflictsPrompt,
	t,
	type AgentTask,
	type Locale,
	type PRRefKey,
} from '@brigadir/core';
import { openConflictsDialog } from './task-state';
import { requestForgeAction } from './Forge';
import { tellPRAgent } from './pr-agent';
import { readDetail } from './pr-review';
import { useWorkspace } from './store';
import { showToast } from './ui/Toast';

/**
 * spec/pull-requests-and-ci#resolve-conflicts: «Resolve conflicts» — by the PR's agent in its chat, or by hand: the base merges into the PR branch in that
 * branch's task (or a new one), which opens on the merge strip; a merge that went through by itself offers push at once. Returns the refusal
 * reason in words, or null.
 */
export async function startConflicts({
	task,
	ref,
	how,
	locale,
	openTask,
}: {
	task: AgentTask;
	ref: PRRefKey;
	how: 'agent' | 'manual';
	locale: Locale;
	openTask(task: AgentTask): void;
}): Promise<string | null> {
	try {
		if (how === 'agent') {
			await tellPRAgent(task, ref, locale, resolveConflictsPrompt(ref.number));
			return null;
		}
		const result = await window.brigadir.resolvePullRequestConflicts(task, ref);
		await useWorkspace.getState().load();
		void readDetail(task, ref, true);
		if (result.status === 'up-to-date') {
			showToast(t(locale, 'The PR branch already has the base. GitHub updates the state shortly.'));
			return null;
		}
		if (result.status === 'merged') requestForgeAction(result.task, 'push', result.scopeId);
		// spec/appearance#evolution-redesign: the same Conflicts dialog, in the task on the PR branch.
		else openConflictsDialog(result.task, result.scopeId);
		if (result.task.id !== task.id || result.task.projectId !== task.projectId)
			openTask(result.task);
		if (result.status === 'merged')
			showToast(t(locale, 'The merge went through by itself: push it to update the PR.'));
		return null;
	} catch (error) {
		const reason =
			error instanceof Error
				? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
				: '';
		return reason && isMessageKey(reason)
			? t(locale, reason)
			: t(locale, 'Could not start resolving the conflict.');
	}
}
