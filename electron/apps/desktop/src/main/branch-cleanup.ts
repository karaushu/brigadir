import { execFile } from 'node:child_process';
import { appendFile, readdir, readlink, realpath, rm, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, join, relative, sep } from 'node:path';
import { promisify } from 'node:util';
import {
	isMerged,
	taskBranch,
	type AgentTask,
	type BranchCleanupRow,
	type BranchDeleteRequest,
	type CleanupInUse,
	type CleanupMerge,
	type CleanupRepo,
	type CleanupResult,
	type CleanupSnapshot,
	type CleanupWorktree,
	type DeletedBranch,
	type PullRequestSummary,
	type TaskKey,
	type WorktreeRemoveRequest,
} from '@brigadir/core';
import { defaultBaseRef, discoverScopes, git, gitText, GitError } from '@brigadir/git';
import { readWorkspace, resolveDataRoot } from '@brigadir/persistence';

const run = promisify(execFile);
const inside = (root: string, path: string) => path === root || path.startsWith(`${root}${sep}`);

/** What main gives this module: PRs of a project's repos by scope id, and the «Remove worktree…» path of a task. */
export type BranchCleanupDeps = {
	dataDir?: string | undefined;
	prs(projectId: string): Promise<{ scopeId: string; prs: PullRequestSummary[] }[]>;
	removeTaskWorktree(key: TaskKey): Promise<void>;
	/** Test seam: the working folders of the person's processes. */
	processCwds?: () => Promise<string[]>;
};

type Repo = { id: string; name: string; path: string };
type GitWorktree = { path: string; head: string; branch: string | null; lock: string | null };

/** spec/tasks#branch-cleanup-model: the working folders of the person's processes (`lsof`; `/proc` on Linux); unknown elsewhere. */
export async function processCwds(): Promise<string[]> {
	if (process.platform === 'linux') {
		const out: string[] = [];
		for (const pid of await readdir('/proc').catch(() => [] as string[])) {
			if (!/^\d+$/.test(pid)) continue;
			const cwd = await readlink(`/proc/${pid}/cwd`).catch(() => null);
			if (cwd) out.push(cwd);
		}
		return out;
	}
	if (process.platform !== 'darwin') return [];
	try {
		const uid = process.getuid?.() ?? 0;
		const { stdout } = await run('/usr/sbin/lsof', ['-a', '-u', String(uid), '-d', 'cwd', '-Fn'], {
			timeout: 8000,
			maxBuffer: 16 * 1024 * 1024,
		});
		return stdout
			.split('\n')
			.filter((line) => line.startsWith('n/'))
			.map((line) => line.slice(1));
	} catch (error) {
		// lsof exits 1 when one of its lookups failed but still prints the rest.
		const out = (error as { stdout?: string }).stdout ?? '';
		return out
			.split('\n')
			.filter((line) => line.startsWith('n/'))
			.map((line) => line.slice(1));
	}
}

/** spec/tasks#branch-cleanup-model «Worktree size»: the size on disk of a folder, in bytes; null when it cannot be counted. */
export async function folderSize(path: string): Promise<number | null> {
	if (process.platform === 'win32') return null;
	try {
		const { stdout } = await run('du', ['-sk', '--', path], { timeout: 120_000 });
		const kb = Number(stdout.trim().split(/\s+/)[0]);
		return Number.isFinite(kb) ? kb * 1024 : null;
	} catch (error) {
		const kb = Number(((error as { stdout?: string }).stdout ?? '').trim().split(/\s+/)[0]);
		return Number.isFinite(kb) && kb > 0 ? kb * 1024 : null;
	}
}

/** spec/tasks#branch-cleanup-model: the default branch is `origin/HEAD`, else `main`, else `master`, on origin or local — never just the checked-out one. */
async function defaultBranch(path: string): Promise<{ ref: string; name: string }> {
	const ref = await defaultBaseRef(path);
	if (ref !== 'HEAD') return { ref, name: ref.slice(7) };
	for (const name of ['main', 'master'])
		if (
			await gitText(path, ['rev-parse', '--verify', '--quiet', `refs/heads/${name}`]).catch(
				() => ''
			)
		)
			return { ref: name, name };
	const current = await gitText(path, ['symbolic-ref', '--short', '-q', 'HEAD']).catch(() => '');
	return { ref: 'HEAD', name: current };
}
async function worktreeList(path: string): Promise<GitWorktree[]> {
	const out = (await git(path, ['worktree', 'list', '--porcelain', '-z'])).toString('utf8');
	const list: GitWorktree[] = [];
	let current: GitWorktree | null = null;
	for (const field of out.split('\0')) {
		if (field.startsWith('worktree ')) {
			current = { path: field.slice(9), head: '', branch: null, lock: null };
			list.push(current);
		} else if (!current) continue;
		else if (field.startsWith('HEAD ')) current.head = field.slice(5);
		else if (field.startsWith('branch refs/heads/')) current.branch = field.slice(18);
		else if (field === 'locked') current.lock = '';
		else if (field.startsWith('locked ')) current.lock = field.slice(7);
	}
	return list;
}

