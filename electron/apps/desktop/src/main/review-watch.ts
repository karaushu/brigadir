import {
	agentReviewLists,
	type AgentTask,
	type CrewTurnMarker,
	type PRAgentReview,
	type PRReviewDraft,
	type PullRequestSummary,
	type TaskKey,
} from '@brigadir/core';

/**
 * spec/pull-requests-and-ci#review-watch: a review task whose switch `Watch new commits` is on reviews each new head of its PR. Main reads
 * the PR list of each watched PR's repo every minute (the panel's cached read), and hands a new head to the review task once its agent is
 * idle: the new commits since the head it reviewed, and its comments so far so it does not repeat them.
 */
export type ReviewWatchDeps = {
	/** The project's live review tasks (`prReview.mode = review`, not archived) — all projects when no project is given. */
	reviewTasks(projectId?: string): Promise<AgentTask[]>;
	/** The task as it is now; null — gone. */
	task(key: TaskKey): Promise<AgentTask | null>;
	review(task: AgentTask): Promise<PRReviewDraft>;
	note(task: AgentTask, patch: Partial<PRAgentReview>): Promise<unknown>;
	/** The PR from the last list read of its repo (cached); null — not read or not found. */
	pullRequest(task: AgentTask): Promise<PullRequestSummary | null>;
	/** Fetches the PR's head into `refs/brigadir-v2/pr/N`; the merge base with its base branch. */
	prepare(task: AgentTask): Promise<{ base: string }>;
	/** Sends the prompt as a turn of the task; false — it could not take it now. */
	send(task: AgentTask, text: string, marker: CrewTurnMarker): Promise<boolean>;
	/** Pull requests module on. */
	enabled(): boolean;
};
/** The agent is between turns and nothing waits for the person: a new turn may start. */
const idleStatuses = new Set<AgentTask['status']>(['done', 'interrupted', 'completed']);
const keyOf = (key: TaskKey) => `${key.projectId}/${key.id}`;
/** The prompt lists at most this many comments. */
export const watchPromptComments = 100;

export function reviewWatchPrompt(input: {
	pr: number;
	from: string;
	to: string;
	repo: string;
	base: string;
	worktree: boolean;
	comments: { path: string; line: number; startLine: number | null; inPR: boolean; body: string }[];
}): string {
	const ref = `refs/brigadir-v2/pr/${input.pr}`;
	const lines = input.comments
		.slice(0, watchPromptComments)
		.map(
			(item) =>
				`- ${item.path}:${item.startLine && item.startLine < item.line ? `${item.startLine}-` : ''}${item.line} (${item.inPR ? 'in the PR' : 'draft'}): ${(item.body.split('\n')[0] ?? '').slice(0, 200)}`
		);
	return [
		`Pull request #${input.pr} got new commits: ${input.from.slice(0, 12)}..${input.to.slice(0, 12)}. The new head is fetched as ${ref} in the repo ${input.repo}.`,
		`Review only what changed since your last review: git -C ${input.repo} diff ${input.from} ${ref}. If ${input.from.slice(0, 12)} is not an ancestor of the new head, the branch was rewritten: review the whole change again (git -C ${input.repo} diff ${input.base} ${ref}).`,
		...(input.worktree
			? [
					`Bring your worktree to the new head before you run anything in it: git -C ${input.repo} merge --ff-only ${ref}, or rebase your own commits onto it.`,
				]
			: []),
		...(lines.length ? ['Your comments so far — do not repeat them:', ...lines] : []),
		'Leave each new finding with pr_comment.',
	].join('\n');
}

