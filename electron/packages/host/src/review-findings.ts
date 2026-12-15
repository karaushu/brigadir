import { createHash } from 'node:crypto';
import {
	taskReviewCommentState,
	type EventRecord,
	type ReviewBatch,
	type ReviewComment,
	type TaskKey,
} from '@brigadir/core';
import { atomicJson, readDocument, safePath, type SessionStore } from '@brigadir/persistence';

/** spec/reviews#findings: the findings of a task's review live in the task's `review.json` as review comments with `review` marks. */
async function file(store: SessionStore, key: TaskKey) {
	return safePath(await store.taskDir(key), 'review.json');
}
async function readDoc(store: SessionStore, key: TaskKey): Promise<Record<string, unknown>> {
	try {
		return await readDocument(await file(store, key), 16 * 1024 * 1024);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT')
			return { schemaVersion: 1, comments: [], notes: [] };
		throw error;
	}
}
const comments = (doc: Record<string, unknown>) =>
	(Array.isArray(doc.comments) ? doc.comments : []) as ReviewComment[];
export async function reviewFindings(store: SessionStore, key: TaskKey, reviewId: string) {
	return comments(await readDoc(store, key)).filter((item) => item.review?.reviewId === reviewId);
}
/**
 * spec/reviews#findings: the counts of a closure check from the marks — open (not closed), new (a problem the fix introduced), closed (the
 * rest). `addressed` is main's to tell; the host counts by marks and replies only.
 */
export function findingCounts(list: readonly ReviewComment[]) {
	const state = list.map((item) =>
		taskReviewCommentState({
			...(item.review ? { review: item.review } : {}),
			...(item.replies ? { replies: item.replies } : {}),
			resolved: item.resolvedVersion === item.version,
		})
	);
	return {
		findings: list.length,
		open: state.filter((value) => value === 'open').length,
		introduced: state.filter((value) => value === 'new').length,
		closed: state.filter((value) => !['open', 'new', 'accepted', 'resolved'].includes(value))
			.length,
		answered: list.filter((item) => item.replies?.some((reply) => reply.agent)).length,
	};
}
/** The findings still open after a closure check: open and new, oldest first. */
export const openFindings = (list: readonly ReviewComment[]) =>
	list.filter((item) => {
		const value = taskReviewCommentState({
			...(item.review ? { review: item.review } : {}),
			resolved: item.resolvedVersion === item.version,
		});
		return value === 'open' || value === 'new';
	});
/**
 * spec/reviews#loop: `Accept` — the open findings are recorded as accepted and their threads resolved. spec/autonomy#disputes: the arbiter's
 * `accept` records `acceptedBy: arbiter` with its reason per finding.
 */
export async function acceptFindings(
	store: SessionStore,
	key: TaskKey,
	ids: readonly string[],
	arbiter?: ReadonlyMap<string, string>
) {
	if (!ids.length) return;
	const doc = await readDoc(store, key),
		list = comments(doc).map((item) =>
			ids.includes(item.id) && item.review
				? {
						...item,
						review: {
							...item.review,
							accepted: true as const,
							...(arbiter
								? {
										acceptedBy: 'arbiter' as const,
										acceptedReason: (arbiter.get(item.id) ?? '').slice(0, 1000),
									}
								: {}),
						},
						resolvedVersion: item.version,
					}
				: item
		);
	await atomicJson(await file(store, key), { ...doc, comments: list });
}
/** A batch the server dedups by id: the review, the pass and the findings, so `Fix {n}` on the same findings is a new batch. */
export function findingBatch(salt: string, list: readonly ReviewComment[]): ReviewBatch {
	const ids = list.map((comment) => ({ id: comment.id, version: comment.version }));
	return {
		id: createHash('sha256')
			.update(`${salt}\0${JSON.stringify(ids)}`)
			.digest('hex'),
		comments: ids,
	};
}
/** spec/reviews#loop: the findings as the task's agent reads them — the [Sending a review](spec/diff-and-review#send-review) format with ids. */
export function findingsText(list: readonly ReviewComment[], reasons = false) {
	return (
		'Address the following review comments for this task. The quoted code belongs to the specified snapshot; verify its current location before editing.\n\n' +
		list
			.map((comment, index) => {
				const reason = reasons
					? comment.replies?.findLast((reply) => !reply.agent)?.text
					: undefined;
				return `${index + 1}. Comment id ${comment.id} by ${comment.review?.reviewer ?? comment.author}. File ${JSON.stringify(comment.anchor.path)}, scope ${comment.anchor.scopeId}, new side, blob ${comment.anchor.blob}, lines ${comment.anchor.start}-${comment.anchor.end}.\nComment: ${comment.text}${reason ? `\nWhy it is still open: ${reason}` : ''}\nQuoted code: ${JSON.stringify(comment.anchor.quote.join('\n'))}`;
			})
			.join('\n\n') +
		'\n\nFor a comment you do not fix as asked, call review_reply with its comment id and your reason.'
	);
}
/**
 * spec/autonomy#disputes: the findings the arbiter ruled must be fixed, as the task's agent reads them — each with the arbiter's reason, and no
 * objection offered.
 */
