import { create } from 'zustand';
import {
	handedCount,
	liveReviewTask,
	t,
	type AgentTask,
	type Locale,
	type MessageKey,
	type PRRefKey,
} from '@brigadir/core';
import { readDetail, readReview, showPRTab } from './pr-review';
import { openSectionPR, sectionTask, usePRSection } from './pr-section';
import type { ReviewChoice } from './ReviewLaunch';
import { useWorkspace } from './store';
import { useSurfaceLayout } from './surface-layout';
import { attachTaskContext } from './task-state';
import { showToast, toastError } from './ui/Toast';

/**
 * spec/pull-requests-and-ci#pr-agent-column: the column of the PR's agent in the section. `open: null` — the person has not decided: it is
 * there when the PR has an agent. `draft` — text on its way into the field of a PR that has no agent yet.
 */
export const usePRColumn = create<{ open: boolean | null; draft: string }>(() => ({
	open: null,
	draft: '',
}));

type PRPlace = PRRefKey & { projectId: string };
export const prAgent = (pr: PRPlace) =>
	liveReviewTask(useWorkspace.getState().workspace?.tasks ?? [], pr);

const inSection = (pr: PRPlace) => {
	const { selected } = usePRSection.getState();
	return (
		useSurfaceLayout.getState().layout.sidebarSection === 'prs' &&
		!useWorkspace.getState().selectedTask &&
		selected?.projectId === pr.projectId &&
		selected.number === pr.number &&
		selected.scopeId === pr.scopeId
	);
};
/** The PR's page with its agent beside it, from anywhere. */
export function openPRAgent(pr: PRPlace) {
	usePRColumn.setState({ open: true });
	if (!inSection(pr)) openSectionPR(pr);
}
/** spec/pull-requests-and-ci#pr-agent: a PR's agent is never a task to open: its PR opens instead. False — it is no such agent. */
export function openPRAgentTask(task: AgentTask): boolean {
	if (task.prReview?.mode !== 'review' || task.crewTaskId) return false;
	const { scopeId, number } = task.prReview;
	openPRAgent({ projectId: task.projectId, scopeId, number });
	return true;
}
/** `Continue review` in the agent's chat: the code of its PR, with what the agent left for the person. */
export function openAgentReview(agent: AgentTask) {
	if (!openPRAgentTask(agent)) return;
	const { scopeId, number } = agent.prReview!;
	showPRTab(
		sectionTask({ projectId: agent.projectId, scopeId, number }),
		{ scopeId, number },
		'code'
	);
}
/** The agent got something: on the PR's page its column opens, elsewhere a toast leads there. */
function reached(agent: AgentTask, locale: Locale, text: string) {
	const { scopeId, number } = agent.prReview!,
		pr = { projectId: agent.projectId, scopeId, number };
	const shown = useWorkspace.getState().selectedTask;
	if (inSection(pr)) usePRColumn.setState({ open: true });
	else if (shown?.id === agent.id && shown.projectId === agent.projectId) showToast(text);
	else showToast(text, { label: t(locale, 'Open'), run: () => openPRAgent(pr) });
}
type Work = Awaited<ReturnType<typeof window.brigadir.startPullRequestAgent>>;
/** A new agent starts with the message; the one that is there gets it in its chat. */
async function deliver(work: Work, locale: Locale, text: string) {
	if (!work.created) await deliverPrompt(work.task, work.prompt);
	await useWorkspace.getState().load();
	reached(work.task, locale, text);
}
/**
 * spec/pull-requests-and-ci#pr-agent: the person's words, or what a button says for them, go to the PR's one agent. A long part goes as
 * an attachment when the agent is there already. Throws when nothing went.
 */
