import { planSummary, type PlanEntry } from './activity';
import type { CrewPlanPart } from './crew-runtime';
import { isPlanApproval, planApprovalText, planTitle } from './plan-approval';
import type { EventRecord } from './session';
import type { PullRequestDetail } from './pull-requests';
import type { TaskPR } from './pr-stage';
import { isPRAgent, type AgentTask } from './workspace';

/**
 * spec/task-window#panel-status: a finished task and one with an open pull request open with the panel on Status; a crew's
 * worker, an agent of a pull request and a read-only agent do not.
 */
export function opensOnStatus(task: AgentTask): boolean {
	if (task.crewTaskId || task.readOnlyAgent || isPRAgent(task)) return false;
	return (
		task.status === 'completed' ||
		(task.status === 'done' &&
			Object.values(task.pullRequests ?? {}).some((ref) => ref.state === 'OPEN'))
	);
}
/** spec/task-window#task-way: a line of the Status list; `next` — still ahead. */
export type TaskMoment = {
	phase: 'progress' | 'awaiting' | 'reviewing' | 'completed';
	state: 'passed' | 'now' | 'next';
	/** Null when the task does not say. */ from: string | null;
	to: string | null;
};
const earliest = (times: readonly (string | undefined | null)[]) =>
	times.filter((at): at is string => !!at && Number.isFinite(Date.parse(at))).sort()[0] ?? null;

/**
 * spec/task-window#task-way: work until the pull request opened, waiting until somebody else said something in it, review
 * until the merge. Without a pull request only the work and the end stand.
 */
export function taskTimeline(
	task: AgentTask,
	/** When the first turn started. */ started: string | null,
	pr: TaskPR | null,
	detail: Pick<
		PullRequestDetail,
		'summary' | 'createdAt' | 'threads' | 'comments' | 'reviews'
	> | null
): TaskMoment[] {
	const done = task.status === 'completed' || pr?.stage === 'merged',
		ended = detail?.summary.closedAt ?? task.completedAt ?? null,
		moment = (
			phase: TaskMoment['phase'],
			state: TaskMoment['state'],
			from: string | null,
			to: string | null
		): TaskMoment => ({ phase, state, from, to });
	const last = moment(
		'completed',
		done ? 'passed' : 'next',
		done ? (task.completedAt ?? ended) : null,
		null
	);
	if (!pr) return [moment('progress', done ? 'passed' : 'now', started, done ? ended : null), last];
	const opened = detail?.createdAt ?? pr.since ?? null;
	// A draft is still the agent's work.
	if (pr.stage === 'draft')
		return [
			moment('progress', 'now', started, null),
			moment('awaiting', 'next', null, null),
			moment('reviewing', 'next', null, null),
			last,
		];
	const author = detail?.summary.author,
		others = (item: { author: string }) => item.author !== author,
		answered = detail
			? earliest([
					...detail.reviews.filter(others).map((item) => item.submittedAt),
					...detail.comments.filter(others).map((item) => item.createdAt),
					...detail.threads
						.flatMap((thread) => thread.comments)
						.filter(others)
						.map((item) => item.createdAt),
				])
			: null,
		reviewing = !!answered || pr.review?.state === 'reviewing';
	return [
		moment('progress', 'passed', started, opened),
		moment(
			'awaiting',
			reviewing || done ? 'passed' : 'now',
			opened,
			answered ?? (done ? ended : null)
		),
		// A merge nobody reviewed skips the review.
		...(done && !reviewing
			? []
			: [
					moment(
						'reviewing',
						done ? 'passed' : reviewing ? 'now' : 'next',
						answered,
						done ? ended : null
					),
				]),
		last,
	];
}

/** spec/task-window#status-plan: the plan a task goes by, as Markdown to read. */
export type TaskPlan = {
	title: string;
	text: string;
	/** `draft` — a document or a request nobody answered; `steps` — the agent's checklist, when it wrote no plan. */
	state: 'waiting' | 'approved' | 'revision' | 'draft' | 'steps';
	/** The agent's checklist: of `steps`, or written after the plan. */ done?: number;
	total?: number;
};
const crewPlanText = (summary: string, parts: readonly CrewPlanPart[]) =>
	[
		summary.trim(),
		...parts.map((part) => `## ${part.title}\n\n**${part.agent}**\n\n${part.prompt.trim()}`),
	]
		.filter(Boolean)
		.join('\n\n');
const stepsText = (entries: readonly PlanEntry[]) =>
	entries
		.map(({ status, text }) => {
			const mark = status === 'completed' ? '✓ ' : status === 'in_progress' ? '→ ' : '';
			return `1. ${mark}${text.replace(/\s*\n\s*/g, ' ')}`;
		})
		.join('\n');

/** spec/task-window#status-plan: the last plan presented or written in the session, else its last checklist, else null. */
export function taskPlan(records: readonly EventRecord[]): TaskPlan | null {
	type Found = TaskPlan & { id: string; allow?: readonly string[]; summary?: string };
	let plan: Found | null = null,
		steps: readonly PlanEntry[] = [],
		/** The checklist came after the plan, so it counts its steps. */ follows = false;
	for (const { seq, event } of records)
		switch (event.kind) {
			case 'permission.requested': {
				if (!isPlanApproval(event.request)) break;
				const text = planApprovalText(event.request, records, seq);
				if (!text) break;
				follows = false;
				plan = {
					id: event.request.id,
					title: planTitle(text),
					text,
					state: 'waiting',
					allow: event.request.options
						.filter((option) => option.kind.startsWith('allow'))
						.map((option) => option.id),
				};
				break;
			}
			case 'permission.resolved':
				if (plan?.allow && plan.id === event.id)
					plan.state =
						event.optionId !== null && plan.allow.includes(event.optionId)
							? 'approved'
							: 'revision';
				break;
			case 'crew.plan.requested': {
				const text = crewPlanText(event.plan.summary, event.plan.parts);
				follows = false;
				plan = {
					id: event.plan.id,
					title: planTitle(text),
					text,
					state: 'waiting',
					summary: event.plan.summary,
				};
				break;
			}
			case 'crew.plan.resolved':
				if (plan?.summary !== undefined && plan.id === event.id) {
					plan.state = event.approved ? 'approved' : 'revision';
					if (event.parts) plan.text = crewPlanText(plan.summary, event.parts);
				}
				break;
			case 'plan.document':
				if (!event.text.trim()) break;
				follows = follows && plan?.id === event.planId;
				plan = {
					id: event.planId,
					title: planTitle(event.text),
					text: event.text,
					state: 'draft',
				};
				break;
			case 'plan.removed':
				if (plan?.state === 'draft' && plan.id === event.planId) plan = null;
				break;
			case 'plan.changed':
				steps = event.entries;
				follows = true;
				break;
			case 'host.stopped':
				if (plan?.state === 'waiting') plan.state = 'draft';
		}
	const { done, total, current, next } = planSummary(steps);
	if (plan)
		return {
			title: plan.title,
			text: plan.text,
			state: plan.state,
			...(follows && total ? { done, total } : {}),
		};
	if (!steps.length) return null;
	return {
		title: current ?? next ?? steps.at(-1)!.text,
		text: stepsText(steps),
		state: 'steps',
		done,
		total,
	};
}
