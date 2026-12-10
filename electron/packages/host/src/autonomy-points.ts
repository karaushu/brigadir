import {
	autonomyGapsSentence,
	autonomyGapsText,
	isOwnQueuedPrompt,
	isPlanApproval,
	promptQueue,
	type PermissionRequest,
	type EventRecord,
	type PRRef,
	type SessionEvent,
} from '@brigadir/core';
import type { AutonomyLife } from './autonomy';
import type { PlanOutcome, PresentedPlan } from './task-review';
import type { TaskBudget } from './task-budget';

export type AutonomyPointsDeps = {
	life: AutonomyLife;
	records(): readonly EventRecord[];
	emit(event: SessionEvent): Promise<void>;
	stopping(): boolean;
	/** A turn of the task's own agent runs (or starts) now. */
	busy(): boolean;
	/** spec/autonomy#plan */
	planWaiting(): PresentedPlan | null;
	planOutcome(): PlanOutcome | null;
	/** The plan review has heard of every plan presented so far (its start for the newest plan ran). */
	reviewSettled(): Promise<void>;
	/** Sends the option `Approve plan` would send, or `Start workers` for a split; false — the plan no longer waits. */
	approvePlan(plan: PresentedPlan): Promise<boolean>;
	/** spec/autonomy#gaps: the waiting plan is answered with its reject option (the split's `propose_plan` returns them) and the gaps run next. */
	sendGaps(plan: PresentedPlan, text: string): Promise<boolean>;
	/** The waiting plan for approval is answered with its reject option, nothing queued. */
	rejectPlan(plan: PresentedPlan): Promise<void>;
	/** spec/autonomy#change: the questions and the crew's cards that wait for the person, handed over at the new level. */
	handOverQuestions(): Promise<void>;
	handOverCrew(): Promise<void>;
	/** spec/autonomy#disputes, spec/autonomy#worker-questions: open findings and escalated workers' questions to the arbiter; also a round a
	 *  restart cut half-way. */
	handOverArbiter?(changed: boolean): Promise<void>;
	/** spec/autonomy#budget */
	budget: TaskBudget | null;
	decideBudget(id: string): Promise<void>;
	publishBudget(budget: { provider: string; budget: number } | null): Promise<{
		scopeId: string;
		pr: PRRef;
	}>;
	recordPullRequest(scopeId: string, pr: PRRef): Promise<void>;
};
const planApproved = 'plan approved by Brigadir · after the plan review';
/** spec/autonomy#budget: while the stop waits for the turns of the task and its members, it looks again this often. */
const budgetPollMs = 15_000;

/**
 * spec/autonomy: what the host decides at the task's points — the plan at Full (after its plan review), the gaps that go to the author,
 * the budget question at Full and its draft pull request — and the hand-over of what waits for the person when the level changes.
 * The questions, the hire and the model are answered where they are asked (the host's `ask_user`, the Auto crew host); this hands
 * them over through its deps.
 */
export class AutonomyPoints {
	private tail: Promise<unknown> = Promise.resolve();
	private timer: ReturnType<typeof setTimeout> | null = null;
	private publishing = false;
	private unsubscribe: (() => void) | null = null;
	constructor(private deps: AutonomyPointsDeps) {}
	private serial(work: () => Promise<void>) {
		const result = this.tail
			.catch(() => {})
			.then(() => (this.deps.stopping() ? undefined : work()));
		this.tail = result;
		return result;
	}
	start() {
		this.unsubscribe = this.deps.life.onChange(() => void this.handOver(true).catch(() => {}));
		// A level changed while no host ran (main wrote `task.json`), or the host stopped between a decision and its effect.
		void this.handOver().catch(() => {});
	}
	close() {
		this.unsubscribe?.();
		this.unsubscribe = null;
		if (this.timer) clearTimeout(this.timer);
		this.timer = null;
	}
	/** spec/autonomy#change: what waits for the person and the new level gives away is handed over at once. */
	/** `changed` — who answers some point changed just now (false at the host's start). */
	async handOver(changed = false) {
		await this.plan(true);
		await this.deps.handOverQuestions().catch(() => {});
		await this.deps.handOverCrew().catch(() => {});
		await this.deps.handOverArbiter?.(changed).catch(() => {});
		const pending = this.deps.budget?.pending();
		if (pending) await this.budgetReached(pending.id, true);
		await this.budgetStop();
	}
	/** Called for every journaled event of the task. */
	observe(event: SessionEvent) {
		if (event.kind === 'task-review.finished' && event.point === 'plan') void this.plan();
		if (event.kind === 'budget.reached') void this.budgetReached(event.id).catch(() => {});
		if (event.kind === 'turn.completed' || event.kind === 'session.failed')
			void this.budgetStop().catch(() => {});
	}

