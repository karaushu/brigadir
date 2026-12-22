import { createPortal } from 'react-dom';
import {
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	type CSSProperties,
	type ReactNode,
} from 'react';
import {
	commitCount,
	draftCount,
	fileCount,
	handedCount,
	layoutLimits,
	relativeAge,
	summaryMarks,
	summarySpots,
	t,
	type AgentTask,
	type FileDiff,
	type Locale,
	type PRDraft,
	type PRRefKey,
	type PRSummaryItem,
	type PRThread,
	type PullRequestDetail,
	chapterFiles,
	isOpenPR,
	type PRChapter,
} from '@brigadir/core';
import { prOwnerTask } from './pr-agent';
import { keepPRPath, prReviewStore, showPRTab, usePRPage, usePRReview } from './pr-review';
import { PRFinish, type ReviewFailure as Failure } from './PRFinish';
import { dismissSummarySpot, generateSummary, usePRSummary } from './pr-summary';
import { shownFiles } from './pr-viewed';
import { usePullRequests } from './PullRequests';
import { AgentReviewButton, PRFileRow } from './PullRequestPanel';
import { CommentText, commentLine } from './PRThreads';
import type { ReviewChoice } from './ReviewLaunch';
import { PRDiffView, type PRCrumb } from './PRDiffView';
import { useTaskState } from './task-state';
import { useWorkspace } from './store';
import { useSurfaceLayout } from './surface-layout';
import { Avatar } from './ui/Avatar';
import { Banner } from './ui/Banner';
import { CodeQuote } from './ui/CodeQuote';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { Button, Choice, IconButton } from './ui/Controls';
import { FileIcon } from './ui/FileIcon';
import { Glyph } from './ui/Glyph';
import { LoadingStatus, Spinner } from './ui/Loading';
import { TextArea } from './ui/Input';
import { MenuItem, MenuPopover } from './ui/Popover';
import { PopupClose } from './ui/PopupClose';
import { ProgressBar } from './ui/ProgressBar';
import { ResizeHandle } from './ui/ResizeHandle';
import { primaryKey } from './ui/primary-key';
import { SpotBadges } from './ui/SpotBadges';
import { showToast, toastError } from './ui/Toast';
import styles from './PRCode.module.css';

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

/** What the Code tab needs from the screen the page is on: where agents and prompts go from there. */
export type PRCodeHost = {
	/** The page stands over a project's main tree, not in a task with a worktree of its own. */ mainTree: boolean;
	onCompose(
		text: string,
		focus?: boolean,
		immediate?: boolean,
		name?: string,
		after?: string
	): Promise<boolean>;
	onDeliver?: ((text: string, to: AgentTask) => Promise<void>) | undefined;
	/** spec/pull-requests-and-ci#review-launch: starts the review the launch dialog describes; answers whether its task started. */
	onAgentReview?: ((choice: ReviewChoice) => Promise<boolean>) | undefined;
	/** spec/pull-requests-and-ci#review-with-agent: `Open the review` — the live review task of this PR. */
	onOpenReview?: ((review: AgentTask) => void) | undefined;
	/** `owner`: the PR's task, which gets the fixes in its chat (spec/pull-requests-and-ci#review-form). */
	onAgentFix?: ((sendComments: boolean, owner: AgentTask | null) => Promise<boolean>) | undefined;
	/** spec/pull-requests-and-ci#pr-queue: the queue's sidebar takes the files while the code is read; none — they stand beside the diff. */
	filesSlot?: HTMLElement | null | undefined;
};

/**
 * spec/pull-requests-and-ci#review-form: the Code tab of a PR page. Files (in the queue's place, or left of the diff), the diff, the comments
 * and the agent summary at its right, and the dock with `Finish review`. Drafts are in the PR (spec/pull-requests-and-ci#review-drafts), so
 * leaving the tab loses nothing.
 */
