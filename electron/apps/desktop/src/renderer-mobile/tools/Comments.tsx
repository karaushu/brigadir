/**
 * spec/remote-access-and-mobile#phone-comments: comments on the lines of the task's changes — the computer's review comments
 * (spec/diff-and-review#review-comments), left with a tap on a line and sent to the agent in one review.
 */
import { useCallback, useEffect, useState } from 'react';
import {
	commentCount,
	t,
	type AgentTask,
	type Locale,
	type ReviewSnapshot,
	type TaskKey,
} from '@brigadir/core';
import { onSessionEvent } from '../../renderer/session-events';
import { Button } from '../../renderer/ui/Controls';
import { back } from '../router';
import { errorText } from '../error-text';
import { useOffline } from '../store';
import { Sheet } from '../ui/Sheet';
import { keyOf } from './data';
import { fileName, lineLabel, type CommentTarget } from './logic';
import pr from './PullRequest.module.css';
import s from './Tools.module.css';

export type LineComment = ReviewSnapshot['comments'][number];
/** The task's comments: of one file with their places now, or of the whole task (`fileId` null) for the count. */
export function useReview(key: TaskKey, fileId: string | null) {
	const [review, setReview] = useState<ReviewSnapshot | null>(null);
	const read = useCallback(
		() =>
			window.brigadir.readReview(keyOf(key), fileId).then(setReview, () => {
				// Without the comments the diff still reads; the next event asks again.
			}),
		[key.projectId, key.id, fileId]
	);
	useEffect(() => {
		setReview(null);
		void read();
		const same = (event: TaskKey) => event.projectId === key.projectId && event.id === key.id;
		const stops = [
			window.brigadir.onReviewChanged((event) => {
				if (same(event)) void read();
			}),
			// «Sent» and «Addressed» come from the journal, not from the review's own file.
			onSessionEvent(({ key: event, record }) => {
				if (same(event) && /^(turn\.|checkpoint\.)/.test(record?.event.kind ?? '')) void read();
			}),
		];
		return () => stops.forEach((stop) => stop());
	}, [read]);
	return { review, read };
}
const pending = (review: ReviewSnapshot | null) =>
	(review?.comments.filter((comment) => !comment.sent).length ?? 0) +
	(review?.notes?.filter((note) => !note.sent).length ?? 0);
const stateLabel = (comment: LineComment) =>
	comment.resolved
		? 'Resolved'
		: comment.addressed
			? 'Addressed'
			: comment.sent
				? 'Sent'
				: 'Pending';

