/**
 * spec/tasks#branch-cleanup: the Branches and Worktrees views of the Archive window. They share the window's row,
 * preview, facts, foot and delete dialog (Archive.module.css); main reads git and deletes (main/branch-cleanup.ts).
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { create } from 'zustand';
import {
	archiveWhen,
	branchCount,
	cleanupAge,
	cleanupGroups,
	commitCount,
	deleteBranchesTitle,
	fileCount,
	filterBranches,
	formatAccelerator,
	formatSize,
	isMerged,
	offersOrigin,
	projectColors,
	removeWorktreesTitle,
	repoCount,
	searchBranches,
	searchWorktrees,
	t,
	uncommittedFiles,
	worktreeCount,
	type AgentTask,
	type BranchCleanupRow,
	type BranchFilter,
	type CleanupGroupKey,
	type CleanupInUse,
	type CleanupResult,
	type CleanupSnapshot,
	type CleanupView,
	type CleanupWorktree,
	type DeletedBranch,
	type Locale,
	type MessageKey,
	type WorkspaceSnapshot,
} from '@brigadir/core';
import { Glyph } from './ui/Glyph';
import { ClearField } from './ui/ClearField';
import { Button, Choice, Popup, PopupMarks, Segments } from './ui/Controls';
import { PopupClose } from './ui/PopupClose';
import { ProjectIcon } from './ui/ProjectIcon';
import { ToastButton, ToastCard, ToastText } from './ui/Toast';
import { primaryKey } from './ui/primary-key';
import { useWorkspace } from './store';
import s from './Archive.module.css';

/* ── The list main read, shared by both views while the window is open; sizes come after it ── */
type CleanupState = {
	snapshot: CleanupSnapshot | null;
	sizes: Record<string, number | null>;
	failed: boolean;
};
const useCleanup = create<CleanupState>(() => ({ snapshot: null, sizes: {}, failed: false }));
let reading = 0;
/** Reads at once, then again after `fetch --prune origin`; counts the worktree sizes it does not know yet. */
export function loadCleanup(fetch = true) {
	const id = ++reading;
	const apply = (snapshot: CleanupSnapshot) => {
		if (id !== reading) return;
		useCleanup.setState({ snapshot, failed: false });
		const known = useCleanup.getState().sizes,
			paths = snapshot.worktrees.map((row) => row.path).filter((path) => !(path in known));
		if (paths.length)
			void window.brigadir
				.readWorktreeSizes(paths)
				.then((sizes) => useCleanup.setState((state) => ({ sizes: { ...state.sizes, ...sizes } })))
				.catch(() => {});
	};
	void window.brigadir
		.readBranchCleanup(false)
		.then((snapshot) => {
			apply(snapshot);
			if (fetch) return window.brigadir.readBranchCleanup(true).then(apply);
		})
		.catch(() => {
			if (id === reading) useCleanup.setState({ failed: true });
		});
}
export function resetCleanup() {
	reading++;
	useCleanup.setState({ snapshot: null, sizes: {}, failed: false });
}
/** The window remembers the last view until the app quits (spec/tasks#branch-cleanup). */
let lastView: CleanupView = 'tasks';
export const rememberedView = () => lastView;
export const rememberView = (view: CleanupView) => {
	lastView = view;
};

/** The view segment in place of the Archive title. */
export function ViewSegment({
	locale,
	view,
	onChange,
}: {
	locale: Locale;
	view: CleanupView;
	onChange(view: CleanupView): void;
}) {
	return (
		<Segments
			label={t(locale, 'Archive view')}
			value={view}
			options={[
				{ value: 'tasks', label: t(locale, 'Tasks (archive view)') },
				{ value: 'branches', label: t(locale, 'Branches (archive view)') },
				{ value: 'worktrees', label: t(locale, 'Worktrees (archive view)') },
			]}
			onChange={(value) => onChange(value as CleanupView)}
		/>
	);
}

const reasonKey: Record<CleanupInUse, MessageKey> = {
	default: 'The default branch.',
	'project-folder': 'Checked out in the project folder.',
	'live-task': 'The task is not archived.',
	process: 'A process works in {path}.',
	locked: 'The worktree is locked.',
};
/** The in-use reason; a process names the worktree, a lock gives git's reason when it has one. */
function reason(locale: Locale, inUse: CleanupInUse, worktree: CleanupWorktree | null): string {
	if (inUse === 'locked' && worktree?.lock)
		return t(locale, 'The worktree is locked: {reason}').replace('{reason}', worktree.lock);
	return t(locale, reasonKey[inUse]).replace('{path}', worktree?.display ?? '');
}
const fill = (text: string, values: Record<string, ReactNode>): ReactNode[] =>
	text.split(/(\{[a-z]+\})/).map((part, index) => {
		const value = values[part.slice(1, -1)];
		return part.startsWith('{') && value !== undefined ? <span key={index}>{value}</span> : part;
	});
const codes = (names: readonly string[]) =>
	names.flatMap((name, index) => [index ? ', ' : '', <code key={name}>{name}</code>]);

