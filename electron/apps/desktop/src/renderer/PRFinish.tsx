import { useEffect, useRef, useState, type RefObject } from 'react';
import {
	commentCount,
	formatAccelerator,
	t,
	type AgentTask,
	type Locale,
	type MessageKey,
	type PRDraft,
	type PRRefKey,
	type PRReviewEvent,
	type PRVerdictHint,
} from '@brigadir/core';
import { usePRReview } from './pr-review';
import { CommentText } from './PRThreads';
import { Avatar } from './ui/Avatar';
import { Banner } from './ui/Banner';
import { Button, Choice } from './ui/Controls';
import { FileIcon } from './ui/FileIcon';
import { GenerateButton } from './ui/GenerateButton';
import { Glyph } from './ui/Glyph';
import { Skeleton, Spinner } from './ui/Loading';
import { TextArea } from './ui/Input';
import { OptionCard } from './ui/OptionCard';
import { Popover } from './ui/Popover';
import { primaryKey } from './ui/primary-key';
import { toastError } from './ui/Toast';
import styles from './PRFinish.module.css';

type Decision = Exclude<PRReviewEvent, 'AGENT'>;
export type ReviewFailure = { text: string; draft: string | null; reason: string } | null;
const decisions: { event: Decision; glyph: 'bubble' | 'check-pass' | 'review-changes' }[] = [
	{ event: 'COMMENT', glyph: 'bubble' },
	{ event: 'APPROVE', glyph: 'check-pass' },
	{ event: 'REQUEST_CHANGES', glyph: 'review-changes' },
];
const decisionNames: Record<Decision, MessageKey> = {
	COMMENT: 'Comment',
	APPROVE: 'Approve',
	REQUEST_CHANGES: 'Request changes',
};
const fileName = (path: string) => path.split('/').at(-1) || path;
const lines = (draft: Pick<PRDraft, 'startLine' | 'line'>) =>
	draft.startLine && draft.startLine < draft.line
		? `${draft.startLine}–${draft.line}`
		: String(draft.line);

/**
 * spec/pull-requests-and-ci#finish-review: the verdict, the text and what GitHub gets in one popover over the dock's button. Sending is the
 * only step; the second way out hands the comments to the agent. The text and the verdict are saved to the PR's draft as they change.
 */