/** A comment under its line; the whole card opens it. */
export function CommentRow({
	comment,
	locale,
	open,
}: {
	comment: LineComment;
	locale: Locale;
	open(): void;
}) {
	return (
		<button
			type="button"
			className={s.comment}
			data-line-comment={comment.id}
			data-pending={!comment.sent || undefined}
			onClick={open}>
			<small>
				<b>{comment.review?.reviewer ?? comment.author?.split(' · ')[0] ?? t(locale, 'You')}</b>
				<span className="mono">{lineLabel(comment)}</span>
				{comment.position?.state === 'outdated' && <span>{t(locale, 'Outdated')}</span>}
				<span className={s.commentState}>{t(locale, stateLabel(comment))}</span>
			</small>
			<span>{comment.text}</span>
		</button>
	);
}
/** The unsent comments of the task and the button that sends them all. */
export function ReviewBar({
	task,
	review,
	locale,
	sent,
}: {
	task: AgentTask;
	review: ReviewSnapshot | null;
	locale: Locale;
	sent(): void;
}) {
	const count = pending(review),
		offline = useOffline();
	const [busy, setBusy] = useState(false),
		[error, setError] = useState(false);
	if (!count) return null;
	const send = async () => {
		setBusy(true);
		setError(false);
		try {
			const key = keyOf(task);
			await window.brigadir.startSession(key).catch(() => null);
			await window.brigadir.sendCommand(key, await window.brigadir.prepareReview(key));
			sent();
		} catch {
			setError(true);
		} finally {
			setBusy(false);
		}
	};
	return (
		<div className={s.bar} data-size="xl" data-review-bar>
			<span
				className={s.barText}
				role={error ? 'alert' : undefined}
				data-error={error || undefined}>
				{error
					? t(locale, 'Could not send the review to the agent.')
					: `${commentCount(locale, count)} · ${t(locale, 'not sent')}`}
			</span>
			<Button
				appearance="primary"
				data-review-send
				disabled={busy || offline}
				onClick={() => void send()}>
				{t(locale, 'Send to the agent')}
			</Button>
		</div>
	);
}
/** A new comment on a line, or one that is there: its text, then what can be done with it. */
export function CommentSheet({
	task,
	target,
	comment,
	locale,
	done,
}: {
	task: AgentTask;
	/** The tapped line; null while an existing comment is open. */ target: CommentTarget | null;
	comment: LineComment | null;
	locale: Locale;
	done(): void;
}) {
	const [text, setText] = useState(comment?.text ?? ''),
		[busy, setBusy] = useState(false),
		[error, setError] = useState<string | null>(null);
	const run = async (
		work: () => Promise<void>,
		failure:
			| 'Could not save the comment.'
			| 'Could not update the comment.'
			| 'Could not delete the comment.'
	) => {
		setBusy(true);
		setError(null);
		try {
			await work();
			done();
			back();
		} catch (reason) {
			setError(errorText(locale, reason, failure));
			setBusy(false);
		}
	};
	const key = keyOf(task),
		place = comment
			? `${fileName(comment.anchor.path)}:${lineLabel(comment)}`
			: target
				? `${fileName(target.path)}:${target.line}${target.side === 'old' ? ' · old' : ''}`
				: '';
	const code = comment?.excerpt ?? comment?.anchor.quote.join('\n') ?? target?.text ?? '';
	return (
		<Sheet
			label={t(locale, comment ? 'Edit comment' : 'New comment')}
			title={t(locale, comment ? 'Edit comment' : 'New comment')}
			sub={<span className="mono">{place}</span>}
			locale={locale}
			close={back}>
			<div className={pr.sheetBody} data-comment-sheet>
				{code.trim() && <pre className={`mono ${s.quote}`}>{code}</pre>}
				<label className={pr.fieldLabel}>
					<textarea
						className={pr.field}
						value={text}
						maxLength={10000}
						disabled={busy}
						aria-label={t(locale, 'Comment')}
						placeholder={t(locale, 'Comment on this line')}
						data-comment-text
						onChange={(event) => setText(event.target.value)}
					/>
				</label>
				<div className={s.sticky} data-size="xl">
					{error && (
						<p className={s.error} role="alert">
							{error}
						</p>
					)}
					<Button
						appearance="primary"
						className={pr.wide}
						data-comment-save
						disabled={busy || !text.trim() || text.trim() === comment?.text}
						onClick={() =>
							void run(
								() =>
									comment
										? window.brigadir.editComment(key, comment.id, text.trim())
										: window.brigadir.addComment(key, {
												fileId: target!.fileId,
												side: target!.side,
												start: target!.line,
												end: target!.line,
												text: text.trim(),
											}),
								comment ? 'Could not update the comment.' : 'Could not save the comment.'
							)
						}>
						{t(locale, comment ? 'Save' : 'Add a comment')}
					</Button>
					{comment && (
						<div className={s.pair}>
							{comment.sent && (
								<Button
									disabled={busy}
									data-comment-resolve
									onClick={() =>
										void run(
											() => window.brigadir.resolveComment(key, comment.id, !comment.resolved),
											'Could not update the comment.'
										)
									}>
									{t(locale, comment.resolved ? 'Reopen' : 'Resolve')}
								</Button>
							)}
							<Button
								appearance="danger"
								disabled={busy}
								data-comment-remove
								onClick={() =>
									void run(
										() => window.brigadir.removeComment(key, comment.id),
										'Could not delete the comment.'
									)
								}>
								{t(locale, 'Remove comment')}
							</Button>
						</div>
					)}
				</div>
			</div>
		</Sheet>
	);
}
