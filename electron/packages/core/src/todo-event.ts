import { t, type Locale } from './messages';
import { isSoundName } from './notifications';
import type { PullRequestSummary } from './pull-requests';
import { isId, isRecord, type AgentTask } from './workspace';

/**
 * spec/todo-and-slack-inbox#todo-event: a reminder that waits for something to happen instead of a time — a task completed, a pull request
 * merged, its checks failed. It is about a task (its pull requests, also ones opened later) or about one pull request.
 */
export type TodoEventKind = 'task-completed' | 'pr-merged' | 'ci-failed';
export const todoEventKinds: readonly TodoEventKind[] = [
	'pr-merged',
	'task-completed',
	'ci-failed',
];
export type TodoEventTarget =
	| { kind: 'task'; id: string; title: string }
	| { kind: 'pr'; url: string; number: number; title: string };
/** What ended the wait: the event itself, or what makes it impossible. */
export type TodoOutcome = 'task-completed' | 'task-gone' | 'pr-merged' | 'pr-closed' | 'ci-failed';
export type TodoEvent = {
	event: TodoEventKind;
	project: string;
	target: TodoEventTarget;
	/** As a reminder's: a name, `null` — `None`; missing — the `Reminder` slot. */
	sound?: string | null;
	/** Set once the wait is over: the to-do has an ordinary reminder since then, and this says why. */
	outcome?: TodoOutcome;
};
const outcomes: readonly TodoOutcome[] = [
	'task-completed',
	'task-gone',
	'pr-merged',
	'pr-closed',
	'ci-failed',
];
const title = (value: unknown) => typeof value === 'string' && value.length <= 500;
function isTarget(value: unknown): value is TodoEventTarget {
	if (!isRecord(value) || !title(value.title)) return false;
	return value.kind === 'task'
		? isId(value.id)
		: value.kind === 'pr' &&
				typeof value.url === 'string' &&
				value.url.length <= 2000 &&
				/^https:\/\//.test(value.url) &&
				Number.isSafeInteger(value.number);
}
export function isTodoEvent(value: unknown): value is TodoEvent {
	return (
		isRecord(value) &&
		todoEventKinds.includes(value.event as TodoEventKind) &&
		isId(value.project) &&
		isTarget(value.target) &&
		(value.event !== 'task-completed' || value.target.kind === 'task') &&
		(value.sound === undefined || value.sound === null || isSoundName(value.sound)) &&
		(value.outcome === undefined || outcomes.includes(value.outcome as TodoOutcome))
	);
}

/**
 * How the wait ended, or null while it goes on. `prs` — the project's pull requests as just read; null — not read now, so nothing is said
 * about them.
 */
export function todoEventOutcome(
	on: TodoEvent,
	tasks: readonly AgentTask[],
	prs: readonly PullRequestSummary[] | null
): TodoOutcome | null {
	const target = on.target,
		task =
			target.kind === 'task'
				? tasks.find((item) => item.projectId === on.project && item.id === target.id)
				: undefined;
	if (on.event === 'task-completed')
		return task?.status === 'completed'
			? 'task-completed'
			: !task || task.archived
				? 'task-gone'
				: null;
	const urls =
		target.kind === 'pr'
			? [target.url]
			: Object.values(task?.pullRequests ?? {}).map((ref) => ref.url);
	if (!urls.length)
		return task?.status === 'completed'
			? 'task-completed'
			: !task || task.archived
				? 'task-gone'
				: null;
	if (!prs) return null;
	const own = urls.map((url) => prs.find((pr) => pr.url === url)),
		known = own.filter((pr): pr is PullRequestSummary => !!pr);
	// A pull request the list does not hold is not judged.
	if (known.length < own.length) return null;
	const open = known.filter((pr) => pr.state === 'OPEN' || pr.state === 'DRAFT');
	if (on.event === 'ci-failed' && open.some((pr) => pr.checks === 'fail')) return 'ci-failed';
	if (open.length) return null;
	return known.some((pr) => pr.state === 'MERGED') ? 'pr-merged' : 'pr-closed';
}

const prName = (locale: Locale, target: TodoEventTarget) =>
	target.kind === 'pr' ? `#${target.number}` : t(locale, 'the PR');
/** The chip and the menus: what the to-do waits for, or what happened. */
export function todoEventText(locale: Locale, on: TodoEvent): string {
	const pr = prName(locale, on.target);
	switch (on.outcome) {
		case 'task-completed':
			return t(locale, 'Task completed (reminder)');
		case 'task-gone':
			return t(locale, 'Task is gone (reminder)');
		case 'pr-merged':
			return t(locale, '{pr} merged (reminder)').replace('{pr}', pr);
		case 'pr-closed':
			return t(locale, '{pr} closed (reminder)').replace('{pr}', pr);
		case 'ci-failed':
			return t(locale, 'CI failed · {pr}').replace('{pr}', pr);
	}
	switch (on.event) {
		case 'task-completed':
			return t(locale, 'When the task is completed');
		case 'pr-merged':
			return t(locale, 'When {pr} is merged').replace('{pr}', pr);
		case 'ci-failed':
			return t(locale, 'When CI fails · {pr}').replace('{pr}', pr);
	}
}
/** spec/todo-and-slack-inbox#todo-chat-tools: the wait for the agent (English, rule 12). */
export function todoEventAgentText(on: TodoEvent): string {
	return `reminder ${on.outcome ?? `when ${on.event}`} of ${
		on.target.kind === 'pr' ? `PR #${on.target.number}` : `the task «${on.target.title}»`
	}`;
}