export function arbiterFindingsText(
	list: readonly ReviewComment[],
	reasons: ReadonlyMap<string, string>
) {
	return (
		'Fix the following review comments of this task. The quoted code belongs to the specified snapshot; verify its current location before editing.\n\n' +
		list
			.map(
				(comment, index) =>
					`${index + 1}. Comment id ${comment.id} by ${comment.review?.reviewer ?? comment.author}. File ${JSON.stringify(comment.anchor.path)}, scope ${comment.anchor.scopeId}, new side, blob ${comment.anchor.blob}, lines ${comment.anchor.start}-${comment.anchor.end}.\nComment: ${comment.text}\nThe arbiter's reason: ${reasons.get(comment.id) ?? ''}\nQuoted code: ${JSON.stringify(comment.anchor.quote.join('\n'))}`
			)
			.join('\n\n')
	);
}

/**
 * spec/reviews#requests: the network requests a code review traces (English, rule 12). Part of the finding rule, so a task's own review,
 * a crew reviewer and a pull request's review crew all carry it.
 */
export const requestRule =
	'Trace the network requests this change adds or alters; skip this when it touches none. For each screen or action, count the requests that fire for one open or one action, and when they fire: on open, on focus, on every render, per list item. Raise a finding when the same data is requested from more than one place; when a request fires per list item, or again on every focus or render with no cache; when requests wait on each other without need; or when one screen fires more than three requests at once, even to different endpoints. In that finding name every call site (path:line), give the count, and propose the change: reuse the existing query or cache, give the request one owner, load a secondary section when it is shown, or ask the back-end for one endpoint.';
/**
 * spec/reviews#findings: what a finding is, for the reviewer's prompt of a code review (English, rule 12). A wish for more verification is not one;
 * a doubt is checked by the reviewer itself, and a word that needs no fix goes with the approval (spec/reviews#remark). `ownTree`: the reviewer's
 * files are the reviewed change (a task's own review syncs them); a crew reviewer's are not, so it checks through read_diff only.
 */
export function findingRule(ownTree: boolean): string {
	const check = ownTree
		? "read the files of your tree and run commands that change no files (the project's tests or type check, a short script that calls the changed code)"
		: 'read the whole diff with read_diff and the report; the files of your own tree are not this change, so a command you run there does not test it';
	return `A finding names something wrong in the change — wrong behaviour, a broken contract, a missed requirement, or work outside the task — with its evidence: the lines and what goes wrong. A wish for more checks, tests or a fuller report is not a finding. When you doubt, check it yourself: ${check}; then report the defect you found, or approve. Something the person should know that needs no fix (a risk to watch, the check you ran) goes in approve's note. ${requestRule}`;
}
/** A submodule pointer has no text: a comment on it anchors to this one line, as git prints the pointer in a diff. */
export const pointerText = (commit: string) => `Subproject commit ${commit}`;
/**
 * spec/crew#reviewer: where a check stands in its reviewer's journal. `sends` — the turns that took it (the check and its reminder carry the
 * `reviewId` mark); `queued` — it waits in the queue; `end` — how its last turn ended: by itself (`silent`), or cancelled, failed or cut off
 * with its host (`lost`), null while it runs or never started; `silent` — the turns of the check that ended by themselves; `busy` — a turn of
 * any kind runs now.
 */
export function checkProgress(records: readonly EventRecord[], reviewId: string) {
	const mark = `(reviewId ${reviewId}`,
		over = (record: EventRecord) =>
			['turn.completed', 'session.failed', 'host.stopped'].includes(record.event.kind),
		endOf = (start: EventRecord) =>
			records.find((record) => record.seq > start.seq && over(record)),
		byItself = (end: EventRecord | undefined) =>
			end?.event.kind === 'turn.completed' && end.event.reason !== 'cancelled';
	const starts = records.filter(
			(record) => record.event.kind === 'turn.started' && record.event.text.includes(mark)
		),
		last = starts.at(-1),
		removed = new Set(
			records.flatMap((record) => (record.event.kind === 'prompt.removed' ? [record.event.id] : []))
		),
		queued = records.some(
			(record) =>
				record.seq > (last?.seq ?? 0) &&
				record.event.kind === 'prompt.queued' &&
				record.event.prompt.command.kind === 'prompt' &&
				record.event.prompt.command.text.includes(mark) &&
				!removed.has(record.event.prompt.id)
		),
		end = last ? endOf(last) : undefined,
		running = records.findLast((record) => record.event.kind === 'turn.started');
	return {
		sends: starts.length,
		queued,
		end: end ? (byItself(end) ? ('silent' as const) : ('lost' as const)) : null,
		silent: starts.filter((start) => byItself(endOf(start))).length,
		busy: Boolean(running && !endOf(running)),
	};
}
/** spec/crew#no-verdict: the reminder to a reviewer whose turn ended by itself without a verdict (English, rule 12). */
export function verdictReminder(reviewId: string, taskId: string, plan: boolean): string {
	const submit = plan ? 'submit_plan_review' : 'submit_review';
	return `Your turn ended without a verdict (reviewId ${reviewId}) on task ${taskId}. A message or a note is not a verdict, and the check stays open until you give one. Call approve(taskId, reviewId) when nothing must change, or ${submit}(taskId, reviewId, ${plan ? 'findings' : 'comments'}) with your findings. If Brigadir refused a call, correct the call as its error says.`;
}
