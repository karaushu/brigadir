import {
	autonomyCIFixes,
	ciFixPrompt,
	isGitScope,
	taskReviewCommentState,
	type AutonomyAnswerer,
	type AutonomyLevel,
	type AutonomyPoint,
	type CIRunDetail,
	type EventRecord,
	type PRCheck,
	type PRRef,
	type ReviewComment,
	type Scope,
	type SessionEvent,
	type TaskReview,
} from '@brigadir/core';
import {
	checkRunId,
	pullRequestBodyLimit,
	pullRequestRepository,
	type Forge,
} from '@brigadir/forge';
import { gitText } from '@brigadir/git';

/** spec/autonomy#pull-request: the host's sections of a pull request's description sit between these markers, after the agent's text. */
export const sectionsStart = '<!-- brigadir:autonomy -->',
	sectionsEnd = '<!-- /brigadir:autonomy -->';
/** spec/autonomy#ci: how often the host reads the checks while a run goes, and how long it looks for runs after a push may have happened. */
export const ciPollMs = 30_000,
	ciWatchMs = 10 * 60_000;

export type AutonomyForge = Pick<
	Forge,
	| 'details'
	| 'ciRun'
	| 'pullRequest'
	| 'repository'
	| 'pullRequestBody'
	| 'editPullRequestBody'
	| 'markReady'
>;
export type AutonomyPullRequestDeps = {
	forge: AutonomyForge;
	records(): readonly EventRecord[];
	emit(event: SessionEvent): Promise<void>;
	/** The task's open and past pull requests by repo (`task.pullRequests`). */
	pullRequests(): Record<string, PRRef>;
	/** The task's repos now. */
	scopes(): readonly Scope[];
	/** spec/autonomy#points: who answers the point for this task now; the level it runs at. */
	answer(point: AutonomyPoint): Promise<AutonomyAnswerer>;
	level(): AutonomyLevel;
	/** The task's agent as the rows name it (`Codex`). */
	agentName(): string;
	/** A turn of the task's agent runs now. */
	busy(): boolean;
	stopping(): boolean;
	/** The task's last review before the pull request, if any, and its findings. */
	review(): TaskReview | null;
	findings(reviewId: string): Promise<ReviewComment[]>;
	/** The pull request the host found, through the same path as main's forge refresh (spec/reviews#agent-pr). */
	record(scopeId: string, pr: PRRef): Promise<void>;
	/** A prompt to the task's agent, queued behind its turn. */
	prompt(text: string, attempt: number): Promise<void>;
};

