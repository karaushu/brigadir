import type { BrigadirCard, BrigadirChatRow } from './brigadir-chat';
import { brigadirCards } from './brigadir-chat';
import { isPlanApproval, planApprovalText, planApproveChoice } from './plan-approval';
import type { TaskPR } from './pr-stage';
import { pendingInputs, type EventRecord, type TaskKey, type UserQuestion } from './session';
import { taskSections, type TaskPhase } from './task-phase';
import type { AgentTask } from './workspace';

/**
 * spec/coordinator#coordinator-decisions: what a task asks the person, as a card in its project's coordinator chat. Its id is the task
 * and the journal number of the request, so one request is never a card twice.
 */
export type DecisionCard = {
	type: 'decision';
	id: string;
	task: TaskKey;
	title: string;
	/** The request's own id in the task, for the answer. */
	request: string;
	state: 'waiting' | 'answered' | 'withdrawn';
} & (
	| {
			ask: 'question';
			question: UserQuestion;
			/** The answer in one line; null — skipped. */ reply?: string | null;
	  }
	| {
			ask: 'plan';
			plan: string;
			/** What `Approve plan` answers with; null — the agent offers no way to approve. */
			approve: { optionId: string; returnMode: string | null } | null;
			approved?: boolean;
	  }
);
const prefix = 'coordinator-';
/** spec/coordinator#coordinator-chat: a coordinator's chat is told by its id. */
export const isCoordinatorChat = (id: string | null | undefined): boolean =>
	!!id?.startsWith(prefix);
/** The chat of the coordinator of all projects (spec/coordinator#all-projects). */
const allProjects = 'all-projects';
/** The chat id of a project's coordinator, `*` — of all projects; `hash` stands in for a project id a chat id cannot hold. */
export const coordinatorChatId = (project: string, hash: (text: string) => string): string =>
	prefix +
	(project === '*'
		? allProjects
		: /^[a-z0-9-]{1,52}$/.test(project) && project !== allProjects
			? project
			: hash(project).slice(0, 40));
export const isAllCoordinatorChat = (id: string): boolean => id === prefix + allProjects;

const decisionId = (task: TaskKey, seq: number) => `${task.id}:${seq}`;
/** A plan on a card: enough to read it; the whole of it is in the task. */
const planLimit = 12_000;
/** The card of a task's open request; null — the request is answered already, or is of a kind that has no card. */
export function decisionCard(
	task: TaskKey,
	title: string,
	request: string,
	records: readonly EventRecord[]
): DecisionCard | null {
	const pending = pendingInputs(records),
		base = { type: 'decision' as const, task, title, request, state: 'waiting' as const };
	const asked = (match: (event: EventRecord['event']) => boolean) =>
		records.findLast((record) => match(record.event));
	const question = pending.questions.find((item) => item.id === request);
	if (question) {
		const at = asked((e) => e.kind === 'question.requested' && e.question.id === request);
		return at ? { ...base, id: decisionId(task, at.seq), ask: 'question', question } : null;
	}
	const permission = pending.permissions.find((item) => item.id === request);
	if (!permission || !isPlanApproval(permission)) return null;
	const at = asked((e) => e.kind === 'permission.requested' && e.request.id === request);
	if (!at) return null;
	const choice = planApproveChoice(permission, records, at.seq);
	return {
		...base,
		id: decisionId(task, at.seq),
		ask: 'plan',
		plan: (planApprovalText(permission, records, at.seq) ?? '').slice(0, planLimit),
		approve: choice && { optionId: choice.option.id, returnMode: choice.returnMode },
	};
}
/** A waiting card after what the task's journal says now; the same object while it still waits. `null` records — the task is gone. */
export function settleDecision(
	card: DecisionCard,
	records: readonly EventRecord[] | null
): DecisionCard {
	const seq = Number(card.id.slice(card.id.lastIndexOf(':') + 1));
	for (const { seq: at, event } of records ?? []) {
		if (at <= seq) continue;
		if (event.kind === 'question.resolved' && card.ask === 'question' && event.id === card.request)
			return {
				...card,
				state: 'answered',
				reply: event.answer
					? [...event.answer.labels, event.answer.text.trim()].filter(Boolean).join(', ')
					: null,
			};
		if (event.kind === 'permission.resolved' && card.ask === 'plan' && event.id === card.request) {
			if (event.optionId === null) return { ...card, state: 'withdrawn' };
			const request = records?.find(
				(record) => record.seq === seq && record.event.kind === 'permission.requested'
			)?.event;
			return {
				...card,
				state: 'answered',
				approved:
					request?.kind === 'permission.requested' &&
					!!request.request.options
						.find((option) => option.id === event.optionId)
						?.kind.startsWith('allow'),
			};
		}
		if (event.kind === 'host.stopped') return { ...card, state: 'withdrawn' };
	}
	return records ? card : { ...card, state: 'withdrawn' };
}
/** The decision cards of a chat, each in its latest state. */
export const decisionCards = (rows: readonly BrigadirChatRow[]): DecisionCard[] =>
	brigadirCards(rows).filter((card): card is DecisionCard => card.type === 'decision');

/**
 * spec/coordinator#coordinator-agent: the agent compacted its context and has answered no message since, so its rules and the last agreements
 * may be gone. A message that failed before an answer does not count as one that brought them back.
 */
