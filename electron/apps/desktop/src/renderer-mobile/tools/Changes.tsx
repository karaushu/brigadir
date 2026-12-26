/**
 * spec/remote-access-and-mobile#phone-task-tools: the task's changes for reading — the file list with marks and `+N −M`, then one file's
 * diff in the computer's rows (`diffRows`, `ui/DiffCode`, unwrapped until «Wrap lines») in the shared row engine (`ui/Rows`, rule 6),
 * the previous and the next file in the bar. A tap on a line leaves a comment for the agent (`Comments`); the list commits and
 * pushes (`Commit`).
 */
import { useEffect, useMemo, useState } from 'react';
import {
	commitCount,
	fileCount,
	t,
	type AgentTask,
	type ChangedFile,
	type FileDiff,
	type Locale,
	type SyntaxToken,
} from '@brigadir/core';
import { Button } from '../../renderer/ui/Controls';
import { DiffCode } from '../../renderer/ui/DiffCode';
import { Rows } from '../../renderer/ui/Rows';
import { diffRows, noExpansion } from '../../renderer/diff-rows';
import { lineTokens } from '../../renderer/syntax';
import { BackButton, NavBar, NavIcon } from '../ui/Nav';
import { Counts } from '../ui/Cards';
import { ChangeMark, FileRow } from '../ui/FileRow';
import { Caption, SectionHead } from '../ui/Sheet';
import { Toast } from '../ui/Toast';
import { back, navigate, openSheet, replaceRoute, useRouter } from '../router';
import { useOffline } from '../store';
import { CommentRow, CommentSheet, ReviewBar, useReview, type LineComment } from './Comments';
import { CommitSheet, PushSheet } from './Commit';
import { useChanges, useTools, keyOf, loadForge, taskName, useRepoName } from './data';
import {
	commentsByLine,
	diffHunks,
	fileFolder,
	fileMark,
	fileName,
	type CommentTarget,
} from './logic';
import screen from '../screens/Screen.module.css';
import { Loading } from '../ui/Loading';
import s from './Tools.module.css';

const total = (files: readonly ChangedFile[]) =>
	files.reduce(
		(sum, file) => ({
			additions: sum.additions + file.additions,
			deletions: sum.deletions + file.deletions,
		}),
		{ additions: 0, deletions: 0 }
	);