	// ── the plan (spec/autonomy#plan, spec/autonomy#gaps) ─────────────────

	/** The seq of the newest plan approval — the person's or the host's, a plan for approval or a split; -1 — none yet. */
	private sinceApproval(records: readonly EventRecord[]) {
		const plans = new Map<string, PermissionRequest>();
		let since = -1;
		for (const { seq, event } of records) {
			if (event.kind === 'permission.requested' && isPlanApproval(event.request))
				plans.set(event.request.id, event.request);
			if (
				(event.kind === 'permission.resolved' &&
					event.optionId !== null &&
					plans
						.get(event.id)
						?.options.find((option) => option.id === event.optionId)
						?.kind.startsWith('allow') === true) ||
				(event.kind === 'crew.plan.resolved' && event.approved)
			)
				since = seq;
		}
		return since;
	}
	/** spec/autonomy#change: the level changed after `seq` — a decision of what waited since then is a hand-over. */
	private changedSince(seq: number) {
		return this.deps
			.records()
			.some((record) => record.seq > seq && record.event.kind === 'autonomy.level');
	}
	private presentedAt(plan: PresentedPlan, records: readonly EventRecord[]) {
		return (
			records.findLast(({ event }) =>
				plan.kind === 'split'
					? event.kind === 'crew.plan.requested' && event.plan.id === plan.id
					: event.kind === 'permission.requested' && event.request.id === plan.id
			)?.seq ?? Number.MAX_SAFE_INTEGER
		);
	}
	/**
	 * spec/autonomy#plan: the person answered this presentation — a message of theirs reached the agent after it, or one still waits in the
	 * queue (the agent has not read it yet, whatever the plan it presents meanwhile).
	 */
	private personAnswered(plan: PresentedPlan, records: readonly EventRecord[]) {
		const queue = promptQueue(records);
		if ([...queue.prompts, ...(queue.held ?? [])].some(isOwnQueuedPrompt)) return true;
		const at = this.presentedAt(plan, records);
		return records.some(
			({ seq, event }) =>
				seq > at &&
				((event.kind === 'turn.started' &&
					!event.crew &&
					!event.review &&
					event.origin !== 'agent') ||
					(event.kind === 'prompt.steered' && isOwnQueuedPrompt(event.prompt)))
		);
	}
	/**
	 * spec/autonomy#plan: at Full the host approves a plan its plan review passed, or the arbiter accepted. A plan with no plan review, or one
	 * the person answered, waits for the person.
	 */
	plan(handover = false) {
		return this.serial(async () => {
			// spec/autonomy#gaps: the gaps go to the author by their own row — a Custom table may give them away and keep the plan.
			const approves = () => this.deps.life.current('plan') === 'host',
				gapsAway = () => this.deps.life.current('gaps') === 'agent';
			if (!approves() && !gapsAway()) return;
			await this.deps.reviewSettled().catch(() => {});
			const plan = this.deps.planWaiting();
			if (!plan) return;
			const records = this.deps.records();
			if (this.personAnswered(plan, records)) return;
			const review = this.deps.planOutcome();
			if (!review || review.approved || ['stopped', 'failed', 'outdated'].includes(review.state)) {
				if (!approves()) return;
				const since = this.sinceApproval(records);
				if (
					!records.some(
						({ seq, event }) =>
							seq > since &&
							event.kind === 'autonomy.returned' &&
							event.point === 'plan' &&
							event.reason === 'no-plan-review'
					)
				)
					await this.deps.life.returned('plan', 'no-plan-review', { kind: 'plan', id: plan.id });
				return;
			}
			if (!(review.state === 'passed' || (review.state === 'accepted' && review.byArbiter))) return;
			if (review.gaps.length && gapsAway()) {
				const sent = records.findLast(
					({ event }) =>
						event.kind === 'autonomy.decided' &&
						event.point === 'gaps' &&
						event.ref.kind === 'review' &&
						event.ref.id === review.id
				);
				if (!sent) {
					// spec/autonomy#gaps: a review with gaps only sends them as a batch of their own; the plan is presented again first.
					await this.deps.life.decided({
						point: 'gaps',
						by: 'agent',
						summary: `${review.gaps.length} ${review.gaps.length === 1 ? 'gap' : 'gaps'} in the ticket`,
						ref: { kind: 'review', id: review.id },
						parts: { count: review.gaps.length },
						handover: handover && this.changedSince(this.presentedAt(plan, records)),
					});
					await this.deps.sendGaps(plan, autonomyGapsText(review.gaps));
					return;
				}
				const at = this.presentedAt(plan, records);
				if (at < sent.seq) return;
				// Gaps sent alone run as the turn after the rejected plan's. A plan presented before that turn began (the agent kept planning
				// in the same turn) is sent back again, so the turn ends and the gaps reach the agent before the host approves.
				const gapsPrompt = (event: SessionEvent) =>
					(event.kind === 'prompt.queued' &&
						event.prompt.command.kind === 'prompt' &&
						event.prompt.command.crew?.kind === 'review-continue' &&
						event.prompt.command.text.startsWith(autonomyGapsSentence)) ||
					(event.kind === 'turn.started' &&
						event.crew?.kind === 'review-continue' &&
						event.text.startsWith(autonomyGapsSentence));
				const alone = records.some(
					({ seq, event }) => seq > sent.seq && event.kind === 'prompt.queued' && gapsPrompt(event)
				);
				if (
					plan.kind === 'approval' &&
					alone &&
					!records.some(
						({ seq, event }) =>
							seq > sent.seq && seq < at && event.kind === 'turn.started' && gapsPrompt(event)
					)
				) {
					await this.deps.rejectPlan(plan);
					return;
				}
			}
			if (!approves()) return;
			const at = this.presentedAt(plan, records);
			if (!(await this.deps.approvePlan(plan))) return;
			await this.deps.life.decided({
				point: 'plan',
				by: 'host',
				summary: planApproved,
				ref: { kind: 'plan', id: plan.id },
				handover: handover && this.changedSince(at),
			});
		});
	}
	/** spec/autonomy#gaps: a first batch of findings carries the gaps when the agent decides them; journaled before the batch goes. */
	async gapsToAuthor(review: { id: string; gaps: number }) {
		if ((await this.deps.life.answer('gaps')) !== 'agent') return false;
		if (this.gapsSent(review.id)) return true;
		await this.deps.life.decided({
			point: 'gaps',
			by: 'agent',
			summary: `${review.gaps} ${review.gaps === 1 ? 'gap' : 'gaps'} in the ticket`,
			ref: { kind: 'review', id: review.id },
			parts: { count: review.gaps },
		});
		return true;
	}
	gapsSent(reviewId: string) {
		return this.deps
			.records()
			.some(
				({ event }) =>
					event.kind === 'autonomy.decided' &&
					event.point === 'gaps' &&
					event.ref.kind === 'review' &&
					event.ref.id === reviewId
			);
	}

