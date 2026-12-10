import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SessionStore, atomicJson } from '@brigadir/persistence';
import { Snapshots, readSnapshots } from '@brigadir/git';
import type { GhRunner } from '@brigadir/forge';
import type { TaskLaunch } from '@brigadir/core';
import {
	budgetPullRequest,
	budgetSection,
	budgetSectionMarker,
	withBudgetSection,
} from './budget-pull-request';

/** spec/autonomy#budget: the draft pull request of a task stopped at its budget at Full. */
const run = promisify(execFile);
const cleanup: (() => Promise<unknown>)[] = [];
afterEach(async () => {
	for (const fn of cleanup.splice(0).reverse()) await fn();
});
const git = (cwd: string, ...args: string[]) =>
	run('git', args, {
		cwd,
		env: {
			...process.env,
			GIT_AUTHOR_NAME: 'T',
			GIT_AUTHOR_EMAIL: 't@x',
			GIT_COMMITTER_NAME: 'T',
			GIT_COMMITTER_EMAIL: 't@x',
		},
	}).then((result) => result.stdout.trim());

describe('the section Stopped at the budget (spec/autonomy#budget)', () => {
	it('names the budget reached and says that raising it in Brigadir resumes the task', () => {
		const section = budgetSection({ provider: 'claude', budget: 400_000 });
		expect(section).toContain(budgetSectionMarker);
		expect(section).toContain('Stopped at the budget');
		expect(section).toContain('400,000');
		expect(section).toContain('claude');
		expect(section).toMatch(/[Rr]aise the task's budget in Brigadir to resume it/);
	});
	it('without a known budget it still says the task stopped and how to resume it', () => {
		const section = budgetSection(null);
		expect(section).toContain('Stopped at the budget');
		expect(section).toMatch(/resume/);
		expect(section).not.toContain('tokens of');
	});
	it('is added once to a description; a description that has it keeps it as it is', () => {
		const section = budgetSection({ provider: 'codex', budget: 1_000_000 });
		const once = withBudgetSection('The agent’s own text.\n\n', section);
		expect(once.startsWith('The agent’s own text.')).toBe(true);
		expect(once.endsWith(section)).toBe(true);
		expect(withBudgetSection(once, section)).toBe(once);
		// A rewrite of the description that kept the section keeps it, the person's edits around it too.
		const rewritten = `${once}\n\nA note the person added.`;
		expect(withBudgetSection(rewritten, section)).toBe(rewritten);
		expect(withBudgetSection('', section)).toBe(section);
		expect(withBudgetSection('   \n', section)).toBe(section);
	});
});

/** A project with an `origin` the branch is pushed to, and a task whose snapshots name its repo. */
async function setup(options: { worktree?: boolean } = {}) {
	const root = await realpath(await mkdtemp(join(tmpdir(), 'brigadir-budget-pr-')));
	cleanup.push(() => rm(root, { recursive: true, force: true }));
	const origin = join(root, 'origin.git'),
		repo = join(root, 'repo');
	await run('git', ['init', '-q', '--bare', '-b', 'main', origin]);
	await run('git', ['init', '-q', '-b', 'main', repo]);
	await writeFile(join(repo, 'README.md'), 'hello\n');
	await git(repo, 'add', '-A');
	await git(repo, 'commit', '-q', '-m', 'init');
	await git(repo, 'remote', 'add', 'origin', origin);
	await git(repo, 'push', '-q', 'origin', 'main');
	const store = await SessionStore.at(join(root, 'data')),
		project = await store.addProject(repo);
	let task = await store.createTask(project.id, 'Client details', 'claude');
	// The task's worktree, as the launch makes it; without one the task works in the project's checkout.
	let work = repo;
	if (options.worktree !== false) {
		work = join(store.root, 'worktrees', project.id, task.id);
		await git(repo, 'worktree', 'add', '-q', '-b', 'brigadir/client-details', work);
		task = await store.updateTask(task, {
			launch: {
				isolation: 'worktree',
				branch: 'brigadir/client-details',
				baseRef: 'main',
				setupCommand: '',
				// The root repo, selected on the sheet.
				scopes: [
					{
						id: createHash('sha256').update(work).digest('hex').slice(0, 16),
						name: '.',
						kind: 'root',
						selected: true,
					},
				],
			} as TaskLaunch,
		});
		await atomicJson(join(await store.taskDir(task), 'worktree.json'), {
			schemaVersion: 1,
			root: work,
			state: 'ready',
			branch: 'brigadir/client-details',
		});
	} else await git(repo, 'checkout', '-q', '-b', 'brigadir/client-details');
	const snapshots = await Snapshots.open(store, task);
	await snapshots.capture('baseline');
	await writeFile(join(work, 'clients.ts'), 'export const clients = [];\n');
	await snapshots.capture('turn');
	const calls: { args: string[]; input?: string }[] = [];
	const answers: Record<string, { code: number; stdout: string; stderr?: string }> = {};
	const gh: GhRunner = async (_cwd, args, input) => {
		calls.push({ args, ...(input !== undefined ? { input } : {}) });
		const answer = answers[`${args[0]} ${args[1]}`] ?? { code: 1, stdout: '', stderr: 'no answer' };
		return { code: answer.code, stdout: answer.stdout, stderr: answer.stderr ?? '' };
	};
	// The commit message generator fails at once and the message falls back to the task's title.
	const adapter = { command: process.execPath, args: ['-e', 'process.exit(1)'] };
	return { root, origin, repo: work, store, task, calls, answers, gh, adapter };
}

describe('the draft pull request (spec/autonomy#budget)', () => {
	it('commits the task’s changes, pushes the branch and opens a draft pull request with the section', async () => {
		const s = await setup();
		s.answers['pr create'] = { code: 0, stdout: 'https://github.com/acme/app/pull/12\n' };
		s.answers['pr view'] = { code: 0, stdout: 'main\n' };
		const result = await budgetPullRequest({
			store: s.store,
			key: s.task,
			gh: s.gh,
			adapter: s.adapter,
			budget: { provider: 'claude', budget: 400_000 },
		});
		expect(await git(s.repo, 'status', '--porcelain')).toBe('');
		expect(await git(s.repo, 'log', '-1', '--format=%s')).toBe('Client details');
		// The branch is on the remote at the commit.
		expect(await git(s.origin, 'rev-parse', 'brigadir/client-details')).toBe(
			await git(s.repo, 'rev-parse', 'HEAD')
		);
		const create = s.calls.find((call) => call.args[0] === 'pr' && call.args[1] === 'create')!;
		expect(create.args).toContain('--draft');
		expect(create.args).toEqual(expect.arrayContaining(['--head', 'brigadir/client-details']));
		expect(create.input).toContain(budgetSectionMarker);
		expect(create.input).toContain('Stopped at the budget');
		const root = (await readSnapshots(s.store, s.task))!.scopes.find(
			(scope) => scope.kind === 'root'
		)!;
		expect(result).toMatchObject({
			scopeId: root.id,
			created: true,
			pr: {
				number: 12,
				url: 'https://github.com/acme/app/pull/12',
				state: 'OPEN',
				head: 'brigadir/client-details',
				base: 'main',
			},
		});
	});
	it('pushes to the task’s open pull request and adds the section to its description once', async () => {
		const s = await setup();
		const root = (await readSnapshots(s.store, s.task))!.scopes.find(
			(scope) => scope.kind === 'root'
		)!;
		const open = {
			number: 9,
			url: 'https://github.com/acme/app/pull/9',
			title: 'Client details',
			state: 'OPEN' as const,
			head: 'brigadir/client-details',
			base: 'main',
		};
		await s.store.updateTask(s.task, { pullRequests: { [root.id]: open } });
		s.answers['pr view'] = { code: 0, stdout: 'The agent’s description.\n' };
		s.answers['pr edit'] = { code: 0, stdout: '' };
		const result = await budgetPullRequest({
			store: s.store,
			key: s.task,
			gh: s.gh,
			adapter: s.adapter,
			budget: { provider: 'claude', budget: 400_000 },
		});
		expect(result).toMatchObject({ created: false, pr: { number: 9 }, scopeId: root.id });
		expect(s.calls.some((call) => call.args[1] === 'create')).toBe(false);
		const edit = s.calls.find((call) => call.args[1] === 'edit')!;
		expect(edit.args).toContain('9');
		expect(edit.input?.startsWith('The agent’s description.')).toBe(true);
		expect(edit.input).toContain(budgetSectionMarker);
		expect(await git(s.origin, 'rev-parse', 'brigadir/client-details')).toBe(
			await git(s.repo, 'rev-parse', 'HEAD')
		);
		// The section is already there: no second edit.
		s.calls.length = 0;
		s.answers['pr view'] = { code: 0, stdout: `Text.\n\n${budgetSection(null)}` };
		await budgetPullRequest({
			store: s.store,
			key: s.task,
			gh: s.gh,
			adapter: s.adapter,
			budget: null,
		});
		expect(s.calls.some((call) => call.args[1] === 'edit')).toBe(false);
	});
	it('a description that cannot be read fails the whole step', async () => {
		const s = await setup();
		const root = (await readSnapshots(s.store, s.task))!.scopes.find(
			(scope) => scope.kind === 'root'
		)!;
		await s.store.updateTask(s.task, {
			pullRequests: {
				[root.id]: {
					number: 9,
					url: 'https://github.com/acme/app/pull/9',
					title: 'Client details',
					state: 'OPEN',
					head: 'brigadir/client-details',
					base: 'main',
				},
			},
		});
		s.answers['pr view'] = { code: 1, stdout: '', stderr: 'HTTP 502' };
		await expect(
			budgetPullRequest({ store: s.store, key: s.task, gh: s.gh, adapter: s.adapter, budget: null })
		).rejects.toThrow();
	});
	it('GitHub without a pull request URL fails the step', async () => {
		const s = await setup();
		s.answers['pr create'] = { code: 0, stdout: 'Created.\n' };
		await expect(
			budgetPullRequest({ store: s.store, key: s.task, gh: s.gh, adapter: s.adapter, budget: null })
		).rejects.toThrow();
	});
	it('a task without its worktree publishes nothing: no commit, no push, no pull request', async () => {
		const s = await setup({ worktree: false });
		s.answers['pr create'] = { code: 0, stdout: 'https://github.com/acme/app/pull/12\n' };
		await expect(
			budgetPullRequest({ store: s.store, key: s.task, gh: s.gh, adapter: s.adapter, budget: null })
		).rejects.toThrow();
		expect(await git(s.repo, 'status', '--porcelain')).not.toBe('');
		expect(s.calls).toEqual([]);
		await expect(
			git(s.origin, 'rev-parse', '--verify', '-q', 'brigadir/client-details')
		).rejects.toThrow();
	});
});
