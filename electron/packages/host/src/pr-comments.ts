import { randomUUID } from 'node:crypto';
import {
	agentCommentSignature,
	type AutonomyAnswerer,
	type ForgeRepository,
	type PRPostedComment,
} from '@brigadir/core';
/**
 * spec/pull-requests-and-ci#review-posting, spec/autonomy#pr-comments: where a comment of the PR's agent goes. A confident comment, while the
 * global level gives `prComments` to the agent and the PR is open, is posted to the PR at once; everything else is a draft of the person's
 * review. A post GitHub refuses becomes a draft too, and the answer says why.
 */
export type PrCommentInput = {
	path: string;
	side: 'LEFT' | 'RIGHT';
	line: number;
	startLine: number | null;
	body: string;
	confident: boolean;
};
export type PrCommentTarget = { cwd: string; repository: ForgeRepository };
export type PrCommentDeps = {
	/** Who decides the comments of the PR's agent now: the global level's `prComments`. */
	answer(): Promise<AutonomyAnswerer>;
	/** The PR's repo checkout and its GitHub repository; null — not known (no remote, no scope). */
	target(): Promise<PrCommentTarget | null>;
	forge: {
		pullRequestBody(
			cwd: string,
			repository: ForgeRepository,
			number: number
		): Promise<{ head: string | null; state: string | null; draft?: boolean }>;
		lineComment(
			cwd: string,
			repository: ForgeRepository,
			number: number,
			input: {
				commitId: string;
				path: string;
				line: number;
				side: 'LEFT' | 'RIGHT';
				startLine: number | null;
				body: string;
			}
		): Promise<{ id: number | null; url: string | null }>;
	};
	expectedHead?: string;
	taskId: string;
	now?(): Date;
};
export type PrCommentPlace =
	| { kind: 'draft' }
	| { kind: 'posted'; posted: PRPostedComment }
	| { kind: 'refused'; reason: string };
/** The body as GitHub gets it: the agent's text, then the signature line. */
export const signedBody = (body: string) => `${body.trim()}\n\n${agentCommentSignature}`;

export async function placePrComment(
	deps: PrCommentDeps,
	number: number,
	input: PrCommentInput
): Promise<PrCommentPlace> {
	if (!input.confident || (await deps.answer().catch(() => 'you' as const)) !== 'agent')
		return { kind: 'draft' };
	const target = await deps.target().catch(() => null);
	if (!target) return { kind: 'draft' };
	try {
		const pr = await deps.forge.pullRequestBody(target.cwd, target.repository, number);
		if (
			pr.state !== 'OPEN' ||
			!pr.head ||
			(deps.expectedHead && (pr.draft || deps.expectedHead !== pr.head))
		)
			return { kind: 'draft' };
		const made = await deps.forge.lineComment(target.cwd, target.repository, number, {
			commitId: pr.head,
			path: input.path,
			line: input.line,
			side: input.side,
			startLine: input.startLine,
			body: signedBody(input.body),
		});
		return {
			kind: 'posted',
			posted: {
				id: randomUUID(),
				path: input.path,
				side: input.side,
				line: input.line,
				startLine: input.startLine,
				body: input.body.trim(),
				url: made.url,
				commitId: pr.head,
				at: (deps.now?.() ?? new Date()).toISOString(),
				taskId: deps.taskId,
				by: 'agent',
			},
		};
	} catch (error) {
		const reason =
			(error instanceof Error ? error.message : String(error)).trim() || 'GitHub request failed';
		return { kind: 'refused', reason: reason.replace(/\.$/, '') };
	}
}