const noDiffs: Record<string, FileDiff | 'loading' | 'failed'> = {};
export function PRCode({
	task,
	target,
	locale,
	projectName,
	detail,
	host,
}: {
	task: AgentTask;
	target: PRRefKey;
	locale: Locale;
	projectName: string;
	detail: PullRequestDetail;
	host: PRCodeHost;
}) {
	const { review, busy, actions, viewing, viewedError } = usePRReview(task, target),
		page = usePRPage(task, target),
		summary = usePRSummary(task, target),
		viewer = usePullRequests()?.data?.viewer ?? null,
		appearance = useWorkspace((state) => state.appearance),
		tasks = useWorkspace((state) => state.workspace?.tasks),
		[, setTaskState] = useTaskState(task);
	const { onAgentReview, onAgentFix, filesSlot } = host;
	const [commenting, setCommenting] = useState(false),
		[finishing, setFinishing] = useState(false),
		finishAnchor = useRef<HTMLButtonElement>(null),
		[path, setPath] = useState<string | null>(page.jump?.path ?? page.path),
		[landing, setLanding] = useState<{ path: string; start: number; end: number } | null>(null),
		/** spec/pull-requests-and-ci#pr-definition: where ⌘+click came from, for `Back to {file}`. */ [
			crumb,
			setCrumb,
		] = useState<PRCrumb | null>(null),
		/** The exact line that ⌘+click or `Back to {file}` lands on; `navigation` counts every move so a late lookup loses. */ [
			reveal,
			setReveal,
		] = useState<{ path: string; line: number; id: number; unchanged: boolean } | null>(null),
		[navigation, setNavigation] = useState(0),
		landings = useRef(0),
		[cache, setCache] = useState<{
			revision: string;
			files: Record<string, FileDiff | 'loading' | 'failed'>;
		}>({ revision: '', files: {} }),
		[narrow, setNarrow] = useState(false),
		[tight, setTight] = useState(false),
		[sending, setSending] = useState(false),
		[handing, setHanding] = useState(false),
		[failure, setFailure] = useState<Failure>(null),
		root = useRef<HTMLDivElement>(null),
		fileList = useRef<HTMLDivElement>(null);
	// The files and the comments are dragged wider like the app's own columns, kept in surface-layout.json.
	const filesWidth = useSurfaceLayout((state) => state.layout.reviewFilesWidth),
		columnWidth = useSurfaceLayout((state) => state.layout.reviewColumnWidth),
		{ resize: resizeLayout, save: saveLayout } = useSurfaceLayout.getState();
	// Below 1000 px the files go into a dropdown over the diff, unless the sidebar holds them; below 720 the comments take the diff's place
	// and the dock keeps glyphs.
	useLayoutEffect(() => {
		const element = root.current;
		if (!element) return;
		const observer = new ResizeObserver(([entry]) => {
			const width = entry?.contentRect.width ?? 1200;
			setNarrow(width < 1000);
			setTight(width < 720);
		});
		observer.observe(element);
		return () => observer.disconnect();
	}, []);
	const pr = detail.summary,
		open = isOpenPR(pr),
		own = pr.mine,
		revision = `${detail.headSha}:${detail.baseSha ?? ''}:${pr.base}`,
		diffs = cache.revision === revision ? cache.files : noDiffs,
		// spec/pull-requests-and-ci#pr-chapters: the files stand in the order the parts are read.
		groups = useMemo(
			() => chapterFiles(shownFiles(detail.files, viewing), summary.summary?.chapters),
			[detail, viewing, summary.summary]
		),
		files = useMemo(() => groups.flatMap((group) => group.files), [groups]),
		viewed = files.filter((file) => file.viewed).length,
		threads = detail.threads.filter((thread) => !thread.resolved),
		drafts = review.drafts,
		proposals = drafts.filter((draft) => draft.fromAgent && !draft.accepted),
		yours = drafts.filter((draft) => !draft.fromAgent || draft.accepted),
		zero = detail.files.length === 0;
	// spec/pull-requests-and-ci#pr-queue: a started review shows its progress from the review file, without reading the PR's files.
	useEffect(() => {
		if (!files.length) return;
		if (review.viewed && review.viewed.n === viewed && review.viewed.of === files.length) return;
		void window.brigadir.notePullRequestViewed(task, target, viewed, files.length).catch(() => {});
	}, [detail, viewed, files.length]);
	const goTo = (file: string, start: number | null, end?: number | null) => {
		setPath(file);
		setCrumb(null);
		setReveal(null);
		setNavigation((value) => value + 1);
		if (tight) setCommenting(false);
		if (start) {
			setLanding({ path: file, start, end: end ?? start });
			setTaskState({ diffLineTarget: start });
		} else setLanding(null);
	};
	// A link of the page's other tabs lands here.
	useEffect(() => {
		if (page.jump) goTo(page.jump.path, page.jump.start, page.jump.end);
	}, [page.jump?.id]);
	useEffect(() => {
		if (path) keepPRPath(task, target, path);
	}, [path]);
	// The first file opens with the tab; the selected one stays while the PR is read again.
	useEffect(() => {
		if (!files.length) return;
		// spec/pull-requests-and-ci#pr-definition: a definition in a file the PR did not change stays open; anything else falls back with its crumb.
		if (
			path &&
			(files.some((file) => file.path === path) || (reveal?.path === path && reveal.unchanged))
		)
			return;
		goTo((files.find((file) => !file.viewed) ?? files[0]!).path, null);
	}, [files.map((file) => file.path).join('\n')]);
	useEffect(() => {
		void window.brigadir.preparePullRequestTrees(task, target).catch(() => {});
	}, [detail.headSha]);
	// The diffs belong to one head and base of the PR: another pair starts empty, an answer for an older pair is dropped,
	// and only the file shown and the quoted ones are read again.
	const reading = useRef(new Set<string>());
	const load = (file: string) => {
		// One read per file and revision, whoever asks: the shown file and the quotes of its suggestions ask together.
		const key = `${revision}\n${file}`;
		if (reading.current.has(key)) return;
		reading.current.add(key);
		const at = revision,
			put = (next: FileDiff | 'loading' | 'failed') =>
				setCache((value) =>
					value.revision === at
						? { revision: at, files: { ...value.files, [file]: next } }
						: next === 'loading'
							? { revision: at, files: { [file]: next } }
							: value
				);
		put('loading');
		void window.brigadir
			.preparePullRequestTrees(task, target)
			.catch(() => {})
			.then(() => window.brigadir.readPullRequestFileDiff(task, target, file))
			.then(put, () => put('failed'))
			.finally(() => reading.current.delete(key));
	};
	// spec/pull-requests-and-ci#pr-definition: a lookup against the older head loses too.
	useEffect(() => {
		setNavigation((value) => value + 1);
	}, [revision]);
	useEffect(() => {
		if (path && !diffs[path]) load(path);
	}, [path, revision]);
	// spec/pull-requests-and-ci#review-form: the file in the center is the selected row, scrolled into view however it was opened.
	useEffect(() => {
		if (!path) return;
		fileList.current
			?.querySelector(`[data-pr-file="${CSS.escape(path)}"]`)
			?.scrollIntoView({ block: 'nearest' });
	}, [path, navigation, files.length > 0, narrow, filesSlot]);
	// The agent's suggestions quote their lines: their files are read once.
	useEffect(() => {
		for (const draft of proposals) if (!diffs[draft.path]) load(draft.path);
	}, [proposals.map((draft) => draft.path).join('\n'), revision]);
	const agentsOn = appearance.agentsEnabled ?? { claude: true, codex: true },
		noAgent = !agentsOn.claude && !agentsOn.codex;
	const stale = summary.summary && summary.summary.headSha !== detail.headSha;
	// spec/pull-requests-and-ci#pr-summary: the summary writes itself when the code is first opened; the cache of any head is read, never
	// rewritten, and browsing the queue's Overviews asks no agent.
	useEffect(() => {
		if (!summary.read || summary.summary || summary.busy || summary.error || summary.stopped)
			return;
		if (!zero && !noAgent && appearance.prSummary !== false) void generateSummary(task, target);
	}, [summary.read]);
	/** spec/pull-requests-and-ci#pr-definition: open `file` on `line` exactly, with the crumb back (or none on the way back). */
	const land = (file: string, line: number, next: PRCrumb | null) => {
		// A file outside the PR's list is one the PR did not change: it stays open over a refresh.
		const unchanged = !files.some((item) => item.path === file);
		setPath(file);
		setLanding({ path: file, start: line, end: line });
		setReveal({ path: file, line, id: ++landings.current, unchanged });
		setNavigation((value) => value + 1);
		setCrumb(next);
	};
	const reviewTask = useMemo(
		() =>
			(tasks ?? [])
				.filter(
					(item) =>
						item.projectId === task.projectId &&
						item.prReview?.mode === 'review' &&
						item.prReview.number === target.number &&
						!item.archived
				)
				.sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))[0] ?? null,
		[tasks, task.projectId, target.number]
	);
	const owner = prOwnerTask(tasks ?? [], task.projectId, target, pr.url);
	const github = () => {
		void window.brigadir
			.openPullRequestPage(task.projectId, task.id, target.scopeId, target.number)
			.catch(() => {});
	};
	async function send() {
		if (sending || handing) return;
		setFailure(null);
		setSending(true);
		const done = await actions.submit();
		setSending(false);
		if (done) {
			setFinishing(false);
			showPRTab(task, target, 'overview');
			showToast(t(locale, 'Review sent to PR #{n}').replace('{n}', String(target.number)), {
				label: t(locale, 'Open on GitHub'),
				run: github,
			});
			return;
		}
		// GitHub names the line it did not take: the draft on it is the one to move or remove.
		const reason = prReviewStore(task, target).getState().error,
			lineAt = reason.match(/line (\d+)/i),
			bad =
				drafts.find(
					(draft) => (lineAt && Number(lineAt[1]) === draft.line) || reason.includes(draft.path)
				) ?? null;
		setFailure({
			text: reason
				? t(locale, 'GitHub did not accept the review: {reason} The drafts are saved.').replace(
						'{reason}',
						reason.replace(/\.?$/, '.')
					)
				: t(locale, 'Could not send the review. The drafts are saved.'),
			draft: bad?.id ?? null,
			reason,
		});
	}
	async function hand() {
		if (!onAgentFix || sending || handing) return;
		setFailure(null);
		setHanding(true);
		const done = await onAgentFix(review.sendComments, owner).finally(() => setHanding(false));
		if (done) {
			setFinishing(false);
			showPRTab(task, target, 'overview');
		}
	}
	const selected = files.find((file) => file.path === path) ?? null,
		diff = path ? diffs[path] : undefined;
	// spec/pull-requests-and-ci#pr-summary: the summary's ⚠ / ✓ on the files.
	const paths = detail.files.map((file) => file.path),
		marks = summary.summary ? summaryMarks(summary.summary, paths) : null;
	const tip = (item: PRSummaryItem) =>
		item.path && item.start ? `${place(item)} — ${item.text}` : item.text;
	const badges = (file: string, focusable = false) => {
		const mark = marks?.get(file);
		if (!mark) return null;
		return (
			<SpotBadges
				risks={mark.risks.map(tip)}
				checks={mark.checks.map(tip)}
				riskLabel={t(locale, 'Risky spot')}
				checkLabel={t(locale, 'To check')}
				focusable={focusable}
				go={(kind) => {
					const item = (kind === 'risk' ? mark.risks : mark.checks)[0]!;
					goTo(file, item.start, item.end);
				}}
			/>
		);
	};
	const agentButton = (iconOnly = false) =>
		onAgentReview &&
		!zero && (
			<AgentReviewButton
				iconOnly={iconOnly}
				locale={locale}
				projectId={task.projectId}
				scopeId={target.scopeId}
				number={target.number}
				title={pr.title}
				action="reviewSuggestions"
				run={onAgentReview}
				onOpenReview={(live) => host.onOpenReview?.(live)}
			/>
		);
	const failed = () => toastError(t(locale, 'Could not save the draft.'));
	const chapterName = (chapter: PRChapter | null) =>
			chapter ? chapter.title : t(locale, 'Other files'),
		at = groups.findIndex((group) => group.files.some((file) => file.path === path)),
		current = groups[at] ?? null,
		following = current ? (groups[at + 1] ?? null) : null,
		read = !!current && current.files.every((file) => file.viewed);
	const list = (
		<div className={styles.fileRows} ref={fileList} aria-label={t(locale, 'Files')} role="group">
			{zero ? (
				<Empty
					glyph="folder"
					title={t(locale, 'No files')}
					text={t(locale, 'The PR head and {base} have the same tree.').replace('{base}', pr.base)}
				/>
			) : (
				groups.map((group, index) => (
					<section
						key={group.chapter?.title ?? ''}
						className={styles.chapter}
						data-pr-chapter={group.chapter ? index + 1 : undefined}
						aria-label={chapterName(group.chapter)}>
						{groups[0]!.chapter && (
							<h3 title={group.chapter?.why || undefined}>
								<span
									className={styles.chapterNumber}
									data-current={group === current || undefined}
									aria-hidden="true">
									{group.chapter ? index + 1 : '…'}
								</span>
								<span className={styles.chapterTitle}>{chapterName(group.chapter)}</span>
								<small>
									{group.files.filter((file) => file.viewed).length}/{group.files.length}
								</small>
							</h3>
						)}
						{group.files.map((file) => (
							<PRFileRow
								key={file.path}
								file={file}
								locale={locale}
								projectName={projectName}
								comments={detail.threads
									.filter((thread) => thread.path === file.path)
									.reduce((sum, thread) => sum + thread.comments.length, 0)}
								opening={diffs[file.path] === 'loading' && file.path === path}
								pressed={file.path === path}
								saving={viewing[file.path]?.saving}
								pending={Boolean(viewing[file.path])}
								failed={viewedError?.path === file.path}
								badges={badges(file.path)}
								open={() => goTo(file.path, null)}
								view={() => {
									void actions.viewed(file.path, !file.viewed);
								}}
							/>
						))}
					</section>
				))
			)}
		</div>
	);
	return (
		<div className={styles.root} ref={root} data-pr-code={target.number}>
			{filesSlot &&
				createPortal(
					<div className={styles.slot} data-pr-files-slot>
						<div className={styles.slotHead} data-size="m">
							<Button
								variant="ghost"
								data-back-to-queue
								onClick={() => showPRTab(task, target, 'overview')}>
								<Glyph name="back" size={12} />
								{t(locale, 'Queue')}
							</Button>
							<span className={styles.space} />
							{summary.busy ? (
								<small className={styles.inline} role="status">
									<Spinner size={11} />
									{t(locale, 'Splitting into parts…')}
								</small>
							) : (
								<small>
									{viewed}/{files.length}
								</small>
							)}
						</div>
						{list}
					</div>,
					filesSlot
				)}
			<div
				className={styles.body}
				data-tight={tight || undefined}
				style={
					{
						'--review-files': `${filesWidth}px`,
						'--review-column': `${columnWidth}px`,
					} as CSSProperties
				}>
				{!filesSlot && !narrow && (
					<>
						<div className={styles.files}>{list}</div>
						<ResizeHandle
							edge="end"
							label={t(locale, 'Resize the files')}
							value={filesWidth}
							min={layoutLimits.reviewFilesWidth[0]}
							max={layoutLimits.reviewFilesWidth[1]}
							onChange={(value) => resizeLayout('reviewFilesWidth', value)}
							onCommit={saveLayout}
						/>
					</>
				)}
				<div className={styles.diff}>
					{!filesSlot && narrow && (
						<div className={styles.narrowFiles} data-size="m">
							<FilesDropdown
								locale={locale}
								files={files}
								viewed={viewed}
								path={path}
								select={(file) => goTo(file, null)}
							/>
						</div>
					)}
					{current && groups[0]!.chapter && (
						<div className={styles.chapterBar} data-size="s" data-pr-chapter-bar>
							<span>
								<b>
									{current.chapter && `${at + 1}. `}
									{chapterName(current.chapter)}
								</b>
								{current.chapter?.why && <small>{current.chapter.why}</small>}
							</span>
							<label className={styles.chapterViewed}>
								<Choice
									type="checkbox"
									label={t(locale, 'Part viewed')}
									checked={read}
									onChange={() => {
										for (const file of current.files)
											if (file.viewed === read) void actions.viewed(file.path, !read);
									}}
								/>
								<span>{t(locale, 'Part viewed')}</span>
							</label>
						</div>
					)}
					{zero ? (
						<Empty
							glyph="diff"
							title={t(locale, 'No changes')}
							text={t(locale, '{n}, but together they change nothing against {base}.')
								.replace('{n}', commitCount(locale, detail.commits.length))
								.replace('{base}', pr.base)}
							action={
								<Button onClick={github}>
									<Glyph name="external" size={11} />
									{t(locale, 'Open on GitHub')}
								</Button>
							}
						/>
					) : diff && typeof diff === 'object' ? (
						<PRDiffView
							key={diff.file.id}
							task={task}
							target={target}
							diff={diff}
							locale={locale}
							onCompose={host.onCompose}
							onDeliver={host.onDeliver}
							highlight={landing?.path === path ? landing : null}
							crumb={crumb}
							reveal={reveal?.path === path ? reveal : null}
							navigation={navigation}
							onBack={() => {
								if (!crumb?.from) return;
								land(crumb.from.path, crumb.from.line, null);
							}}
							onGoTo={(place, word, from) =>
								land(place.path, place.line, {
									text: word,
									start: place.line,
									end: place.line,
									from: { path: diff.file.path, line: from },
								})
							}
							summary={
								summary.summary
									? {
											spots: summarySpots(
												summary.summary,
												paths,
												diff.file.path,
												summary.dismissed
											),
											stale: Boolean(stale),
											dismiss: (spot) => dismissSummarySpot(task, target, spot.key),
											commented: () => setCommenting(true),
										}
									: undefined
							}
							head={(layout) => (
								<DiffHead
									layout={layout}
									locale={locale}
									path={diff.file.path}
									base={pr.base}
									head={detail.headSha}
									badges={badges(diff.file.path, true)}
									viewed={selected ? selected.viewed : null}
									view={() => {
										if (selected) void actions.viewed(selected.path, !selected.viewed);
									}}
								/>
							)}
						/>
					) : diff === 'failed' ? (
						<div className={styles.state} role="alert">
							<Glyph name="check-fail" size={13} />
							<span>{t(locale, 'The file could not be read.')}</span>
							<Button size="s" onClick={() => path && load(path)}>
								{t(locale, 'Retry')}
							</Button>
						</div>
					) : (
						<LoadingStatus label={t(locale, 'Reading the file changes…')} />
					)}
				</div>
				{commenting && (
					<>
						{!tight && (
							<ResizeHandle
								label={t(locale, 'Resize the comments')}
								value={columnWidth}
								min={layoutLimits.reviewColumnWidth[0]}
								max={layoutLimits.reviewColumnWidth[1]}
								onChange={(value) => resizeLayout('reviewColumnWidth', value)}
								onCommit={saveLayout}
							/>
						)}
						<aside className={styles.column} data-review-column aria-label={t(locale, 'Comments')}>
							<div className={styles.columnBody}>
								<Comments
									locale={locale}
									proposals={proposals}
									yours={yours}
									threads={threads}
									diffs={diffs}
									busy={busy}
									failure={failure}
									reviewTask={reviewTask}
									files={files.length}
									agentButton={agentButton()}
									onAgentReview={onAgentReview}
									goTo={goTo}
									accept={(draft) => {
										void actions.acceptDraft(draft.id).then((ok) => ok || failed());
									}}
									edit={async (draft, text, accept) => {
										const ok = await actions.editDraft(draft.id, text);
										if (ok && accept) await actions.acceptDraft(draft.id);
										if (!ok) failed();
										return ok;
									}}
									remove={(draft) => {
										void actions.removeDraft(draft.id).then((ok) => {
											if (!ok) toastError(t(locale, 'Could not delete the draft.'));
										});
									}}
									acceptAll={(drafts) => {
										void actions
											.acceptDrafts(drafts.map((draft) => draft.id))
											.then((ok) => ok || failed());
									}}
									dropAll={async (drafts) => {
										if (!(await actions.removeDrafts(drafts.map((draft) => draft.id))))
											throw new Error('drop');
									}}
								/>
							</div>
						</aside>
					</>
				)}
			</div>
			<footer className={styles.dock} data-size="m" data-review-dock>
				{!tight && (
					<span className={styles.dockProgress}>
						<ProgressBar value={viewed} total={files.length} />
					</span>
				)}
				<small>
					{t(locale, '{n} of {total} viewed')
						.replace('{n}', String(viewed))
						.replace('{total}', String(files.length))}
					{' · '}
					{yours.length ? draftCount(locale, yours.length) : t(locale, 'No drafts')}
				</small>
				{proposals.length > 0 && !tight && (
					<Button
						variant="ghost"
						data-review-undecided={proposals.length}
						onClick={() => setCommenting(true)}>
						<span className={styles.accent}>
							<Glyph name="generate" size={11} />
						</span>
						{t(locale, '{n} to go through').replace('{n}', String(proposals.length))}
					</Button>
				)}
				<span className={styles.space} />
				{following && !tight && (
					<Button
						variant="ghost"
						data-pr-next-chapter
						title={chapterName(following.chapter)}
						onClick={() =>
							goTo((following.files.find((file) => !file.viewed) ?? following.files[0]!).path, null)
						}>
						<span className={styles.nextName}>
							{t(locale, 'Next: {title}').replace('{title}', chapterName(following.chapter))}
						</span>
						<Glyph name="sidebar-chevron" size={9} />
					</Button>
				)}
				<Button
					aria-pressed={commenting}
					aria-label={tight ? t(locale, 'Comments') : undefined}
					title={tight ? t(locale, 'Comments') : undefined}
					data-review-comments
					onClick={() => setCommenting((value) => !value)}>
					<Glyph name="bubble" size={12} />
					{tight ? '' : `${t(locale, 'Comments')} · `}
					{drafts.length + threads.length}
				</Button>
				{open && agentButton(tight)}
				{open && (
					<Button
						ref={finishAnchor}
						appearance="primary"
						aria-haspopup="dialog"
						aria-expanded={finishing}
						data-review-finish
						onClick={() => setFinishing((value) => !value)}>
						{t(locale, 'Finish review')}
					</Button>
				)}
			</footer>
			<PRFinish
				open={finishing}
				close={() => setFinishing(false)}
				anchor={finishAnchor}
				task={task}
				target={target}
				locale={locale}
				own={own}
				author={pr.author}
				viewer={viewer ?? t(locale, 'you')}
				noAgent={noAgent}
				undecided={proposals.length}
				sending={sending}
				handing={handing}
				failure={failure}
				fix={
					onAgentFix
						? {
								text: owner
									? t(locale, 'The task «{title}» gets {n}. Push only after you confirm.')
											.replace('{title}', owner.title)
											.replace('{n}', handedCount(locale, drafts.length, own ? threads.length : 0))
									: own
										? t(
												locale,
												'The agent of the PR task makes the fixes. Push only after you confirm.'
											)
										: host.mainTree
											? t(
													locale,
													'A quick task «Fixes #{n}» on {branch} in the main tree: it switches the tree if it is clean. Push only after you confirm.'
												)
													.replace('{n}', String(target.number))
													.replace('{branch}', pr.head)
											: detail.canPush
												? t(
														locale,
														'The agent of the task «Review #{n}» makes the fixes in a worktree on {branch}. Push only after you confirm.'
													)
														.replace('{n}', String(target.number))
														.replace('{branch}', pr.head)
												: t(
														locale,
														'You cannot push to {branch}. The agent opens a separate PR with the fixes, {branch}-fixes → {branch}.'
													).replaceAll('{branch}', pr.head),
								threads: own ? threads.length : 0,
							}
						: null
				}
				goThrough={() => {
					setFinishing(false);
					setCommenting(true);
				}}
				goToComment={() => {
					const bad = drafts.find((draft) => draft.id === failure?.draft);
					setFinishing(false);
					setCommenting(true);
					if (bad) goTo(bad.path, bad.line);
				}}
				send={() => void send()}
				hand={() => void hand()}
			/>
		</div>
	);
}