export function PRFinish({
	open,
	close,
	anchor,
	task,
	target,
	locale,
	own,
	author,
	viewer,
	noAgent,
	undecided,
	sending,
	handing,
	failure,
	fix,
	goThrough,
	goToComment,
	send,
	hand,
}: {
	open: boolean;
	close(): void;
	anchor: RefObject<HTMLElement | null>;
	task: AgentTask;
	target: PRRefKey;
	locale: Locale;
	own: boolean;
	author: string;
	viewer: string;
	noAgent: boolean;
	/** The agent's suggestions the person neither accepted nor dropped: they go out too, so the popover says so. */ undecided: number;
	sending: boolean;
	handing: boolean;
	failure: ReviewFailure;
	fix: { text: string; threads: number } | null;
	goThrough(): void;
	goToComment(): void;
	send(): void;
	hand(): void;
}) {
	const { review, actions } = usePRReview(task, target),
		drafts = review.drafts,
		event: Decision = own || review.event === 'AGENT' ? 'COMMENT' : review.event;
	const [body, setBody] = useState(review.body),
		[hint, setHint] = useState<PRVerdictHint | null>(null),
		[writing, setWriting] = useState(false),
		[generated, setGenerated] = useState(false),
		[shown, setShown] = useState(false);
	useEffect(() => setBody(review.body), [review.body]);
	// Own PR: GitHub takes neither decision — a saved one falls back to a comment (spec/pull-requests-and-ci#review-drafts).
	useEffect(() => {
		if (own && (review.event === 'APPROVE' || review.event === 'REQUEST_CHANGES'))
			void actions.setReview({ event: 'COMMENT' });
	}, [own, review.event]);
	// Typed text outlives the popover and the page, however they close.
	const latest = useRef({ body, saved: review.body, actions });
	latest.current = { body, saved: review.body, actions };
	const save = async () => {
		const { body, saved, actions } = latest.current;
		return body === saved || (await actions.setReview({ body }));
	};
	useEffect(() => {
		if (!open) void save();
	}, [open]);
	useEffect(() => () => void save(), []);
	// The agent's hint — once per set of drafts, while the popover is open.
	const draftKey = drafts.map((draft) => `${draft.id}:${draft.body.length}`).join(',');
	useEffect(() => {
		setHint(null);
		if (!open || !drafts.length || noAgent || own) return;
		let active = true;
		void window.brigadir.suggestPullRequestVerdict(task, target).then(
			(value) => active && setHint(value),
			() => {}
		);
		return () => {
			active = false;
		};
	}, [open, draftKey]);
	const working = sending || handing,
		// No empty comment: Approve and Request changes go alone, a comment needs something to say.
		empty = event === 'COMMENT' && !drafts.length && !body.trim(),
		fixOff = !fix
			? t(locale, 'No agent can take the fixes here')
			: !drafts.length && !body.trim() && !fix.threads
				? t(locale, 'No comments or text to hand over')
				: '';
	const saved = (then: () => void) => async () => {
		if (working) return;
		if (await save()) then();
		else toastError(t(locale, 'Could not save the review.'));
	};
	const submit = () => {
		if (!empty) void saved(send)();
	};
	// Edit ▸ Submit (⌘↩) from the menu bar.
	const run = useRef(submit);
	run.current = submit;
	useEffect(() => {
		if (!open) return;
		return window.brigadir.onWorkspaceAction((action) => {
			if (action === 'review-send') run.current();
		});
	}, [open]);
	const notes: Record<Decision, string> = {
		COMMENT: t(locale, 'Feedback only. Merging stays as it is.'),
		APPROVE: t(locale, 'You are fine with merging. GitHub counts your approval.'),
		REQUEST_CHANGES: t(
			locale,
			'Merging waits until {author} pushes fixes and you review again.'
		).replace('{author}', author),
	};
	return (
		<Popover
			open={open}
			onClose={close}
			anchor={anchor}
			side="top"
			align="end"
			width={440}
			label={t(locale, 'Finish review')}
			note={t(locale, 'as you, {name}').replace('{name}', viewer)}
			locale={locale}
			data-pr-finish={target.number}
			onKeyDown={(event) => {
				if (event.key === 'Enter' && primaryKey(event)) {
					event.preventDefault();
					event.stopPropagation();
					submit();
				}
			}}>
			<div className={styles.body} data-dim={working || undefined} aria-busy={working || undefined}>
				{failure && (
					<Banner
						size="s"
						tone="error"
						title={failure.text}
						action={
							failure.draft ? (
								<Button onClick={goToComment}>{t(locale, 'Go to the comment')}</Button>
							) : undefined
						}
					/>
				)}
				{undecided > 0 && (
					<Banner
						size="s"
						tone="warning"
						data-finish-undecided={undecided}
						title={t(
							locale,
							'{n} from the agent go out too. You have not gone through them.'
						).replace('{n}', commentCount(locale, undecided))}
						action={<Button onClick={goThrough}>{t(locale, 'Go through')}</Button>}
					/>
				)}
				{hint && (
					<Banner
						size="s"
						tone="done"
						title={t(locale, 'The agent suggests {decision}: {reason}')
							.replace('{decision}', t(locale, decisionNames[hint.event]))
							.replace('{reason}', hint.reason)}
					/>
				)}
				<div className={styles.options} role="radiogroup" aria-label={t(locale, 'Verdict')}>
					{decisions.map((item) => {
						const off = own && item.event !== 'COMMENT';
						return (
							<OptionCard
								key={item.event}
								name="review-verdict"
								checked={event === item.event}
								disabled={off}
								glyph={item.glyph}
								title={t(locale, decisionNames[item.event])}
								description={
									off ? t(locale, 'GitHub does not take this on your own PR.') : notes[item.event]
								}
								onChange={() => void actions.setReview({ event: item.event })}
							/>
						);
					})}
				</div>
				{writing ? (
					<div className={styles.writing} aria-busy="true">
						<Skeleton widths={[92, 78, 60]} />
					</div>
				) : (
					<TextArea
						className={styles.text}
						data-generated={generated || undefined}
						aria-label={t(locale, 'Review comment')}
						placeholder={t(locale, 'Review comment, optional')}
						value={body}
						onChange={(event) => {
							setBody(event.target.value);
							setGenerated(false);
						}}
						onBlur={() => void save()}
					/>
				)}
				<div className={styles.row} data-size="s">
					<button
						type="button"
						className={styles.disclosure}
						aria-expanded={shown}
						data-finish-preview
						onClick={() => setShown((value) => !value)}>
						<Glyph name="sidebar-chevron" size={9} />
						{t(locale, 'What GitHub gets')}
						{drafts.length > 0 && ` · ${commentCount(locale, drafts.length)}`}
					</button>
					<span className={styles.space} />
					{writing ? (
						<Button disabled>
							<Spinner size={11} />
							{t(locale, 'Writing…')}
						</Button>
					) : (
						<GenerateButton
							label={t(locale, generated ? 'Generate again' : 'Generate from the drafts')}
							disabled={!drafts.length || noAgent}
							title={!drafts.length ? t(locale, 'No comments to write from') : undefined}
							onClick={() => {
								setWriting(true);
								void window.brigadir
									.writePullRequestReviewBody(task, target)
									.then(
										(text) => {
											setBody(text);
											setGenerated(true);
											void actions.setReview({ body: text });
										},
										() => toastError(t(locale, 'Could not write the summary.'))
									)
									.finally(() => setWriting(false));
							}}
						/>
					)}
				</div>
				{shown && (
					<GitHubPreview
						locale={locale}
						viewer={viewer}
						event={event}
						body={body}
						drafts={drafts}
						bad={failure?.draft ?? null}
						reason={failure?.reason ?? ''}
					/>
				)}
			</div>
			<div className={styles.foot} data-size="m">
				<Button
					appearance="primary"
					className={styles.wide}
					disabled={working || empty}
					title={empty ? t(locale, 'A comment needs text or comments on lines.') : undefined}
					data-review-send
					onClick={submit}>
					{sending && <Spinner size={11} />}
					{sending
						? t(locale, 'Sending…')
						: t(locale, failure ? 'Send again' : own ? 'Send as a comment' : 'Send the review')}
					{!sending && <span className={styles.kbd}>{formatAccelerator('CmdOrCtrl+Enter')}</span>}
				</Button>
				<div className={styles.or}>
					{t(locale, own ? 'or don’t send' : 'or don’t send — fix it')}
				</div>
				<span className={styles.fix} title={fixOff || undefined}>
					<Button
						className={styles.wide}
						disabled={working || Boolean(fixOff)}
						data-review-hand
						onClick={() => void saved(hand)()}>
						{handing ? (
							<Spinner size={11} />
						) : (
							<span className={styles.accent}>
								<Glyph name="generate" size={11} />
							</span>
						)}
						{t(locale, 'Hand to the agent to fix')}
					</Button>
				</span>
				{!fixOff && (
					<>
						<small className={styles.note}>{fix!.text}</small>
						<label className={styles.check} data-size="s">
							<Choice
								type="checkbox"
								label={t(locale, 'Also send the comments to the PR')}
								checked={review.sendComments}
								disabled={working}
								onChange={(change) =>
									void actions.setReview({ sendComments: change.target.checked })
								}
							/>
							<span>{t(locale, 'Also send the comments to the PR')}</span>
						</label>
					</>
				)}
			</div>
		</Popover>
	);
}

