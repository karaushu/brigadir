import type { PermissionRequest } from './agent';
import { isPlanApproval } from './plan-approval';
import type { TaskPR } from './pr-stage';
import type { SessionEvent } from './session';
import { isRecord, type AgentTask } from './workspace';

/** spec/projects-and-board#route-record: who passed a stage. */
export const routeDeciders = ['you', 'host', 'arbiter', 'agent'] as const;
export type RouteDecider = (typeof routeDeciders)[number];
/** What the route keeps in task.json, so the board reads no journal: who approved the plan, how the last review of the changes ended, CI fixes. */
export type TaskRoute = {
	plan?: 'you' | 'host';
	/** `reviewing` — a review runs; `passed` — nothing was open; `arbiter`, `you` — who settled what was. */ review?:
		'reviewing' | 'passed' | 'arbiter' | 'you';
	/** CI failures the agent took by itself since the last pull request. */ ci?: number;
};
const reviews = ['reviewing', 'passed', 'arbiter', 'you'];
export function isTaskRoute(value: unknown): value is TaskRoute {
	return (
		isRecord(value) &&
		Object.keys(value).every((key) => ['plan', 'review', 'ci'].includes(key)) &&
		(value.plan === undefined || value.plan === 'you' || value.plan === 'host') &&
		(value.review === undefined || reviews.includes(value.review as string)) &&
		(value.ci === undefined || (Number.isSafeInteger(value.ci) && Number(value.ci) >= 1))
	);
}
/** The route after one event; the same object when nothing changed. `request` finds the permission an answer belongs to. */
export function foldTaskRoute(
	route: TaskRoute,
	event: SessionEvent,
	request: (id: string) => PermissionRequest | undefined
): TaskRoute {
	const set = (patch: TaskRoute): TaskRoute =>
		Object.entries(patch).every(([key, value]) => route[key as keyof TaskRoute] === value)
			? route
			: { ...route, ...patch };
	switch (event.kind) {
		case 'permission.resolved': {
			const asked = request(event.id);
			return asked &&
				isPlanApproval(asked) &&
				asked.options.find((option) => option.id === event.optionId)?.kind.startsWith('allow')
				? set({ plan: 'you' })
				: route;
		}
		case 'crew.plan.resolved':
			return event.approved ? set({ plan: 'you' }) : route;
		// The host's own approval is journaled right after the answer it gave.
		case 'autonomy.decided':
			return event.point === 'plan' && event.by === 'host'
				? set({ plan: 'host' })
				: event.point === 'ci' && event.by === 'agent'
					? set({ ci: (route.ci ?? 0) + 1 })
					: route;
		case 'task-review.started':
			return event.point === 'plan' ? route : set({ review: 'reviewing' });
		case 'task-review.arbiter':
			return event.point !== 'plan' && event.state === 'ruled' ? set({ review: 'arbiter' }) : route;
		case 'task-review.decided':
			return event.point === 'plan' ? route : set({ review: 'you' });
		case 'task-review.finished': {
			if (event.point === 'plan') return route;
			if (event.state === 'passed' || event.state === 'accepted')
				return route.review === 'arbiter' || route.review === 'you'
					? route
					: set({ review: event.state === 'passed' ? 'passed' : 'you' });
			// A review that ended without a result settles nothing.
			const { review: _review, ...rest } = route;
			return route.review ? rest : route;
		}
		default:
			return route;
	}
}

/** spec/projects-and-board#route-stages */
export const routeStages = ['plan', 'work', 'review', 'pr', 'merge'] as const;
export type RouteStage = (typeof routeStages)[number];
/** `passed`; `skipped` — the task went by without it; `now` — an agent is on it; `idle` — the turn ended and nothing waits;
 *  `you` — it waits for the person; `stopped`, `failed`; `next`. */
export type RouteState =
	'passed' | 'skipped' | 'now' | 'idle' | 'you' | 'stopped' | 'failed' | 'next';
export type RouteStep = { stage: RouteStage; state: RouteState; by?: RouteDecider };

/** Where the task stands: its pull request first, then its review, its plan, its work. */
function currentStage(task: AgentTask, pr: TaskPR | null): RouteStage {
	if (pr) return pr.stage === 'ready' || pr.stage === 'merged' ? 'merge' : 'pr';
	if (task.activity?.kind === 'plan') return 'plan';
	if (task.route?.review === 'reviewing' || task.activity?.kind === 'review') return 'review';
	return 'work';
}
export function taskRoute(
	task: AgentTask,
	pr: TaskPR | null,
	/** The task or a worker of its crew waits for the person, or its pull request does. */ waits = false
): RouteStep[] {
	const at = routeStages.indexOf(currentStage(task, pr)),
		route = task.route ?? {},
		over = task.status === 'completed' || pr?.stage === 'merged';
	const state: RouteState =
		task.status === 'needs-you' || waits
			? 'you'
			: ['working', 'preparing', 'queued'].includes(task.status)
				? 'now'
				: task.status === 'failed'
					? 'failed'
					: task.status === 'interrupted' || task.status === 'rate-limited'
						? 'stopped'
						: // The turn ended: an open pull request goes on with its reviewers and checks.
							pr
							? 'now'
							: 'idle';
	return routeStages.map((stage, index): RouteStep => {
		if (task.status === 'backlog') return { stage, state: 'next' };
		const reached = index < at || over;
		if (!reached) return { stage, state: index === at ? state : 'next' };
		switch (stage) {
			case 'plan':
				return route.plan
					? { stage, state: 'passed', by: route.plan }
					: { stage, state: 'skipped' };
			case 'work':
				return { stage, state: 'passed' };
			case 'review':
				return route.review && route.review !== 'reviewing'
					? {
							stage,
							state: 'passed',
							...(route.review === 'passed' ? {} : { by: route.review }),
						}
					: { stage, state: 'skipped' };
			case 'pr':
				return pr
					? { stage, state: 'passed', ...(route.ci ? { by: 'agent' as const } : {}) }
					: { stage, state: 'skipped' };
			case 'merge':
				return pr?.stage === 'merged' ? { stage, state: 'passed' } : { stage, state: 'skipped' };
		}
	});
}
