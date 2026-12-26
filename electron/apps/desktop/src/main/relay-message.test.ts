import { afterEach, expect, it } from 'vitest';
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { attachmentToken, type SessionEvent } from '@brigadir/core';
import { Attachments, SessionStore, readRelayHandoff } from '@brigadir/persistence';
import { Snapshots, gitText } from '@brigadir/git';
import { connectHost } from '@brigadir/host/client';
import { startHost } from '../../../../packages/host/src/server';
import { LaunchSettingsStore } from './launch-settings';
import { Preparations } from './preparations';
import { Relays } from './relays';

const cleanup: (() => Promise<unknown>)[] = [];
afterEach(async () => {
	for (const fn of cleanup.splice(0).reverse()) await fn();
});
const started = (sessionId: string): SessionEvent => ({
	kind: 'session.started',
	sessionId,
	modes: [],
	modeId: null,
	options: [],
});

/** A task of two turns in a repo: the second one committed the first one's change and made a file. */
async function source() {
	const root = await mkdtemp(join(tmpdir(), 'brigadir-relay-message-'));
	cleanup.push(() => rm(root, { recursive: true, force: true }));
	const repo = join(root, 'repo');
	await mkdir(repo);
	await gitText(repo, ['init', '-q', '-b', 'main']);
	await gitText(repo, ['config', 'user.name', 'Fixture']);
	await gitText(repo, ['config', 'user.email', 'fixture@example.invalid']);
	await writeFile(join(repo, 'a.txt'), 'one\n');
	await writeFile(join(repo, 'gone.txt'), 'here\n');
	await gitText(repo, ['add', '.']);
	await gitText(repo, ['commit', '-qm', 'Initial']);
	const first = (await gitText(repo, ['rev-parse', 'HEAD'])).trim(),
		store = await SessionStore.at(join(root, 'data')),
		project = await store.addProject(repo),
		settings = new LaunchSettingsStore(store.root),
		launch = {
			...(await settings.read(project.id)),
			isolation: 'in-place' as const,
			branch: '',
			baseRef: 'main',
		},
		task = await store.createTask(project.id, 'Cart', 'claude', 'gui', 'Task', 'queued', launch),
		note = await new Attachments(store).create(task, {
			kind: 'text',
			name: 'Note',
			text: 'the note',
		}),
		snapshots = await Snapshots.open(store, task),
		writer = await store.writer(task),
		capture = async (reason: 'baseline' | 'turn') =>
			writer.append({
				kind: 'checkpoint.created',
				checkpoint: (await snapshots.capture(reason))!.id,
			});
	await capture('baseline');
	await writer.append(started('S'));
	await writer.append({ kind: 'turn.started', text: 'First' });
	await writeFile(join(repo, 'a.txt'), 'two\n');
	await rm(join(repo, 'gone.txt'));
	await capture('turn');
	await writer.append({ kind: 'session.cursor', sessionId: 'S', cursorId: 'after-first' });
	await writer.append({ kind: 'turn.completed', reason: 'end_turn' });
	const { seq } = await writer.append({
		kind: 'turn.started',
		text: `Second ${attachmentToken(note.id)}`,
		attachments: [note],
	});
	// Git dates its reflog in whole seconds.
	await new Promise((done) => setTimeout(done, 1100));
	await writeFile(join(repo, 'a.txt'), 'three\n');
	await writeFile(join(repo, 'b.txt'), 'new\n');
	await gitText(repo, ['add', '-A']);
	await gitText(repo, ['commit', '-qm', 'By the agent']);
	await capture('turn');
	await writer.append({ kind: 'turn.completed', reason: 'end_turn' });
	await writer.close();
	await store.setStatus(task, 'done');
	const relays = new Relays(store.root, settings, { range: () => undefined }, async () => {
			throw new Error('no summary is asked for');
		}),
		draftId = randomUUID(),
		owner = { projectId: project.id, id: draftId, draft: true as const };
	return { root, repo, store, task, relays, seq, first, owner, draftId };
}
async function run(
	{ root, store }: { root: string; store: SessionStore },
	key: { projectId: string; id: string },
	scenario: string
) {
	const log = join(root, `${scenario}.jsonl`),
		host = await startHost({
			dataDir: store.root,
			key,
			mcpEntry: resolve('apps/desktop/out/services/mcp-relay'),
			adapter: {
				command: process.execPath,
				args: [resolve('packages/transport/fixtures/agent.mjs'), scenario, log],
			},
		});
	cleanup.push(() => host.stop());
	const client = await connectHost(host.identity);
	cleanup.push(async () => client.close());
	const say = async (text: string, turns: number) => {
		await client.command({ kind: 'prompt', text });
		await expect
			.poll(
				async () =>
					(await client.snapshot()).records.filter((item) => item.event.kind === 'turn.completed')
						.length,
				{ timeout: 10000 }
			)
			.toBe(turns);
	};
	const calls = async (name: string) =>
		(await readFile(log, 'utf8'))
			.trim()
			.split('\n')
			.map((line) => JSON.parse(line))
			.filter((line) => line.event === name)
			.map((line) => line.params);
	return { say, calls };
}