export async function tellPRAgent(
	task: Pick<AgentTask, 'projectId' | 'id'>,
	ref: PRRefKey,
	locale: Locale,
	text: string,
	attachment?: { name: string; text: string },
	said: MessageKey = 'Handed to the agent'
) {
	const agent = prAgent({ projectId: task.projectId, scopeId: ref.scopeId, number: ref.number });
	if (agent && agent.status !== 'backlog') {
		await deliverPrompt(agent, text, attachment);
		reached(agent, locale, t(locale, said));
		return;
	}
	const full = attachment ? `${text}\n\n${attachment.name}\n${attachment.text}` : text;
	await deliver(
		await window.brigadir.startPullRequestAgent(task, ref, 'ask', false, null, false, null, full),
		locale,
		t(locale, said)
	);
}
/** spec/pull-requests-and-ci#review-launch: a failure stays in the launch dialog, so it answers false and shows nothing itself. */
export async function reviewWithPRAgent(
	task: Pick<AgentTask, 'projectId' | 'id'>,
	ref: PRRefKey,
	locale: Locale,
	{ agent, crew, notes }: ReviewChoice,
	suggestions = false
): Promise<boolean> {
	try {
		const work = await window.brigadir.startPullRequestAgent(
			task,
			ref,
			'review',
			false,
			crew ? null : agent,
			suggestions,
			crew,
			notes
		);
		await deliver(
			work,
			locale,
			t(locale, 'The agent reviews PR #{n}').replace('{n}', String(ref.number))
		);
		return true;
	} catch {
		return false;
	}
}
/** The same with its failure said; false — nothing went. */
export async function askPRAgent(
	task: Pick<AgentTask, 'projectId' | 'id'>,
	ref: PRRefKey,
	locale: Locale,
	text: string
): Promise<boolean> {
	try {
		await tellPRAgent(task, ref, locale, text);
		return true;
	} catch {
		toastError(t(locale, 'Could not reach the agent.'));
		return false;
	}
}
/** spec/pull-requests-and-ci#finish-review: the review's drafts, and on one's own PR the open threads, go to the PR's agent as fixes. */
export async function giveFixes(
	task: AgentTask,
	ref: PRRefKey,
	locale: Locale,
	sendComments: boolean
): Promise<boolean> {
	try {
		const work = await window.brigadir.startPullRequestAgent(task, ref, 'fix', sendComments);
		void readReview(task, ref);
		void readDetail(task, ref, true);
		await deliver(
			work,
			locale,
			t(locale, '{n} handed to the agent').replace(
				'{n}',
				handedCount(locale, work.count, work.threads ?? 0)
			)
		);
		return true;
	} catch {
		toastError(t(locale, 'Could not hand the fixes to the agent.'));
		return false;
	}
}
/** spec/pull-requests-and-ci#pr-agent: code picked on the PR's page goes into the field of its agent's chat; the person writes the rest. */
export async function composeForPRAgent(
	task: Pick<AgentTask, 'projectId' | 'id'>,
	ref: PRRefKey,
	locale: Locale,
	part: { name?: string | undefined; text: string; after?: string | undefined }
): Promise<boolean> {
	const pr = { projectId: task.projectId, scopeId: ref.scopeId, number: ref.number },
		agent = prAgent(pr);
	try {
		if (agent && agent.status !== 'backlog')
			await attachTaskContext(
				agent,
				{
					kind: 'text',
					name: (part.name || t(locale, 'Selected code')).slice(-200),
					text: part.text,
				},
				part.after
			);
		else
			usePRColumn.setState({
				draft: [part.name, part.text, part.after].filter(Boolean).join('\n\n'),
			});
		openPRAgent(pr);
		return true;
	} catch {
		toastError(t(locale, 'Could not attach the selection to the chat.'));
		return false;
	}
}
/** spec/pull-requests-and-ci#pr-agent: a prompt to an agent that is there already; the host starts if it slept. */
export async function deliverPrompt(
	target: Pick<AgentTask, 'projectId' | 'id'>,
	text: string,
	attachment?: { name: string; text: string },
	/** Into the running turn, as Enter in the composer (spec/composer-steering-queue-and-ghost#steering). */
	steer = false
) {
	const ids = attachment
			? [(await window.brigadir.createAttachment(target, { kind: 'text', ...attachment })).id]
			: undefined,
		command = {
			kind: 'prompt' as const,
			text,
			...(ids ? { attachmentIds: ids } : {}),
			...(steer ? { steer: true as const } : {}),
		};
	try {
		await window.brigadir.sendCommand(target, command);
	} catch {
		await window.brigadir.startSession(target);
		await window.brigadir.sendCommand(target, command);
	}
}