	// ── the budget (spec/autonomy#budget) ─────────────────────────────────

	/** spec/autonomy#budget: at Full the budget question is answered `Finish turns, then stop`. */
	budgetReached(id: string, handover = false) {
		return this.serial(async () => {
			if ((await this.deps.life.answer('budget')) !== 'host') return;
			if (this.deps.budget?.pending()?.id !== id) return;
			const records = this.deps.records();
			const asked =
				records.findLast(({ event }) => event.kind === 'budget.reached' && event.id === id)?.seq ??
				Number.MAX_SAFE_INTEGER;
			// The decision is journaled before the card is answered: a host stopped in between answers the same card at its next start, once.
			if (!this.budgetDecided(id, records))
				await this.deps.life.decided({
					point: 'budget',
					by: 'host',
					summary: 'Finish turns, then stop',
					ref: { kind: 'budget', id },
					handover: handover && this.changedSince(asked),
				});
			await this.deps.decideBudget(id);
			void this.budgetStop().catch(() => {});
		});
	}
	private budgetDecided(id: string, records: readonly EventRecord[]) {
		return records.findLast(
			({ event }) =>
				event.kind === 'autonomy.decided' &&
				event.point === 'budget' &&
				event.ref.kind === 'budget' &&
				event.ref.id === id
		);
	}
	/** The budget question the host answered whose pull request is still owed: the hold it set stands and nothing was published since. */
	private owedBudget(): string | null {
		const hold = this.deps.budget?.currentHold();
		if (hold?.state !== 'finish') return null;
		const records = this.deps.records();
		const decided = this.budgetDecided(hold.id, records);
		if (!decided) return null;
		const done = records.some(
			({ seq, event }) =>
				seq > decided.seq &&
				((event.kind === 'autonomy.decided' &&
					event.point === 'budget' &&
					event.ref.kind === 'pullRequest') ||
					(event.kind === 'autonomy.returned' && event.point === 'budget'))
		);
		return done ? null : hold.id;
	}
	/**
	 * spec/autonomy#budget: when the turns of the task and its members have ended, the task's changes are committed, pushed and put into a
	 * draft pull request (or the open one). The task stays held and `needs-you`.
	 */
	async budgetStop() {
		if (this.publishing || this.deps.stopping()) return;
		if (!this.owedBudget()) return;
		// Taken before the first wait: two callers at once (a hand-over and a turn's end) publish once.
		this.publishing = true;
		let wait = false;
		try {
			wait = this.deps.busy() || !!(await this.deps.budget?.membersWorking().catch(() => false));
			// Read again after the wait: the person may have raised the budget or answered meanwhile.
			const owed = this.owedBudget();
			if (wait || !owed || this.deps.stopping()) return;
			const hold = this.deps.budget?.currentHold();
			try {
				const result = await this.deps.publishBudget(
					hold ? { provider: hold.provider, budget: hold.budget } : null
				);
				// Journaled before the pull request is recorded, so the pull request's watch knows it as Brigadir's, not the agent's.
				await this.deps.life.decided({
					point: 'budget',
					by: 'host',
					summary: `stopped at the budget · draft pull request #${result.pr.number}`,
					ref: {
						kind: 'pullRequest',
						id: String(result.pr.number),
						scopeId: result.scopeId,
						url: result.pr.url,
					},
				});
				await this.deps.recordPullRequest(result.scopeId, result.pr).catch(() => {});
			} catch {
				await this.deps.life.returned('budget', 'no-pull-request', { kind: 'budget', id: owed });
			}
		} finally {
			this.publishing = false;
			if (wait) {
				if (this.timer) clearTimeout(this.timer);
				this.timer = setTimeout(() => {
					this.timer = null;
					void this.budgetStop().catch(() => {});
				}, budgetPollMs);
				this.timer.unref?.();
			}
		}
	}
}