// spec/tasks#relay-message
it('starts a task from a message: the files and the commit of that moment, and a copy of the conversation before it', async () => {
	const from = await source(),
		{ relays, store, task, seq, owner, draftId, first } = from,
		draft = await relays.prepare(task, { seq, files: true }, owner);
	expect(draft.launch.isolation).toBe('worktree');
	const [copy] = draft.from!.attachments;
	expect(draft.from!.text).toBe(`Second ${attachmentToken(copy!.id)}`);
	const created = await relays.create(
		{
			draftId: draft.id,
			text: draft.from!.text,
			provider: 'claude',
			transport: 'gui',
			backlog: false,
			launch: { ...draft.launch, branch: 'relay/message' },
			selection: { summary: false, diff: false, fullPatch: false },
			attachments: [copy!.id],
			attachmentDraft: draftId,
		},
		'Task'
	);
	expect(created).toMatchObject({ continuesTaskId: task.id, attachments: [{ name: 'Note' }] });
	expect((await readRelayHandoff(store, created))?.from).toMatchObject({
		fork: { sessionId: 'S', cursorId: 'after-first' },
		repos: [{ path: '', head: first }],
	});
	await new Preparations(store.root, resolve('apps/desktop/out/services'), () => {}).prepare(
		created
	);
	const { path } = await store.projectForTask(created);
	expect((await gitText(path, ['rev-parse', 'HEAD'])).trim()).toBe(first);
	expect(await readFile(join(path, 'a.txt'), 'utf8')).toBe('two\n');
	await expect(stat(join(path, 'gone.txt'))).rejects.toThrow('ENOENT');
	await expect(stat(join(path, 'b.txt'))).rejects.toThrow('ENOENT');
	const { say, calls } = await run(from, created, 'cursors');
	await say('Second', 1);
	expect((await calls('raw-fork')).at(-1)).toMatchObject({
		sessionId: 'S',
		cursorId: 'after-first',
		cwd: path,
	});
	const blocks = JSON.stringify((await calls('prompt-blocks')).at(-1));
	expect(blocks).toContain('This conversation was copied from another task');
	expect(blocks).toContain(path);
	await say('Next', 2);
	expect(JSON.stringify((await calls('prompt-blocks')).at(-1))).not.toContain(
		'Brigadir conversation'
	);
}, 30000);
it('gives another agent the conversation before the message as text', async () => {
	const from = await source(),
		{ relays, store, task, seq, owner } = from,
		draft = await relays.prepare(task, { seq, files: false }, owner);
	expect(draft.launch.isolation).toBe('in-place');
	const created = await relays.create(
		{
			draftId: draft.id,
			text: 'Second',
			provider: 'codex',
			transport: 'gui',
			backlog: false,
			launch: draft.launch,
			selection: { summary: false, diff: false, fullPatch: false },
		},
		'Task'
	);
	const { say, calls } = await run(from, created, 'normal');
	await say('Second', 1);
	expect(await calls('fork')).toEqual([]);
	const blocks = JSON.stringify((await calls('prompt-blocks')).at(-1));
	expect(blocks).toContain('User: First');
	expect(blocks).not.toContain('User: Second');
}, 30000);
it('refuses a message that is not the person’s own turn', async () => {
	const { relays, task, owner } = await source();
	await expect(relays.prepare(task, { seq: 1, files: false }, owner)).rejects.toThrow(
		'no such message'
	);
});
