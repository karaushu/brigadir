/**
 * spec/tasks#branch-cleanup: the Branches and Worktrees views of the Archive window. Main reads git into these rows
 * (`apps/desktop/src/main/branch-cleanup.ts`); the window filters, groups and words them here.
 */
import type { Locale } from './messages';
import { isId, isRecord } from './workspace';

/** Why a row cannot be deleted or removed here (spec/tasks#branch-cleanup-model «In use»). */
export type CleanupInUse = 'default' | 'project-folder' | 'live-task' | 'process' | 'locked';

/** How a branch stands against the default branch: merged by ancestry, by its PR, or not. */
export type CleanupMerge =
	| { kind: 'merged' }
	| { kind: 'pr'; number: number; at: string | null }
	| { kind: 'closed'; number: number; ahead: number }
	| { kind: 'ahead'; ahead: number };

/** One repo that has the branch. `path` is the repo's folder in the project (its main tree). */
export type CleanupRepo = {
	name: string;
	path: string;
	tip: string;
	merged: boolean;
	ahead: number;
	/** `yes` — the branch is on origin; `gone` — its upstream was deleted there; `no` — it never was. */
	origin: 'yes' | 'gone' | 'no';
};

/** One linked worktree folder: Brigadir's own task tree (all roots) or a worktree another tool made. */
export type CleanupWorktree = {
	projectId: string;
	path: string;
	/** The path as shown: from the project folder for one inside it, the home folder as `~` otherwise. */
	display: string;
	own: boolean;
	/** The owning task; null for another tool's worktree and for a leftover whose task is gone. */
	taskId: string | null;
	/** For an own worktree: its task no longer exists. */
	leftover: boolean;
	branch: string | null;
	/** Detached: its commit is in the default branch. */
	detachedMerged: boolean;
	repos: number;
	uncommitted: number;
	/** `git worktree lock`: the reason, `''` without one; null when not locked. */
	lock: string | null;
	busy: boolean;
	usedAt: number;
	inUse: CleanupInUse | null;
};

export type BranchCleanupRow = {
	projectId: string;
	branch: string;
	repos: CleanupRepo[];
	merge: CleanupMerge;
	taskId: string | null;
	subject: string;
	committedAt: number;
	usedAt: number;
	worktree: CleanupWorktree | null;
	inUse: CleanupInUse | null;
};

export type CleanupSnapshot = {
	branches: BranchCleanupRow[];
	worktrees: CleanupWorktree[];
	/** The default branch's short name per project, for the facts (`Merged into main`). */
	defaults: Record<string, string>;
};

/** A deletion the person confirmed; `uncommitted` — what the dialog named, main refuses when there is more now. */
export type BranchDeleteRequest = {
	projectId: string;
	branch: string;
	origin: boolean;
	uncommitted: number;
};
export type WorktreeRemoveRequest = { projectId: string; path: string; uncommitted: number };
/** One repo's branch as `branch-cleanup.jsonl` logs it; Restore takes these back. */
export type DeletedBranch = { projectId: string; repo: string; branch: string; sha: string };
export type CleanupFailure = { name: string; repo: string };
export type CleanupResult = { deleted: DeletedBranch[]; freed: number; failures: CleanupFailure[] };

export type BranchFilter = 'merged' | 'not-merged' | 'all';
export type CleanupView = 'tasks' | 'branches' | 'worktrees';

export const isMerged = (row: BranchCleanupRow) =>
	row.merge.kind === 'merged' || row.merge.kind === 'pr';

/** spec/tasks#branch-cleanup-window: Merged — merged and not in use; Not merged — the rest not in use; All — everything. */
export function filterBranches(
	rows: readonly BranchCleanupRow[],
	filter: BranchFilter
): BranchCleanupRow[] {
	if (filter === 'all') return [...rows];
	return rows.filter((row) => !row.inUse && isMerged(row) === (filter === 'merged'));
}

const fold = (text: string) => text.toLocaleLowerCase();

/** Search over branch name, task title, repo names and the worktree path. */
export function searchBranches(
	rows: readonly BranchCleanupRow[],
	query: string,
	projectId: string | null,
	title: (row: BranchCleanupRow) => string
): BranchCleanupRow[] {
	const q = fold(query.trim());
	return rows.filter(
		(row) =>
			(!projectId || row.projectId === projectId) &&
			(!q ||
				fold(row.branch).includes(q) ||
				fold(title(row)).includes(q) ||
				row.repos.some((repo) => fold(repo.name).includes(q)) ||
				(!!row.worktree && fold(row.worktree.display).includes(q)))
	);
}

