import { mkdtemp, rm, rmdir, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import {
	isRecord,
	type EventRecord,
	type RelayRepo,
	type RewindPreview,
	type Scope,
	type SnapshotDocument,
} from '@brigadir/core';
import { git, gitText } from '@brigadir/git';
import { projectFile } from '@brigadir/persistence';
import { personPaths } from './workspace-move';

type Entry = { path: string; mode: string; sha: string };
export type RewindPlan = {
	repos: { scope: Scope; write: Entry[]; remove: string[] }[];
	/** Project-relative paths the person changed after the message; they stay as they are. */
	kept: string[];
};
const absent = '000000',
	gitlink = '160000';
/**
 * spec/chat-turns-plans-and-questions#rewind-files: what puts the files back to how they were when the message at `seq` was sent. Null —
 * nobody knows: there is no snapshot from before it, or the task has moved to another folder since.
 */
export async function planRewind(
	snapshots: SnapshotDocument,
	records: readonly EventRecord[],
	seq: number,
	projectPath: string
): Promise<RewindPlan | null> {
	const base = records.findLast(
			(record) => record.seq < seq && record.event.kind === 'checkpoint.created'
		)?.event,
		from = base?.kind === 'checkpoint.created' ? base.checkpoint : null,
		start = from === null ? undefined : snapshots.checkpoints[from],
		end = snapshots.checkpoints.at(-1);
	if (from === null || !start || !end) return null;
	if (snapshots.checkpoints.slice(from + 1).some((point) => point.reason === 'move')) return null;
	const person = await personPaths(snapshots, records, from, projectPath),
		plan: RewindPlan = { repos: [], kept: [] };
	for (const scope of snapshots.scopes) {
		const before = start.trees.find((tree) => tree.scopeId === scope.id)?.tree,
			after = end.trees.find((tree) => tree.scopeId === scope.id)?.tree;
		if (!before || !after || before === after || scope.available === false) continue;
		const fields = (
			await git(
				scope.path,
				['diff-tree', '-r', '-z', '--no-renames', '--no-abbrev', before, after],
				{
					maxBytes: 64 * 1024 * 1024,
				}
			)
		)
			.toString('utf8')
			.split('\0');
		const repo: RewindPlan['repos'][number] = { scope, write: [], remove: [] };
		for (let i = 0; i + 1 < fields.length; i += 2) {
			const [oldMode, newMode, sha] = fields[i]!.slice(1).split(' ') as [string, string, string],
				path = fields[i + 1]!;
			if (oldMode === gitlink || newMode === gitlink) continue;
			if (person.get(scope.id)?.has(path))
				plan.kept.push(relative(projectPath, join(scope.path, path)));
			else if (oldMode === absent) repo.remove.push(path);
			else repo.write.push({ path, mode: oldMode, sha });
		}
		if (repo.write.length || repo.remove.length) plan.repos.push(repo);
	}
	return plan;
}
export const rewindPreview = (plan: RewindPlan): RewindPreview => ({
	files: plan.repos.reduce((sum, repo) => sum + repo.write.length + repo.remove.length, 0),
	kept: plan.kept.slice(0, 1000),
});
/** Writes the plan over the working files. The person's index, branch and commits are not touched. */
export async function applyRewind(plan: RewindPlan) {
	for (const { scope, write, remove } of plan.repos) {
		for (const path of remove) {
			const file = await projectFile(scope.path, path);
			await unlink(file).catch((error: unknown) => {
				if (!isRecord(error) || error.code !== 'ENOENT') throw error;
			});
			// Folders the later turns made go once they are empty.
			for (
				let folder = dirname(file);
				folder.startsWith(`${scope.path}/`);
				folder = dirname(folder)
			)
				if (
					!(await rmdir(folder).then(
						() => true,
						() => false
					))
				)
					break;
		}
		if (!write.length) continue;
		const folder = await mkdtemp(join(tmpdir(), 'brigadir-rewind-')),
			env = { GIT_INDEX_FILE: join(folder, 'index') };
		try {
			await git(scope.path, ['update-index', '-z', '--index-info'], {
				env,
				input: write.map(({ mode, sha, path }) => `${mode} ${sha}\t${path}\0`).join(''),
			});
			await git(scope.path, ['checkout-index', '-f', '-z', '--stdin'], {
				env,
				input: write.map(({ path }) => `${path}\0`).join(''),
			});
		} finally {
			await rm(folder, { recursive: true, force: true });
		}
	}
}
/**
 * spec/tasks#relay-message: each repo as it was when the message at `seq` was sent, for a worktree that starts there: its files, and the
 * commit its HEAD stood on by its reflog. Null — nobody knows (as `planRewind`).
 */
export async function reposAt(
	snapshots: SnapshotDocument,
	records: readonly EventRecord[],
	seq: number,
	projectPath: string
): Promise<RelayRepo[] | null> {
	const base = records.findLast(
			(record) => record.seq < seq && record.event.kind === 'checkpoint.created'
		)?.event,
		at = records.find((record) => record.seq === seq)?.at,
		point =
			base?.kind === 'checkpoint.created' ? snapshots.checkpoints[base.checkpoint] : undefined;
	if (!point || !at) return null;
	const repos: RelayRepo[] = [];
	for (const scope of snapshots.scopes) {
		const tree = point.trees.find((item) => item.scopeId === scope.id)?.tree,
			path = relative(projectPath, scope.path);
		// A folder outside the project is the same one in every task.
		if (!tree || scope.available === false || scope.kind === 'folder' || path.startsWith('..'))
			continue;
		const head = (
			await gitText(scope.path, [
				'rev-parse',
				'--verify',
				'--quiet',
				`HEAD@{${at}}^{commit}`,
			]).catch(() => gitText(scope.path, ['rev-parse', '--verify', 'HEAD^{commit}']))
		).trim();
		repos.push({ path, head, tree });
	}
	return repos;
}