const oneLine = (value: string, limit: number) => {
	const line = value.replace(/\s+/g, ' ').trim();
	return line.length > limit ? `${line.slice(0, limit - 1)}…` : line;
};
/** spec/autonomy#pull-request: how a finding ended, as the `Review` section says it. */
export function findingEnd(comment: ReviewComment): string {
	const marks = comment.review as (ReviewComment['review'] & { acceptedBy?: unknown }) | undefined;
	const state = taskReviewCommentState({
		...(marks ? { review: marks } : {}),
		...(comment.replies ? { replies: comment.replies } : {}),
		resolved: comment.resolvedVersion === comment.version,
	});
	if (state === 'accepted')
		return marks?.acceptedBy === 'arbiter' ? 'accepted by the arbiter' : 'accepted';
	if (state === 'fixed' || state === 'resolved') return 'fixed';
	if (state === 'new') return 'open (brought in by a fix)';
	return state;
}
const reviewOutcome: Partial<Record<TaskReview['state'], string>> = {
	passed: 'passed',
	accepted: 'accepted',
	stopped: 'stopped by the person',
	failed: 'did not run',
	outdated: 'outdated',
	yours: 'waits for the person',
};
/** spec/autonomy#pull-request: the `Review` section — the reviewer, the rounds and each finding with its end. */
export function reviewSection(
	review: TaskReview | null,
	findings: readonly ReviewComment[]
): string {
	const lines = ['## Review', ''];
	if (!review) {
		lines.push('No review before the pull request ran.');
		return lines.join('\n');
	}
	const reviewers = review.reviewers.length ? review.reviewers.join(', ') : 'No reviewer';
	lines.push(
		`${reviewers} · ${review.round} ${review.round === 1 ? 'round' : 'rounds'} · ${reviewOutcome[review.state] ?? review.state}`
	);
	if (review.state === 'failed' && review.failure) lines.push('', oneLine(review.failure, 300));
	if (findings.length) {
		lines.push('');
		for (const finding of findings) {
			const at = finding.anchor?.path ? `\`${finding.anchor.path}:${finding.anchor.start}\` ` : '';
			lines.push(`- ${at}${oneLine(finding.text, 240)} — ${findingEnd(finding)}`);
		}
	} else if (review.state === 'passed') lines.push('', 'No findings.');
	return lines.join('\n');
}
/** spec/autonomy#pull-request: `Decided without you` — every decision of the task, oldest first, one line each with who decided. */
export function decisionsSection(records: readonly EventRecord[], agent: string): string {
	const who = { host: 'Brigadir', arbiter: 'the arbiter', agent } as const;
	const lines = records.flatMap(({ event }) => {
		if (event.kind !== 'autonomy.decided') return [];
		if (event.ref.kind === 'decision')
			return [
				`- **${oneLine(event.ref.topic, 200)}**: ${oneLine(event.ref.decision, 600)} Why: ${oneLine(event.ref.reason, 400)} — ${who[event.by]}`,
			];
		return [`- ${oneLine(event.summary, 500)} — ${who[event.by]}`];
	});
	return ['## Decided without you', '', ...(lines.length ? lines : ['Nothing yet.'])].join('\n');
}
/**
 * spec/autonomy#pull-request: the description with the host's sections — the agent's own text kept, the sections between the markers
 * replaced (or added after it). Sections that would pass GitHub's limit lose their last lines.
 */
export function withSections(body: string, sections: string): string {
	const start = body.indexOf(sectionsStart),
		end = start < 0 ? -1 : body.indexOf(sectionsEnd, start);
	const own =
		start < 0
			? body.trimEnd()
			: `${body.slice(0, start).trimEnd()}${end < 0 ? '' : body.slice(end + sectionsEnd.length).replace(/^\s*\n?/, '\n\n')}`.trimEnd();
	const room = pullRequestBodyLimit - own.length - sectionsStart.length - sectionsEnd.length - 8;
	let text = sections;
	if (text.length > room) {
		const cut = text.slice(0, Math.max(0, room - 40));
		text = `${cut.slice(0, cut.lastIndexOf('\n'))}\n- …`;
	}
	if (room < 40) return own;
	return `${own ? `${own}\n\n` : ''}${sectionsStart}\n${text}\n${sectionsEnd}\n`;
}

type FailedRun = { runId: number; check: PRCheck };
type Watched = { scopeId: string; pr: PRRef; cwd: string };

/**
 * spec/autonomy#pull-request, spec/autonomy#ci: a task host's side of the pull request at a level that gives it to the agent — the PR the
 * agent opened (found after its turns, journaled as a decision, ready for review), the two sections of its description, and the CI watch
 * that hands failed runs to the agent twice per pull request before they go to the person.
 */
export class AutonomyPullRequests {
	private writing: Promise<void> = Promise.resolve();
	private describeTimer: NodeJS.Timeout | null = null;
	private ciTimer: NodeJS.Timeout | null = null;
	private watchUntil = 0;
	private reading = false;
	private closed = false;
	constructor(private deps: AutonomyPullRequestDeps) {}