export function compactedSinceAnswer(rows: readonly BrigadirChatRow[]): boolean {
	let compacted = false,
		asked = false;
	for (const row of rows)
		if (row.kind === 'prompt') asked = true;
		else if (row.kind === 'event' && row.event.kind === 'context.compacted') {
			compacted = true;
			asked = false;
		} else if (
			asked &&
			row.kind === 'event' &&
			row.event.kind === 'message.delta' &&
			row.event.role === 'assistant'
		)
			compacted = false;
	return compacted;
}
const historyLimit = { items: 20, characters: 8000 } as const;
/** spec/coordinator#coordinator-agent: the end of the conversation for a session that starts anew (English, rule 12). */
export function coordinatorHistory(rows: readonly BrigadirChatRow[]): string {
	const lines: string[] = [];
	let answer = '';
	const flush = () => {
		if (answer.trim()) lines.push(`You: ${answer.trim()}`);
		answer = '';
	};
	for (const row of rows) {
		if (
			row.kind === 'event' &&
			row.event.kind === 'message.delta' &&
			row.event.role === 'assistant' &&
			!row.event.subagentId &&
			row.event.content.kind === 'text'
		)
			answer += row.event.content.text;
		else if (row.kind === 'prompt') {
			flush();
			lines.push(`Person: ${row.text}`);
		} else if (row.kind === 'card' && row.card.type === 'decision') {
			const told = decisionLine(row.card);
			if (told) {
				flush();
				lines.push(told);
			}
		}
	}
	flush();
	const kept: string[] = [];
	let size = 0;
	for (const line of lines.slice(-historyLimit.items).reverse()) {
		const cut = line.length > 1500 ? `${line.slice(0, 1500)}…` : line;
		if (size + cut.length > historyLimit.characters) break;
		size += cut.length;
		kept.unshift(cut);
	}
	return kept.join('\n\n');
}
function decisionLine(card: Extract<BrigadirCard, { type: 'decision' }>): string | null {
	if (card.state !== 'answered') return null;
	return card.ask === 'question'
		? `The person answered the task «${card.title}»: ${card.question.question} — ${card.reply ?? '(skipped)'}`
		: `The person ${card.approved ? 'approved' : 'sent back'} the plan of the task «${card.title}».`;
}
/** The words that make a Brigadir chat a coordinator (English, rule 12). */
export const coordinatorIntro = (project: string | null): string =>
	`You are the coordinator of ${project === null ? "all the person's projects" : `the project ${project}`} in Brigadir, in one permanent chat with the person. You know ${project === null ? 'the tasks, pull requests and agents of every project, and how the projects depend on each other' : "the project's tasks, pull requests and agents"}. You take work, split it into tasks and give it to agents, watch the order of tasks, and say what needs the person. You never write code yourself and never merge: agents in tasks write code, and merging is always the person's.`;
export const coordinatorRules = [
	'- Start with the outcome or with what needs the person. Call tasks by their titles, never by ids.',
	'- For work of more than one step, first say in a few lines how you would split it and in what order, then call propose_tasks once with all parts; create_task is for a single task. Each task must stand on its own: its prompt says the goal, the place in the code and when it is done.',
	'- When the person asks you to take on a to-do list, read it with todo_lists, then call propose_tasks once with its id as list and the to-do ids in the todos of each task. Put small to-dos about the same thing in one task and independent ones in tasks of their own; when two change the same files, let the second start after the first. Leave out what only the person can do (a call, an agreement, a decision), and say in one line what you left and why. Never start any of it with create_task.',
	'- Before a new task, compare it with the open ones. When two of them change the same files, say so and advise which goes first.',
	'- A backlog task can start by itself after another one: set it with task_after when the person asks for an order or agrees to yours, and say what you set. The person can undo it on its card.',
	'- A goal is several tasks of a project under one name and date, shown over the task list with its progress. When the person names one (a release, a deadline), set it with goal_set and put in the tasks that belong to it; add new tasks to it as they are created. When asked how a goal stands, say how many tasks are left, which one holds it back and what the person can do about it now.',
	"- The agents' questions and plans for approval reach the person as cards in the chat of the project's coordinator, and their answers go straight to the agents. Do not ask them again; give your advice when asked.",
];

export type CoordinatorNow = {
	needsYou: AgentTask[];
	inProgress: AgentTask[];
	next: AgentTask[];
	completedToday: AgentTask[];
};
/** spec/coordinator#coordinator-now: the person's tasks of a project by what they need, each part in the sidebar's order. */
export function coordinatorNow(
	tasks: readonly AgentTask[],
	prOf: (task: AgentTask) => TaskPR | null | undefined,
	waits: (task: AgentTask) => boolean,
	now: number,
	/** `completedToday` starts here; midnight by default. */
	completedFrom = new Date(now).setHours(0, 0, 0, 0)
): CoordinatorNow {
	const of = (phase: TaskPhase) =>
			sections.find((section) => section.phase === phase)?.tasks ?? ([] as AgentTask[]),
		waiting = (task: AgentTask) => task.status === 'needs-you' || waits(task),
		sections = taskSections(tasks, prOf, true, waits),
		open = [...of('progress'), ...of('review')];
	return {
		needsYou: open.filter(waiting),
		inProgress: open.filter((task) => !waiting(task)),
		next: of('backlog'),
		completedToday: of('completed').filter(
			(task) => !!task.completedAt && Date.parse(task.completedAt) >= completedFrom
		),
	};
}
