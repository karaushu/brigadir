import type { AgentProvider } from './agent';
import { checklistPlan } from './plan-approval';
import { providerName } from './quota';
import type { EventRecord } from './session';
import type { AgentTask } from './workspace';

/** spec/tasks#hand-over: a task of one agent in its own chat, whose agent has worked. Crews, teams, CLI tasks and PR reviews keep their agents. */
export const canHandOver = (task: AgentTask): boolean =>
	!!task.provider &&
	task.transport !== 'terminal' &&
	!task.archived &&
	!task.crew &&
	!task.crewTaskId &&
	!task.team &&
	!task.readOnlyAgent &&
	!task.prReview &&
	!task.tokenHold &&
	task.hasStarted !== false &&
	!['backlog', 'preparing', 'queued', 'completed'].includes(task.status);

export type HandOverPlan = { done: number; total: number };
/** The checklist as it stands: the latest `plan.changed` that still has steps. */
export function handOverPlan(records: readonly EventRecord[]): HandOverPlan | null {
	const plan = records.findLast((record) => record.event.kind === 'plan.changed')?.event;
	return plan?.kind === 'plan.changed' && plan.entries.length
		? {
				done: plan.entries.filter((entry) => entry.status === 'completed').length,
				total: plan.entries.length,
			}
		: null;
}
/** The plan as the next agent reads it: the document it follows and the checklist. */
export function handOverPlanText(records: readonly EventRecord[], limit = 60_000): string | null {
	const plan = records.findLast((record) => record.event.kind === 'plan.changed')?.event,
		steps =
			plan?.kind === 'plan.changed'
				? plan.entries.map(
						(entry) =>
							`- [${entry.status === 'completed' ? 'x' : ' '}] ${entry.text}${entry.status === 'in_progress' ? ' (in progress)' : ''}`
					)
				: [],
		document = checklistPlan(records, Infinity)?.trim() ?? '';
	const text = [steps.length ? `Steps:\n${steps.join('\n')}` : '', document]
		.filter(Boolean)
		.join('\n\n');
	return text ? text.slice(0, limit) : null;
}
/** The first prompt of the agent that takes the task over. */
export const handOverPrompt = (from: AgentProvider): string =>
	`You take over this task from ${providerName(from)}, which worked in this same folder. The attached text holds what it did: a summary of the conversation, the changes so far and its plan when there was one. Read it, check the current state of the files, and continue the work from where it stopped. Do not start over and do not undo finished work. If nothing is left to do, say so and stop.`;
