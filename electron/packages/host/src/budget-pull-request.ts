import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isGitScope, isWebURL, type PRRef, type Scope, type TaskKey } from '@brigadir/core';
import {
	commitMessageContext,
	commitMessagePrompt,
	commitMessageText,
	commitPreview,
	git,
	gitText,
	previewCommits,
	readSnapshots,
} from '@brigadir/git';
import { runGh, type GhRunner } from '@brigadir/forge';
import type { SessionStore } from '@brigadir/persistence';
import { oneShotText, type AdapterCommand } from '@brigadir/transport';

/** spec/autonomy#budget: the section the host writes into the pull request of a task stopped at its budget. */
export const budgetSectionMarker = '<!-- brigadir:budget -->';
export function budgetSection(budget: { provider: string; budget: number } | null): string {
	return `${budgetSectionMarker}\n## Stopped at the budget\n\nThe task reached its token budget${
		budget ? ` (${budget.budget.toLocaleString('en-US')} tokens of ${budget.provider})` : ''
	} and stopped after its running turns ended. This pull request holds the work so far. Raise the task's budget in Brigadir to resume it.`;
}
/** The section added to a description once; a description that has it keeps it as it is. */
export function withBudgetSection(body: string, section: string): string {
	if (body.includes(budgetSectionMarker)) return body;
	return body.trim() ? `${body.trimEnd()}\n\n${section}` : section;
}
export type BudgetPullRequest = { scopeId: string; pr: PRRef; created: boolean };
type Deps = {
	store: SessionStore;
	key: TaskKey;
	adapter?: AdapterCommand;
	gh?: GhRunner;
	budget: { provider: string; budget: number } | null;
};
async function commitMessage(
	sources: Parameters<typeof commitMessageContext>[0],
	title: string,
	adapter?: AdapterCommand
) {
	let cwd: string | undefined;
	try {
		const context = await commitMessageContext(sources);
		cwd = await mkdtemp(join(tmpdir(), 'brigadir-commit-message-'));
		return (
			commitMessageText(
				await oneShotText({
					cwd,
					prompt: commitMessagePrompt(context, title),
					timeoutMs: 60_000,
					...(adapter ? { adapter } : {}),
				})
			) || title
		);
	} catch {
		return title;
	} finally {
		if (cwd) await rm(cwd, { recursive: true, force: true }).catch(() => {});
	}
}
async function push(scope: Scope, branch: string) {
	await git(scope.path, ['push', '--porcelain', '--', 'origin', `HEAD:refs/heads/${branch}`], {
		env: { GIT_TERMINAL_PROMPT: '0' },
	});
	await git(scope.path, ['config', `branch.${branch}.remote`, 'origin']);
	await git(scope.path, ['config', `branch.${branch}.merge`, `refs/heads/${branch}`]);
}
async function gh(run: GhRunner, cwd: string, args: string[], input?: string) {
	const result = await run(cwd, args, input);
	if (result.code !== 0) throw new Error(result.stderr.trim() || `gh ${args[0]} ${args[1]} failed`);
	return result.stdout;
}
/**
 * spec/autonomy#budget: the task stopped at its budget at Full. Its changes are committed over its repos with the commit message
 * generator, the branch is pushed, and a draft pull request opens with the section `Stopped at the budget` — or the task's open pull
 * request gets the push and the section.
 */
export async function budgetPullRequest(deps: Deps): Promise<BudgetPullRequest> {
	const run = deps.gh ?? runGh,
		task = await deps.store.task(deps.key),
		title = task.title.trim() || 'Work stopped at the budget';
	// Only the task's own branch is pushed: a task without its worktree works on the project's branch.
	if (task.launch?.isolation !== 'worktree') throw new Error('The task has no worktree');
	const snapshots = await readSnapshots(deps.store, deps.key);
	if (!snapshots) throw new Error('The task has no snapshots');
	// The task's selected Git repos; a plain folder attached to it is read, never committed.
	const scopes = snapshots.scopes.filter(
		(scope) => scope.available !== false && scope.selected && isGitScope(scope)
	);
	const preview = await previewCommits(scopes, snapshots);
	if (preview.scopes.length) {
		const message = await commitMessage(
			preview.scopes.map((item) => ({
				name: item.scope.name,
				path: item.scope.path,
				base: item.head,
				tree: item.tree,
			})),
			title,
			deps.adapter
		);
		const result = await commitPreview(preview, scopes, message, snapshots, {
			taskGitlinksOnly: true,
		});
		if (result.error) throw new Error(`The commit failed: ${result.error}`);
	}
	const root = scopes.find((scope) => scope.kind === 'root');
	if (!root) throw new Error('The task has no root repository');
	const branch = await gitText(root.path, ['symbolic-ref', '--short', '-q', 'HEAD']).catch(
		() => ''
	);
	if (!branch) throw new Error('The task has no branch to push');
	// Repos inside the root first: the root's commit may point at their new commits.
	for (const scope of scopes.filter((item) => item.id !== root.id)) {
		const own = await gitText(scope.path, ['symbolic-ref', '--short', '-q', 'HEAD']).catch(
			() => ''
		);
		const remote = await gitText(scope.path, ['remote', 'get-url', 'origin']).catch(() => '');
		// A repo the root's commit points at must reach the remote first, or the pull request names a commit nobody can fetch.
		if (own && remote) await push(scope, own);
	}
	await push(root, branch);
	const section = budgetSection(deps.budget);
	const open = task.pullRequests?.[root.id];
	if (open?.state === 'OPEN') {
		const body = await gh(run, root.path, [
			'pr',
			'view',
			String(open.number),
			'--json',
			'body',
			'--jq',
			'.body',
		]);
		if (!body.includes(budgetSectionMarker))
			await gh(
				run,
				root.path,
				['pr', 'edit', String(open.number), '--body-file', '-'],
				withBudgetSection(body, section)
			);
		return { scopeId: root.id, pr: open, created: false };
	}
	const out = await gh(
		run,
		root.path,
		['pr', 'create', '--draft', '--head', branch, '--title', title, '--body-file', '-'],
		section
	);
	const url = out.trim().split('\n').at(-1) ?? '';
	const number = Number(url.split('/').at(-1));
	if (!isWebURL(url) || !Number.isInteger(number) || number <= 0)
		throw new Error('GitHub did not return a pull request URL');
	const base = await gh(run, root.path, [
		'pr',
		'view',
		String(number),
		'--json',
		'baseRefName',
		'--jq',
		'.baseRefName',
	])
		.then((value) => value.trim())
		.catch(() => '');
	return {
		scopeId: root.id,
		pr: { number, url, title, state: 'OPEN', head: branch, base: base || 'main' },
		created: true,
	};
}
