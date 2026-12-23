import { useBotDirectory } from './bots-data';
import { supervisesReview } from '@brigadir/core';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
	agentReviewLists,
	t,
	type AgentTask,
	type Locale,
	type PRDraft,
	type PRPostedComment,
	type PRRefKey,
} from '@brigadir/core';
import { DeckFill, DeckList, DeckRow, DeckRowButton, DeckRowGlyph, DeckRowText } from './ui/Deck';
import { Button, IconButton, Switch } from './ui/Controls';
import { Glyph } from './ui/Glyph';
import { toastError } from './ui/Toast';
import { openAgentReview } from './pr-agent';
import { message, prReviewStore, usePRReview } from './pr-review';
import styles from './PRReviewDeck.module.css';

const lines = (item: Pick<PRDraft, 'path' | 'line' | 'startLine'>) =>
	`${item.path}:${item.startLine && item.startLine < item.line ? `${item.startLine}-` : ''}${item.line}`;
const firstLine = (body: string) => body.trim().split('\n')[0] ?? '';

/**
 * spec/pull-requests-and-ci#review-deck: in a narrow column the switch's text gives way first — it hides while the row's line would be cut
 * beside it, and comes back once the line and the text both fit (the text's width is remembered from when it was shown).
 */
function useSwitchTextYields() {
	const ref = useRef<HTMLSpanElement>(null),
		textWidth = useRef(0),
		[hidden, setHidden] = useState(false);
	const check = () => {
		const line = ref.current?.nextElementSibling as HTMLElement | null | undefined,
			row = ref.current?.closest('li');
		if (!line || !row) return;
		const text = row.querySelector<HTMLElement>('[role="switch"][data-text] > span:first-child');
		if (text) textWidth.current = text.offsetWidth + 6;
		const range = document.createRange();
		range.selectNodeContents(line);
		const need = Math.ceil(range.getBoundingClientRect().width),
			room = line.clientWidth;
		setHidden((now) => (now ? need + textWidth.current > room : need > room));
	};
	// The line changes with the counts and the language: measure after every render, and when the column resizes.
	useLayoutEffect(check);
	useEffect(() => {
		const row = ref.current?.closest('li');
		if (!row) return;
		const observer = new ResizeObserver(check);
		observer.observe(row);
		return () => observer.disconnect();
	}, [ref.current]);
	return [ref, hidden] as const;
}

/**
 * spec/pull-requests-and-ci#review-deck: the PR row of the chat of the PR's agent — what the agent left in the PR and what waits for the person,
 * with `Watch new commits` (spec/pull-requests-and-ci#review-watch). One row of the composer deck (ui/Deck, rule 17); open, two lists.
 */