function Empty({
	glyph,
	title,
	text,
	action,
}: {
	glyph: 'folder' | 'diff';
	title: string;
	text: string;
	action?: ReactNode;
}) {
	return (
		<div className={styles.empty}>
			<Glyph name={glyph} size={glyph === 'diff' ? 22 : 18} />
			<b>{title}</b>
			<span>{text}</span>
			{action}
		</div>
	);
}

/** The diff's own row (32 px): the file, base…head, the diff layout controls and «Viewed». */
function DiffHead({
	layout,
	locale,
	path,
	base,
	head,
	badges,
	viewed,
	view,
}: {
	/** spec/appearance#evolution-redesign: the summary's ⚠ / ✓ on this file. */ badges: ReactNode;
	layout: ReactNode;
	locale: Locale;
	path: string;
	base: string;
	head: string;
	/** Null for a file the PR did not change (spec/pull-requests-and-ci#pr-definition): it is not in the list. */
	viewed: boolean | null;
	view(): void;
}) {
	return (
		<div className={styles.diffHead} data-size="s">
			<FileIcon name={fileName(path)} />
			<span className={styles.diffName}>{fileName(path)}</span>
			<small className={styles.diffDir}>{folderOf(path)}</small>
			{badges}
			<span className={styles.space} />
			<small className={styles.diffDir}>
				{base}…{head.slice(0, 7)}
			</small>
			{layout}
			{viewed !== null && (
				<label className={styles.viewed}>
					<Choice
						type="checkbox"
						label={`${t(locale, 'Viewed')} · ${path}`}
						checked={viewed}
						onChange={view}
					/>
					<span>{t(locale, 'Viewed')}</span>
				</label>
			)}
		</div>
	);
}

