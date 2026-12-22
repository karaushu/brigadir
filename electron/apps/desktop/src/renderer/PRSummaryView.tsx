import { useState, type ReactNode } from 'react';
import {
	commitCount,
	commitsSince,
	fileCount,
	locateSummaryItem,
	newCommitCount,
	summaryChecks,
	t,
	type AgentTask,
	type FileDiff,
	type Locale,
	type PRDraft,
	type PRRefKey,
	type PRSummaryItem,
	type PullRequestDetail,
	chapterFiles,
} from '@brigadir/core';
import { usePRReview } from './pr-review';
import {
	generateSummary,
	stopSummary,
	summarySignIn,
	toggleSummaryCheck,
	usePRSummary,
} from './pr-summary';
import { shownFiles } from './pr-viewed';
import { HelperCapsule, useHelperRun } from './HelperAgent';
import { useWorkspace } from './store';
import { signInAgent } from './agent-sign-in';
import { Banner } from './ui/Banner';
import { Button, Choice } from './ui/Controls';
import { Glyph } from './ui/Glyph';
import { Skeleton, Spinner } from './ui/Loading';
import { ChangeCounts } from './ui/ChangeCounts';
import styles from './PRSummaryView.module.css';

const fileName = (path: string) => path.split('/').at(-1) || path;
const folderOf = (path: string) => {
	const slash = path.lastIndexOf('/');
	return slash > 0 ? path.slice(0, slash) : '';
};
const lines = (draft: Pick<PRDraft, 'startLine' | 'line'>) =>
	draft.startLine && draft.startLine < draft.line
		? `${draft.startLine}–${draft.line}`
		: String(draft.line);
const place = (item: PRSummaryItem) =>
	`${fileName(item.path ?? '')}${item.start ? `:${item.start}${item.end && item.end !== item.start ? `–${item.end}` : ''}` : ''}`;
/** The lines a draft is on, from the file both sides of the PR diff carry (spec/appearance#evolution-redesign quote). */
const quoteOf = (diff: FileDiff | undefined, draft: PRDraft) => {
	if (!diff) return '';
	const text = draft.side === 'LEFT' ? diff.beforeText : diff.afterText,
		all = text.split('\n');
	return all.slice((draft.startLine ?? draft.line) - 1, draft.line).join('\n');
};

/**
 * spec/pull-requests-and-ci#pr-summary: the agent summary on a PR page's Overview (cache by head SHA). The header carries the Helper capsule
 * and Regenerate or Stop; then the whole change in a few sentences, its parts in reading order (spec/pull-requests-and-ci#pr-chapters),
 * risky spots as `file:line` links and «What to check» ticks (only for the person, never sent). No summary — a quiet reason with at most
 * one action.
 */
