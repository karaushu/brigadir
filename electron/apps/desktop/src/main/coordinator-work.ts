import {
	coordinatorWorkText,
	fileOverlaps,
	goalsText,
	type AgentTask,
	type CoordinatorDecision,
	type CoordinatorWork,
	type EventRecord,
	type Goal,
	type OrderCard,
	type TaskFiles,
	type TaskKey,
	type TaskOverlap,
} from '@brigadir/core';

type Deps = {
	tasks(): Promise<AgentTask[]>;
	/** What the task changed so far and where; null — nothing to compare. */
	files(task: AgentTask): Promise<Pick<TaskFiles, 'files' | 'folders'> | null>;
	/** The task's journal after this number. */ records(
		task: TaskKey,
		afterSeq: number
	): Promise<readonly EventRecord[]>;
	/** The orders set in the coordinators' chats. */
	orders(): Promise<{ chat: string; card: OrderCard }[]>;
	/** The open goals of a project, `*` — of all. */ goals(scope: string): Promise<Goal[]>;
};
const compared = 20;
/** spec/coordinator#shared-files, spec/coordinator#decided-itself: read when a coordinator is on the screen or answers. */
export class CoordinatorWorks {
	/** A task's decisions and the journal's last number read, so a journal is read once. */
	private decided = new Map<string, { seq: number; list: CoordinatorDecision[] }>();
	constructor(private deps: Deps) {}
	private open(tasks: readonly AgentTask[], project: string) {
		return tasks.filter(
			(task) =>
				task.projectId === project &&
				!task.archived &&
				!task.crewTaskId &&
				task.status !== 'backlog' &&
				task.status !== 'completed'
		);
	}
	private async overlaps(tasks: readonly AgentTask[], project: string): Promise<TaskOverlap[]> {
		const open = this.open(tasks, project)
			.sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))
			.slice(0, compared);
		if (open.length < 2) return [];
		const files: TaskFiles[] = [];
		for (const task of open) {
			const found = await this.deps.files(task).catch(() => null);
			if (found?.files.length) files.push({ id: task.id, title: task.title, ...found });
		}
		return fileOverlaps(files);
	}
	private async decisions(task: AgentTask): Promise<CoordinatorDecision[]> {
		const key = { projectId: task.projectId, id: task.id },
			id = `${task.projectId}/${task.id}`,
			known = this.decided.get(id),
			records = await this.deps.records(key, known?.seq ?? 0).catch(() => []);
		const fresh = records.flatMap((record): CoordinatorDecision[] =>
			record.event.kind === 'autonomy.decided'
				? [
						{
							kind: 'autonomy',
							at: record.at,
							task: key,
							title: task.title,
							provider: task.provider ?? null,
							event: record.event,
						},
					]
				: []
		);
		const list = [...(known?.list ?? []), ...fresh];
		this.decided.set(id, { seq: records.at(-1)?.seq ?? known?.seq ?? 0, list });
		return list;
	}
	/** `*` — every project; the shared files are told per project. */
	async read(scope: string, now = Date.now()): Promise<CoordinatorWork> {
		const midnight = new Date(now).setHours(0, 0, 0, 0),
			tasks = await this.deps.tasks(),
			mine = (project: string) => scope === '*' || project === scope,
			recent = tasks.filter(
				(task) =>
					mine(task.projectId) &&
					!task.crewTaskId &&
					task.status !== 'backlog' &&
					Date.parse(task.updatedAt ?? '') >= midnight
			);
		const decided: CoordinatorDecision[] = (
			await this.deps.orders().catch(() => [] as { chat: string; card: OrderCard }[])
		)
			.filter(({ card }) => mine(card.task.projectId))
			.map(({ chat, card }) => ({ kind: 'order', at: card.at, chat, card }));
		for (const task of recent) decided.push(...(await this.decisions(task)));
		return {
			goals: await this.deps.goals(scope).catch(() => []),
			overlaps: scope === '*' ? [] : await this.overlaps(tasks, scope),
			decided: decided
				.filter((item) => Date.parse(item.at) >= midnight)
				.sort((a, b) => b.at.localeCompare(a.at))
				.slice(0, 50),
		};
	}
	/** What the agent is told with each message. */
	async text(scope: string): Promise<string> {
		const tasks = (await this.deps.tasks()).filter((task) => !task.archived),
			projects = scope === '*' ? [...new Set(tasks.map((task) => task.projectId))] : [scope],
			overlaps: TaskOverlap[] = [];
		for (const project of projects) overlaps.push(...(await this.overlaps(tasks, project)));
		return [
			goalsText(await this.deps.goals(scope).catch(() => [])),
			coordinatorWorkText(
				overlaps,
				tasks.filter((task) => projects.includes(task.projectId))
			),
		]
			.filter(Boolean)
			.join('\n');
	}
}