export function searchWorktrees<T extends SizedWorktree>(
	rows: readonly T[],
	query: string,
	projectId: string | null,
	title: (row: T) => string
): T[] {
	const q = fold(query.trim());
	return rows
		.filter(
			(row) =>
				(!projectId || row.projectId === projectId) &&
				(!q ||
					fold(row.display).includes(q) ||
					fold(row.branch ?? '').includes(q) ||
					fold(title(row)).includes(q))
		)
		.sort((a, b) => (b.size ?? -1) - (a.size ?? -1) || b.usedAt - a.usedAt);
}

/** Sizes arrive after the list (spec/tasks#branch-cleanup-model «Worktree size»); unknown while counting. */
export type SizedWorktree = CleanupWorktree & { size?: number | null | undefined };

export type CleanupGroupKey = 'month' | 'older' | 'oldest';
const dayMs = 86_400_000;
/** spec/tasks#branch-cleanup-window: This month, Older than a month, Older than three months; oldest last within a group. */
export function cleanupGroups<T extends { usedAt: number }>(
	rows: readonly T[],
	now: number
): { key: CleanupGroupKey; rows: T[] }[] {
	const key = (row: T): CleanupGroupKey =>
		now - row.usedAt < 30 * dayMs ? 'month' : now - row.usedAt < 91 * dayMs ? 'older' : 'oldest';
	return (['month', 'older', 'oldest'] as const)
		.map((group) => ({
			key: group,
			rows: rows.filter((row) => key(row) === group).sort((a, b) => b.usedAt - a.usedAt),
		}))
		.filter((group) => group.rows.length);
}

/** `Also delete on origin` is offered for a merged branch that is on origin and is not the default branch there. */
export function offersOrigin(row: BranchCleanupRow, defaultBranch: string | undefined): boolean {
	return (
		!row.inUse &&
		isMerged(row) &&
		row.branch !== defaultBranch &&
		row.repos.some((repo) => repo.origin === 'yes')
	);
}