function FilesDropdown({
	locale,
	files,
	viewed,
	path,
	select,
}: {
	locale: Locale;
	files: PullRequestDetail['files'];
	viewed: number;
	path: string | null;
	select(path: string): void;
}) {
	const [open, setOpen] = useState(false),
		anchor = useRef<HTMLButtonElement>(null);
	return (
		<>
			<Button
				ref={anchor}
				className={styles.fileDrop}
				disabled={!files.length}
				aria-expanded={open}
				aria-haspopup="menu"
				onClick={() => setOpen((value) => !value)}>
				{files.length && path ? (
					<>
						<FileIcon name={fileName(path)} />
						<span className={styles.fileDropName}>{fileName(path)}</span>
						<small>
							{viewed}/{files.length}
						</small>
					</>
				) : (
					<>
						<Glyph name="folder" size={12} />
						{t(locale, 'No files')}
					</>
				)}
				<Glyph name="chevron-down" size={9} />
			</Button>
			<MenuPopover
				open={open}
				onClose={() => setOpen(false)}
				anchor={anchor}
				align="start"
				width={280}
				focus="checked"
				label={t(locale, 'Files')}
				locale={locale}>
				{files.map((file) => (
					<MenuItem
						key={file.path}
						kind="radio"
						checked={file.path === path}
						description={folderOf(file.path)}
						onSelect={() => select(file.path)}>
						{fileName(file.path)}
						{file.viewed ? ' ✓' : ''}
					</MenuItem>
				))}
			</MenuPopover>
		</>
	);
}