export function PRReviewDeck({
	task,
	locale,
	disabled,
	open: initial = false,
}: {
	task: AgentTask;
	locale: Locale;
	disabled: boolean;
	/** Starts open (the tests: a server render cannot click the chevron). */
	open?: boolean;
}) {
	const review = task.prReview!,
		ref: PRRefKey = { scopeId: review.scopeId, number: review.number },
		state = usePRReview(task, ref),
		[shown, setShown] = useState(initial),
		[saving, setSaving] = useState(false),
		[measure, narrow] = useSwitchTextYields();
	const { posted, waiting } = agentReviewLists(state.review, task.id);
	const own = state.review.agentReview,
		watching = own?.taskId === task.id && own.watch,
		prState = state.detail?.summary.state ?? null,
		ended = prState === 'MERGED' || prState === 'CLOSED';
	const watcher = useBotDirectory().bots.find((x) =>
		x.reviews?.some((row) => row.task?.id === task.id && supervisesReview(row.state))
	);
	const parts = [
		...(watcher ? [t(locale, 'Watched by {bot}').replace('{bot}', watcher.bot.name)] : []),
		...(ended ? [t(locale, prState === 'MERGED' ? 'merged' : 'closed')] : []),
		...(posted.length ? [t(locale, '{n} in the PR').replace('{n}', String(posted.length))] : []),
		...(waiting.length ? [t(locale, '{n} for you').replace('{n}', String(waiting.length))] : []),
	];
	const line = parts.length ? parts.join(' · ') : t(locale, 'no comments yet');
	// The switch stays enabled while its write runs, so keyboard focus stays on it; a second press waits for the first.
	const watch = async (on: boolean) => {
		if (saving) return;
		setSaving(true);
		try {
			const next = await window.brigadir.watchPullRequest(task, ref, on);
			prReviewStore(task, ref).setState({ review: next });
		} catch (error) {
			toastError(message(error));
		} finally {
			setSaving(false);
		}
	};
	const openComment = (item: PRPostedComment) => {
		const url =
			item.url ?? (state.detail ? `${state.detail.summary.url.replace(/\/$/, '')}/files` : null);
		if (url) void window.brigadir.openWebLink(url).catch(() => {});
	};
	return (
		<>
			<DeckList label={t(locale, 'Pull request comments')} data-pr-review-deck>
				<DeckRow
					hover
					tone={waiting.length ? 'amber' : undefined}
					label={
						<DeckRowGlyph tone={waiting.length ? 'amber' : undefined}>
							<Glyph name="pr-branch" size={12} />
						</DeckRowGlyph>
					}
					actions={
						<>
							<Switch
								size="s"
								text={!narrow}
								label={t(locale, 'Watch new commits')}
								checked={watching && !ended}
								disabled={disabled || ended}
								onChange={(on) => void watch(on)}
							/>
							{waiting.length > 0 && (
								<Button size="s" variant="ghost" onClick={() => openAgentReview(task)}>
									{t(locale, 'Continue review')}
								</Button>
							)}
							<IconButton
								size="s"
								label={t(locale, shown ? 'Collapse' : 'Expand')}
								disclosure
								aria-expanded={shown}
								onClick={() => setShown(!shown)}>
								<Glyph name="chevron-down" size={12} />
							</IconButton>
						</>
					}>
					<DeckRowButton expanded={shown} onClick={() => setShown(!shown)}>
						<span ref={measure} className={styles.measure} />
						<DeckRowText title={`PR #${review.number}`} line={line} />
					</DeckRowButton>
				</DeckRow>
			</DeckList>
			{shown && (
				<DeckFill>
					{posted.length === 0 && waiting.length === 0 ? (
						<p className={styles.empty}>{t(locale, 'No comments yet')}</p>
					) : null}
					{posted.length > 0 && (
						<DeckList label={t(locale, 'In the PR')} data-pr-review-list="posted">
							{posted.map((item, index) => (
								<DeckRow
									key={item.id}
									hover
									label={
										index === 0 &&
										`${t(locale, 'In the PR')} · ${new Intl.NumberFormat(locale).format(posted.length)}`
									}
									actions={
										<span
											className={styles.mark}
											title={t(locale, item.by === 'agent' ? 'from the agent' : 'sent by you')}>
											<Glyph name={item.by === 'agent' ? 'generate' : 'person'} size={12} />
										</span>
									}>
									<DeckRowButton onClick={() => openComment(item)}>
										<Comment item={item} />
									</DeckRowButton>
								</DeckRow>
							))}
						</DeckList>
					)}
					{waiting.length > 0 && (
						<DeckList label={t(locale, 'For you')} data-pr-review-list="waiting">
							{waiting.map((item, index) => (
								<DeckRow
									key={item.id}
									hover
									label={
										index === 0 &&
										`${t(locale, 'For you')} · ${new Intl.NumberFormat(locale).format(waiting.length)}`
									}
									actions={
										<span className={styles.mark} title={t(locale, 'from the agent')}>
											<Glyph name="generate" size={12} />
										</span>
									}>
									<DeckRowButton onClick={() => openAgentReview(task)}>
										<Comment item={item} />
									</DeckRowButton>
								</DeckRow>
							))}
						</DeckList>
					)}
				</DeckFill>
			)}
		</>
	);
}
function Comment({ item }: { item: Pick<PRDraft, 'path' | 'line' | 'startLine' | 'body'> }) {
	return (
		<p>
			<code className={styles.path}>{lines(item)}</code>{' '}
			<span className={styles.text}>{firstLine(item.body)}</span>
		</p>
	);
}