export function PRSummaryView({
	task,
	target,
	locale,
	detail,
	goTo,
}: {
	task: AgentTask;
	target: PRRefKey;
	locale: Locale;
	detail: PullRequestDetail;
	goTo(path: string, start: number | null, end?: number | null): void;
}) {
	const state = usePRSummary(task, target),
		{ viewing } = usePRReview(task, target),
		appearance = useWorkspace((value) => value.appearance),
		helper = useHelperRun('prSummary');
	const provider = appearance.agentProvider ?? 'claude',
		agentName = provider === 'codex' ? 'Codex' : 'Claude',
		agentsOn = appearance.agentsEnabled ?? { claude: true, codex: true },
		noAgent = !agentsOn.claude && !agentsOn.codex,
		zero = detail.files.length === 0,
		files = detail.files.map((file) => file.path);
	const generate = () => void generateSummary(task, target, helper.run),
		stop = () => stopSummary(task, target),
		toggle = (key: string) => toggleSummaryCheck(task, target, key);
	const capsule = (
		<HelperCapsule
			locale={locale}
			title={t(locale, 'Summary agent')}
			state={helper}
			onRun={(run) => {
				void generateSummary(task, target, run);
			}}
		/>
	);
	const [changed, setChanged] = useState(false);
	const summary = state.summary,
		stale = !!summary && summary.headSha !== detail.headSha,
		since = stale ? commitsSince(detail.commits, summary.headSha) : null,
		// The lines of the PR as its files count them: GitHub's totals may lag a push.
		added = detail.files.reduce((sum, file) => sum + file.additions, 0),
		removed = detail.files.reduce((sum, file) => sum + file.deletions, 0);
	const head = (
		glyph: ReactNode,
		tail: ReactNode,
		tone: 'ready' | 'quiet' | 'writing' = 'ready'
	) => (
		<div className={styles.sumHead} data-size="s" data-tone={tone}>
			{glyph}
			<b>{t(locale, 'Summary')}</b>
			<span className={styles.space} />
			{tail}
		</div>
	);
	const quiet = (
		text: string,
		options: { glyph?: ReactNode; action?: ReactNode; error?: boolean; capsule?: boolean } = {}
	) => (
		<section className={styles.summary} data-summary="quiet" aria-label={t(locale, 'Summary')}>
			{head(
				<Glyph name="generate" size={13} />,
				options.capsule === false ? null : capsule,
				'quiet'
			)}
			<Banner
				size="s"
				tone={options.error ? 'error' : 'quiet'}
				glyph={options.glyph}
				title={text}
				action={options.action}
			/>
		</section>
	);
	const generateButton = (
		<Button onClick={generate}>
			<span className={styles.accent}>
				<Glyph name="generate" size={11} />
			</span>
			{t(locale, 'Generate a summary')}
		</Button>
	);
	if (state.busy)
		return (
			<section
				className={styles.summary}
				data-summary="writing"
				aria-busy="true"
				aria-label={t(locale, 'Summary')}>
				{head(
					<Spinner size={13} />,
					<>
						{capsule}
						<Button onClick={stop}>{t(locale, 'Stop')}</Button>
					</>,
					'writing'
				)}
				<p className={styles.expl} role="status">
					{t(locale, 'Reading {n}… The code is ready to read meanwhile.').replace(
						'{n}',
						fileCount(locale, detail.files.length)
					)}
				</p>
				<Skeleton widths={[94, 86, 60]} />
				<Heading>{t(locale, 'Risky spots')}</Heading>
				<Skeleton widths={[88, 70]} />
				<Heading>{t(locale, 'What to check')}</Heading>
				<Skeleton widths={[76, 52]} />
			</section>
		);
	if (zero)
		return quiet(t(locale, 'Nothing to summarize: the PR changes no files.'), { capsule: false });
	if (!summary) {
		if (state.error === summarySignIn)
			return quiet(
				t(locale, 'Sign in to {agent} to get a summary. The review works without it.').replace(
					'{agent}',
					agentName
				),
				{
					capsule: false,
					glyph: (
						<span className={styles.amber}>
							<Glyph name="agent-key" size={13} />
						</span>
					),
					action: (
						<Button
							onClick={() => {
								void signInAgent(provider).catch(() => {});
							}}>
							{t(locale, 'Sign in to {agent}…').replace('{agent}', agentName)}
						</Button>
					),
				}
			);
		if (state.error)
			return quiet(
				state.error === 'failed'
					? t(locale, 'Could not write the summary.')
					: t(
							locale,
							'Could not write the summary: {reason}. The review works without it.'
						).replace('{reason}', state.error.replace(/\.$/, '')),
				{ error: true, action: <Button onClick={generate}>{t(locale, 'Retry')}</Button> }
			);
		if (noAgent)
			return quiet(
				t(locale, 'No agent can write a summary: Claude and Codex are off in Settings ▸ Agents.'),
				{
					capsule: false,
					action: (
						<Button
							onClick={() => {
								window.dispatchEvent(
									new CustomEvent('brigadir:open-settings', { detail: 'agents' })
								);
							}}>
							{t(locale, 'Open Settings')}
						</Button>
					),
				}
			);
		if (state.read)
			return quiet(
				t(
					locale,
					'No summary yet. The agent tells what changed and splits the files into parts to read in order.'
				),
				{
					action: generateButton,
				}
			);
		return quiet(t(locale, 'Reading the summary…'));
	}
	const shown = shownFiles(detail.files, viewing),
		risky = summary.watch.map((item) => locateSummaryItem(item, files)),
		checks = summaryChecks(summary, files),
		ticked = checks.filter((_, index) => state.checked[`${summary.headSha}:${index}`]).length,
		tldr = summary.headline || summary.done[0]?.text || '',
		minutes =
			summary.minutes ?? Math.max(2, Math.round((added + removed) / 25 + detail.files.length));
	return (
		<section className={styles.summary} data-summary="ready" aria-label={t(locale, 'Summary')}>
			{head(
				<Glyph name="generate" size={13} />,
				<>
					{capsule}
					<Button variant="ghost" onClick={generate}>
						{t(locale, 'Regenerate')}
					</Button>
				</>
			)}
			{stale && (
				<Banner
					size="s"
					tone="warning"
					data-summary-stale
					title={
						since === null
							? t(locale, 'The PR changed since the summary.')
							: t(locale, '{n} since the summary.').replace(
									'{n}',
									newCommitCount(locale, since.length)
								)
					}
					action={
						<Button onClick={generate}>
							<span className={styles.accent}>
								<Glyph name="generate" size={11} />
							</span>
							{t(locale, 'Update summary')}
						</Button>
					}
				/>
			)}
			{tldr && <p className={styles.tldr}>{tldr}</p>}
			{summary.chapters && (
				<>
					<Heading>
						{t(locale, 'Reading order')}
						<small className={styles.headingTail}>
							{t(locale, '{n} of {total} viewed')
								.replace('{n}', String(shown.filter((file) => file.viewed).length))
								.replace('{total}', String(shown.length))}
						</small>
					</Heading>
					<ol className={styles.chapters} data-pr-chapters={summary.chapters.length}>
						{chapterFiles(shown, summary.chapters).map(({ chapter, files: own }, index) => {
							const risks = chapter
								? risky.filter((item) => own.some((file) => file.path === item.path)).length
								: 0;
							return (
								<li key={chapter?.title ?? ''}>
									<button
										type="button"
										className={styles.rowButton}
										aria-label={`${t(locale, 'Go to the code')} · ${chapter?.title ?? t(locale, 'Other files')}`}
										onClick={() => goTo((own.find((file) => !file.viewed) ?? own[0]!).path, null)}
									/>
									<span
										className={styles.chapterNumber}
										data-read={own.every((file) => file.viewed) || undefined}>
										{own.every((file) => file.viewed) ? (
											<Glyph name="tick" size={11} />
										) : chapter ? (
											index + 1
										) : (
											'…'
										)}
									</span>
									<span className={styles.chapterCopy}>
										<b>{chapter?.title ?? t(locale, 'Other files')}</b>
										{chapter?.why && <span>{chapter.why}</span>}
										{risks > 0 && (
											<span className={styles.amber}>
												<Glyph name="review-warning" size={11} />
												{`${t(locale, 'Risky spots')} · ${risks}`}
											</span>
										)}
									</span>
									<small>
										{fileCount(locale, own.length)}{' '}
										<ChangeCounts
											additions={own.reduce((sum, file) => sum + file.additions, 0)}
											deletions={own.reduce((sum, file) => sum + file.deletions, 0)}
											locale={locale}
										/>
									</small>
								</li>
							);
						})}
					</ol>
				</>
			)}
			{risky.length ? (
				<>
					<Heading>
						<span className={styles.amber}>
							<Glyph name="review-warning" size={11} />
						</span>
						{t(locale, 'Risky spots')} · {risky.length}
					</Heading>
					<div className={styles.spots}>
						{risky.map((item, index) => (
							<SpotRow
								key={index}
								locale={locale}
								item={item}
								mark={
									<span className={styles.amber}>
										<Glyph name="review-warning" size={12} />
									</span>
								}
								goTo={goTo}
							/>
						))}
					</div>
				</>
			) : (
				<>
					<Heading>{t(locale, 'Risky spots')}</Heading>
					<p className={styles.none} data-pad>
						{t(locale, 'No risky spots found.')}
					</p>
				</>
			)}
			<Heading>
				{t(locale, 'What to check')}
				{checks.length > 0 &&
					` · ${t(locale, '{n} of {total}')
						.replace('{n}', String(ticked))
						.replace('{total}', String(checks.length))}`}
				{checks.length > 0 && (
					<small className={styles.headingTail}>{t(locale, 'only for you')}</small>
				)}
			</Heading>
			{checks.length ? (
				<div className={styles.checks}>
					{checks.map((item, index) => {
						const key = `${summary.headSha}:${index}`;
						return (
							<label
								key={key}
								className={styles.checkRow}
								data-done={state.checked[key] || undefined}>
								<Choice
									type="checkbox"
									label={item.text}
									checked={Boolean(state.checked[key])}
									onChange={() => toggle(key)}
								/>
								<span>{item.text}</span>
							</label>
						);
					})}
				</div>
			) : (
				<p className={styles.none} data-pad>
					{t(locale, 'Nothing beyond the diff.')}
				</p>
			)}
			{!summary.chapters && (
				<>
					<Heading>
						{t(locale, 'What changed')} · {summary.done.length}
						{summary.done.length > 0 && (
							<button
								type="button"
								className={styles.headingToggle}
								aria-expanded={changed}
								onClick={() => setChanged((value) => !value)}>
								{t(locale, changed ? 'Less (summary)' : 'Show')}
							</button>
						)}
					</Heading>
					{changed && summary.done.length > 0 && (
						<div className={styles.spots} data-summary-changed>
							{summary.done.map((item, index) => (
								<SpotRow
									key={index}
									locale={locale}
									item={locateSummaryItem(item, files)}
									mark={<span className={styles.markGap} />}
									goTo={goTo}
								/>
							))}
						</div>
					)}
				</>
			)}
			<p className={styles.expl} data-summary-size>
				{fileCount(locale, detail.files.length)} ·{' '}
				<ChangeCounts additions={added} deletions={removed} locale={locale} /> ·{' '}
				{commitCount(locale, detail.commits.length)} · ~
				{t(locale, '{n} min').replace('{n}', String(minutes))}
			</p>
		</section>
	);
}
/**
 * A spot of the summary: a mark, the `file:line` link on its own line and the text, wrapped. The whole
 * row lands the diff on the lines (rule 15); a spot without a file is text only.
 */
function SpotRow({
	locale,
	item,
	mark,
	goTo,
}: {
	locale: Locale;
	item: PRSummaryItem;
	mark: ReactNode;
	goTo(path: string, start: number | null, end?: number | null): void;
}) {
	const where = item.path ? place(item) : '';
	return (
		<div className={styles.row} data-spot>
			{item.path && (
				<button
					type="button"
					className={styles.rowButton}
					aria-label={`${t(locale, 'Go to the code')} · ${where}`}
					title={item.path}
					onClick={() => goTo(item.path!, item.start, item.end)}
				/>
			)}
			<span className={styles.rowMark}>{mark}</span>
			<span className={styles.spotCopy}>
				{where && <span className={styles.spotLink}>{where}</span>}
				<span>{item.text}</span>
			</span>
		</div>
	);
}

export function Heading({ children, agent = false }: { children: ReactNode; agent?: boolean }) {
	return (
		<h4 className={styles.heading}>
			{agent && <Glyph name="generate" size={10} />}
			{children}
		</h4>
	);
}
