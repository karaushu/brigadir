import { describe, expect, it } from 'vitest';
import {
	branchCount,
	cleanupAge,
	cleanupGroups,
	deleteBranchesTitle,
	filterBranches,
	formatSize,
	isBranchDeleteRequest,
	isDeletedBranch,
	isWorktreeRemoveRequest,
	offersOrigin,
	removeWorktreesTitle,
	repoCount,
	searchBranches,
	searchWorktrees,
	uncommittedFiles,
	worktreeCount,
	type BranchCleanupRow,
	type CleanupMerge,
	type CleanupRepo,
	type SizedWorktree,
} from './branch-cleanup';

const day = 86_400_000;
const now = Date.UTC(2026, 11, 11, 12);

function repo(patch: Partial<CleanupRepo> = {}): CleanupRepo {
	return {
		name: '.',
		path: '/p',
		tip: 'a'.repeat(40),
		merged: true,
		ahead: 0,
		origin: 'no',
		...patch,
	};
}
function worktree(patch: Partial<SizedWorktree> = {}): SizedWorktree {
	return {
		projectId: 'p1',
		path: '/p/.claude/worktrees/wt',
		display: '.claude/worktrees/wt',
		own: false,
		taskId: null,
		leftover: false,
		branch: 'wt',
		detachedMerged: false,
		repos: 1,
		uncommitted: 0,
		lock: null,
		busy: false,
		usedAt: now,
		inUse: null,
		...patch,
	};
}
function row(branch: string, patch: Partial<BranchCleanupRow> = {}): BranchCleanupRow {
	return {
		projectId: 'p1',
		branch,
		repos: [repo()],
		merge: { kind: 'merged' },
		taskId: null,
		subject: '',
		committedAt: now,
		usedAt: now,
		worktree: null,
		inUse: null,
		...patch,
	};
}

describe('filterBranches (spec/tasks#branch-cleanup-window)', () => {
	const merged = row('merged'),
		byPr = row('by-pr', { merge: { kind: 'pr', number: 7, at: null } }),
		ahead = row('ahead', { merge: { kind: 'ahead', ahead: 2 } }),
		closed = row('closed', { merge: { kind: 'closed', number: 3, ahead: 1 } }),
		mergedInUse = row('main', { inUse: 'default' }),
		aheadInUse = row('here', { merge: { kind: 'ahead', ahead: 1 }, inUse: 'project-folder' }),
		rows = [merged, byPr, ahead, closed, mergedInUse, aheadInUse];

	it('Merged lists merged and PR-merged branches that are not in use', () => {
		expect(filterBranches(rows, 'merged').map((item) => item.branch)).toEqual(['merged', 'by-pr']);
	});
	it('Not merged lists ahead and closed-without-merge branches that are not in use', () => {
		expect(filterBranches(rows, 'not-merged').map((item) => item.branch)).toEqual([
			'ahead',
			'closed',
		]);
	});
	it('All adds the rows in use and returns a copy', () => {
		const all = filterBranches(rows, 'all');
		expect(all.map((item) => item.branch)).toEqual(rows.map((item) => item.branch));
		expect(all).not.toBe(rows);
	});
	it('every in-use reason keeps a row out of Merged and Not merged', () => {
		for (const inUse of ['default', 'project-folder', 'live-task', 'process', 'locked'] as const) {
			const one = [row('x', { inUse }), row('y', { inUse, merge: { kind: 'ahead', ahead: 1 } })];
			expect(filterBranches(one, 'merged')).toEqual([]);
			expect(filterBranches(one, 'not-merged')).toEqual([]);
			expect(filterBranches(one, 'all')).toHaveLength(2);
		}
	});
});

