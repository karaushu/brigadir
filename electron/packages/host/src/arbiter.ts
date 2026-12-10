import {
	isId,
	isRecord,
	isReviewPoint,
	type AgentProvider,
	type AutonomyAnswerer,
	type AutonomyLevel,
	type AutonomyPoint,
	type CrewQuestion,
	type CrewSpecAgent,
	type ReviewPoint,
	type SessionEvent,
} from '@brigadir/core';

/**
 * spec/autonomy#arbiter-session: one arbiter session settles one thing — the open findings of a review round (`dispute`), or a worker's question
 * nobody answered (`question`). The crew host keeps these in `crew-arbiters.json`, so a restart finds the round it sent.
 */
export type ArbiterRun = {
	/** The mark of its prompts: `(arbiterId …)`. */
	id: string;
	kind: 'dispute' | 'question';
	/** A dispute: the task's review (`task-review.json`) and its point. */
	reviewId?: string;
	point?: ReviewPoint;
	/** A question: the `ask_foreman` question it answers. */
	questionId?: string;
	/** The arbiter's crew node and worker task. */
	nodeId: string;
	taskId: string;
	name: string;
	provider: AgentProvider;
	/** The state in dispute: the arbiter's tree takes `result` per repo; `read_diff` reads `base` → `result`. */
	scopeSnapshots: { scopeId: string; base: string; result: string }[];
	prompt: string;
	dispatched: boolean;
	/** Turns of the arbiter that ended without a ruling since the prompt (spec/autonomy#arbiter-ruling: the second sends the dispute to the person). */
	turns: number;
	/** The newest turn of the arbiter already counted. */
	counted?: number;
	state: 'open' | 'ruled' | 'failed' | 'cancelled';
	/** spec/autonomy#change: the round started because the level rose while the point waited for the person. */
	handover?: boolean;
	createdAt: string;
};
const snapshot = (value: unknown) =>
	isRecord(value) &&
	typeof value.scopeId === 'string' &&
	typeof value.base === 'string' &&
	typeof value.result === 'string';
export function isArbiterRun(value: unknown): value is ArbiterRun {
	return (
		isRecord(value) &&
		isId(value.id) &&
		(value.kind === 'dispute' || value.kind === 'question') &&
		(value.reviewId === undefined || typeof value.reviewId === 'string') &&
		(value.point === undefined || isReviewPoint(value.point)) &&
		(value.questionId === undefined || typeof value.questionId === 'string') &&
		isId(value.nodeId) &&
		isId(value.taskId) &&
		typeof value.name === 'string' &&
		(value.provider === 'claude' || value.provider === 'codex') &&
		Array.isArray(value.scopeSnapshots) &&
		value.scopeSnapshots.every(snapshot) &&
		typeof value.prompt === 'string' &&
		typeof value.dispatched === 'boolean' &&
		Number.isSafeInteger(value.turns) &&
		(value.counted === undefined || Number.isSafeInteger(value.counted)) &&
		['open', 'ruled', 'failed', 'cancelled'].includes(String(value.state)) &&
		(value.handover === undefined || typeof value.handover === 'boolean') &&
		typeof value.createdAt === 'string'
	);
}
/** spec/autonomy#arbiter-who: the resolved arbiter — its crew node (a reviewer's session, read-only) — or why there is none. */
export type ArbiterResolution =
	{ agent: CrewSpecAgent; provider: AgentProvider } | { failure: string };
/**
 * What a host needs to hand a point to the arbiter: who answers the point (spec/autonomy#points, the task's level), the arbiter resolved by
 * the app (spec/autonomy#arbiter-who), its node added to the task's crew so its worker reads it, and the journal.
 */
export type ArbiterDeps = {
	answer(point: AutonomyPoint): Promise<AutonomyAnswerer>;
	level(): AutonomyLevel;
	/** `author` — whose work is in dispute; `reviewer` — the other side's provider, null when none. */
	resolve(author: AgentProvider | null, reviewer: AgentProvider | null): Promise<ArbiterResolution>;
	/** The node joins the crew under a name it does not have yet; the node as it joined. */
	adopt(agent: CrewSpecAgent): Promise<CrewSpecAgent>;
	emit(event: SessionEvent): Promise<void>;
};
/** spec/autonomy#arbiter-session: the arbiter's first prompt — it waits for the dispute (English, rule 12). */
export const arbiterWaitPrompt =
	'You settle a dispute of this task. The dispute arrives as a prompt with an arbiterId. Until then, wait; do not modify files.';
/** spec/autonomy#worker-questions: the arbiter answers a worker's question nobody answered in five minutes (English, rule 12). */
export function arbiterQuestionPrompt(input: {
	id: string;
	question: CrewQuestion;
	title: string;
	part: string;
}) {
	const { question } = input;
	return `Answer the question of \`${question.agent} · ${input.title}\` in task ${question.workerTaskId} (questionId ${question.id}, arbiterId ${input.id}). The agent it asked did not answer in five minutes; you answer instead.\n<question>\n${question.question}\n</question>${question.options.length ? `\nOptions: ${question.options.join(' | ')}` : ''}${input.part}\nThe files of your tree are the state the asker works on: read the files the question names, and run commands that change no files when you need to check something. Answer with prompt_task(taskId "${question.workerTaskId}", text, questionId "${question.id}"), where text is the answer itself. Do not change files.`;
}
/** spec/autonomy#arbiter-ruling: the arbiter's turn ended without a ruling — it is prompted once more (English, rule 12). */
export function arbiterAgainPrompt(run: ArbiterRun, open: string) {
	return run.kind === 'dispute'
		? `Your turn ended without a ruling (reviewId ${run.reviewId}, arbiterId ${run.id}). Call rule(taskId, reviewId "${run.reviewId}", rulings) now, with one {findingId, ruling, reason} per open finding${open ? `: ${open}` : ''}. Without a ruling the dispute goes to the person.`
		: `Your turn ended without an answer (questionId ${run.questionId}, arbiterId ${run.id}). Answer now with prompt_task and questionId "${run.questionId}". Without an answer the question goes to the person.`;
}