function Heading({ children, agent = false }: { children: ReactNode; agent?: boolean }) {
	return (
		<h4 className={styles.heading}>
			{agent && <Glyph name="generate" size={10} />}
			{children}
		</h4>
	);
}

/**
 * A row of the column's lists: a mark, `file · line` and one line of text. The row is one button over
 * its whole area (rule 15); its own actions lie above it on hover.
 */
function ListRow({
	mark,
	first,
	text,
	tail,
	actions,
	onClick,
	bad = false,
	label,
	...data
}: {
	mark: ReactNode;
	first: ReactNode;
	text: ReactNode;
	tail?: ReactNode;
	actions?: ReactNode;
	onClick?: (() => void) | undefined;
	bad?: boolean;
	label?: string | undefined;
} & { [key: `data-${string}`]: string | boolean | undefined }) {
	return (
		<div className={styles.row} data-bad={bad || undefined} {...data}>
			{onClick && (
				<button type="button" className={styles.rowButton} aria-label={label} onClick={onClick} />
			)}
			<span className={styles.rowMark}>{mark}</span>
			<span className={styles.rowCopy}>
				<span className={styles.rowFirst}>{first}</span>
				<span className={styles.rowText}>{text}</span>
			</span>
			{tail}
			{actions && <span className={styles.rowActions}>{actions}</span>}
		</div>
	);
}
function ThreadRows({
	locale,
	threads,
	goTo,
	empty = false,
}: {
	locale: Locale;
	threads: PRThread[];
	goTo(path: string, start: number | null): void;
	empty?: boolean;
}) {
	if (!threads.length)
		return empty ? (
			<>
				<Heading>{t(locale, 'Open threads')}</Heading>
				<p className={styles.none}>{t(locale, 'No open threads.')}</p>
			</>
		) : null;
	return (
		<>
			<Heading>
				{t(locale, threads.length === 1 ? 'Open thread' : 'Open threads')} · {threads.length}
			</Heading>
			<div className={styles.rows}>
				{threads.map((thread) => (
					<ListRow
						key={thread.id}
						data-review-thread={thread.id}
						mark={<Avatar login={thread.comments[0]?.author ?? '?'} />}
						first={`${fileName(thread.path)} · ${thread.line ?? ''}`}
						text={thread.comments[0]?.body.split('\n')[0] ?? ''}
						tail={<span className={styles.openDot} title={t(locale, 'Open thread')} />}
						label={`${t(locale, 'Go to the code')} · ${thread.path}:${thread.line ?? ''}`}
						onClick={() => goTo(thread.path, thread.line)}
					/>
				))}
			</div>
		</>
	);
}