function Fact({
	glyph,
	tone,
	children,
}: {
	glyph: Parameters<typeof Glyph>[0]['name'];
	tone?: 'amber' | 'red' | undefined;
	children: ReactNode;
}) {
	return (
		<div
			className={s.fact}
			data-kept={tone === 'amber' || undefined}
			data-loss={tone === 'red' || undefined}>
			<Glyph name={glyph} size={12} />
			<span>{children}</span>
		</div>
	);
}

type PaneProps = {
	view: Exclude<CleanupView, 'tasks'>;
	segment: ReactNode;
	workspace: WorkspaceSnapshot;
	locale: Locale;
	project: string | null;
	setProject(id: string | null): void;
	close(): void;
	openTask(task: AgentTask): void;
	/** The window's own keys go here while this view shows (↑↓, ⌘O, ⌘⌫). */
	keys: { current: ((event: React.KeyboardEvent) => void) | null };
	/** A nested dialog is open: the window's Esc waits. */
	setBusy(busy: boolean): void;
};

type Row = { id: string; usedAt: number; inUse: CleanupInUse | null };
const branchId = (row: BranchCleanupRow) => `${row.projectId}\0${row.branch}`;
const worktreeId = (row: CleanupWorktree) => `${row.projectId}\0${row.path}`;

