import {
	browserShowCard,
	isPlanApproval,
	agentRequestCount,
	stopCardText,
	t,
	worktreeCardName,
	type AgentTask,
	type ChatTabState,
	type Locale,
	type PermissionRequest,
	type UserQuestion,
} from '@brigadir/core';
import { statusLabels, taskActivityText } from './task-line';

/** The text and the answers of a question that still read in one line. */
const questionTextLimit = 140,
	optionLimit = 3,
	optionTextLimit = 28;

/** spec/task-window-workspace#agent-line: what the line shows — a request answered in place, the cards behind a button, or the task's state. */
export type AgentLineView =
	| { kind: 'permission'; request: PermissionRequest }
	| { kind: 'question'; question: UserQuestion }
	| { kind: 'requests'; count: number; text: string }
	| { kind: 'state'; state: ChatTabState | 'failed'; text: string };

/** One choice, a short text without line breaks and at most three short options. */
export const shortQuestion = (question: UserQuestion) =>
	!question.allowsMultiple &&
	!question.stop &&
	question.question.trim().length <= questionTextLimit &&
	!question.question.trim().includes('\n') &&
	question.options.length <= optionLimit &&
	(question.options.length > 0 || question.allowsFreeText) &&
	question.options.every((option) => option.label.length <= optionTextLimit);

/** A command or a file in one line; a plan, an edit whose target the title does not name and a long list of options need their card. */
export const shortPermission = (request: PermissionRequest) =>
	!isPlanApproval(request) &&
	request.options.length <= optionLimit + 1 &&
	(request.tool.name === browserShowCard.tool ||
		worktreeCardName(request.tool) !== null ||
		!!stopCardText('en', request.tool) ||
		!request.tool.input?.trim().includes('\n'));

export function agentLineView(
	locale: Locale,
	task: AgentTask,
	pending: {
		permissions: readonly PermissionRequest[];
		questions: readonly UserQuestion[];
		proposals: readonly unknown[];
	},
	agent: { running: boolean; unread: boolean }
): AgentLineView {
	const count = pending.permissions.length + pending.questions.length + pending.proposals.length,
		permission = pending.permissions[0],
		question = pending.questions[0];
	if (count === 1 && task.transport !== 'terminal') {
		if (permission && shortPermission(permission))
			return { kind: 'permission', request: permission };
		if (question && shortQuestion(question)) return { kind: 'question', question };
	}
	// A plan is read and approved in the chat: its card would only lead there.
	if (count === 1 && permission && isPlanApproval(permission))
		return { kind: 'state', state: 'waiting', text: t(locale, 'Plan for approval') };
	if (count > 0)
		return {
			kind: 'requests',
			count,
			text: `${t(locale, 'Needs you')} · ${agentRequestCount(locale, count)}`,
		};
	if (task.status === 'needs-you')
		return { kind: 'state', state: 'waiting', text: taskActivityText(locale, task) };
	if (agent.running)
		return { kind: 'state', state: 'running', text: taskActivityText(locale, task) };
	if (task.status === 'failed' || task.status === 'interrupted' || task.status === 'rate-limited')
		return { kind: 'state', state: 'failed', text: t(locale, statusLabels[task.status]) };
	if (task.status === 'completed')
		return { kind: 'state', state: 'idle', text: t(locale, statusLabels.completed) };
	return agent.unread
		? { kind: 'state', state: 'unread', text: t(locale, 'Done') }
		: { kind: 'state', state: 'idle', text: t(locale, 'The agent waits for the next message') };
}

/** Whether the task has an agent to talk to: not one still waiting to start, and not one put away. */
export const hasAgentLine = (task: AgentTask) =>
	!task.archived && !['backlog', 'queued', 'preparing'].includes(task.status);