function Suggestion({
	locale,
	draft,
	diff,
	busy,
	accept,
	edit,
	drop,
	goTo,
}: {
	locale: Locale;
	draft: PRDraft;
	diff: FileDiff | undefined;
	busy: boolean;
	accept(): void;
	edit(text: string): Promise<boolean>;
	drop(): void;
	goTo(): void;
}) {
	const [editing, setEditing] = useState(false),
		[text, setText] = useState(draft.body),
		quote = quoteOf(diff, draft);
	return (
		<div className={styles.card} data-review-suggestion={draft.id}>
			<div className={styles.cardHead}>
				<FileIcon name={fileName(draft.path)} />
				<b>{fileName(draft.path)}</b>
				<span className={styles.cardLine}>{lines(draft)}</span>
				<span className={styles.agentTag} title={t(locale, 'A draft from the agent')}>
					<Glyph name="generate" size={10} />
					{t(locale, 'Agent')}
				</span>
			</div>
			{quote.trim() && <CodeQuote text={quote} path={draft.path} locale={locale} />}
			{editing ? (
				<>
					<TextArea
						className={styles.cardEdit}
						aria-label={t(locale, 'Edit the comment')}
						value={text}
						autoFocus
						onChange={(event) => setText(event.target.value)}
						onKeyDown={(event) => {
							if (event.key === 'Escape') {
								event.preventDefault();
								event.stopPropagation();
								setEditing(false);
								setText(draft.body);
							}
							if (event.key === 'Enter' && primaryKey(event)) {
								event.preventDefault();
								event.stopPropagation();
								void edit(text).then((ok) => ok && setEditing(false));
							}
						}}
					/>
					<div className={styles.cardActions} data-size="s">
						<span className={styles.space} />
						<PopupClose
							locale={locale}
							close={() => {
								setEditing(false);
								setText(draft.body);
							}}
						/>
						<Button
							appearance="primary"
							disabled={busy || !text.trim()}
							onClick={() => {
								void edit(text).then((ok) => ok && setEditing(false));
							}}>
							{t(locale, 'Save')}
						</Button>
					</div>
				</>
			) : (
				<>
					<div className={styles.cardText}>
						<CommentText text={draft.body} />
					</div>
					<div className={styles.cardActions} data-size="s">
						<Button appearance="primary" disabled={busy} onClick={accept}>
							{t(locale, 'Accept')}
						</Button>
						<Button disabled={busy} onClick={() => setEditing(true)}>
							{t(locale, 'Edit')}
						</Button>
						<Button disabled={busy} onClick={drop}>
							{t(locale, 'Drop')}
						</Button>
						<span className={styles.space} />
						<IconButton label={t(locale, 'Go to the code')} onClick={goTo}>
							<Glyph name="forward" size={12} />
						</IconButton>
					</div>
				</>
			)}
		</div>
	);
}

