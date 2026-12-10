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
	/** The repos the task changed: only their pull requests are the agent's (spec/reviews#agent-pr). */
	changed(): Promise<ReadonlySet<string>>;
	/** A prompt to the task's agent, queued behind its turn; it fails when the prompt is not taken. */
	prompt(text: string, marker: { attempt: number; pr: number }): Promise<void>;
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
 * replaced where they stand (or added after the text). A start marker without its end loses only the marker. Sections that would pass
 * GitHub's limit lose their last lines.
 */
export function withSections(body: string, sections: string): string {
	let before = body,
		after = '';
	const start = body.indexOf(sectionsStart),
		end = start < 0 ? -1 : body.indexOf(sectionsEnd, start);
	if (start >= 0 && end >= 0) {
		before = body.slice(0, start);
		after = body.slice(end + sectionsEnd.length);
	} else if (start >= 0)
		before = `${body.slice(0, start)}${body.slice(start + sectionsStart.length)}`;
	before = before.trimEnd();
	after = after.replace(/^[ \t]*\r?\n/, '');
	const room =
		pullRequestBodyLimit -
		before.length -
		after.length -
		sectionsStart.length -
		sectionsEnd.length -
		8;
	if (room < 40) return `${before}${after ? `\n\n${after}` : ''}`;
	let text = sections;
	if (text.length > room) {
		const cut = text.slice(0, room - 40);
		text = `${cut.slice(0, cut.lastIndexOf('\n'))}\n- …`;
	}
	return `${before ? `${before}\n\n` : ''}${sectionsStart}\n${text}\n${sectionsEnd}\n${after}`;
}

type Watched = { scopeId: string; pr: PRRef; cwd: string };
type FailedRun = { runId: number; check: PRCheck; detail: CIRunDetail };
/** What the journal says of one pull request's CI since the person last answered a failure (spec/autonomy#ci). */
type CIState = {
	/** Runs handed to the agent (with the fix they were in) or to the person. */
	handled: Map<string, { attempt: number | null }>;
	/** The fixes the agent had. */
	fixes: number;
	/** A failure waits for the person. */
	held: boolean;
	/** The latest fix: its number and the commit its runs failed on. */
	last: { attempt: number; sha: string | undefined } | null;
	/** When each fix's turn ended. */
	ended: Map<number, number>;
};

/**
 * spec/autonomy#pull-request, spec/autonomy#ci: a task host's side of the pull request at a level that gives it to the agent — the PR the
 * agent opened (found after its turns, journaled as a decision, ready for review), the two sections of its description, and the CI watch
 * that hands failed runs to the agent twice per pull request before they go to the person.
 */
export class AutonomyPullRequests {
	private writing: Promise<void> = Promise.resolve();
	private describeTimer: NodeJS.Timeout | null = null;
	private ciTimer: NodeJS.Timeout | null = null;
	private findTimer: NodeJS.Timeout | null = null;
	private watchUntil = 0;
	/** The last read found a run going or a decision waiting for a turn's end. */
	private active = false;
	private reading = false;
	private closed = false;
	/** Pull requests the agent opened as drafts that GitHub did not mark ready yet (`<scopeId>:<number>`). */
	private readyPending = new Set<string>();
	constructor(private deps: AutonomyPullRequestDeps) {}