describe('searchBranches', () => {
	const rows = [
		row('feature/Login', { projectId: 'p1' }),
		row('fix/crash', {
			projectId: 'p1',
			taskId: 't1',
			repos: [repo({ name: '.' }), repo({ name: 'packages/Kit' })],
		}),
		row('chore/deps', {
			projectId: 'p2',
			worktree: worktree({ display: '~/elsewhere/Deps-Tree' }),
		}),
	];
	const titles: Record<string, string> = { 'fix/crash': 'Crash on Start' };
	const title = (item: BranchCleanupRow) => titles[item.branch] ?? '';
	const names = (query: string, projectId: string | null = null) =>
		searchBranches(rows, query, projectId, title).map((item) => item.branch);

	it('an empty or blank query keeps every row', () => {
		expect(names('')).toHaveLength(3);
		expect(names('   ')).toHaveLength(3);
	});
	it('matches the branch name, case-insensitive, with the query trimmed', () => {
		expect(names('  login ')).toEqual(['feature/Login']);
	});
	it('matches the task title', () => {
		expect(names('on start')).toEqual(['fix/crash']);
	});
	it('matches a repo name', () => {
		expect(names('kit')).toEqual(['fix/crash']);
	});
	it('matches the worktree path as shown', () => {
		expect(names('deps-tree')).toEqual(['chore/deps']);
	});
	it('filters by project, with and without a query', () => {
		expect(names('', 'p2')).toEqual(['chore/deps']);
		expect(names('crash', 'p2')).toEqual([]);
		expect(names('crash', 'p1')).toEqual(['fix/crash']);
	});
	it('no match gives an empty list', () => {
		expect(names('nothing-like-this')).toEqual([]);
	});
});

describe('searchWorktrees', () => {
	const rows: SizedWorktree[] = [
		worktree({ path: '/a', display: 'a', branch: 'alpha', size: 10, usedAt: 1 }),
		worktree({ path: '/b', display: 'b', branch: null, size: undefined, usedAt: 5 }),
		worktree({ path: '/c', display: 'c', branch: 'gamma', size: 500, usedAt: 2 }),
		worktree({ path: '/d', display: '~/x/Delta', branch: 'delta', size: null, usedAt: 9 }),
		worktree({ path: '/e', display: 'e', branch: 'eps', size: 10, usedAt: 7, projectId: 'p2' }),
		worktree({ path: '/f', display: 'f', branch: 'zero', size: 0, usedAt: 3 }),
	];
	const paths = (query = '', projectId: string | null = null, title = (_: SizedWorktree) => '') =>
		searchWorktrees(rows, query, projectId, title).map((item) => item.path);

	it('sorts largest first, unknown sizes last, ties by the newest use', () => {
		expect(paths()).toEqual(['/c', '/e', '/a', '/f', '/d', '/b']);
	});
	it('does not reorder its input', () => {
		paths();
		expect(rows.map((item) => item.path)).toEqual(['/a', '/b', '/c', '/d', '/e', '/f']);
	});
	it('matches path as shown, branch and task title; a detached row matches by path only', () => {
		expect(paths('delta')).toEqual(['/d']);
		expect(paths('GAMMA')).toEqual(['/c']);
		expect(paths('b')).toEqual(['/b']);
		expect(paths('refactor', null, (item) => (item.path === '/a' ? 'Big Refactor' : ''))).toEqual([
			'/a',
		]);
	});
	it('filters by project', () => {
		expect(paths('', 'p2')).toEqual(['/e']);
	});
});

describe('cleanupGroups', () => {
	const at = (days: number, id: string) => ({ id, usedAt: now - days * day });
	it('splits at 30 and 91 days, newest first within a group, empty groups dropped', () => {
		const groups = cleanupGroups(
			[
				at(10, 'm10'),
				at(0, 'm0'),
				at(29.99, 'm29'),
				at(30, 'o30'),
				at(90.99, 'o90'),
				at(45, 'o45'),
				at(91, 'x91'),
				at(400, 'x400'),
				at(200, 'x200'),
			],
			now
		);
		expect(groups.map((group) => [group.key, group.rows.map((item) => item.id)])).toEqual([
			['month', ['m0', 'm10', 'm29']],
			['older', ['o30', 'o45', 'o90']],
			['oldest', ['x91', 'x200', 'x400']],
		]);
	});
	it('leaves out groups without rows', () => {
		expect(cleanupGroups([at(100, 'a')], now).map((group) => group.key)).toEqual(['oldest']);
		expect(cleanupGroups([], now)).toEqual([]);
	});
	it('a row used in the future (clock skew) is in this month', () => {
		expect(cleanupGroups([at(-1, 'f')], now)[0]?.key).toBe('month');
	});
});