/** spec/tasks#branch-cleanup-window, spec/tasks#worktree-cleanup-window: both views — header, list, preview, foot, dialog, toast. */
export function CleanupPane(props: PaneProps) {
	const { view, workspace, locale, project, setProject, close, openTask } = props;
	const input = useRef<HTMLInputElement>(null),
		list = useRef<HTMLDivElement>(null);
	const { snapshot, sizes, failed } = useCleanup();
	const [query, setQuery] = useState(''),
		[filter, setFilter] = useState<BranchFilter>('merged'),
		[selected, setSelected] = useState<string[]>([]),
		[anchor, setAnchor] = useState<string | null>(null),
		[origin, setOrigin] = useState(false),
		[confirming, setConfirming] = useState<string[] | null>(null),
		[error, setError] = useState(''),
		[toast, setToast] = useState<{
			id: number;
			text: string;
			restore: DeletedBranch[] | null;
		} | null>(null);
	useEffect(() => {
		if (!useCleanup.getState().snapshot) loadCleanup();
		input.current?.focus();
	}, []);
	useEffect(() => {
		setSelected([]);
		setError('');
	}, [view]);
	useEffect(() => props.setBusy(!!confirming), [confirming]);
	useEffect(() => {
		if (!toast) return;
		const timer = setTimeout(
			() => setToast((value) => (value?.id === toast.id ? null : value)),
			6000
		);
		return () => clearTimeout(timer);
	}, [toast?.id]);
	const now = Date.now(),
		colors = projectColors(workspace.projects.map((item) => item.id)),
		tasks = new Map(workspace.tasks.map((task) => [`${task.projectId}\0${task.id}`, task])),
		taskOf = (projectId: string, id: string | null) =>
			id ? tasks.get(`${projectId}\0${id}`) : undefined,
		projectOf = (id: string) => workspace.projects.find((item) => item.id === id),
		size = (row: CleanupWorktree | null) => (row ? sizes[row.path] : undefined),
		defaultOf = (projectId: string) => snapshot?.defaults[projectId] ?? 'main';

	const branches = useMemo(
		() =>
			snapshot
				? filterBranches(
						searchBranches(
							snapshot.branches,
							query,
							project,
							(row) => taskOf(row.projectId, row.taskId)?.title ?? ''
						),
						filter
					)
				: [],
		[snapshot, query, project, filter, workspace]
	);
	const worktrees = useMemo(
		() =>
			snapshot
				? searchWorktrees(
						snapshot.worktrees.map((row) => ({ ...row, size: sizes[row.path] })),
						query,
						project,
						(row) => taskOf(row.projectId, row.taskId)?.title ?? ''
					)
				: [],
		[snapshot, sizes, query, project, workspace]
	);
	const groups =
		view === 'branches'
			? cleanupGroups(branches, now).map((group) => ({
					...group,
					rows: group.rows as BranchCleanupRow[],
				}))
			: null;
	// The order the keys walk: the groups' order for branches, largest first for worktrees.
	const order: Row[] =
		view === 'branches'
			? (groups ?? []).flatMap((group) =>
					group.rows.map((row) => ({ id: branchId(row), usedAt: row.usedAt, inUse: row.inUse }))
				)
			: worktrees.map((row) => ({ id: worktreeId(row), usedAt: row.usedAt, inUse: row.inUse }));
	const chosen = order.filter((row) => selected.includes(row.id)).map((row) => row.id);
	useEffect(() => {
		if (!chosen.length && order.length) setSelected([order[0]!.id]);
	}, [order.map((row) => row.id).join('|')]);
	useEffect(() => setOrigin(false), [chosen.join('|')]);
	const branchRows = new Map(branches.map((row) => [branchId(row), row])),
		worktreeRows = new Map(worktrees.map((row) => [worktreeId(row), row]));
	const current = chosen.length === 1 ? chosen[0]! : null,
		index = current ? order.findIndex((row) => row.id === current) : -1;
	/** Rows a deletion acts on: the chosen ones not in use. */
	const actionable = chosen.filter((id) => !order.find((row) => row.id === id)?.inUse);

	const select = (
		id: string,
		event?: { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean }
	) => {
		const free = (row: Row) => !row.inUse;
		if (event?.shiftKey && anchor) {
			const from = order.findIndex((row) => row.id === anchor),
				to = order.findIndex((row) => row.id === id);
			if (from >= 0 && to >= 0) {
				setSelected(
					order
						.slice(Math.min(from, to), Math.max(from, to) + 1)
						.filter(free)
						.map((row) => row.id)
				);
				return;
			}
		}
		if (event && primaryKey(event)) {
			// Rows in use cannot join a selection.
			if (order.find((row) => row.id === id)?.inUse) return;
			setAnchor(id);
			setSelected((values) =>
				values.includes(id)
					? values.filter((value) => value !== id)
					: [
							...values.filter((value) =>
								free(order.find((row) => row.id === value) ?? { id, usedAt: 0, inUse: null })
							),
							id,
						]
			);
			return;
		}
		setAnchor(id);
		setSelected([id]);
	};
	const openOwner = (projectId: string, taskId: string | null) => {
		const task = taskOf(projectId, taskId);
		if (!task) return;
		close();
		openTask(task);
	};
	props.keys.current = (event) => {
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault();
			if (!order.length) return;
			const next =
				order[
					Math.max(
						0,
						Math.min(order.length - 1, index < 0 ? 0 : index + (event.key === 'ArrowDown' ? 1 : -1))
					)
				]!;
			select(next.id);
			requestAnimationFrame(() =>
				list.current
					?.querySelector(`[data-cleanup-item="${CSS.escape(next.id)}"]`)
					?.scrollIntoView({ block: 'nearest' })
			);
		} else if (primaryKey(event) && event.key.toLowerCase() === 'o') {
			event.preventDefault();
			if (!current) return;
			const row = view === 'branches' ? branchRows.get(current) : worktreeRows.get(current);
			if (row) openOwner(row.projectId, row.taskId);
		} else if (
			primaryKey(event) &&
			event.key === 'Backspace' &&
			!(event.target instanceof HTMLInputElement && event.target.value)
		) {
			event.preventDefault();
			if (actionable.length) setConfirming(actionable);
		}
	};

	/* ── Deleting ── */
	const finish = (result: CleanupResult) => {
		const failure = result.failures[0];
		const repoName = (projectId: string, repo: string) =>
			repo === '.' ? (projectOf(projectId)?.name ?? repo) : repo;
		if (failure)
			setError(
				view === 'branches'
					? t(
							locale,
							failure.repo ? 'Could not delete {branch} in {repo}.' : 'Could not delete {branch}.'
						)
							.replace('{branch}', failure.name)
							.replace(
								'{repo}',
								repoName(
									snapshot?.branches.find((row) => row.branch === failure.name)?.projectId ?? '',
									failure.repo
								)
							)
					: t(locale, 'Could not remove the worktree {path}.').replace('{path}', failure.name)
			);
		else setError('');
		if (view === 'branches') {
			const names = new Set(result.deleted.map((entry) => `${entry.projectId}\0${entry.branch}`));
			if (names.size)
				setToast({
					id: Date.now(),
					text: t(locale, 'Deleted {branches}').replace(
						'{branches}',
						branchCount(locale, names.size)
					),
					restore: result.deleted,
				});
		} else {
			const removed = (confirming?.length ?? 0) - result.failures.length;
			if (removed > 0)
				setToast({
					id: Date.now(),
					text: t(locale, 'Removed {worktrees} · freed {size}')
						.replace('{worktrees}', worktreeCount(locale, removed))
						.replace('{size}', formatSize(locale, result.freed)),
					restore: null,
				});
		}
		setSelected([]);
		loadCleanup(false);
		void useWorkspace.getState().load();
	};
	const confirm = async () => {
		if (!confirming) return;
		try {
			if (view === 'branches') {
				const rows = confirming.map((id) => branchRows.get(id)).filter((row) => row !== undefined);
				finish(
					await window.brigadir.deleteBranches(
						rows.map((row) => ({
							projectId: row.projectId,
							branch: row.branch,
							origin: origin && offersOrigin(row, defaultOf(row.projectId)),
							uncommitted: row.worktree?.uncommitted ?? 0,
						}))
					)
				);
			} else {
				const rows = confirming
					.map((id) => worktreeRows.get(id))
					.filter((row) => row !== undefined);
				finish(
					await window.brigadir.removeWorktrees(
						rows.map((row) => ({
							projectId: row.projectId,
							path: row.path,
							uncommitted: row.uncommitted,
						}))
					)
				);
			}
		} catch {
			setError(t(locale, 'Could not read branches and worktrees.'));
		}
		setConfirming(null);
		input.current?.focus();
	};
	const restore = (entries: DeletedBranch[]) => {
		setToast(null);
		void window.brigadir
			.restoreBranches(entries)
			.then(() => loadCleanup(false))
			.catch(() => setError(t(locale, 'Could not restore the branches.')));
	};

	/* ── Rows ── */
	const sub = (projectId: string, tail: ReactNode) => (
		<small>
			<span>
				<ProjectIcon
					className={s.dot}
					project={projectOf(projectId) ?? { name: '' }}
					slot={colors.get(projectId) ?? 0}
					size={14}
				/>
				{projectOf(projectId)?.name ?? ''}
			</span>
			{tail}
		</small>
	);
	const ownerTail = (task: AgentTask | undefined) =>
		task ? (
			<>
				<span>·</span>
				<span className={s.cleanupTask}>
					{task.archived && <Glyph name="archive-box" size={11} />}
					<span>{task.title}</span>
				</span>
			</>
		) : null;
	const sizeText = (value: number | null | undefined) =>
		value === undefined ? '…' : value === null ? '' : formatSize(locale, value);
	const rowShell = (id: string, inUse: CleanupInUse | null, title: string, children: ReactNode) => (
		<div
			key={id}
			className={s.item}
			role="option"
			aria-selected={chosen.includes(id)}
			aria-disabled={!!inUse || undefined}
			data-in-use={inUse ? 'true' : undefined}
			data-cleanup-item={id}>
			<button
				type="button"
				className={s.itemMain}
				tabIndex={-1}
				title={title}
				onClick={(event) => select(id, event)}
				onDoubleClick={() => {
					const row = view === 'branches' ? branchRows.get(id) : worktreeRows.get(id);
					if (row) openOwner(row.projectId, row.taskId);
				}}>
				{children}
			</button>
		</div>
	);
	const branchRow = (row: BranchCleanupRow) => {
		const task = taskOf(row.projectId, row.taskId),
			worktreeSize = size(row.worktree);
		return rowShell(
			branchId(row),
			row.inUse,
			row.branch,
			<>
				<Glyph name={row.inUse ? 'lock-branch' : 'sidebar-branch'} size={14} />
				<span className={s.itemCopy}>
					<b className={s.mono}>{row.branch}</b>
					{sub(
						row.projectId,
						<>
							{row.repos.length > 1 && (
								<>
									<span>·</span>
									<span>{repoCount(locale, row.repos.length)}</span>
								</>
							)}
							{row.inUse ? (
								<>
									<span>·</span>
									<span className={s.cleanupTask}>{reason(locale, row.inUse, row.worktree)}</span>
								</>
							) : (
								ownerTail(task)
							)}
						</>
					)}
				</span>
				<span
					className={s.cleanupMerge}
					data-ahead={!row.inUse && !isMerged(row) ? 'true' : undefined}>
					{!row.inUse && mergeMark(locale, row)}
				</span>
				<span className={s.cleanupSize} data-dirty={row.worktree?.uncommitted ? 'true' : undefined}>
					{row.worktree && (
						<>
							<Glyph name="sidebar-worktree" size={12} />
							<span title={worktreeSize === undefined ? t(locale, 'Counting the size') : undefined}>
								{sizeText(worktreeSize)}
							</span>
						</>
					)}
				</span>
				<span className={s.cleanupWhen}>{cleanupAge(locale, row.usedAt, now)}</span>
			</>
		);
	};
	const worktreeTitle = (row: CleanupWorktree) =>
		row.branch ?? row.path.split('/').pop() ?? row.path;
	const worktreeRow = (row: CleanupWorktree & { size?: number | null | undefined }) => {
		const task = taskOf(row.projectId, row.taskId);
		return rowShell(
			worktreeId(row),
			row.inUse,
			row.path,
			<>
				<Glyph name={row.inUse ? 'lock-branch' : 'sidebar-worktree'} size={14} />
				<span className={s.itemCopy}>
					<b>
						<span className={s.mono}>{worktreeTitle(row)}</span>
						{!row.branch && (
							<span className={s.cleanupDetached}>{t(locale, 'detached (worktree)')}</span>
						)}
					</b>
					{sub(
						row.projectId,
						<>
							<span>·</span>
							{row.inUse ? (
								<span className={s.cleanupTask}>{reason(locale, row.inUse, row)}</span>
							) : task ? (
								ownerTail(task)
							) : row.leftover ? (
								<span className={s.cleanupTask}>{t(locale, 'Worktree without a task')}</span>
							) : (
								<code>{row.display}</code>
							)}
						</>
					)}
				</span>
				<span
					className={s.cleanupSize}
					data-worktree
					data-dirty={row.uncommitted ? 'true' : undefined}>
					<span title={row.size === undefined ? t(locale, 'Counting the size') : undefined}>
						{sizeText(row.size)}
					</span>
				</span>
				<span className={s.cleanupWhen} data-worktree>
					{cleanupAge(locale, row.usedAt, now)}
				</span>
			</>
		);
	};

	/* ── Preview ── */
	const ownerFact = (projectId: string, taskId: string | null, leftover = false) => {
		const task = taskOf(projectId, taskId);
		return (
			<Fact glyph="archive-box">
				{task
					? t(locale, task.archived ? 'Task «{title}» · in the archive' : 'Task «{title}»').replace(
							'{title}',
							task.title
						)
					: t(locale, leftover ? 'Worktree without a task' : 'No task')}
			</Fact>
		);
	};
	/** `4 commits are not in main` / `1 commit is not in main`; per repo with its name. */
	const notIn = (count: number, main: string, repo?: string) =>
		t(
			locale,
			repo
				? count === 1
					? '{commits} is not in {branch} ({repo})'
					: '{commits} are not in {branch} ({repo})'
				: count === 1
					? '{commits} is not in {branch}'
					: '{commits} are not in {branch}'
		)
			.replace('{commits}', commitCount(locale, count))
			.replace('{branch}', main)
			.replace('{repo}', repo ?? '');
	const mergeFacts = (row: BranchCleanupRow) => {
		const main = defaultOf(row.projectId);
		if (row.merge.kind === 'merged')
			return (
				<Fact glyph="pr-merged">{t(locale, 'Merged into {branch}').replace('{branch}', main)}</Fact>
			);
		if (row.merge.kind === 'pr')
			return (
				<Fact glyph="pr-merged">
					{row.merge.at
						? t(locale, 'PR #{n} merged {when}')
								.replace('{n}', String(row.merge.number))
								.replace('{when}', archiveWhen(locale, row.merge.at, now))
						: t(locale, 'PR #{n} merged').replace('{n}', String(row.merge.number))}
				</Fact>
			);
		// Not merged: per repo when the repos differ.
		const ahead = row.repos.filter((repo) => repo.ahead > 0),
			same =
				ahead.every((repo) => repo.ahead === ahead[0]?.ahead) && ahead.length === row.repos.length;
		return (
			<>
				{row.merge.kind === 'closed' && (
					<Fact glyph="pr-closed">
						{t(locale, 'PR #{n} closed without merge').replace('{n}', String(row.merge.number))}
					</Fact>
				)}
				{same || row.repos.length === 1 ? (
					<Fact glyph="push-commits" tone="amber">
						{notIn(ahead[0]?.ahead ?? 0, main)}
					</Fact>
				) : (
					ahead.map((repo) => (
						<Fact key={repo.path} glyph="push-commits" tone="amber">
							{notIn(
								repo.ahead,
								main,
								repo.name === '.' ? (projectOf(row.projectId)?.name ?? repo.name) : repo.name
							)}
						</Fact>
					))
				)}
			</>
		);
	};
	const originBox = (show: boolean) =>
		show ? (
			<label className={s.cleanupOrigin}>
				<Choice
					type="checkbox"
					label={t(locale, 'Also delete on origin')}
					checked={origin}
					onChange={(event) => setOrigin(event.currentTarget.checked)}
				/>
				<span>{t(locale, 'Also delete on origin')}</span>
			</label>
		) : null;
	const deleteButton = (label: MessageKey, glyph = true) => (
		<Button
			appearance="danger"
			variant="outline"
			onClick={() => setConfirming(actionable)}
			data-cleanup-delete>
			{glyph && <Glyph name="trash" size={13} />}
			{t(locale, label)}
		</Button>
	);
	const branchPreview = (row: BranchCleanupRow) => {
		const task = taskOf(row.projectId, row.taskId),
			worktreeSize = size(row.worktree),
			meta = [
				projectOf(row.projectId)?.name,
				row.repos.length > 1 ? repoCount(locale, row.repos.length) : null,
				t(locale, 'last commit {when}').replace(
					'{when}',
					archiveWhen(locale, new Date(row.committedAt).toISOString(), now)
				),
			]
				.filter(Boolean)
				.join(' · ');
		return (
			<>
				<header>
					<h3 className={s.mono}>{row.branch}</h3>
					<small>{meta}</small>
				</header>
				{row.subject && <p className={s.prompt}>{row.subject}</p>}
				<div className={s.facts}>
					{row.inUse && <Fact glyph="lock-branch">{reason(locale, row.inUse, row.worktree)}</Fact>}
					{mergeFacts(row)}
					{ownerFact(row.projectId, row.taskId)}
					{row.worktree ? (
						<Fact glyph="sidebar-worktree" tone={row.worktree.uncommitted ? 'amber' : undefined}>
							{t(
								locale,
								row.worktree.uncommitted
									? 'Worktree {path} · {size} · {uncommitted}'
									: 'Worktree {path} · {size}'
							)
								.replace('{path}', row.worktree.display)
								.replace('{size}', sizeText(worktreeSize))
								.replace('{uncommitted}', uncommittedFiles(locale, row.worktree.uncommitted))}
						</Fact>
					) : (
						<Fact glyph="sidebar-worktree">{t(locale, 'No worktree')}</Fact>
					)}
					<Fact glyph="sidebar-branch">
						{t(
							locale,
							row.repos.some((repo) => repo.origin === 'yes')
								? 'Also on origin'
								: row.repos.some((repo) => repo.origin === 'gone')
									? 'Deleted from origin'
									: 'Only local'
						)}
					</Fact>
				</div>
				{originBox(offersOrigin(row, defaultOf(row.projectId)))}
				{!row.inUse && (
					<div className={s.previewActions} data-packed>
						{deleteButton('Delete branch')}
						{task && (
							<Button onClick={() => openOwner(row.projectId, row.taskId)}>
								{t(locale, 'Open task')}
							</Button>
						)}
					</div>
				)}
			</>
		);
	};
	const worktreeBranchFact = (row: CleanupWorktree) => {
		const main = defaultOf(row.projectId);
		if (!row.branch)
			return (
				<Fact glyph="sidebar-branch">
					{row.detachedMerged
						? t(locale, 'Detached head · in {branch}').replace('{branch}', main)
						: t(locale, 'Detached head')}
				</Fact>
			);
		const branch = snapshot?.branches.find(
			(item) => item.projectId === row.projectId && item.branch === row.branch
		);
		const state = !branch
			? null
			: branch.merge.kind === 'merged'
				? t(locale, 'merged into {branch}').replace('{branch}', main)
				: branch.merge.kind === 'pr'
					? t(locale, 'PR #{n} merged').replace('{n}', String(branch.merge.number))
					: notIn(
							branch.repos.reduce((sum, repo) => sum + repo.ahead, 0),
							main
						);
		return (
			<Fact glyph="sidebar-branch">
				{fill(t(locale, state ? 'Branch {branch} · {state}' : 'Branch {branch}'), {
					branch: <code>{row.branch}</code>,
					state,
				})}
			</Fact>
		);
	};
	const worktreePreview = (row: CleanupWorktree) => (
		<>
			<header>
				<h3 className={s.mono}>{row.display}</h3>
				<small>
					{[
						projectOf(row.projectId)?.name,
						repoCount(locale, row.repos),
						t(locale, 'last used {when}').replace('{when}', cleanupAge(locale, row.usedAt, now)),
					]
						.filter(Boolean)
						.join(' · ')}
				</small>
			</header>
			<div className={s.facts}>
				{row.inUse && <Fact glyph="lock-branch">{reason(locale, row.inUse, row)}</Fact>}
				{worktreeBranchFact(row)}
				{ownerFact(row.projectId, row.taskId, row.leftover)}
				{row.uncommitted ? (
					<Fact glyph="review-warning" tone="amber">
						{uncommittedFiles(locale, row.uncommitted)}
					</Fact>
				) : (
					<Fact glyph="tick">{t(locale, 'No uncommitted changes')}</Fact>
				)}
				<Fact glyph="sidebar-worktree">
					{t(locale, row.own ? 'Made by Brigadir' : 'Made by another tool')}
				</Fact>
			</div>
			{!row.inUse && (
				<div className={s.previewActions} data-packed>
					{deleteButton('Remove worktree')}
					{taskOf(row.projectId, row.taskId) && !row.leftover && (
						<Button onClick={() => openOwner(row.projectId, row.taskId)}>
							{t(locale, 'Open task')}
						</Button>
					)}
				</div>
			)}
		</>
	);
	const total = (rows: readonly (CleanupWorktree | null)[]) =>
		rows.reduce((sum, row) => sum + (row ? (sizes[row.path] ?? 0) : 0), 0);
	const multi = () => {
		if (view === 'branches') {
			const rows = chosen.map((id) => branchRows.get(id)!).filter(Boolean);
			return (
				<div className={s.selection}>
					<h3>{t(locale, 'Selected {n}').replace('{n}', String(rows.length))}</h3>
					<ul className={s.mono}>
						{rows.slice(0, 8).map((row) => (
							<li key={branchId(row)}>{row.branch}</li>
						))}
					</ul>
					<div className={s.facts}>
						<Fact glyph="sidebar-worktree">
							{t(locale, 'Worktrees · {size}').replace(
								'{size}',
								formatSize(locale, total(rows.map((row) => row.worktree)))
							)}
						</Fact>
					</div>
					{originBox(rows.some((row) => offersOrigin(row, defaultOf(row.projectId))))}
					<div className={s.previewActions} data-packed>
						{deleteButton('Delete…', false)}
					</div>
				</div>
			);
		}
		const rows = chosen.map((id) => worktreeRows.get(id)!).filter(Boolean);
		return (
			<div className={s.selection}>
				<h3>{t(locale, 'Selected {n}').replace('{n}', String(rows.length))}</h3>
				<ul className={s.mono}>
					{rows.slice(0, 8).map((row) => (
						<li key={worktreeId(row)}>{row.display}</li>
					))}
				</ul>
				<div className={s.facts}>
					<Fact glyph="sidebar-worktree">
						{t(locale, 'Frees {size}').replace('{size}', formatSize(locale, total(rows)))}
					</Fact>
				</div>
				<div className={s.previewActions} data-packed>
					{deleteButton('Remove…', false)}
				</div>
			</div>
		);
	};

	/* ── Dialog facts ── */
	const dialog = () => {
		if (!confirming) return null;
		if (view === 'branches') {
			const rows = confirming.map((id) => branchRows.get(id)).filter((row) => row !== undefined),
				withTree = rows.filter((row) => row.worktree),
				lost = rows
					.filter((row) => !isMerged(row))
					.reduce((sum, row) => sum + row.repos.reduce((count, repo) => count + repo.ahead, 0), 0),
				dirty = rows.reduce((sum, row) => sum + (row.worktree?.uncommitted ?? 0), 0),
				remote = origin ? rows.filter((row) => offersOrigin(row, defaultOf(row.projectId))) : [];
			return (
				<ConfirmCleanup
					locale={locale}
					title={deleteBranchesTitle(locale, rows.length)}
					action={t(locale, 'Delete')}
					cancel={() => {
						setConfirming(null);
						input.current?.focus();
					}}
					confirm={confirm}>
					<Fact glyph="sidebar-branch">{codes(rows.map((row) => row.branch))}</Fact>
					{withTree.length > 0 && (
						<Fact glyph="sidebar-worktree">
							{t(locale, 'Worktrees are removed: {size}').replace(
								'{size}',
								formatSize(locale, total(withTree.map((row) => row.worktree)))
							)}
						</Fact>
					)}
					{lost > 0 && (
						<Fact glyph="push-commits" tone="red">
							{t(locale, 'Commits only on these branches are lost: {commits}').replace(
								'{commits}',
								commitCount(locale, lost)
							)}
						</Fact>
					)}
					{dirty > 0 && (
						<Fact glyph="archive-warn" tone="red">
							{t(locale, 'Uncommitted worktree changes are lost: {files}').replace(
								'{files}',
								fileCount(locale, dirty)
							)}
						</Fact>
					)}
					{remote.length > 0 && (
						<Fact glyph="sidebar-branch">
							{fill(t(locale, 'Also deleted on origin: {names}'), {
								names: codes(remote.map((row) => row.branch)),
							})}
						</Fact>
					)}
				</ConfirmCleanup>
			);
		}
		const rows = confirming.map((id) => worktreeRows.get(id)).filter((row) => row !== undefined),
			names = [...new Set(rows.map((row) => row.branch).filter((name): name is string => !!name))],
			dirty = rows.reduce((sum, row) => sum + row.uncommitted, 0);
		return (
			<ConfirmCleanup
				locale={locale}
				title={removeWorktreesTitle(locale, rows.length)}
				action={t(locale, 'Remove')}
				cancel={() => {
					setConfirming(null);
					input.current?.focus();
				}}
				confirm={confirm}>
				<Fact glyph="sidebar-worktree">{codes(rows.map((row) => row.display))}</Fact>
				<Fact glyph="tick">
					{t(locale, 'Frees {size}').replace('{size}', formatSize(locale, total(rows)))}
				</Fact>
				{names.length > 0 && (
					<Fact glyph="sidebar-branch">
						{fill(t(locale, 'Branches stay: {branches}'), { branches: codes(names) })}
					</Fact>
				)}
				{dirty > 0 && (
					<Fact glyph="archive-warn" tone="red">
						{t(locale, 'Uncommitted worktree changes are lost: {files}').replace(
							'{files}',
							fileCount(locale, dirty)
						)}
					</Fact>
				)}
			</ConfirmCleanup>
		);
	};

	const groupLabel = (key: CleanupGroupKey) =>
		t(
			locale,
			key === 'month'
				? 'This month'
				: key === 'older'
					? 'Older than a month'
					: 'Older than three months'
		);
	const count = view === 'branches' ? branches.length : worktrees.length;
	const empty = !snapshot
		? null
		: query.trim()
			? t(
					locale,
					view === 'branches' ? 'No branches match «{query}».' : 'No worktrees match «{query}».'
				).replace('{query}', query.trim())
			: t(
					locale,
					view === 'worktrees'
						? 'No worktrees'
						: filter === 'merged'
							? 'No merged branches'
							: 'No branches'
				);
	const free = worktrees.filter((row) => !row.inUse);
	return (
		<>
			<header className={s.windowHead} data-size="m">
				{props.segment}
				<label className={s.field}>
					<Glyph name="search" size={13} />
					<input
						ref={input}
						aria-label={t(
							locale,
							view === 'branches'
								? 'Search branches: name, task, repo'
								: 'Search worktrees: path, branch, task'
						)}
						placeholder={t(
							locale,
							view === 'branches'
								? 'Search branches: name, task, repo'
								: 'Search worktrees: path, branch, task'
						)}
						value={query}
						maxLength={200}
						onChange={(event) => setQuery(event.target.value)}
					/>
					<ClearField locale={locale} value={query} onClear={() => setQuery('')} />
					<small>{count}</small>
				</label>
				<div className={s.projectPick}>
					<PopupMarks.Provider value>
						<Popup
							chevron
							filled
							label={t(locale, 'All projects')}
							value={project ?? '*'}
							options={[
								{ value: '*', label: t(locale, 'All projects') },
								...workspace.projects.map((item) => ({ value: item.id, label: item.name })),
							]}
							onChange={(value) => setProject(value === '*' ? null : value)}
						/>
					</PopupMarks.Provider>
				</div>
				{view === 'branches' && (
					<Segments
						label={t(locale, 'Branches in the archive')}
						value={filter}
						options={[
							{ value: 'merged', label: t(locale, 'Merged (branches)') },
							{ value: 'not-merged', label: t(locale, 'Not merged (branches)') },
							{ value: 'all', label: t(locale, 'All (archive)') },
						]}
						onChange={(value) => setFilter(value as BranchFilter)}
					/>
				)}
				<PopupClose locale={locale} close={close} />
			</header>
			{(error || failed) && (
				<p role="alert" className={s.group}>
					{error || t(locale, 'Could not read branches and worktrees.')}
				</p>
			)}
			<div className={s.windowBody}>
				<div
					ref={list}
					className={s.list}
					role="listbox"
					aria-multiselectable="true"
					aria-busy={!snapshot || undefined}
					aria-label={t(
						locale,
						view === 'branches' ? 'Branches in the archive' : 'Worktrees in the archive'
					)}
					data-cleanup-list={view}>
					{!order.length ? (
						<div className={s.empty}>
							{empty && (
								<div className={s.cleanupEmpty}>
									<Glyph
										name={
											query.trim()
												? 'search'
												: view === 'branches'
													? 'sidebar-branch'
													: 'sidebar-worktree'
										}
										size={20}
									/>
									<span>{empty}</span>
								</div>
							)}
						</div>
					) : groups ? (
						groups.map((group) => (
							<div key={group.key} role="group" aria-label={groupLabel(group.key)}>
								<div className={s.group} aria-hidden="true">
									{groupLabel(group.key)}
								</div>
								{group.rows.map(branchRow)}
							</div>
						))
					) : (
						worktrees.map(worktreeRow)
					)}
				</div>
				<aside className={s.preview} aria-label={t(locale, 'Preview')} data-cleanup-preview>
					{chosen.length > 1
						? multi()
						: current && view === 'branches' && branchRows.get(current)
							? branchPreview(branchRows.get(current)!)
							: current && view === 'worktrees' && worktreeRows.get(current)
								? worktreePreview(worktreeRows.get(current)!)
								: null}
				</aside>
				{toast && (
					<ToastCard key={toast.id} className={s.cleanupToast} role="status" data-cleanup-toast>
						<Glyph name="trash" size={14} />
						<ToastText>{toast.text}</ToastText>
						{toast.restore && (
							<ToastButton onClick={() => restore(toast.restore!)}>
								{t(locale, 'Restore')}
							</ToastButton>
						)}
					</ToastCard>
				)}
			</div>
			<footer className={s.windowFoot}>
				{view === 'branches' && filter === 'merged' && (
					<Button
						size="s"
						appearance="danger"
						variant="ghost"
						data-archive-delete-all
						disabled={!branches.length}
						onClick={() => setConfirming(branches.filter((row) => !row.inUse).map(branchId))}>
						<Glyph name="trash" size={12} />
						{t(locale, 'Delete all merged…')}
					</Button>
				)}
				<span>↑↓ {t(locale, 'Select (archive)')}</span>
				<span>
					{formatAccelerator('CmdOrCtrl+Backspace')}{' '}
					{t(locale, view === 'branches' ? 'delete…' : 'remove… (key hint)')}
				</span>
				<span>
					{formatAccelerator('CmdOrCtrl+O')} {t(locale, 'open task (key hint)')}
				</span>
				<span>
					{view === 'branches'
						? t(locale, 'Worktrees {size}').replace(
								'{size}',
								formatSize(locale, total(branches.map((row) => row.worktree)))
							)
						: [
								worktreeCount(locale, worktrees.length),
								formatSize(locale, total(worktrees)),
								...(free.length
									? [
											t(locale, '{size} can be removed').replace(
												'{size}',
												formatSize(locale, total(free))
											),
										]
									: []),
							].join(' · ')}
				</span>
			</footer>
			{dialog()}
		</>
	);
}