	/** The host started: a pull request that was open before keeps its CI watch. */
	start() {
		if (this.openPullRequests().length) this.watch(5_000);
	}
	close() {
		this.closed = true;
		for (const timer of [this.describeTimer, this.ciTimer, this.findTimer])
			if (timer) clearTimeout(timer);
		this.describeTimer = this.ciTimer = this.findTimer = null;
	}
	/** spec/architecture-and-platform#host-lifecycle: the CI watch keeps the host up while a run goes or a push's runs may still come. */
	watching() {
		return !this.closed && this.ciTimer !== null && (this.active || Date.now() < this.watchUntil);
	}
	/** spec/autonomy#ci: a CI failure of an open pull request waits for the person. */
	waitsForPerson() {
		return this.openPullRequests().some(({ scopeId, pr }) => this.ciState(scopeId, pr.number).held);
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
			// The turn's end is journaled before the host is idle: look once it is.
			if (this.findTimer) clearTimeout(this.findTimer);
			this.findTimer = setTimeout(() => {
				this.findTimer = null;
				void this.findOpened().catch(() => {});
			}, 1_000);
			this.findTimer.unref();
			// The turn may have pushed: the runs of the new commit take a moment to show.
			this.watch(5_000);
		}
		// spec/autonomy#ci: the person answered a failure the host gave them; the watch reads the checks again.
		if (this.personAnswered(event)) this.watch(5_000);
	}
	/**
	 * spec/autonomy#pull-request: a new open pull request recorded on the task. One the app did not open, on a repo the task changed, is
	 * at a level that gives the pull request to the agent the agent's: journaled as a decision, made ready for review if it opened as a
	 * draft, described, and watched.
	 */
	async recorded(scopeId: string, pr: PRRef, known: PRRef | null, fromApp = false) {
		if (this.closed || pr.state !== 'OPEN' || known?.number === pr.number) return;
		this.watch(5_000);
		this.describe();
		// The person's own pull request from the New PR dialog: watched and described, not the agent's decision.
		if (fromApp) return;
		if ((await this.deps.answer('pullRequest')) !== 'agent') return;
		if (this.opened(scopeId, pr.number)) return;
		if (!(await this.deps.changed().catch(() => new Set<string>())).has(scopeId)) return;
		this.readyPending.add(`${scopeId}:${pr.number}`);
		await this.makeReady(scopeId, pr);
		await this.deps.emit({
			kind: 'autonomy.decided',
			point: 'pullRequest',
			by: 'agent',
			level: this.deps.level(),
			summary: `pull request #${pr.number} opened by ${this.deps.agentName()}`,
			ref: { kind: 'pullRequest', id: String(pr.number), scopeId, url: pr.url },
		});
	}
	/** spec/autonomy#pull-request: the agent's pull request opens ready for review; a failed try is retried with the next description write. */
	private async makeReady(scopeId: string, pr: PRRef, read?: { id: string; draft: boolean }) {
		const key = `${scopeId}:${pr.number}`,
			cwd = this.cwd(scopeId),
			repository = pullRequestRepository(pr.url);
		if (!this.readyPending.has(key) || !cwd || !repository) return;
		try {
			const state = read ?? (await this.deps.forge.pullRequestBody(cwd, repository, pr.number));
			if (state.draft) await this.deps.forge.markReady(cwd, state.id);
			this.readyPending.delete(key);
		} catch {
			/* GitHub could not be reached: the next write tries again. */
		}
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
		for (const { scopeId, pr, cwd } of open) {
			const repository = pullRequestRepository(pr.url);
			if (!repository) continue;
			try {
				const read = await this.deps.forge.pullRequestBody(cwd, repository, pr.number),
					next = withSections(read.body, sections);
				await this.makeReady(scopeId, pr, read);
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
	 * the host looks for an open pull request of the task's branch in each repo the task changed that has none recorded, so the agent's
	 * PR is known without the window's refresh.
	 */
	private async findOpened() {
		if (this.closed || this.deps.stopping() || this.deps.busy()) return;
		const review = this.deps.review();
		if (!review || (review.state !== 'passed' && review.state !== 'accepted')) return;
		if ((await this.deps.answer('pullRequest')) !== 'agent') return;
		const recorded = this.deps.pullRequests(),
			changed = await this.deps.changed().catch(() => new Set<string>());
		for (const scope of this.deps.scopes()) {
			if (scope.available === false || !isGitScope(scope) || !changed.has(scope.id)) continue;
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
	private ciState(scopeId: string, number: number): CIState {
		const state: CIState = {
			handled: new Map(),
			fixes: 0,
			held: false,
			last: null,
			ended: new Map(),
		};
		const fixes = new Set<number>();
		let turn: number | null = null;
		for (const { event, at } of this.deps.records()) {
			// The person's answer to a failure they were given: two tries again.
			if (this.personAnswered(event) && state.held) {
				state.held = false;
				state.last = null;
				state.ended.clear();
				fixes.clear();
			}
			if (event.kind === 'turn.started')
				turn =
					event.crew?.kind === 'ci-fix' && event.crew.pr === number ? event.crew.attempt : null;
			if ((event.kind === 'turn.completed' || event.kind === 'session.failed') && turn !== null) {
				state.ended.set(turn, Date.parse(at));
				turn = null;
			}
			const ref =
				(event.kind === 'autonomy.decided' || event.kind === 'autonomy.returned') &&
				event.ref?.kind === 'run'
					? event.ref
					: null;
			if (!ref || ref.pr !== number || (ref.scopeId !== undefined && ref.scopeId !== scopeId))
				continue;
			if (event.kind === 'autonomy.returned') {
				state.handled.set(ref.id, { attempt: null });
				state.held = true;
			} else if (ref.attempt) {
				state.handled.set(ref.id, { attempt: ref.attempt });
				fixes.add(ref.attempt);
				state.last = { attempt: ref.attempt, sha: ref.sha };
			}
		}
		state.fixes = fixes.size;
		return state;
	}
	private async readChecks() {
		if (this.closed || this.reading || this.deps.stopping()) return;
		this.reading = true;
		let again = false;
		try {
			if ((await this.deps.answer('ci')) !== 'agent') {
				// The person answers CI at this level: nothing is read, and nothing keeps the host up.
				this.watchUntil = 0;
				return;
			}
			for (const watched of this.openPullRequests())
				try {
					if (await this.readPullRequest(watched)) again = true;
				} catch {
					// One pull request GitHub cannot read now does not hold back the others; it is read again.
					again = true;
				}
		} catch {
			again = true;
		} finally {
			this.reading = false;
			this.active = again;
			if (!this.closed && (again || Date.now() < this.watchUntil)) this.schedule(ciPollMs);
		}
	}
	/** One pull request's checks; true while a run still goes, a decision waits for a turn's end, or a fix may still push. */
	private async readPullRequest({ scopeId, pr, cwd }: Watched): Promise<boolean> {
		const repository = pullRequestRepository(pr.url);
		if (!repository) return false;
		const state = this.ciState(scopeId, pr.number);
		if (state.held) return false;
		const details = await this.deps.forge.details(cwd, repository, pr.number);
		if (details.pr.state !== 'OPEN') {
			// Merged or closed: recorded like the forge refresh records it, so nothing writes to it any more.
			await this.deps.record(scopeId, details.pr).catch(() => {});
			return false;
		}
		if (details.checks.some((check) => check.bucket === 'pending')) return true;
		const failing = new Map<number, PRCheck>();
		for (const check of details.checks) {
			const runId = check.bucket === 'fail' ? checkRunId(check.link, repository) : null;
			if (runId && !failing.has(runId)) failing.set(runId, check);
		}
		if (!failing.size) return false;
		const fresh = [...failing.keys()].filter((id) => !state.handled.has(String(id)));
		// spec/autonomy#ci: a failure found while the agent's turn runs waits for the turn's end.
		if (this.deps.busy()) return true;
		if (fresh.length) {
			const runs = await this.readRuns(cwd, repository, fresh, failing);
			if (!runs) return true;
			// Runs of the commit the last fix was about belong to that fix; a new commit's runs are the next one.
			const sha = runs[0]!.detail.run.sha,
				attempt = state.last && state.last.sha === sha ? state.last.attempt : state.fixes + 1;
			if (attempt > autonomyCIFixes) {
				await this.giveBack(scopeId, pr, runs);
				return false;
			}
			await this.fix(scopeId, pr, repository.name, runs, attempt);
			return false;
		}
		// Every failing run was handed to the agent already. Its fix ended with no new run for the pull request's head: the fix failed.
		const stale = [...failing.keys()].filter(
			(id) => state.handled.get(String(id))?.attempt === state.last?.attempt
		);
		if (!state.last || !stale.length) return false;
		const ended = state.ended.get(state.last.attempt);
		if (ended === undefined || Date.now() - ended < ciWatchMs) return true;
		const runs = await this.readRuns(cwd, repository, stale, failing);
		if (!runs) return true;
		if (state.fixes >= autonomyCIFixes) await this.giveBack(scopeId, pr, runs);
		else await this.fix(scopeId, pr, repository.name, runs, state.fixes + 1);
		return false;
	}
	private async readRuns(
		cwd: string,
		repository: NonNullable<ReturnType<typeof pullRequestRepository>>,
		ids: number[],
		checks: Map<number, PRCheck>
	): Promise<FailedRun[] | null> {
		const runs: FailedRun[] = [];
		for (const runId of ids) {
			const detail = await this.deps.forge.ciRun(cwd, repository, runId, null).catch(() => null);
			// A run GitHub cannot give now is read again on the next pass, before it counts.
			if (!detail) return null;
			runs.push({ runId, check: checks.get(runId)!, detail });
		}
		return runs;
	}
	/** spec/autonomy#ci: the fix's prompt goes first; only a prompt the host took journals its decisions, so a refused one costs no try. */
	private async fix(scopeId: string, pr: PRRef, repo: string, runs: FailedRun[], attempt: number) {
		await this.deps.prompt(runs.map((run) => this.fixText(pr, repo, run)).join('\n\n'), {
			attempt,
			pr: pr.number,
		});
		const level = this.deps.level();
		for (const run of runs)
			await this.deps.emit({
				kind: 'autonomy.decided',
				point: 'ci',
				by: 'agent',
				level,
				summary: `CI fix ${attempt} of ${autonomyCIFixes} · ${oneLine(run.detail.run.workflow || run.check.name, 200)}`,
				ref: { ...this.runRef(scopeId, pr, run), attempt },
			});
	}
	/** spec/autonomy#ci: two fixes did not make the checks pass; each failed run goes to the person. */
	private async giveBack(scopeId: string, pr: PRRef, runs: FailedRun[]) {
		const level = this.deps.level();
		for (const run of runs)
			await this.deps.emit({
				kind: 'autonomy.returned',
				point: 'ci',
				level,
				reason: 'ci-failed',
				ref: this.runRef(scopeId, pr, run),
			});
	}
	private runRef(scopeId: string, pr: PRRef, run: FailedRun) {
		const url = run.detail.run.link || run.check.link,
			sha = run.detail.run.sha;
		return {
			kind: 'run' as const,
			id: String(run.runId),
			scopeId,
			pr: pr.number,
			workflow: oneLine(run.detail.run.workflow || run.check.name, 200),
			...(/^[0-9a-f]{7,64}$/.test(sha) ? { sha } : {}),
			...(/^https:\/\/\S+$/.test(url) && url.length <= 2000 ? { url } : {}),
		};
	}
	/** spec/autonomy#ci: the text of `Agent fixes it` for the pull request's repo, with the push to its branch. */
	private fixText(pr: PRRef, repo: string, run: FailedRun) {
		const job = run.detail.jobs.find((item) => item.state === 'fail') ?? null;
		if (job)
			return ciFixPrompt(
				run.detail,
				job,
				job.steps.find((step) => step.state === 'fail') ?? null,
				'agent',
				repo
			).text;
		return `The GitHub Actions run "${run.detail.run.workflow}" #${run.detail.run.number} failed on pull request #${pr.number} (${pr.head}) in ${repo}. Read its failed log with \`gh run view ${run.runId} --repo ${repo} --log-failed\` (${run.detail.run.link}), find the cause and fix it. Fix it, then commit and push to the pull request's branch.`;
	}
}