describe('offersOrigin', () => {
	const onOrigin = [repo({ origin: 'yes' })];
	it('offers for a merged branch on origin that is not the default there', () => {
		expect(offersOrigin(row('x', { repos: onOrigin }), 'main')).toBe(true);
		expect(
			offersOrigin(
				row('x', { repos: onOrigin, merge: { kind: 'pr', number: 1, at: null } }),
				'main'
			)
		).toBe(true);
		expect(offersOrigin(row('x', { repos: onOrigin }), undefined)).toBe(true);
	});
	it('offers when any one repo has it on origin', () => {
		expect(
			offersOrigin(row('x', { repos: [repo({ origin: 'no' }), repo({ origin: 'yes' })] }), 'main')
		).toBe(true);
	});
	it('does not offer for a branch only local or deleted from origin', () => {
		expect(offersOrigin(row('x', { repos: [repo({ origin: 'no' })] }), 'main')).toBe(false);
		expect(offersOrigin(row('x', { repos: [repo({ origin: 'gone' })] }), 'main')).toBe(false);
	});
	it('does not offer for a not merged branch, the default branch, or one in use', () => {
		for (const merge of [
			{ kind: 'ahead', ahead: 1 },
			{ kind: 'closed', number: 2, ahead: 1 },
		] satisfies CleanupMerge[])
			expect(offersOrigin(row('x', { repos: onOrigin, merge }), 'main')).toBe(false);
		expect(offersOrigin(row('main', { repos: onOrigin }), 'main')).toBe(false);
		expect(offersOrigin(row('x', { repos: onOrigin, inUse: 'locked' }), 'main')).toBe(false);
	});
});

describe('formatSize', () => {
	const MB = 1024 ** 2,
		GB = 1024 ** 3;
	it('under 1 MB is <1 MB', () => {
		expect(formatSize('en', 0)).toBe('<1 MB');
		expect(formatSize('en', MB - 1)).toBe('<1 MB');
		expect(formatSize('uk', 1000)).toBe('<1 МБ');
	});
	it('megabytes without a fraction', () => {
		expect(formatSize('en', 640 * MB)).toBe('640 MB');
		expect(formatSize('en', 1.6 * MB)).toBe('2 MB');
		expect(formatSize('uk', 640 * MB)).toBe('640 МБ');
		expect(formatSize('en', MB)).toBe('1 MB');
	});
	it('gigabytes with one decimal, the locale decimal separator', () => {
		expect(formatSize('en', 1.4 * GB)).toBe('1.4 GB');
		expect(formatSize('uk', 1.4 * GB)).toBe('1,4 ГБ');
		expect(formatSize('en', GB)).toBe('1 GB');
		expect(formatSize('en', 12.25 * GB)).toMatch(/^12\.[23] GB$/);
	});
});

