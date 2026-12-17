import type { PullRequestsSnapshot } from '@brigadir/core';

/**
 * spec/pull-requests-and-ci#pr-watch: main's one reader of GitHub's PR lists. Once a minute, window or not, it reads each project's list through
 * the cached read (its unchanged check makes a quiet repo free), hands every successful read to the bots' triggers and announces a list that
 * changed to the windows, which read it again through the cache.
 */
export type PRWatchDeps = {
	enabled(): boolean;
	projects(): Promise<string[]>;
	list(projectId: string): Promise<PullRequestsSnapshot>;
	/** Every successful read, changed or not: the triggers compare it with their baseline. */
	read(projectId: string, snapshot: PullRequestsSnapshot): Promise<void> | void;
	/** The project's list differs from its last read. */
	changed(projectId: string): void;
};

/** What a window shows of a project's list: a change in any of it is announced. */
export function listSignature(snapshot: PullRequestsSnapshot) {
	return JSON.stringify([
		snapshot.auth,
		snapshot.viewer,
		snapshot.repos.map((repo) => [
			repo.scopeId,
			repo.label ?? null,
			repo.repository?.url ?? null,
			repo.error,
			repo.limit ?? null,
			repo.partial ?? false,
			repo.prs,
		]),
	]);
}

export class PRWatch {
	private last = new Map<string, string>();
	private running: Promise<void> | null = null;
	private timers: NodeJS.Timeout[] = [];
	constructor(private deps: PRWatchDeps) {}
	start(everyMs = 60_000, firstMs = 5_000) {
		if (this.timers.length) return;
		const first = setTimeout(() => void this.tick(), firstMs),
			every = setInterval(() => void this.tick(), everyMs);
		first.unref?.();
		every.unref?.();
		this.timers = [first, every];
	}
	stop() {
		for (const timer of this.timers) clearTimeout(timer);
		this.timers = [];
	}
	/** One round; a round due while another runs is let go. */
	tick(): Promise<void> {
		if (this.running) return this.running;
		this.running = this.round().finally(() => {
			this.running = null;
		});
		return this.running;
	}
	private async round() {
		if (!this.deps.enabled()) return;
		const projects = await this.deps.projects().catch((): string[] => []);
		for (const id of [...this.last.keys()]) if (!projects.includes(id)) this.last.delete(id);
		for (const projectId of projects) {
			if (!this.deps.enabled()) return;
			let snapshot: PullRequestsSnapshot;
			try {
				snapshot = await this.deps.list(projectId);
			} catch {
				continue;
			}
			try {
				await this.deps.read(projectId, snapshot);
			} catch {
				/* The triggers keep their last state. */
			}
			const signature = listSignature(snapshot);
			if (this.last.get(projectId) === signature) continue;
			this.last.set(projectId, signature);
			this.deps.changed(projectId);
		}
	}
}