async function uncommitted(path: string): Promise<number> {
	return (
		await gitText(path, [
			'status',
			'--porcelain=v1',
			'--untracked-files=all',
			'--ignore-submodules=all',
		]).catch(() => '')
	)
		.split('\n')
		.filter(Boolean).length;
}

async function indexTime(path: string): Promise<number> {
	const index = await gitText(path, [
		'rev-parse',
		'--path-format=absolute',
		'--git-path',
		'index',
	]).catch(() => '');
	return index ? ((await stat(index).catch(() => null))?.mtimeMs ?? 0) : 0;
}

/**
 * spec/tasks#branch-cleanup: lists local branches and linked worktrees of every open project, and deletes or removes
 * what the person confirmed. Nothing here runs on a timer.
 */
export class BranchCleanup {
	private fetched = new Map<string, number>();
	/** The worktree folders the last read listed: only these are measured. */
	private listed = new Set<string>();
	constructor(private deps: BranchCleanupDeps) {}
	private async root() {
		return resolveDataRoot(this.deps.dataDir);
	}
	private async workspace() {
		return readWorkspace(this.deps.dataDir ? { dataDir: this.deps.dataDir } : {});
	}
	private async repos(projectPath: string): Promise<Repo[]> {
		return (await discoverScopes(projectPath))
			.filter(
				(scope) => scope.kind === 'root' || scope.kind === 'submodule' || scope.kind === 'nested'
			)
			.map((scope) => ({ id: scope.id, name: scope.name, path: scope.path }));
	}
	/** spec/tasks#branch-cleanup-model: `fetch --prune origin`, at most once a minute per repo. */
	async fetch(projectIds?: readonly string[]): Promise<void> {
		const { projects } = await this.workspace();
		await Promise.all(
			projects
				.filter((project) => !projectIds || projectIds.includes(project.id))
				.map(async (project) => {
					for (const repo of await this.repos(project.path).catch(() => [] as Repo[])) {
						if (Date.now() - (this.fetched.get(repo.path) ?? 0) < 60_000) continue;
						this.fetched.set(repo.path, Date.now());
						await gitText(repo.path, ['fetch', '--no-tags', '--prune', '-q', 'origin'], {
							timeoutMs: 20_000,
						}).catch(() => '');
					}
				})
		);
	}
	async read(projectIds?: readonly string[]): Promise<CleanupSnapshot> {
		const [{ projects, tasks }, dataRoot, cwds] = await Promise.all([
			this.workspace(),
			this.root(),
			(this.deps.processCwds ?? processCwds)().catch(() => [] as string[]),
		]);
		const home = homedir(),
			snapshot: CleanupSnapshot = { branches: [], worktrees: [], defaults: {} };
		// A project that cannot be read (folder gone, not a git repo) lists nothing.
		await Promise.all(
			projects
				.filter((project) => !projectIds || projectIds.includes(project.id))
				.map((project) =>
					this.readProject(project.id, project.path, tasks, dataRoot, cwds, home, snapshot).catch(
						() => {}
					)
				)
		);
		for (const row of snapshot.worktrees) this.listed.add(row.path);
		return snapshot;
	}
	private async readProject(
		projectId: string,
		projectPath: string,
		allTasks: readonly AgentTask[],
		dataRoot: string,
		cwds: readonly string[],
		home: string,
		snapshot: CleanupSnapshot
	) {
		const folder = await realpath(projectPath),
			repos = await this.repos(folder);
		if (!repos.length) return;
		const tasks = allTasks.filter((task) => task.projectId === projectId),
			byId = new Map(tasks.map((task) => [task.id, task])),
			rootOf = (task: AgentTask): AgentTask =>
				task.crewTaskId && byId.get(task.crewTaskId) ? rootOf(byId.get(task.crewTaskId)!) : task,
			ownRoot = join(dataRoot, 'worktrees', projectId),
			prs = await this.deps.prs(projectId).catch(() => []);
		type Branch = {
			repos: CleanupRepo[];
			committedAt: number;
			subject: string;
			pr: PullRequestSummary | null;
		};
		const branches = new Map<string, Branch>(),
			checkedOut = new Set<string>(),
			defaults = new Set<string>(),
			linked = new Map<string, { repo: Repo; wt: GitWorktree }[]>();
		for (const repo of repos) {
			await git(repo.path, ['worktree', 'prune']).catch(() => {});
			const { ref, name } = await defaultBranch(repo.path);
			if (name) defaults.add(name);
			snapshot.defaults[projectId] ??= name || 'main';
			const targets = [ref, ...(ref.startsWith('origin/') ? [ref.slice(7)] : [])];
			const merged = new Set<string>();
			for (const target of targets) {
				const out = await gitText(repo.path, [
					'branch',
					'--format=%(refname:short)',
					'--merged',
					target,
				]).catch(() => '');
				for (const line of out.split('\n')) if (line) merged.add(line);
			}
			const current = await gitText(repo.path, ['symbolic-ref', '--short', '-q', 'HEAD']).catch(
				() => ''
			);
			if (current) checkedOut.add(current);
			const remote = new Set(
				(
					await gitText(repo.path, [
						'for-each-ref',
						'--format=%(refname:short)',
						'refs/remotes/origin',
					]).catch(() => '')
				)
					.split('\n')
					.filter(Boolean)
					.map((line) => line.slice(7))
			);
			const refs = (
				await gitText(repo.path, [
					'for-each-ref',
					'--format=%(refname:short)%00%(objectname)%00%(committerdate:unix)%00%(upstream:track)%00%(contents:subject)',
					'refs/heads',
				]).catch(() => '')
			)
				.split('\n')
				.filter(Boolean);
			const scopePrs = prs.find((item) => item.scopeId === repo.id)?.prs ?? [];
			for (const line of refs) {
				const [branch, tip, unix, track, subject] = line.split('\0') as [
					string,
					string,
					string,
					string,
					string,
				];
				const isMergedHere = merged.has(branch) && !defaults.has(branch);
				const ahead = isMergedHere
					? 0
					: Number(
							await gitText(repo.path, ['rev-list', '--count', `${ref}..${tip}`]).catch(() => '0')
						) || 0;
				const entry = branches.get(branch) ?? { repos: [], committedAt: 0, subject: '', pr: null };
				entry.repos.push({
					name: repo.name,
					path: repo.path,
					tip,
					merged: isMergedHere,
					ahead,
					origin: remote.has(branch) ? 'yes' : track.includes('gone') ? 'gone' : 'no',
				});
				const at = Number(unix) * 1000;
				if (at > entry.committedAt) {
					entry.committedAt = at;
					entry.subject = subject ?? '';
				}
				const pr = scopePrs
					.filter(
						(item) => item.head === branch && (item.state === 'MERGED' || item.state === 'CLOSED')
					)
					.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))[0];
				if (pr && (!entry.pr || entry.pr.state !== 'MERGED')) entry.pr = pr;
				branches.set(branch, entry);
			}
			for (const wt of await worktreeList(repo.path).catch(() => [] as GitWorktree[])) {
				const path = await realpath(wt.path).catch(() => wt.path);
				if (path === repo.path) continue;
				// Brigadir's own: one row per task tree, whatever root the copy belongs to.
				const key = inside(ownRoot, path)
					? join(ownRoot, relative(ownRoot, path).split(sep)[0]!)
					: path;
				linked.set(key, [...(linked.get(key) ?? []), { repo, wt: { ...wt, path } }]);
			}
		}
		// Worktrees.
		const worktreeOf = new Map<string, CleanupWorktree>();
		for (const [path, copies] of linked) {
			const own = inside(ownRoot, path),
				taskId = own ? relative(ownRoot, path).split(sep)[0]! : null,
				task = taskId ? byId.get(taskId) : undefined,
				owner = task ? rootOf(task) : undefined,
				rootCopy = copies.find((copy) => copy.wt.path === path) ?? copies[0]!,
				branch = rootCopy.wt.branch;
			let dirty = 0,
				usedAt = 0,
				detachedMerged = false;
			for (const copy of copies) {
				dirty += await uncommitted(copy.wt.path);
				usedAt = Math.max(usedAt, await indexTime(copy.wt.path));
			}
			if (!branch && rootCopy.wt.head) {
				const { ref } = await defaultBranch(rootCopy.repo.path);
				detachedMerged = await git(rootCopy.repo.path, [
					'merge-base',
					'--is-ancestor',
					rootCopy.wt.head,
					ref,
				]).then(
					() => true,
					() => false
				);
			}
			const lock = copies.find((copy) => copy.wt.lock !== null)?.wt.lock ?? null,
				busy = cwds.some((cwd) => inside(path, cwd));
			const inUse: CleanupInUse | null =
				owner && !owner.archived ? 'live-task' : busy ? 'process' : lock !== null ? 'locked' : null;
			const row: CleanupWorktree = {
				projectId,
				path,
				display: inside(folder, path)
					? relative(folder, path)
					: inside(home, path)
						? `~/${relative(home, path)}`
						: path,
				own,
				taskId: owner?.id ?? null,
				leftover: own && !task,
				branch,
				detachedMerged,
				repos: copies.length,
				uncommitted: dirty,
				lock,
				busy,
				usedAt,
				inUse,
			};
			snapshot.worktrees.push(row);
			if (branch) worktreeOf.set(branch, row);
			for (const copy of copies)
				if (copy.wt.branch && copy.wt.branch !== branch) worktreeOf.set(copy.wt.branch, row);
		}
		// Branches.
		for (const [branch, entry] of branches) {
			const allMerged = entry.repos.every((repo) => repo.merged),
				ahead = entry.repos.reduce((sum, repo) => sum + repo.ahead, 0),
				merge: CleanupMerge = allMerged
					? { kind: 'merged' }
					: entry.pr?.state === 'MERGED'
						? { kind: 'pr', number: entry.pr.number, at: entry.pr.closedAt }
						: entry.pr?.state === 'CLOSED'
							? { kind: 'closed', number: entry.pr.number, ahead }
							: { kind: 'ahead', ahead };
			const owned = tasks
					.filter((task) => taskBranch(task) === branch)
					.sort((a, b) => Date.parse(b.updatedAt ?? '') - Date.parse(a.updatedAt ?? '') || 0)[0],
				owner = owned ? rootOf(owned) : undefined,
				worktree = worktreeOf.get(branch) ?? null;
			const inUse: CleanupInUse | null = defaults.has(branch)
				? 'default'
				: checkedOut.has(branch)
					? 'project-folder'
					: (owner && !owner.archived) || worktree?.inUse === 'live-task'
						? 'live-task'
						: (worktree?.inUse ?? null);
			const taskTime = Date.parse(owned?.updatedAt ?? '') || 0;
			const row: BranchCleanupRow = {
				projectId,
				branch,
				repos: entry.repos,
				merge,
				taskId: owner?.id ?? null,
				subject: entry.subject,
				committedAt: entry.committedAt,
				usedAt: Math.max(entry.committedAt, taskTime, worktree?.usedAt ?? 0),
				worktree,
				inUse,
			};
			snapshot.branches.push(row);
		}
	}
	/** spec/tasks#branch-cleanup-model «Worktree size»: counted after the view opens. */
	async sizes(paths: readonly string[]): Promise<Record<string, number | null>> {
		const known = this.listed,
			out: Record<string, number | null> = {};
		const queue = paths.filter((path) => known.has(path));
		const worker = async () => {
			for (let path = queue.shift(); path; path = queue.shift()) out[path] = await folderSize(path);
		};
		await Promise.all([worker(), worker(), worker()]);
		return out;
	}
	private async log(entries: readonly DeletedBranch[], origin: boolean, taskId: string | null) {
		if (!entries.length) return;
		const file = join(await this.root(), 'branch-cleanup.jsonl'),
			at = new Date().toISOString();
		await appendFile(
			file,
			entries
				.map(
					(entry) =>
						`${JSON.stringify({ at, branch: entry.branch, origin, projectId: entry.projectId, repo: entry.repo, sha: entry.sha, ...(taskId ? { taskId } : {}) })}\n`
				)
				.join(''),
			{ mode: 0o600 }
		);
	}
	/** Removes one worktree row: an owner's goes the «Remove worktree…» way, any other with `git worktree remove`. */
	private async removeWorktree(row: CleanupWorktree, acknowledged: number): Promise<number> {
		if (row.inUse) throw new Error('in use');
		if (row.uncommitted > acknowledged) throw new Error('uncommitted');
		const size = (await folderSize(row.path)) ?? 0;
		if (row.own && !row.leftover) {
			// The folder is the task's own (a crew member's under its foreman's row).
			await this.deps.removeTaskWorktree({ projectId: row.projectId, id: basename(row.path) });
			return size;
		}
		const { projects } = await this.workspace(),
			project = projects.find((item) => item.id === row.projectId);
		if (!project) throw new Error('no project');
		for (const repo of [...(await this.repos(await realpath(project.path)))].reverse()) {
			for (const wt of await worktreeList(repo.path).catch(() => [] as GitWorktree[])) {
				const path = await realpath(wt.path).catch(() => wt.path);
				if (path === repo.path || !inside(row.path, path)) continue;
				await gitText(repo.path, [
					'worktree',
					'remove',
					...(row.uncommitted ? ['--force'] : []),
					'--',
					path,
				]);
			}
		}
		if (row.own) {
			const ownRoot = join(await this.root(), 'worktrees', row.projectId);
			if (inside(ownRoot, row.path) && row.path !== ownRoot)
				await rm(row.path, { recursive: true, force: true });
		}
		return size;
	}
	/** spec/tasks#branch-cleanup-delete: worktrees the person confirmed; branches stay. */
	async removeWorktrees(requests: readonly WorktreeRemoveRequest[]): Promise<CleanupResult> {
		const snapshot = await this.read([...new Set(requests.map((request) => request.projectId))]),
			result: CleanupResult = { deleted: [], freed: 0, failures: [] };
		for (const request of requests) {
			const row = snapshot.worktrees.find(
				(item) => item.projectId === request.projectId && item.path === request.path
			);
			try {
				if (!row) throw new Error('gone');
				result.freed += await this.removeWorktree(row, request.uncommitted);
			} catch {
				result.failures.push({ name: row?.display ?? request.path, repo: '' });
			}
		}
		return result;
	}
	/** spec/tasks#branch-cleanup-delete: the worktree first, then the branch in every repo that has it; logged before. */
	async deleteBranches(requests: readonly BranchDeleteRequest[]): Promise<CleanupResult> {
		const snapshot = await this.read([...new Set(requests.map((request) => request.projectId))]),
			result: CleanupResult = { deleted: [], freed: 0, failures: [] };
		for (const request of requests) {
			const row = snapshot.branches.find(
				(item) => item.projectId === request.projectId && item.branch === request.branch
			);
			if (!row || row.inUse) {
				result.failures.push({ name: request.branch, repo: row?.repos[0]?.name ?? '' });
				continue;
			}
			try {
				if (row.worktree)
					result.freed += await this.removeWorktree(row.worktree, request.uncommitted);
			} catch {
				result.failures.push({ name: request.branch, repo: row.repos[0]?.name ?? '' });
				continue;
			}
			const entries = row.repos.map((repo) => ({
				projectId: row.projectId,
				repo: repo.path,
				branch: row.branch,
				sha: repo.tip,
			}));
			const origin = request.origin && isMerged(row);
			await this.log(entries, origin, row.taskId);
			for (const repo of row.repos) {
				try {
					try {
						await gitText(repo.path, ['branch', '-d', '--', row.branch]);
					} catch (error) {
						// `-d` checks HEAD and the upstream, not the default branch: what the list found merged or the person confirmed goes with -D.
						if (!(error instanceof GitError)) throw error;
						await gitText(repo.path, ['branch', '-D', '--', row.branch]);
					}
					result.deleted.push({
						projectId: row.projectId,
						repo: repo.path,
						branch: row.branch,
						sha: repo.tip,
					});
					if (origin && repo.origin === 'yes')
						await gitText(repo.path, ['push', 'origin', '--delete', '--', row.branch], {
							timeoutMs: 30_000,
						});
				} catch {
					result.failures.push({ name: row.branch, repo: repo.name });
					break;
				}
			}
		}
		return result;
	}
	/** The toast's Restore: the local branches at their logged SHAs; a branch that exists again is left alone. */
	async restore(entries: readonly DeletedBranch[]): Promise<void> {
		const { projects } = await this.workspace();
		for (const entry of entries) {
			const project = projects.find((item) => item.id === entry.projectId);
			if (!project) continue;
			const repos = await this.repos(await realpath(project.path));
			if (!repos.some((repo) => repo.path === entry.repo)) continue;
			const exists = await gitText(entry.repo, [
				'rev-parse',
				'--verify',
				'--quiet',
				`refs/heads/${entry.branch}`,
			]).catch(() => '');
			if (!exists) await gitText(entry.repo, ['branch', '--', entry.branch, entry.sha]);
		}
	}
}