/** `1.4 GB`, `640 MB` / `1,4 ГБ`, `640 МБ`; under 1 MB is `<1 MB`. */
export function formatSize(locale: Locale, bytes: number): string {
	const uk = locale === 'uk',
		mb = Math.round(bytes / 1024 ** 2);
	if (mb >= 1024)
		return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(bytes / 1024 ** 3)} ${uk ? 'ГБ' : 'GB'}`;
	if (bytes < 1024 ** 2) return `<1 ${uk ? 'МБ' : 'MB'}`;
	return `${new Intl.NumberFormat(locale).format(mb)} ${uk ? 'МБ' : 'MB'}`;
}

/** A picture's weight: `41 KB` / `41 КБ`, from a megabyte `1.4 MB` / `1,4 МБ`. */
export function formatFileSize(locale: Locale, bytes: number): string {
	const uk = locale === 'uk',
		kb = Math.max(1, Math.round(bytes / 1024));
	return kb < 1024
		? `${kb} ${uk ? 'КБ' : 'KB'}`
		: `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(bytes / 1024 ** 2)} ${uk ? 'МБ' : 'MB'}`;
}

const pick = (
	locale: Locale,
	count: number,
	en: [string, string],
	uk: Record<'one' | 'few' | 'many' | 'other', string>
) => {
	if (locale === 'en') return count === 1 ? en[0] : en[1];
	const form = new Intl.PluralRules('uk').select(count) as 'one' | 'few' | 'many' | 'other';
	return uk[form] ?? uk.other;
};
const n = (locale: Locale, count: number) => new Intl.NumberFormat(locale).format(count);

/** `3 repos` / `3 repo`. */
export function repoCount(locale: Locale, count: number): string {
	return `${n(locale, count)} ${pick(locale, count, ['repo', 'repos'], { one: 'repo', few: 'repo', many: 'repo', other: 'repo' })}`;
}
/** spec/tasks#branch-cleanup-window: the last-use column and «last commit {when}» — `today`, `6 days ago`, `3 weeks ago`, `2 months ago`. */
export function cleanupAge(locale: Locale, at: number, now: number): string {
	const uk = locale === 'uk',
		days = Math.floor((now - at) / dayMs);
	if (!at || days < 1) return uk ? 'сьогодні' : 'today';
	if (days === 1) return uk ? 'вчора' : 'yesterday';
	const ago = (
		count: number,
		en: [string, string],
		forms: Record<'one' | 'few' | 'many' | 'other', string>
	) => `${n(locale, count)} ${pick(locale, count, en, forms)} ${uk ? 'тому' : 'ago'}`;
	if (days < 14)
		return ago(days, ['day', 'days'], { one: 'день', few: 'дні', many: 'днів', other: 'дня' });
	if (days < 60)
		return ago(Math.floor(days / 7), ['week', 'weeks'], {
			one: 'тиждень',
			few: 'тижні',
			many: 'тижнів',
			other: 'тижня',
		});
	if (days < 365)
		return ago(Math.floor(days / 30), ['month', 'months'], {
			one: 'місяць',
			few: 'місяці',
			many: 'місяців',
			other: 'місяця',
		});
	return ago(Math.floor(days / 365), ['year', 'years'], {
		one: 'рік',
		few: 'роки',
		many: 'років',
		other: 'року',
	});
}
/** `3 uncommitted files` / `3 незакомічені файли`. */
export function uncommittedFiles(locale: Locale, count: number): string {
	return `${n(locale, count)} ${pick(locale, count, ['uncommitted file', 'uncommitted files'], { one: 'незакомічений файл', few: 'незакомічені файли', many: 'незакомічених файлів', other: 'незакоміченого файла' })}`;
}
/** `3 branches` / `3 branch`. */
export function branchCount(locale: Locale, count: number): string {
	return `${n(locale, count)} ${pick(locale, count, ['branch', 'branches'], { one: 'branch', few: 'branch', many: 'branch', other: 'branch' })}`;
}
/** `3 worktrees` / `3 worktree`. */
export function worktreeCount(locale: Locale, count: number): string {
	return `${n(locale, count)} ${pick(locale, count, ['worktree', 'worktrees'], { one: 'worktree', few: 'worktree', many: 'worktree', other: 'worktree' })}`;
}
/** `Delete 3 branches?` / `Видалити 3 branch?`; one: `Delete the branch?`. */
export function deleteBranchesTitle(locale: Locale, count: number): string {
	if (count === 1) return locale === 'uk' ? 'Видалити branch?' : 'Delete the branch?';
	return locale === 'uk'
		? `Видалити ${branchCount(locale, count)}?`
		: `Delete ${branchCount(locale, count)}?`;
}
/** `Remove 3 worktrees?` / `Прибрати 3 worktree?`; one: `Remove the worktree?`. */
export function removeWorktreesTitle(locale: Locale, count: number): string {
	if (count === 1) return locale === 'uk' ? 'Прибрати worktree?' : 'Remove the worktree?';
	return locale === 'uk'
		? `Прибрати ${worktreeCount(locale, count)}?`
		: `Remove ${worktreeCount(locale, count)}?`;
}

const isBool = (value: unknown): value is boolean => typeof value === 'boolean';
const isCount = (value: unknown): value is number =>
	typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 1e9;
const isName = (value: unknown, max = 255): value is string =>
	typeof value === 'string' && value.length > 0 && value.length <= max && !value.includes('\0');
const isPath = (value: unknown): value is string =>
	isName(value, 4096) && value.startsWith('/') && !value.split('/').includes('..');

export function isBranchDeleteRequest(value: unknown): value is BranchDeleteRequest {
	return (
		isRecord(value) &&
		isId(value.projectId) &&
		isName(value.branch) &&
		!value.branch.startsWith('-') &&
		isBool(value.origin) &&
		isCount(value.uncommitted)
	);
}
export function isWorktreeRemoveRequest(value: unknown): value is WorktreeRemoveRequest {
	return (
		isRecord(value) && isId(value.projectId) && isPath(value.path) && isCount(value.uncommitted)
	);
}
export function isDeletedBranch(value: unknown): value is DeletedBranch {
	return (
		isRecord(value) &&
		isId(value.projectId) &&
		isPath(value.repo) &&
		isName(value.branch) &&
		!value.branch.startsWith('-') &&
		typeof value.sha === 'string' &&
		/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(value.sha)
	);
}