	/** The host started: a pull request that was open before keeps its CI watch. */
	start() {
		if (this.openPullRequests().length) this.watch(ciPollMs);
	}
	close() {
		this.closed = true;
		if (this.describeTimer) clearTimeout(this.describeTimer);
		if (this.ciTimer) clearTimeout(this.ciTimer);
		this.describeTimer = this.ciTimer = null;
	}
	/** Each journaled event of the task: the points that rewrite the description or read the checks. */
	observe(event: SessionEvent) {
		if (this.closed) return;
		if (
			(event.kind === 'task-review.finished' && event.point === 'pre-pr') ||
			event.kind === 'autonomy.decided'
		)
			this.describe();
		if (event.kind === 'turn.completed' || event.kind === 'session.failed') {
			void this.findOpened().catch(() => {});
			// The turn may have pushed: the runs of the new commit take a moment to show.
			this.watch(5_000);
		}
		// spec/autonomy#ci: the person answered a failure the host gave them; the watch reads the checks again.
		if (this.personAnswered(event)) this.watch(5_000);
	}
	/**
	 * spec/autonomy#pull-request: a new open pull request recorded on the task. One the app did not open is, at a level that gives the
	 * pull request to the agent, the agent's: journaled as a decision, made ready for review if it opened as a draft, described, and watched.
	 */
	async recorded(scopeId: string, pr: PRRef, known: PRRef | null, fromApp = false) {
		if (this.closed || pr.state !== 'OPEN' || known?.number === pr.number) return;
		this.watch(5_000);
		this.describe();
		// The person's own pull request from the New PR dialog: watched and described, not the agent's decision.
		if (fromApp) return;
		if ((await this.deps.answer('pullRequest')) !== 'agent') return;
		if (this.opened(scopeId, pr.number)) return;
		const cwd = this.cwd(scopeId),
			repository = pullRequestRepository(pr.url);
		if (cwd && repository)
			try {
				const read = await this.deps.forge.pullRequestBody(cwd, repository, pr.number);
				if (read.draft) await this.deps.forge.markReady(cwd, read.id);
			} catch {
				/* GitHub could not be reached: the PR stays as the agent opened it. */
			}
		await this.deps.emit({
			kind: 'autonomy.decided',
			point: 'pullRequest',
			by: 'agent',
			level: this.deps.level(),
			summary: `pull request #${pr.number} opened by ${this.deps.agentName()}`,
			ref: { kind: 'pullRequest', id: String(pr.number), scopeId, url: pr.url },
		});
	}
	/** spec/autonomy#pull-request: rewrite the sections of every open pull request of the task, once for a burst of changes. */
	describe() {
		if (this.closed) return;
		if (this.describeTimer) clearTimeout(this.describeTimer);
		this.describeTimer = setTimeout(() => {
			this.describeTimer = null;
			this.writing = this.writing.then(() => this.writeAll()).catch(() => {});
		}, 500);
		this.describeTimer.unref();
	}
	/** Resolves when the pending description writes are done (tests, the host's stop). */
	async settled() {
		if (this.describeTimer) {
			clearTimeout(this.describeTimer);
			this.describeTimer = null;
			this.writing = this.writing.then(() => this.writeAll()).catch(() => {});
		}
		await this.writing;
	}
	private async writeAll() {
		if (this.closed || this.deps.stopping()) return;
		if ((await this.deps.answer('pullRequest')) !== 'agent') return;
		const open = this.openPullRequests();
		if (!open.length) return;
		const review = this.deps.review(),
			findings = review ? await this.deps.findings(review.id).catch(() => []) : [];
		const sections = `${reviewSection(review, findings)}\n\n${decisionsSection(this.deps.records(), this.deps.agentName())}`;
		for (const { pr, cwd } of open) {
			const repository = pullRequestRepository(pr.url);
			if (!repository) continue;
			try {
				const read = await this.deps.forge.pullRequestBody(cwd, repository, pr.number),
					next = withSections(read.body, sections);
				if (next !== read.body)
					await this.deps.forge.editPullRequestBody(cwd, repository, pr.number, next);
			} catch {
				/* The next review end or decision writes the sections again. */
			}
		}
	}

	// ── the pull request the agent opened ──────────────────────────────────────