export function changesBase(task: AgentTask) {
	return task.launch?.baseRef.replace(/^origin\//, '') ?? null;
}
/** A line over the foot for 3 s. */
function useNotice() {
	const [notice, setNotice] = useState<string | null>(null);
	useEffect(() => {
		if (!notice) return;
		const timer = setTimeout(() => setNotice(null), 3000);
		return () => clearTimeout(timer);
	}, [notice]);
	return [notice, setNotice] as const;
}
export function ChangesList({ task, locale }: { task: AgentTask; locale: Locale }) {
	const entry = useChanges(task),
		snapshot = entry?.value ?? null,
		{ sheet } = useRouter(),
		offline = useOffline();
	const forge = useTools((state) => state.forge[taskName(task)]?.value),
		{ review } = useReview(task, null),
		[notice, setNotice] = useNotice();
	// What is ahead of origin: read with the changes and again after a commit or a push.
	useEffect(() => void loadForge(task, false, true), [task.projectId, task.id, entry?.at]);
	const ahead = (forge?.scopes ?? []).filter((item) => item.git.pushAhead > 0),
		commits = ahead.reduce((sum, item) => sum + item.git.pushAhead, 0);
	const files = snapshot?.files ?? [],
		repoName = useRepoName(task);
	const sum = total(files),
		base = changesBase(task);
	// The repos in the snapshot's order, each with its own files.
	const repos = (snapshot?.scopes ?? [])
		.map((scope) => ({ scope, files: files.filter((file) => file.scopeId === scope.id) }))
		.filter((repo) => repo.files.length);
	return (
		<div className={screen.screen} data-screen="tool" data-tool="changes">
			<NavBar
				left={<BackButton label={t(locale, 'Chat')} locale={locale} onClick={back} />}
				title={t(locale, 'Changes')}
				sub={
					files.length ? (
						<>
							{fileCount(locale, files.length)}
							{' · '}
							<Counts additions={sum.additions} deletions={sum.deletions} />
							{base && ` · ${t(locale, 'from (base)')} ${base}`}
						</>
					) : (
						task.title
					)
				}
			/>
			<div className={screen.scroll}>
				{repos.map(({ scope, files }) => (
					<section key={scope.id} aria-label={repoName(scope.name)} data-changes-repo={scope.id}>
						<SectionHead count={files.length}>{repoName(scope.name)}</SectionHead>
						{files.map((file) => (
							<FileRow
								key={file.id}
								lead={<ChangeMark mark={fileMark(file)} />}
								title={fileName(file.path)}
								sub={fileFolder(file.path) || '/'}
								tail={<Counts additions={file.additions} deletions={file.deletions} />}
								data={{ 'changed-file': file.path }}
								onClick={() =>
									navigate({
										screen: 'tool',
										projectId: task.projectId,
										taskId: task.id,
										tool: 'changes',
										item: file.id,
									})
								}
							/>
						))}
					</section>
				))}
				{snapshot && !files.length && <p className={screen.empty}>{t(locale, 'No changes')}</p>}
				{!snapshot && entry?.error && (
					// spec/remote-access-and-mobile#remote-button: a translated line; the host's own words stay in the tooltip.
					<p className={screen.empty} title={entry.error}>
						{t(locale, 'The changes could not be read.')}
					</p>
				)}
				{!snapshot && !entry?.error && <Loading locale={locale} />}
				{snapshot && files.length > 0 && (
					<Caption className={s.captionTop}>
						{t(locale, 'Open a file and tap a line to leave a comment for the agent.')}
					</Caption>
				)}
			</div>
			<div className={s.foot}>
				{notice && <Toast>{notice}</Toast>}
				<ReviewBar
					task={task}
					review={review}
					locale={locale}
					sent={() => setNotice(t(locale, 'Sent to the agent'))}
				/>
				{snapshot && (files.length > 0 || commits > 0) && (
					<div className={s.bar} data-size="xl" data-commit-bar>
						{commits > 0 && (
							<Button disabled={offline} data-open-push onClick={() => openSheet({ kind: 'push' })}>
								{t(locale, 'Push')} · {commits}
							</Button>
						)}
						{files.length > 0 && (
							<Button
								disabled={offline}
								data-open-commit
								onClick={() => openSheet({ kind: 'commit' })}>
								{t(locale, 'Commit changes')}
							</Button>
						)}
					</div>
				)}
			</div>
			{sheet?.kind === 'commit' && (
				<CommitSheet
					task={task}
					locale={locale}
					done={(result) => {
						void loadForge(task, false, true);
						setNotice(
							`${t(locale, 'Committed')} · ${commitCount(locale, result.committed.length)}`
						);
					}}
				/>
			)}
			{sheet?.kind === 'push' && (
				<PushSheet
					task={task}
					scopeIds={ahead.map((item) => item.scope.id)}
					locale={locale}
					done={() => setNotice(t(locale, 'Pushed'))}
				/>
			)}
		</div>
	);
}

type Line =
	| { id: string; kind: 'hunk'; header: string }
	| { id: string; kind: 'line'; index: number }
	| { id: string; kind: 'comment'; comment: LineComment };
export function ChangeDiff({
	task,
	fileId,
	locale,
}: {
	task: AgentTask;
	fileId: string;
	locale: Locale;
}) {
	const entry = useChanges(task),
		files = entry?.value?.files ?? [];
	const index = files.findIndex((file) => file.id === fileId),
		file = files[index] ?? null;
	const [diff, setDiff] = useState<FileDiff | null>(null),
		[error, setError] = useState<string | null>(null),
		// spec/remote-access-and-mobile#remote-button: long lines scroll sideways until the person turns wrapping on.
		[wrap, setWrap] = useState(false),
		[target, setTarget] = useState<CommentTarget | null>(null),
		[notice, setNotice] = useNotice();
	const { sheet } = useRouter(),
		offline = useOffline(),
		{ review, read: readComments } = useReview(task, fileId);
	const comments = useMemo(
		() => (review?.comments ?? []).filter((comment) => comment.position),
		[review]
	);
	useEffect(() => {
		let live = true;
		setDiff(null);
		setError(null);
		void window.brigadir.readFileDiff(keyOf(task), fileId).then(
			(value) => {
				if (!live) return;
				setDiff(value);
				if (value.binary || value.tooLarge || value.file.gitlink) return;
				void window.brigadir.readFileSyntax(keyOf(task), fileId).then(
					(syntax) => live && setDiff((current) => (current ? { ...current, ...syntax } : current)),
					() => {}
				);
			},
			(reason: unknown) =>
				live && setError(reason instanceof Error ? reason.message : String(reason))
		);
		return () => {
			live = false;
		};
	}, [task.projectId, task.id, fileId]);
	const hunks = useMemo(
		() =>
			diff
				? diffHunks(diffRows(diff, 'unified', noExpansion, [], undefined, undefined, false, null))
				: [],
		[diff]
	);
	const lines = useMemo(() => hunks.flatMap((hunk) => hunk.lines), [hunks]);
	const rows: Line[] = useMemo(() => {
		const list: Line[] = [];
		let at = 0;
		const placed = commentsByLine(lines, comments);
		const push = (items: readonly LineComment[]) => {
			for (const comment of items) list.push({ id: comment.id, kind: 'comment', comment });
		};
		push(placed.loose);
		for (const hunk of hunks) {
			list.push({ id: hunk.id, kind: 'hunk', header: hunk.header });
			for (let i = 0; i < hunk.lines.length; i++) {
				list.push({ id: `l${at}`, kind: 'line', index: at });
				push(placed.at.get(at++) ?? []);
			}
		}
		return list;
	}, [hunks, lines, comments]);
	const syntax = useMemo(
		() => ({
			old: lineTokens(diff?.beforeText ?? '', diff?.beforeSyntax?.tokens ?? []),
			new: lineTokens(diff?.afterText ?? '', diff?.afterSyntax?.tokens ?? []),
		}),
		[diff]
	);
	const widest = useMemo(
		() => lines.reduce((max, line) => Math.max(max, line.text.length), 0),
		[lines]
	);
	const shown = file ?? diff?.file ?? null;
	const go = (to: number) => {
		const next = files[to];
		if (next)
			replaceRoute({
				screen: 'tool',
				projectId: task.projectId,
				taskId: task.id,
				tool: 'changes',
				item: next.id,
			});
	};
	const opened =
		(sheet?.kind === 'comment' && comments.find((comment) => comment.id === sheet.id)) || null;
	const none: SyntaxToken[] = [];
	return (
		<div className={screen.screen} data-screen="tool" data-tool="diff">
			<NavBar
				left={<BackButton label={t(locale, 'Changes')} locale={locale} onClick={back} />}
				title={shown ? fileName(shown.path) : ''}
				sub={
					shown ? (
						<>
							{index >= 0 &&
								`${t(locale, '{n} of {total}')
									.replace('{n}', String(index + 1))
									.replace('{total}', String(files.length))} · `}
							<Counts additions={shown.additions} deletions={shown.deletions} />
							{fileFolder(shown.path) && ` · ${fileFolder(shown.path)}`}
						</>
					) : undefined
				}
				right={
					<>
						<NavIcon
							icon="wrap"
							label={t(locale, 'Wrap lines')}
							on={wrap}
							onClick={() => setWrap((value) => !value)}
						/>
						<NavIcon
							glyph="find-previous"
							label={t(locale, 'Previous (file)')}
							disabled={index <= 0}
							data={{ 'data-diff-prev': '' }}
							onClick={() => go(index - 1)}
						/>
						<NavIcon
							glyph="find-next"
							label={t(locale, 'Next (file)')}
							disabled={index < 0 || index >= files.length - 1}
							data={{ 'data-diff-next': '' }}
							onClick={() => go(index + 1)}
						/>
					</>
				}
			/>
			<div className={s.diff} data-diff data-wrap={wrap || undefined}>
				{diff && (diff.binary || diff.tooLarge) ? (
					<p className={screen.empty}>
						{t(locale, diff.binary ? 'Binary file' : 'The file is too large for the preview')}
					</p>
				) : error !== null ? (
					<p className={screen.empty} title={error || undefined}>
						{t(locale, 'The file could not be read.')}
					</p>
				) : !diff ? (
					<Loading locale={locale} />
				) : (
					<Rows
						rows={rows}
						role="list"
						followOutput={false}
						label={t(locale, 'Changes')}
						estimatedHeight={22}
						measurementKey={wrap ? 'wrap' : 'nowrap'}
						minWidth={wrap ? 0 : widest * 7.6 + 64}
						locale={locale}
						render={(row) =>
							row.kind === 'hunk' ? (
								<div className={`mono ${s.hunk}`}>{row.header}</div>
							) : row.kind === 'comment' ? (
								<CommentRow
									comment={row.comment}
									locale={locale}
									open={() => openSheet({ kind: 'comment', id: row.comment.id })}
								/>
							) : (
								(() => {
									const line = lines[row.index]!,
										side = line.kind === 'removed' ? 'old' : 'new',
										number = side === 'old' ? line.oldLine : line.newLine;
									const comment = () => {
										if (number === null || offline || !shown) return;
										// A tap that ends a text selection is not a comment.
										if (!getSelection()?.isCollapsed) return;
										setTarget({ fileId, path: shown.path, side, line: number, text: line.text });
										openSheet({ kind: 'comment', id: null });
									};
									return (
										<DiffCode
											role="button"
											tabIndex={0}
											aria-label={`${t(locale, 'Comment on this line')} · ${number ?? ''} ${line.text}`}
											data-comment-line={`${side}:${number ?? ''}`}
											onClick={comment}
											onKeyDown={(event) => {
												if (event.key === 'Enter') comment();
											}}
											line={line}
											side={side}
											tokens={number === null ? none : (syntax[side].get(number) ?? none)}
											locale={locale}
											wrap={wrap}
										/>
									);
								})()
							)
						}
					/>
				)}
			</div>
			<div className={s.foot}>
				{notice && <Toast>{notice}</Toast>}
				<ReviewBar
					task={task}
					review={review}
					locale={locale}
					sent={() => setNotice(t(locale, 'Sent to the agent'))}
				/>
			</div>
			{sheet?.kind === 'comment' && (sheet.id ? opened : target) && (
				<CommentSheet
					key={sheet.id ?? 'new'}
					task={task}
					target={sheet.id ? null : target}
					comment={sheet.id ? opened : null}
					locale={locale}
					done={() => void readComments()}
				/>
			)}
		</div>
	);
}