function GitHubPreview({
	locale,
	viewer,
	event,
	body,
	drafts,
	bad,
	reason,
}: {
	locale: Locale;
	viewer: string;
	event: Decision;
	body: string;
	drafts: PRDraft[];
	bad: string | null;
	reason: string;
}) {
	const verbs: Record<Decision, MessageKey> = {
		COMMENT: 'commented (review)',
		APPROVE: 'approved these changes',
		REQUEST_CHANGES: 'requested changes',
	};
	return (
		<div className={styles.preview} data-review-preview>
			<div className={styles.previewHead}>
				<Avatar login={viewer} size="m" />
				<b>{viewer}</b>
				<span>{t(locale, verbs[event])}</span>
				<span className={styles.space} />
				<span className={styles.previewGlyph} data-event={event}>
					<Glyph name={decisions.find((item) => item.event === event)!.glyph} size={13} />
				</span>
			</div>
			{body.trim() ? (
				<div className={styles.previewBody}>{body}</div>
			) : (
				<div className={styles.previewBody} data-none>
					{t(locale, drafts.length ? 'No summary' : 'No summary · no comments')}
				</div>
			)}
			{drafts.map((draft) => (
				<div
					key={draft.id}
					className={styles.previewComment}
					data-review-comment={draft.id}
					data-bad={bad === draft.id || undefined}>
					<FileIcon name={fileName(draft.path)} />
					<div>
						<span className={styles.previewPlace}>
							{fileName(draft.path)}:{lines(draft)}
						</span>
						<CommentText text={draft.body} />
						{bad === draft.id && reason && <span className={styles.previewError}>{reason}</span>}
					</div>
				</div>
			))}
		</div>
	);
}