	private opened(scopeId: string, number: number) {
		return this.deps
			.records()
			.some(
				({ event }) =>
					event.kind === 'autonomy.decided' &&
					event.ref.kind === 'pullRequest' &&
					event.ref.id === String(number) &&
					(event.ref.scopeId === undefined || event.ref.scopeId === scopeId)
			);
	}
	/**
	 * spec/autonomy#pull-request: after a turn that may have opened the pull request — the review before it ended `passed` or `accepted` —
	 * the host looks for an open pull request of the task's branch in each repo that has none recorded, so the agent's PR is known
	 * without the window's refresh.
	 */
	private async findOpened() {
		if (this.closed || this.deps.stopping() || this.deps.busy()) return;
		const review = this.deps.review();
		if (!review || (review.state !== 'passed' && review.state !== 'accepted')) return;
		if ((await this.deps.answer('pullRequest')) !== 'agent') return;
		const recorded = this.deps.pullRequests();
		for (const scope of this.deps.scopes()) {
			if (scope.available === false || !isGitScope(scope)) continue;
			if (recorded[scope.id]?.state === 'OPEN') continue;
			const branch = await gitText(scope.path, ['symbolic-ref', '--short', 'HEAD']).catch(
					() => null
				),
				origin = await gitText(scope.path, ['remote', 'get-url', 'origin']).catch(() => null);
			if (!branch || !origin) continue;
			const repository = await this.deps.forge.repository(scope.path, origin).catch(() => null),
				pr = repository
					? await this.deps.forge.pullRequest(scope.path, repository, branch).catch(() => null)
					: null;
			if (pr?.state === 'OPEN' && recorded[scope.id]?.number !== pr.number && !this.closed)
				await this.deps.record(scope.id, pr).catch(() => {});
		}
	}

	// ── CI (spec/autonomy#ci) ──────────────────────────────────────────────────