function DraftRow({
	locale,
	draft,
	busy,
	bad,
	goTo,
	edit,
	remove,
}: {
	locale: Locale;
	draft: PRDraft;
	busy: boolean;
	bad: boolean;
	goTo(): void;
	edit(text: string): Promise<boolean>;
	remove(): void;
}) {
	const [editing, setEditing] = useState(false),
		[text, setText] = useState(draft.body);
	if (editing)
		return (
			<div className={styles.card} data-review-draft={draft.id} data-editing>
				<div className={styles.cardHead}>
					<FileIcon name={fileName(draft.path)} />
					<b>{fileName(draft.path)}</b>
					<span className={styles.cardLine}>{lines(draft)}</span>
				</div>
				<TextArea
					className={styles.cardEdit}
					aria-label={t(locale, 'Edit the comment')}
					value={text}
					autoFocus
					onChange={(event) => setText(event.target.value)}
					onKeyDown={(event) => {
						if (event.key === 'Escape') {
							event.preventDefault();
							event.stopPropagation();
							setEditing(false);
							setText(draft.body);
						}
						if (event.key === 'Enter' && primaryKey(event)) {
							event.preventDefault();
							event.stopPropagation();
							void edit(text).then((ok) => ok && setEditing(false));
						}
					}}
				/>
				<div className={styles.cardActions} data-size="s">
					<span className={styles.space} />
					<PopupClose
						locale={locale}
						close={() => {
							setEditing(false);
							setText(draft.body);
						}}
					/>
					<Button
						appearance="primary"
						disabled={busy || !text.trim()}
						onClick={() => {
							void edit(text).then((ok) => ok && setEditing(false));
						}}>
						{t(locale, 'Save')}
					</Button>
				</div>
			</div>
		);
	return (
		<ListRow
			data-review-draft={draft.id}
			bad={bad}
			mark={
				draft.fromAgent ? (
					<span className={styles.accent}>
						<Glyph name="generate" size={12} />
					</span>
				) : (
					<Glyph name="edit" size={12} />
				)
			}
			first={`${fileName(draft.path)} · ${lines(draft)}`}
			text={commentLine(draft.body)}
			label={`${t(locale, 'Go to the code')} · ${draft.path}:${draft.line}`}
			onClick={goTo}
			actions={
				<>
					<IconButton label={t(locale, 'Go to the code')} onClick={goTo}>
						<Glyph name="forward" size={12} />
					</IconButton>
					<IconButton label={t(locale, 'Edit')} disabled={busy} onClick={() => setEditing(true)}>
						<Glyph name="edit" size={12} />
					</IconButton>
					<IconButton label={t(locale, 'Remove')} disabled={busy} onClick={remove}>
						<Glyph name="trash" size={12} />
					</IconButton>
				</>
			}
		/>
	);
}

