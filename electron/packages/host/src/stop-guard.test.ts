import { afterEach, expect, it } from 'vitest';
import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { SessionStore, atomicJson } from '@brigadir/persistence';
import { stopCard, type PermissionRequest, type SessionEvent } from '@brigadir/core';
import { relayCommand } from './cli-launch';
import { connectHost } from './client';
import { startHost } from './server';
import { StopGuard } from './stop-guard';

const run = promisify(execFile);
const cleanup: (() => Promise<unknown> | void)[] = [];
afterEach(async () => {
	for (const fn of cleanup.splice(0).reverse()) await fn();
});
const merge = 'Merge a pull request',
	push = 'Push to the default branch';
async function folder() {
	const root = await mkdtemp(join(tmpdir(), 'brigadir-stop-guard-'));
	cleanup.push(() => rm(root, { recursive: true, force: true }));
	return root;
}
const settings = (root: string, stopList: unknown) =>
	atomicJson(join(root, 'settings.json'), {
		schemaVersion: 1,
		settings: { autonomy: { stopList } },
	});
function guard(root: string, answer: boolean | 'wait' = true, comments = false) {
	const cards: PermissionRequest[] = [],
		granted = new Set<string>();
	let unguarded = 0;
	const value = new StopGuard({
		root,
		comments,
		granted: () => granted,
		ask: (request, signal) => {
			cards.push(request);
			return answer === 'wait'
				? new Promise((done) => signal.addEventListener('abort', () => done(false)))
				: Promise.resolve(answer);
		},
		unguarded: async () => {
			unguarded++;
		},
	});
	return {
		value,
		cards,
		granted,
		unguarded: () => unguarded,
		bash: (command: string, extra: object = {}) =>
			value.check(
				{ tool_name: 'Bash', tool_input: { command }, cwd: root, tool_use_id: 'call', ...extra },
				new AbortController().signal
			),
	};
}