	private openPullRequests(): Watched[] {
		return Object.entries(this.deps.pullRequests()).flatMap(([scopeId, pr]) => {
			const cwd = pr.state === 'OPEN' ? this.cwd(scopeId) : null;
			return cwd ? [{ scopeId, pr, cwd }] : [];
		});
	}
	private cwd(scopeId: string) {
		const scope = this.deps.scopes().find((item) => item.id === scopeId);
		return scope && scope.available !== false ? scope.path : null;
	}
	/** Read the checks after `delay`, and keep looking for runs for a while after it. */
	private watch(delay: number) {
		if (this.closed) return;
		this.watchUntil = Math.max(this.watchUntil, Date.now() + ciWatchMs);
		this.schedule(delay);
	}
	private schedule(delay: number) {
		if (this.closed) return;
		if (this.ciTimer) clearTimeout(this.ciTimer);
		this.ciTimer = setTimeout(() => {
			this.ciTimer = null;
			void this.readChecks();
		}, delay);
		this.ciTimer.unref();
	}
	/** A turn or a steered message of the person — not a host prompt, not a turn the agent began itself. */
	private personAnswered(event: SessionEvent) {
		return (
			(event.kind === 'turn.started' && !event.crew && event.origin !== 'agent') ||
			(event.kind === 'prompt.steered' && !event.prompt.command.crew)
		);
	}
	/** The runs already handed to the agent or to the person, and this pull request's fixes since the person last answered. */
	private ciState(scopeId: string, number: number) {
		const handled = new Set<string>();
		let fixes = new Set<number>(),
			held = false;
		for (const { event } of this.deps.records()) {
			if (this.personAnswered(event) && held) {
				held = false;
				fixes = new Set();
			}
			const ref =
				(event.kind === 'autonomy.decided' || event.kind === 'autonomy.returned') &&
				event.ref?.kind === 'run'
					? event.ref
					: null;
			if (!ref || ref.pr !== number || (ref.scopeId !== undefined && ref.scopeId !== scopeId))
				continue;
			handled.add(ref.id);
			if (event.kind === 'autonomy.decided' && ref.attempt) fixes.add(ref.attempt);
			if (event.kind === 'autonomy.returned') held = true;
		}
		return { handled, fixes: fixes.size, held };
	}
	private async readChecks() {
		if (this.closed || this.reading) return;
		if (this.deps.stopping()) return;
		this.reading = true;
		let again = false;
		try {
			if ((await this.deps.answer('ci')) !== 'agent') return;
			for (const watched of this.openPullRequests())
				if (await this.readPullRequest(watched)) again = true;
		} catch {
			again = true;
		} finally {
			this.reading = false;
			if (!this.closed && (again || Date.now() < this.watchUntil)) this.schedule(ciPollMs);
		}
	}
	/** One pull request's checks; true while a run still goes or a decision waits for the agent's turn to end. */
	private async readPullRequest({ scopeId, pr, cwd }: Watched): Promise<boolean> {
		const repository = pullRequestRepository(pr.url);
		if (!repository) return false;
		const state = this.ciState(scopeId, pr.number);
		if (state.held) return false;
		const details = await this.deps.forge.details(cwd, repository, pr.number);
		if (details.pr.state !== 'OPEN') return false;
		if (details.checks.some((check) => check.bucket === 'pending')) return true;
		const failed = new Map<number, FailedRun>();
		for (const check of details.checks) {
			const runId = check.bucket === 'fail' ? checkRunId(check.link) : null;
			if (runId && !state.handled.has(String(runId)) && !failed.has(runId))
				failed.set(runId, { runId, check });
		}
		if (!failed.size) return false;
		// spec/autonomy#ci: a failure found while the agent's turn runs waits for the turn's end.
		if (this.deps.busy()) return true;
		const runs: { runId: number; detail: CIRunDetail | null; check: PRCheck }[] = [];
		for (const item of failed.values())
			runs.push({
				...item,
				detail: await this.deps.forge.ciRun(cwd, repository, item.runId, null).catch(() => null),
			});
		const level = this.deps.level();
		if (state.fixes >= autonomyCIFixes) {
			// spec/autonomy#ci: two fixes did not make the checks pass; the failure goes to the person.
			for (const run of runs)
				await this.deps.emit({
					kind: 'autonomy.returned',
					point: 'ci',
					level,
					reason: 'ci-failed',
					ref: this.runRef(scopeId, pr, run),
				});
			return false;
		}
		const attempt = state.fixes + 1,
			texts: string[] = [];
		for (const run of runs) {
			await this.deps.emit({
				kind: 'autonomy.decided',
				point: 'ci',
				by: 'agent',
				level,
				summary: `CI fix ${attempt} of ${autonomyCIFixes} · ${oneLine(this.workflow(run), 200)}`,
				ref: { ...this.runRef(scopeId, pr, run), attempt },
			});
			texts.push(this.fixText(pr, run));
		}
		await this.deps.prompt(texts.join('\n\n'), attempt);
		return false;
	}
	private workflow(run: { detail: CIRunDetail | null; check: PRCheck }) {
		return run.detail?.run.workflow || run.check.name;
	}
	private runRef(
		scopeId: string,
		pr: PRRef,
		run: { runId: number; detail: CIRunDetail | null; check: PRCheck }
	) {
		const url = run.detail?.run.link ?? run.check.link;
		return {
			kind: 'run' as const,
			id: String(run.runId),
			scopeId,
			pr: pr.number,
			workflow: oneLine(this.workflow(run), 200),
			...(/^https:\/\/\S+$/.test(url) && url.length <= 2000 ? { url } : {}),
		};
	}
	/** spec/autonomy#ci: the text of `Agent fixes it`, with the push to the pull request's branch. */
	private fixText(pr: PRRef, run: { runId: number; detail: CIRunDetail | null; check: PRCheck }) {
		const detail = run.detail,
			job = detail?.jobs.find((item) => item.state === 'fail') ?? null;
		if (detail && job)
			return ciFixPrompt(
				detail,
				job,
				job.steps.find((step) => step.state === 'fail') ?? null,
				'agent'
			).text;
		return `The check "${run.check.name}" failed on pull request #${pr.number} (${pr.head}). Read its failed log with \`gh run view ${run.runId} --log-failed\`, find the cause and fix it. Fix it, then commit and push to the pull request's branch.`;
	}
}
