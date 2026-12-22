import {
	tasksWithWaitingPR,
	type AgentTask,
	type PullRequestSummary,
	type PullRequestsSnapshot,
	type TaskKey,
} from '@brigadir/core';

/**
 * spec/notifications-slack-notes-and-schedules#dock-badge: which tasks have a PR that waits for the person, for the Dock badge. It keeps the last
 * PR lists main read and matches them to the tasks after a list read, an event that may change a task's status
 * (`refresh`) and a window's read of the workspace (`tasks`).
 */
export type PRAttentionDeps = {
	enabled(): boolean;
	/** The tasks with their live status. */
	tasks(): Promise<readonly AgentTask[]>;
	waiting(tasks: readonly TaskKey[]): void;
};

export class PRAttention {
	/** Project → repo → its last PRs. */
	private lists = new Map<string, Map<string, PullRequestSummary[]>>();
	private timer: NodeJS.Timeout | null = null;
	/** Grows with every match, so a slower, older read of the tasks never replaces a newer one. */
	private revision = 0;
	constructor(
		private deps: PRAttentionDeps,
		private debounceMs = 500
	) {}
	/** A project's list was read; a repo whose read failed keeps its last PRs. */
	read(projectId: string, snapshot: PullRequestsSnapshot) {
		const before = this.lists.get(projectId);
		// GitHub's status could not be read: nothing is known about any repo.
		if (snapshot.auth === 'error') return;
		this.lists.set(
			projectId,
			new Map(
				snapshot.repos.map((repo) => [
					repo.scopeId,
					repo.error ? (before?.get(repo.scopeId) ?? []) : repo.prs,
				])
			)
		);
		this.refresh();
	}
	/** Something that may change the answer: one match after a short quiet. */
	refresh() {
		if (this.timer) return;
		this.timer = setTimeout(() => {
			this.timer = null;
			void this.match();
		}, this.debounceMs);
		this.timer.unref?.();
	}
	/** The tasks were just read for a window: no second read. */
	tasks(tasks: readonly AgentTask[]) {
		this.revision++;
		this.apply(tasks);
	}
	private async match() {
		const revision = ++this.revision;
		// No PR on any list (or the module is off): no task can wait, so the tasks are not read.
		if (!this.items().length) return this.apply([]);
		const tasks = await this.deps.tasks().catch(() => null);
		if (tasks && revision === this.revision) this.apply(tasks);
	}
	private apply(tasks: readonly AgentTask[]) {
		this.deps.waiting(
			tasksWithWaitingPR(tasks, this.items()).map(({ projectId, id }) => ({ projectId, id }))
		);
	}
	private items() {
		if (!this.deps.enabled()) this.lists.clear();
		return [...this.lists].flatMap(([projectId, repos]) =>
			[...repos.values()].flatMap((prs) => prs.map((pr) => ({ projectId, pr })))
		);
	}
}