function mergeMark(locale: Locale, row: BranchCleanupRow): ReactNode {
	const merge = row.merge;
	if (merge.kind === 'pr')
		return (
			<>
				<Glyph name="pr-merged" size={12} />
				<span>{t(locale, 'PR #{n} merged').replace('{n}', String(merge.number))}</span>
			</>
		);
	if (merge.kind === 'merged')
		return (
			<>
				<Glyph name="pr-merged" size={12} />
				<span>{t(locale, 'merged (branch)')}</span>
			</>
		);
	if (merge.kind === 'closed')
		return (
			<>
				<Glyph name="pr-closed" size={12} />
				<span>{`↑${merge.ahead} · ${t(locale, 'PR #{n} closed').replace('{n}', String(merge.number))}`}</span>
			</>
		);
	return <span>{`↑${merge.ahead}`}</span>;
}

/** The archive's delete dialog for branches and worktrees: the facts, Cancel, the red action in focus; busy keeps Esc. */
function ConfirmCleanup({
	locale,
	title,
	action,
	cancel,
	confirm,
	children,
}: {
	locale: Locale;
	title: string;
	action: string;
	cancel(): void;
	confirm(): Promise<void>;
	children: ReactNode;
}) {
	const dialog = useRef<HTMLDialogElement>(null),
		button = useRef<HTMLButtonElement>(null),
		[busy, setBusy] = useState(false);
	useLayoutEffect(() => {
		const node = dialog.current;
		node?.showModal();
		button.current?.focus({ preventScroll: true });
		return () => node?.close();
	}, []);
	return (
		<dialog
			ref={dialog}
			className={s.confirm}
			data-wide
			aria-label={title}
			data-cleanup-confirm
			onCancel={(event) => {
				event.preventDefault();
				if (!busy) cancel();
			}}>
			<header>
				<h2>{title}</h2>
				<PopupClose locale={locale} close={() => !busy && cancel()} />
			</header>
			<div>{children}</div>
			<footer>
				<Button onClick={cancel} disabled={busy}>
					{t(locale, 'Cancel')}
				</Button>
				<Button
					ref={button}
					appearance="danger"
					variant="outline"
					disabled={busy}
					onClick={() => {
						setBusy(true);
						void confirm().finally(() => setBusy(false));
					}}>
					{action}
				</Button>
			</footer>
		</dialog>
	);
}
