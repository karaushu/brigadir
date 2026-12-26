import { inTask } from './scope-select';
import { isId, isPRAgent, isRecord, type AgentTask } from './workspace';
import { baseTree, type SnapshotDocument } from './changes';
export type SidebarFilter = 'needs-you' | 'running' | 'unreviewed' | null;
// spec/bots#bot-tasks: a worker belongs to its crew card under the starter filter too.
export function taskStarter(task: Pick<AgentTask, 'startedBy'>) {
	return task.startedBy?.bot ?? 'you';
}
export function startedByMatches(
	task: AgentTask,
	starter: string | null,
	tasks: readonly AgentTask[]
) {
	if (!starter) return true;
	const parent = task.crewTaskId
		? tasks.find((t) => t.id === task.crewTaskId && t.projectId === task.projectId)
		: undefined;
	return taskStarter(parent ?? task) === starter;
}
export function sidebarMatches(task: AgentTask, filter: SidebarFilter) {
	return (
		filter === null ||
		(filter === 'needs-you' && task.status === 'needs-you') ||
		(filter === 'running' && ['working', 'preparing'].includes(task.status)) ||
		(filter === 'unreviewed' && task.hasUnreviewedChanges === true)
	);
}
/** The first appearance of each scope is its baseline; newly discovered scopes do not create a false delta. */
/** spec/crew#parts: `from` is the task's change base (a crew part's start). */
export function snapshotHasChanges(document: SnapshotDocument | null, from = 0) {
	if (!document) return false;
	const latest = document.checkpoints.at(-1);
	if (!latest) return false;
	return document.scopes
		.filter((scope) => inTask(scope) && (scope.available !== false || !!scope.source))
		.some((scope) => {
			const baseline = baseTree(document, scope.id, from),
				current = latest.trees.find((tree) => tree.scopeId === scope.id);
			return !!baseline && !!current && baseline.tree !== current.tree;
		});
}

/** Stable per-project priority; filtering does not change the underlying order. */
/**
 * The person's own tasks: crew workers live inside their foreman (spec/crew#task-type, spec/projects-and-board#project-screen, spec/projects-and-board#board);
 * a worker whose foreman is gone is an ordinary task (spec/tasks#delete-task). One predicate for the sidebar, the board and the list (spec/projects-and-board#person-tasks).
 */
/** spec/tasks#archive: archived tasks are not the person's live tasks; the archive section and window list them (`archivedTasks`). */
/** spec/notifications-slack-notes-and-schedules#schedules: a quiet scheduled run is not listed unless `quietRuns` — the filter's «Quiet scheduled runs». */
export function personTasks<T extends AgentTask>(tasks: readonly T[], quietRuns = false): T[] {
	const foremen = new Set(
		tasks
			.filter((task) => task.crew || task.reviewCrew)
			.map((task) => `${task.projectId}/${task.id}`)
	);
	return tasks.filter(
		(task) =>
			!task.archived &&
			// spec/pull-requests-and-ci#pr-agent: the agent of a PR lives on the PR's page.
			!isPRAgent(task) &&
			(quietRuns || !task.scheduleRun?.quiet) &&
			(!task.crewTaskId || !foremen.has(`${task.projectId}/${task.crewTaskId}`))
	);
}
/** Every worker of a foreman's crew, leads and their workers included (they all carry the root's `crewTaskId`, spec/crew#subordinates). */
export function crewWorkers(foreman: AgentTask, tasks: readonly AgentTask[]): AgentTask[] {
	return foreman.crew || foreman.reviewCrew
		? tasks.filter((task) => task.projectId === foreman.projectId && task.crewTaskId === foreman.id)
		: [];
}
/** spec/crew#attention: a worker of this crew waits for the person (permission, or a question after escalation); the foreman carries the attention. */
export function crewNeedsYou(foreman: AgentTask, tasks: readonly AgentTask[]): boolean {
	// spec/sidebar#crew-card: a worker over its budget waits in its own row; the card keeps its fill.
	return crewWorkers(foreman, tasks).some(
		(task) => task.status === 'needs-you' && !task.overBudget
	);
}
/** Workers that hold an agent right now: the number beside the helmet on a board card (spec/projects-and-board#board). */
export function liveCrewWorkers(foreman: AgentTask, tasks: readonly AgentTask[]): number {
	return crewWorkers(foreman, tasks).filter((task) =>
		['working', 'needs-you', 'preparing'].includes(task.status)
	).length;
}
/** Workers live inside their foreman's card (spec/crew#task-type); a worker whose foreman is gone is an ordinary task (spec/tasks#delete-task). */
/**
 * spec/sidebar#task-order: tasks not completed first (pinned, needs you, a PR that waits for the person, working,
 * unreviewed, recency), then the completed: pinned first, newest `completedAt` on top. `prWaits` — spec/sidebar#pr-line,
 * from the PR list; without it no task ranks by its PR.
 */
export function sidebarTasks(
	tasks: readonly AgentTask[],
	quietRuns = false,
	prWaits: (task: AgentTask) => boolean = () => false
) {
	const priority = (task: AgentTask) =>
			task.status === 'needs-you'
				? 0
				: prWaits(task)
					? 1
					: ['working', 'preparing'].includes(task.status)
						? 2
						: task.hasUnreviewedChanges
							? 3
							: 4,
		finished = (task: AgentTask) => task.status === 'completed',
		closed = (task: AgentTask) => task.completedAt ?? task.updatedAt ?? '';
	return personTasks(tasks, quietRuns).sort(
		(a, b) =>
			Number(finished(a)) - Number(finished(b)) ||
			// spec/tasks#task-later: a put-off task stands after those that go on.
			(finished(a) ? 0 : Number(!!a.later) - Number(!!b.later)) ||
			Number(!!b.pinned) - Number(!!a.pinned) ||
			(finished(a)
				? closed(b).localeCompare(closed(a))
				: priority(a) - priority(b) || (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '')) ||
			a.id.localeCompare(b.id)
	);
}