/** The findings of the PR's agent so far: what it posted and its drafts. */
export function agentComments(review: PRReviewDraft, taskId: string) {
	return [
		...(review.posted ?? []).map((item) => ({ ...item, inPR: true })),
		...review.drafts.map((item) => ({ ...item, inPR: false })),
	].filter((item) => item.taskId === taskId);
}
/** spec/pull-requests-and-ci#pr-agent: `Review again` in the same conversation — what is new since the last review, else the same head once more. */
export function reviewAgainPrompt(
	input: Omit<Parameters<typeof reviewWatchPrompt>[0], 'from'> & { from: string | null }
): string {
	const first =
		'Go through your earlier findings first: say which are fixed, which are still open and which the person should decide.';
	if (input.from && input.from !== input.to)
		return `${reviewWatchPrompt({ ...input, from: input.from })}\n${first}`;
	const ref = `refs/brigadir-v2/pr/${input.pr}`,
		read = `git -C ${input.repo} diff ${input.base} ${ref}`;
	return input.from
		? `Review pull request #${input.pr} again. Its head has not changed since your last review (${input.to.slice(0, 12)}). ${first} Then look at the whole change once more for what you missed: ${read}. Leave each new finding with pr_comment. Do not change code.`
		: `Review pull request #${input.pr}. Its head is fetched as ${ref} in the repo ${input.repo}: read the change with ${read}, the changed files and the existing review threads. Leave each finding on its lines with pr_comment. Do not change code.`;
}

export class ReviewWatch {
	private watched: Map<string, TaskKey> | null = null;
	private running: Promise<void> | null = null;
	private timer: NodeJS.Timeout | null = null;
	constructor(private deps: ReviewWatchDeps) {}
	start(everyMs = 60_000) {
		if (this.timer) return;
		this.timer = setInterval(() => void this.tick(), everyMs);
		this.timer.unref?.();
	}
	stop() {
		if (this.timer) clearInterval(this.timer);
		this.timer = null;
	}
	/** The switch changed for a task: it joins or leaves the watched set at once. */
	note(key: TaskKey, watch: boolean) {
		if (!this.watched) return;
		if (watch) this.watched.set(keyOf(key), { projectId: key.projectId, id: key.id });
		else this.watched.delete(keyOf(key));
	}
	/** Found once: the review tasks whose PR file has the switch on for them. */
	private async scan(): Promise<Map<string, TaskKey>> {
		const found = new Map<string, TaskKey>();
		for (const task of await this.deps.reviewTasks().catch(() => [])) {
			const review = await this.deps.review(task).catch(() => null);
			if (review?.agentReview?.watch && review.agentReview.taskId === task.id)
				found.set(keyOf(task), { projectId: task.projectId, id: task.id });
		}
		return found;
	}
	/** One pass; a pass while another runs waits for it. */
	tick(): Promise<void> {
		if (this.running) return this.running;
		this.running = this.pass().finally(() => {
			this.running = null;
		});
		return this.running;
	}
	private async pass() {
		if (!this.deps.enabled()) return;
		this.watched ??= await this.scan();
		for (const [id, key] of [...this.watched]) {
			try {
				if (!(await this.check(key))) this.watched.delete(id);
			} catch {
				/* A failed read waits for the next minute. */
			}
		}
	}
	/** false — the task watches no more (gone, archived, switched off, merged or closed). */
	private async check(key: TaskKey): Promise<boolean> {
		const task = await this.deps.task(key);
		if (!task || task.archived || task.prReview?.mode !== 'review' || task.transport === 'terminal')
			return false;
		const review = await this.deps.review(task),
			own = review.agentReview;
		if (own?.supervisor) return false;
		if (!own || own.taskId !== task.id || !own.watch) return false;
		const pr = await this.deps.pullRequest(task);
		if (!pr) return true;
		if (pr.state === 'MERGED' || pr.state === 'CLOSED') {
			await this.deps.note(task, { watch: false });
			return false;
		}
		if (!pr.headSha || pr.headSha === own.head) return true;
		// Nothing to compare with: the head is the one reviewed from now on.
		if (!own.head) {
			await this.deps.note(task, { head: pr.headSha });
			return true;
		}
		if (!idleStatuses.has(task.status)) return true;
		const { base } = await this.deps.prepare(task);
		const lists = agentReviewLists(review, task.id);
		const text = reviewWatchPrompt({
			pr: pr.number,
			from: own.head,
			to: pr.headSha,
			repo: task.prReview.repo ?? '.',
			base,
			worktree: task.launch?.isolation === 'worktree',
			comments: [
				...lists.posted.map((item) => ({ ...item, inPR: true })),
				...lists.waiting.map((item) => ({ ...item, inPR: false })),
			],
		});
		const marker: CrewTurnMarker = {
			kind: 'pr-commits',
			pr: pr.number,
			from: own.head,
			to: pr.headSha,
		};
		if (await this.deps.send(task, text, marker)) await this.deps.note(task, { head: pr.headSha });
		return true;
	}
}