describe('cleanupAge', () => {
	const ago = (locale: 'en' | 'uk', days: number) => cleanupAge(locale, now - days * day, now);
	it('today, also for an unknown time (0) and the future', () => {
		expect(ago('en', 0)).toBe('today');
		expect(ago('en', 0.9)).toBe('today');
		expect(cleanupAge('en', 0, now)).toBe('today');
		expect(cleanupAge('uk', 0, now)).toBe('сьогодні');
		expect(ago('en', -3)).toBe('today');
	});
	it('yesterday', () => {
		expect(ago('en', 1)).toBe('yesterday');
		expect(ago('en', 1.99)).toBe('yesterday');
		expect(ago('uk', 1)).toBe('вчора');
	});
	it('English: days under two weeks, then weeks, months, years', () => {
		expect(ago('en', 2)).toBe('2 days ago');
		expect(ago('en', 13)).toBe('13 days ago');
		expect(ago('en', 14)).toBe('2 weeks ago');
		expect(ago('en', 21)).toBe('3 weeks ago');
		expect(ago('en', 59)).toBe('8 weeks ago');
		expect(ago('en', 60)).toBe('2 months ago');
		expect(ago('en', 364)).toBe('12 months ago');
		expect(ago('en', 365)).toBe('1 year ago');
		expect(ago('en', 3 * 365)).toBe('3 years ago');
	});
	it('Ukrainian days: few and many', () => {
		expect(ago('uk', 2)).toBe('2 дні тому');
		expect(ago('uk', 4)).toBe('4 дні тому');
		expect(ago('uk', 5)).toBe('5 днів тому');
		expect(ago('uk', 11)).toBe('11 днів тому');
		expect(ago('uk', 12)).toBe('12 днів тому');
	});
	it('Ukrainian weeks and months', () => {
		expect(ago('uk', 14)).toBe('2 тижні тому');
		expect(ago('uk', 35)).toBe('5 тижнів тому');
		expect(ago('uk', 60)).toBe('2 місяці тому');
		expect(ago('uk', 150)).toBe('5 місяців тому');
	});
	it('Ukrainian years: 1, 2, 5, 21, 22, 25 take one, few, many, one, few, many', () => {
		expect(ago('uk', 365)).toBe('1 рік тому');
		expect(ago('uk', 2 * 365)).toBe('2 роки тому');
		expect(ago('uk', 5 * 365)).toBe('5 років тому');
		expect(ago('uk', 21 * 365 + 6)).toBe('21 рік тому');
		expect(ago('uk', 22 * 365 + 6)).toBe('22 роки тому');
		expect(ago('uk', 25 * 365 + 7)).toBe('25 років тому');
	});
});

describe('counts', () => {
	it('repoCount, branchCount, worktreeCount: English one and many', () => {
		expect(repoCount('en', 1)).toBe('1 repo');
		expect(repoCount('en', 3)).toBe('3 repos');
		expect(branchCount('en', 1)).toBe('1 branch');
		expect(branchCount('en', 2)).toBe('2 branches');
		expect(worktreeCount('en', 1)).toBe('1 worktree');
		expect(worktreeCount('en', 5)).toBe('5 worktrees');
	});
	it('repoCount, branchCount, worktreeCount: Ukrainian keeps the git term for every form', () => {
		for (const count of [1, 2, 5, 21, 22, 25]) {
			expect(repoCount('uk', count)).toBe(`${count} repo`);
			expect(branchCount('uk', count)).toBe(`${count} branch`);
			expect(worktreeCount('uk', count)).toBe(`${count} worktree`);
		}
	});
	it('large counts use the locale grouping', () => {
		expect(branchCount('en', 1200)).toBe('1,200 branches');
	});
	it('uncommittedFiles: English and the Ukrainian forms for 1, 2, 5, 21, 22, 25', () => {
		expect(uncommittedFiles('en', 1)).toBe('1 uncommitted file');
		expect(uncommittedFiles('en', 3)).toBe('3 uncommitted files');
		expect(uncommittedFiles('en', 0)).toBe('0 uncommitted files');
		expect(uncommittedFiles('uk', 1)).toBe('1 незакомічений файл');
		expect(uncommittedFiles('uk', 2)).toBe('2 незакомічені файли');
		expect(uncommittedFiles('uk', 5)).toBe('5 незакомічених файлів');
		expect(uncommittedFiles('uk', 21)).toBe('21 незакомічений файл');
		expect(uncommittedFiles('uk', 22)).toBe('22 незакомічені файли');
		expect(uncommittedFiles('uk', 25)).toBe('25 незакомічених файлів');
		expect(uncommittedFiles('uk', 11)).toBe('11 незакомічених файлів');
	});
});