/** spec/tasks#delete-task: the tasks deleting `root` deletes with it — its crew workers and every task under it by `parentTaskId`. */
export function taskDescendants(
	root: { projectId: string; id: string },
	tasks: readonly AgentTask[]
): AgentTask[] {
	const own = tasks.filter((task) => task.projectId === root.projectId),
		found: AgentTask[] = [],
		seen = new Set([root.id]);
	for (let parents = [root.id]; parents.length;) {
		const next = own.filter(
			(task) =>
				!seen.has(task.id) &&
				(parents.includes(task.parentTaskId ?? '') || parents.includes(task.crewTaskId ?? ''))
		);
		for (const task of next) {
			seen.add(task.id);
			found.push(task);
		}
		parents = next.map((task) => task.id);
	}
	return found;
}

export type CrewWorkerRow = {
	task: AgentTask;
	name: string;
	depth: number;
	provider: AgentTask['provider'];
	role: CrewSpecAgent['role'];
	/** spec/sidebar#crew-card: an Auto worker that was dismissed stays as a quiet row with its `+N −M`. */
	dismissed: boolean;
	/** spec/reviews#surfaces: a reviewer of the task's own review (not a crew's reviewer). */
	reviewer?: true;
};
/** Worker rows of a foreman card in tree order with the agent name as prefix and lead depth (spec/crew-templates-and-editor#after-launch, spec/crew#subordinates). */
export function crewWorkerRows(foreman: AgentTask, tasks: readonly AgentTask[]): CrewWorkerRow[] {
	// spec/reviews#surfaces: a task's reviewers are its rows like a crew's workers; a solo task shows its current review's.
	const spec = foreman.crew ?? foreman.reviewCrew;
	if (!spec) return [];
	const current = foreman.crew ? null : new Set(spec.root.checkedBy);
	// spec/reviews#surfaces: under a crew's card too, only the current review's reviewers have rows; earlier reviews' reviewers stay in the spec, unchecked.
	const earlier = new Set(
		foreman.crew
			? spec.root.agents
					.filter((agent) => isTaskReviewAgent(agent) && !spec.root.checkedBy.includes(agent.id))
					.map((agent) => agent.id)
			: []
	);
	const workers = tasks.filter(
		(task) =>
			task.crewTaskId === foreman.id &&
			(!current || current.has(task.crewNodeId ?? '')) &&
			!earlier.has(task.crewNodeId ?? '')
	);
	const rows: CrewWorkerRow[] = [];
	const visit = (agent: CrewSpecAgent, depth: number) => {
		for (const child of agent.agents) {
			for (const task of workers
				.filter((task) => task.crewNodeId === child.id)
				.sort((a, b) => (a.updatedAt ?? '').localeCompare(b.updatedAt ?? '')))
				rows.push({
					task,
					// spec/sidebar#crew-card: an Auto worker's row is `{role} · {part}`; spec/reviews#surfaces: a reviewer's is its own name (`Codex 2`).
					name:
						foreman.auto && !isTaskReviewAgent(child)
							? autoRoleLabel(foreman.auto, child)
							: child.name,
					depth,
					provider: task.provider ?? child.provider,
					role: child.role,
					dismissed: !!foreman.auto && task.status === 'completed',
					...(isTaskReviewAgent(child) ? { reviewer: true as const } : {}),
				});
			visit(child, depth + 1);
		}
	};
	visit(spec.root, 0);
	for (const task of workers.filter((task) => !rows.some((row) => row.task.id === task.id)))
		rows.push({
			task,
			name: findSpecAgent(spec.root, task.crewNodeId ?? '')?.name ?? task.title,
			depth: 0,
			provider: task.provider,
			role: findSpecAgent(spec.root, task.crewNodeId ?? '')?.role ?? 'developer',
			dismissed: !!foreman.auto && task.status === 'completed',
		});
	return rows;
}
/** Sidebar label of a worker anywhere else: `<agent> · <part>` (spec/crew-templates-and-editor#after-launch). */
export function crewTaskLabel(task: AgentTask, tasks: readonly AgentTask[]): string {
	if (!task.crewTaskId || !task.crewNodeId) return task.title;
	const foreman = tasks.find(
		(item) => item.id === task.crewTaskId && item.projectId === task.projectId
	);
	const spec = foreman?.crew ?? foreman?.reviewCrew,
		node = spec ? findSpecAgent(spec.root, task.crewNodeId) : null,
		name = node
			? foreman?.auto && !isTaskReviewAgent(node)
				? autoRoleLabel(foreman.auto, node)
				: node.name
			: undefined;
	return name ? `${name} · ${task.title}` : task.title;
}
import { findSpecAgent, type CrewSpecAgent } from './crew';
import { autoRoleLabel } from './auto';
import { isTaskReviewAgent } from './crew-compose';
/** spec/sidebar#open-last: what was open when the app last ran — a project (or `*`, All projects) and, inside it, a task. */
export type SidebarSelection = { project: string; task?: string };
export const isSidebarSelection = (value: unknown): value is SidebarSelection =>
	isRecord(value) &&
	(value.project === '*' || isId(value.project)) &&
	(value.task === undefined || (isId(value.task) && value.project !== '*')) &&
	Object.keys(value).every((key) => key === 'project' || key === 'task');