function Comments({
	locale,
	proposals,
	yours,
	threads,
	diffs,
	busy,
	failure,
	reviewTask,
	files,
	agentButton,
	onAgentReview,
	goTo,
	accept,
	edit,
	remove,
	acceptAll,
	dropAll,
}: {
	locale: Locale;
	proposals: PRDraft[];
	yours: PRDraft[];
	threads: PRThread[];
	diffs: Record<string, FileDiff | 'loading' | 'failed'>;
	busy: boolean;
	failure: Failure;
	reviewTask: AgentTask | null;
	files: number;
	agentButton: ReactNode;
	/** spec/pull-requests-and-ci#review-launch: starts the review the launch dialog describes; answers whether its task started. */
	onAgentReview?: ((choice: ReviewChoice) => Promise<boolean>) | undefined;
	goTo(path: string, start: number | null): void;
	accept(draft: PRDraft): void;
	edit(draft: PRDraft, text: string, accept: boolean): Promise<boolean>;
	remove(draft: PRDraft): void;
	acceptAll(drafts: PRDraft[]): void;
	dropAll(drafts: PRDraft[]): Promise<void>;
}) {
	const [dropping, setDropping] = useState(false);
	const total = proposals.length + yours.length,
		running =
			reviewTask && ['queued', 'preparing', 'working'].includes(reviewTask.status as string),
		where = reviewTask?.launch?.isolation === 'worktree' ? 'worktree' : 'quick';
	const empty = !total;
	return (
		<>
			{failure?.draft && failure.reason && (
				<Banner
					size="s"
					tone="error"
					title={t(
						locale,
						'GitHub: {reason} Move the comment to a changed line or remove it.'
					).replace('{reason}', failure.reason.replace(/\.?$/, '.'))}
				/>
			)}
			{empty && !running && !reviewTask ? (
				<div className={styles.emptyComments}>
					<b>{t(locale, 'No comments yet')}</b>
					<div className={styles.inline} data-size="s">
						{agentButton}
					</div>
				</div>
			) : (
				<>
					<Heading agent>
						{t(locale, 'From the agent')}
						{proposals.length > 0 &&
							` · ${t(locale, '{n} to go through').replace('{n}', String(proposals.length))}`}
						{/* spec/pull-requests-and-ci#review-form: the whole batch at once, from two suggestions on. */}
						{proposals.length > 1 && (
							<>
								<button
									type="button"
									className={styles.headingToggle}
									disabled={busy}
									data-accept-all
									onClick={() => acceptAll(proposals)}>
									{t(locale, 'Accept all')}
								</button>
								<button
									type="button"
									className={styles.headingToggle}
									disabled={busy}
									data-drop-all
									onClick={() => setDropping(true)}>
									{t(locale, 'Drop all')}
								</button>
							</>
						)}
					</Heading>
					{dropping && (
						<ConfirmDialog
							locale={locale}
							title={t(locale, 'Drop all suggestions?')}
							action={t(locale, 'Drop all')}
							danger
							error={t(locale, 'Could not delete the draft.')}
							cancel={() => setDropping(false)}
							confirm={async () => {
								await dropAll(proposals);
								setDropping(false);
							}}>
							<p>
								{t(
									locale,
									'The agent’s suggestions will be removed. Your comments stay. You can ask the agent again.'
								)}
							</p>
						</ConfirmDialog>
					)}
					{proposals.length ? (
						proposals.map((draft) => (
							<Suggestion
								key={draft.id}
								locale={locale}
								draft={draft}
								diff={
									typeof diffs[draft.path] === 'object'
										? (diffs[draft.path] as FileDiff)
										: undefined
								}
								busy={busy}
								accept={() => accept(draft)}
								edit={(text) => edit(draft, text, true)}
								drop={() => remove(draft)}
								goTo={() => goTo(draft.path, draft.line)}
							/>
						))
					) : running ? (
						<Banner size="s" tone="working" title={t(locale, 'The agent is reading the PR…')} />
					) : reviewTask ? (
						<>
							<Banner
								size="s"
								tone="done"
								title={t(locale, 'The agent read {n} and has no suggestions.').replace(
									'{n}',
									fileCount(locale, files)
								)}
								action={
									onAgentReview && (
										<Button
											variant="ghost"
											onClick={() =>
												void onAgentReview({ where, agent: null, crew: null, notes: '' }).then(
													(ok) => ok || toastError(t(locale, 'Could not start the review task.'))
												)
											}>
											{t(locale, 'Ask again')}
										</Button>
									)
								}
							/>
							<p className={styles.expl} data-tight>
								{t(locale, 'Review with an agent')} ·{' '}
								{t(locale, where === 'quick' ? 'quickly' : 'in a worktree')}
								{reviewTask.updatedAt ? ` · ${relativeAge(locale, reviewTask.updatedAt)}` : ''}
							</p>
						</>
					) : (
						<div className={styles.inline} data-size="s">
							<span className={styles.none}>{t(locale, 'Not asked.')}</span>
							<span className={styles.space} />
							{agentButton}
						</div>
					)}
					{yours.length > 0 && (
						<>
							<Heading>
								{t(locale, 'Yours')} · {yours.length}
							</Heading>
							<div className={styles.rows}>
								{yours.map((draft) => (
									<DraftRow
										key={draft.id}
										locale={locale}
										draft={draft}
										busy={busy}
										bad={failure?.draft === draft.id}
										goTo={() => goTo(draft.path, draft.line)}
										edit={(text) => edit(draft, text, false)}
										remove={() => remove(draft)}
									/>
								))}
							</div>
						</>
					)}
				</>
			)}
			<ThreadRows locale={locale} threads={threads} goTo={goTo} empty />
		</>
	);
}