describe('dialog titles', () => {
	it('deleteBranchesTitle: one vs many, en and uk', () => {
		expect(deleteBranchesTitle('en', 1)).toBe('Delete the branch?');
		expect(deleteBranchesTitle('en', 3)).toBe('Delete 3 branches?');
		expect(deleteBranchesTitle('uk', 1)).toBe('Видалити branch?');
		expect(deleteBranchesTitle('uk', 3)).toBe('Видалити 3 branch?');
	});
	it('removeWorktreesTitle: one vs many, en and uk', () => {
		expect(removeWorktreesTitle('en', 1)).toBe('Remove the worktree?');
		expect(removeWorktreesTitle('en', 2)).toBe('Remove 2 worktrees?');
		expect(removeWorktreesTitle('uk', 1)).toBe('Прибрати worktree?');
		expect(removeWorktreesTitle('uk', 5)).toBe('Прибрати 5 worktree?');
	});
});

describe('validators', () => {
	const sha = '0123456789abcdef0123456789abcdef01234567';
	it('isBranchDeleteRequest accepts a well-formed request', () => {
		expect(
			isBranchDeleteRequest({ projectId: 'p1', branch: 'feature/x', origin: true, uncommitted: 0 })
		).toBe(true);
		expect(
			isBranchDeleteRequest({ projectId: 'p1', branch: 'x', origin: false, uncommitted: 12 })
		).toBe(true);
	});
	it('isBranchDeleteRequest rejects option-like branches, bad ids, wrong types and bad counts', () => {
		const good = { projectId: 'p1', branch: 'x', origin: false, uncommitted: 0 };
		for (const bad of [
			null,
			'x',
			[],
			{ ...good, branch: '-D' },
			{ ...good, branch: '--force' },
			{ ...good, branch: '' },
			{ ...good, branch: 'a\0b' },
			{ ...good, branch: 'x'.repeat(256) },
			{ ...good, branch: 3 },
			{ ...good, projectId: '../p' },
			{ ...good, projectId: '' },
			{ ...good, projectId: 7 },
			{ ...good, origin: 'yes' },
			{ ...good, origin: 1 },
			{ ...good, uncommitted: -1 },
			{ ...good, uncommitted: 1.5 },
			{ ...good, uncommitted: '0' },
			{ ...good, uncommitted: 2e9 },
			{ ...good, uncommitted: Number.NaN },
			{ projectId: 'p1', branch: 'x', origin: false },
		])
			expect(isBranchDeleteRequest(bad), JSON.stringify(bad)).toBe(false);
	});
	it('isWorktreeRemoveRequest takes absolute paths only, without ..', () => {
		const good = { projectId: 'p1', path: '/Users/me/p/.claude/worktrees/a', uncommitted: 0 };
		expect(isWorktreeRemoveRequest(good)).toBe(true);
		for (const bad of [
			{ ...good, path: 'relative/path' },
			{ ...good, path: './a' },
			{ ...good, path: '/a/../../etc' },
			{ ...good, path: '/a/..' },
			{ ...good, path: '' },
			{ ...good, path: '/a\0b' },
			{ ...good, path: 5 },
			{ ...good, projectId: 'p/1' },
			{ ...good, uncommitted: -2 },
			{ ...good, uncommitted: '1' },
			{ projectId: 'p1', path: '/a' },
		])
			expect(isWorktreeRemoveRequest(bad), JSON.stringify(bad)).toBe(false);
	});
	it('isDeletedBranch takes a full lowercase sha (sha1 or sha256) and an absolute repo', () => {
		const good = { projectId: 'p1', repo: '/p', branch: 'x', sha };
		expect(isDeletedBranch(good)).toBe(true);
		expect(isDeletedBranch({ ...good, sha: 'a'.repeat(64) })).toBe(true);
		for (const bad of [
			{ ...good, sha: sha.slice(0, 7) },
			{ ...good, sha: sha.toUpperCase() },
			{ ...good, sha: `${sha}0` },
			{ ...good, sha: 'g'.repeat(40) },
			{ ...good, sha: 'HEAD' },
			{ ...good, sha: 12 },
			{ ...good, branch: '-D' },
			{ ...good, branch: '' },
			{ ...good, repo: 'p' },
			{ ...good, repo: '/p/../q' },
			{ ...good, projectId: '..' },
			{ projectId: 'p1', repo: '/p', branch: 'x' },
		])
			expect(isDeletedBranch(bad), JSON.stringify(bad)).toBe(false);
	});
});