it('asks for a listed command, and lets everything else run without a card', async () => {
	const g = guard(await folder());
	expect(await g.bash('gh pr view 1')).toBeNull();
	expect(g.cards).toHaveLength(0);
	expect(await g.bash('gh pr merge 1')).toMatchObject({
		hookSpecificOutput: { permissionDecision: 'allow' },
	});
	expect(g.cards[0]!.tool).toMatchObject({
		name: stopCard.tool,
		title: `Stop list: ${merge}`,
		input: 'gh pr merge 1',
	});
	// The agent's own request for the same call needs no second card, once.
	expect(g.value.answers({ id: 'call' })).toBe(true);
	expect(g.value.answers({ id: 'call' })).toBe(false);
	// Codex takes no `allow` from a hook.
	expect(await g.bash('gh pr merge 1', { turn_id: 't' })).toBeNull();
});
it('a denied command is refused with the reason', async () => {
	const g = guard(await folder(), false);
	const reply = await g.bash('gh pr merge 1');
	expect(reply?.hookSpecificOutput).toMatchObject({ permissionDecision: 'deny' });
	expect(reply?.hookSpecificOutput.permissionDecisionReason).toContain(merge);
	expect(g.value.answers({ id: 'call' })).toBe(false);
});
it('an entry switched off or removed is not held, at once', async () => {
	const root = await folder(),
		g = guard(root);
	await settings(root, [{ text: merge, ask: false }]);
	expect(await g.bash('gh pr merge 1 && gh release create v1')).toBeNull();
	await settings(root, [{ text: merge, ask: true }]);
	await g.bash('gh pr merge 1 && gh release create v1');
	expect(g.cards.map((card) => card.tool.title)).toEqual([`Stop list: ${merge}`]);
});
it('an entry allowed in this task is not held again; the others on the same command are', async () => {
	const g = guard(await folder());
	await g.bash('gh pr merge 1');
	expect(g.cards[0]!.options.map((option) => option.id)).toEqual(['allow', 'task', 'deny']);
	g.granted.add(merge);
	// Nothing but the allowed action: the agent's own permissions do not ask either.
	expect((await g.bash('cd x && gh pr merge 2'))?.hookSpecificOutput.permissionDecision).toBe(
		'allow'
	);
	expect(await g.bash('gh pr merge 2', { turn_id: 't' })).toBeNull();
	expect(g.value.answers({ id: 'call' })).toBe(true);
	// Something beside it: they decide, with no card of ours.
	expect(await g.bash('gh pr merge 2 && rm -rf x')).toBeNull();
	expect(g.cards).toHaveLength(1);
	await g.bash('gh pr merge 2 && gh release create v1');
	expect(g.cards.slice(1).map((card) => card.tool.title)).toEqual(['Stop list: Release a version']);
});
it('deleting is allowed one call at a time', async () => {
	const g = guard(await folder());
	await g.bash('gh pr merge 1 && git branch -D old');
	expect(g.cards[0]!.options.map((option) => option.id)).toEqual(['allow', 'deny']);
});
it('a review task comments on its pull request', async () => {
	const g = guard(await folder(), true, true);
	expect(await g.bash('gh pr comment 1 -b hi')).toBeNull();
	expect(g.cards).toHaveLength(0);
});
it('holds a push to the default branch only, by the repo the command runs in', async () => {
	const root = await folder(),
		repo = join(root, 'repo'),
		remote = join(root, 'remote.git');
	const git = (...args: string[]) =>
		run('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: repo });
	await mkdir(repo);
	await run('git', ['init', '-q', '--bare', '-b', 'trunk', remote]);
	await git('init', '-q', '-b', 'trunk');
	await git('commit', '-q', '--allow-empty', '-m', 'one');
	await git('remote', 'add', 'origin', remote);
	await git('push', '-q', '-u', 'origin', 'trunk');
	await git('remote', 'set-head', 'origin', 'trunk');
	const g = guard(root);
	const asks = async (command: string) => {
		g.cards.length = 0;
		await g.bash(command);
		return g.cards.length === 1;
	};
	expect(await asks('cd repo && git push')).toBe(true);
	expect(await asks('git -C repo push origin HEAD')).toBe(true);
	expect(await asks('git -C repo push origin "$X"')).toBe(true);
	await git('switch', '-q', '-c', 'feature');
	expect(await asks('cd repo && git push')).toBe(false);
	expect(await asks('cd repo && git push -u origin feature')).toBe(false);
	expect(await asks('cd repo && git push origin main')).toBe(false);
	expect(await asks('cd repo && git push origin feature:trunk')).toBe(true);
	expect(g.cards[0]!.tool.title).toBe(`Stop list: ${push}`);
});
it('a stopped turn takes the card down and refuses the call', async () => {
	const g = guard(await folder(), 'wait');
	const reply = g.bash('gh pr merge 1');
	while (!g.cards.length) await new Promise((done) => setTimeout(done, 5));
	g.value.cancel();
	expect((await reply)?.hookSpecificOutput.permissionDecision).toBe('deny');
});
it('tells once that a session runs unguarded: at the start, or after a command the hook never saw', async () => {
	const root = await folder(),
		codex = guard(root);
	await codex.value.opened(false);
	await codex.value.ran({ id: 'a', category: 'execute', status: 'completed' });
	expect(codex.unguarded()).toBe(1);
	const claude = guard(root);
	await claude.value.opened(true);
	await claude.value.ran({ id: 'a', category: 'execute' });
	expect(claude.unguarded()).toBe(0);
	await claude.value.ran({ id: 'a', status: 'completed' });
	expect(claude.unguarded()).toBe(1);
	const seen = guard(root);
	await seen.value.opened(true);
	await seen.bash('ls');
	await seen.value.ran({ id: 'a', category: 'execute', status: 'completed' });
	expect(seen.unguarded()).toBe(0);
});

it('the shipped relay holds a GUI task’s command until the person answers, and refuses without a host', async () => {
	const root = await folder(),
		repo = join(root, 'repo');
	await run('git', ['init', '-q', repo]);
	const store = await SessionStore.at(join(root, 'data')),
		project = await store.addProject(repo),
		task = await store.createTask(project.id, 'Test', 'claude');
	const mcpEntry = resolve('apps/desktop/out/services/mcp-relay');
	const host = await startHost({
		dataDir: store.root,
		key: task,
		mcpEntry,
		adapter: {
			command: process.execPath,
			args: [resolve('packages/transport/fixtures/agent.mjs'), 'normal', join(root, 'wire.jsonl')],
		},
	});
	let stopped = false;
	const stop = async () => {
		if (!stopped) await host.stop();
		stopped = true;
	};
	cleanup.push(stop);
	const client = await connectHost(host.identity);
	cleanup.push(() => client.close());
	const relay = (command: string, platform: NodeJS.Platform = process.platform) =>
		new Promise<{ code: number | null; stdout: string; stderr: string }>((done) => {
			const child = spawn(
				'/bin/sh',
				['-c', `${relayCommand(mcpEntry, 'guard', platform)} || exit 2`],
				{
					env: {
						...process.env,
						BRIGADIR_HOST_SOCKET: host.identity.socket,
						BRIGADIR_HOST_INSTANCE: host.identity.instance,
						BRIGADIR_PROJECT_ID: task.projectId,
						BRIGADIR_TASK_ID: task.id,
						BRIGADIR_HOOK_TOKEN: host.identity.hookToken,
					},
				}
			);
			let stdout = '',
				stderr = '';
			child.stdout.on('data', (data) => (stdout += data));
			child.stderr.on('data', (data) => (stderr += data));
			child.on('exit', (code) => done({ code, stdout, stderr }));
			child.stdin.end(
				JSON.stringify({ tool_name: 'Bash', tool_input: { command }, cwd: repo, tool_use_id: 'c' })
			);
		});
	const events = async (): Promise<SessionEvent[]> =>
		(await client.snapshot()).records.map((record) => record.event);
	const card = async (skip: number) => {
		for (;;) {
			const found = (await events()).filter((event) => event.kind === 'permission.requested')[skip];
			if (found?.kind === 'permission.requested') return found.request;
			await new Promise((done) => setTimeout(done, 20));
		}
	};
	expect(await relay('ls')).toEqual({ code: 0, stdout: '', stderr: '' });
	const held = relay('gh pr merge 1');
	await client.command({ kind: 'answerPermission', id: (await card(0)).id, optionId: 'deny' });
	const denied = await held;
	expect(denied.code).toBe(0);
	expect(JSON.parse(denied.stdout).hookSpecificOutput.permissionDecision).toBe('deny');
	const again = relay('gh pr merge 1');
	await client.command({ kind: 'answerPermission', id: (await card(1)).id, optionId: 'allow' });
	expect(JSON.parse((await again).stdout).hookSpecificOutput.permissionDecision).toBe('allow');
	// Allowed in this task: the next command of the entry runs with no card, and its journal says so.
	const release = relay('gh release create v1');
	await client.command({ kind: 'answerPermission', id: (await card(2)).id, optionId: 'task' });
	expect(JSON.parse((await release).stdout).hookSpecificOutput.permissionDecision).toBe('allow');
	expect(await relay('gh release create v2')).toEqual({ code: 0, stdout: '', stderr: '' });
	expect((await events()).filter((event) => event.kind === 'permission.requested')).toHaveLength(3);
	// The zsh relay macOS uses, where this machine has zsh.
	if (process.platform !== 'darwin' && existsSync('/bin/zsh')) {
		expect(await relay('ls', 'darwin')).toEqual({ code: 0, stdout: '', stderr: '' });
		const zsh = relay('gh pr merge 1', 'darwin');
		await client.command({ kind: 'answerPermission', id: (await card(3)).id, optionId: 'deny' });
		expect(JSON.parse((await zsh).stdout).hookSpecificOutput.permissionDecision).toBe('deny');
	}
	await stop();
	expect(await relay('ls')).toMatchObject({
		code: 2,
		stderr: 'Brigadir could not check this call against the stop list.\n',
	});
}, 30_000);
