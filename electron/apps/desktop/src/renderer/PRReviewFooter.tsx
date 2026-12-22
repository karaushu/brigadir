import { draftCount, prAge, t, type AgentTask, type Locale, type PRRefKey } from '@brigadir/core';
import { openReview, usePRReview } from './pr-review';
import { Button, IconButton } from './ui/Controls';
import { Glyph } from './ui/Glyph';
import styles from './PRReviewFooter.module.css';

const sentLabels = {
	COMMENT: 'You commented',
	APPROVE: 'You approved',
	REQUEST_CHANGES: 'You requested changes',
} as const;

/** spec/pull-requests-and-ci#review-form: the way into the review — the Code tab of the PR's page. The PR panel footer and the page's header. */
export function StartReviewButton({
	task,
	target,
	locale,
	label = 'Start review',
	appearance = 'primary',
	iconOnly = false,
	open = () => openReview(task, target),
}: {
	task: AgentTask;
	target: PRRefKey;
	locale: Locale;
	label?: 'Start review' | 'Continue review' | 'New review';
	appearance?: 'primary' | 'neutral';
	/** A narrow header (Overview in a 400 px workspace): the window glyph alone, the name in its tooltip. */
	iconOnly?: boolean;
	/** The page itself only turns to its Code tab. */ open?: () => void;
}) {
	if (iconOnly)
		return (
			<IconButton
				label={t(locale, label)}
				appearance={appearance}
				variant={appearance === 'primary' ? 'solid' : 'ghost'}
				data-review-open={label}
				onClick={open}>
				<Glyph name="review" size={12} />
			</IconButton>
		);
	return (
		<Button appearance={appearance} data-review-open={label} onClick={open}>
			<Glyph name="review" size={13} />
			{t(locale, label)}
		</Button>
	);
}

/** spec/pull-requests-and-ci#review-form: the PR panel footer — the drafts and the way into the review. */
export function PRReviewFooter({
	task,
	locale,
	target,
}: {
	task: AgentTask;
	locale: Locale;
	target: PRRefKey;
}) {
	const { review, sent } = usePRReview(task, target),
		count = review.drafts.length,
		agent = review.drafts.filter((draft) => draft.fromAgent && !draft.accepted).length;
	if (sent && !count)
		return (
			<div className={styles.footer} data-pr-review-footer data-size="m">
				<span className={styles.sentGlyph} data-event={sent.event}>
					<Glyph
						name={
							sent.event === 'APPROVE'
								? 'check-pass'
								: sent.event === 'REQUEST_CHANGES'
									? 'review-changes'
									: 'bubble'
						}
						size={13}
					/>
				</span>
				<span className={styles.sent}>
					{t(locale, sentLabels[sent.event])} ·{' '}
					{Date.now() - sent.at < 60_000
						? t(locale, 'just now')
						: prAge(locale, new Date(sent.at).toISOString())}
				</span>
				<StartReviewButton
					task={task}
					target={target}
					locale={locale}
					label="New review"
					appearance="neutral"
				/>
			</div>
		);
	return (
		<div className={styles.footer} data-pr-review-footer data-size="m">
			<small className={styles.caption}>
				{count ? draftCount(locale, count) : t(locale, 'No drafts')}
				{agent > 0 && (
					<span title={t(locale, 'Suggestions from the agent')}>
						{' '}
						· {agent} <Glyph name="generate" size={10} />
					</span>
				)}
			</small>
			<StartReviewButton
				task={task}
				target={target}
				locale={locale}
				label={count ? 'Continue review' : 'Start review'}
			/>
		</div>
	);
}
