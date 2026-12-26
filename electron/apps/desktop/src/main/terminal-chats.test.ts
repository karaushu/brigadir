import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Project, TaskKey } from '@brigadir/core';
import { readWorkspace, SessionStore } from '@brigadir/persistence';
import { Projects } from './projects';
import { TerminalChats } from './terminal-chats';

const fixture = fileURLToPath(
	new URL('../../../../packages/transport/fixtures/agent.mjs', import.meta.url)
);
let root: string, store: SessionStore, project: Project;
const created = vi.fn<(key: TaskKey) => void>();
beforeEach(async () => {
	created.mockClear();
	root = await realpath(await mkdtemp(join(tmpdir(), 'brigadir-terminal-chats-')));
	for (const folder of ['home', 'choice/web', 'kit'])
		await mkdir(join(root, folder), { recursive: true });
	store = await SessionStore.at(join(root, 'data'));
	project = await store.addProject(join(root, 'choice'));
});
afterEach(() => rm(root, { recursive: true, force: true }));
const chats = (scenario = 'session-read') =>
	new TerminalChats({
		dataDir: join(root, 'data'),
		home: join(root, 'home'),
		folders: () => ({ claude: join(root, 'claude'), codex: join(root, 'codex') }),
		adapter: { command: process.execPath, args: [fixture, scenario, join(root, 'wire.jsonl')] },
		openProject: (path) => new Projects(join(root, 'data')).open(path),
		launch: async () => ({
			isolation: 'in-place',
			branch: '',
			baseRef: 'HEAD',
			setupCommand: '',
			scopes: [],
		}),
		created,
		emptyTitle: () => 'New task',
	});
/** A conversation typed in Claude Code's terminal in `cwd`. */
async function conversation(id: string, cwd: string, entrypoint = 'cli') {
	const line = (type: string, uuid: string, second: number, content: unknown) =>
		`${JSON.stringify({ type, uuid, sessionId: id, cwd, gitBranch: 'main', entrypoint, timestamp: `2026-12-26T07:00:0${second}.000Z`, message: { role: type, id: uuid, content } })}\n`;
	const path = join(root, 'claude/projects/x', `${id}.jsonl`);
	await mkdir(join(path, '..'), { recursive: true });
	await writeFile(path, line('user', 'u1', 1, id) + line('assistant', 'a1', 2, 'Old answer'));
	return path;
}
const ref = (id: string) => ({ provider: 'claude' as const, id });

it('lists terminal conversations with the project of their folder', async () => {
	await conversation('in-project', join(root, 'choice/web'));
	await conversation('no-project', join(root, 'kit'));
	await conversation('from-home', join(root, 'home'));
	await conversation('gone-folder', join(root, 'deleted'));
	await conversation('gone-inside', join(root, 'choice/old'));
	await conversation('extension', join(root, 'choice'), 'claude-vscode');
	await conversation('own-session', join(root, 'data/ghost'));
	const list = async (from: string | null) =>
		Object.fromEntries((await chats().list(from)).map((chat) => [chat.id, chat.projectId]));
	expect(await list(null)).toEqual({
		'in-project': project.id,
		'gone-inside': project.id,
		'no-project': null,
	});
	expect(await list(project.id)).toMatchObject({ 'from-home': project.id });
});
it('adds a conversation as a done task with its history and leaves the file alone', async () => {
	const path = await conversation('in-project', join(root, 'choice/web')),
		before = await readFile(path);
	const service = chats(),
		result = await service.add([ref('in-project')], project.id);
	expect(result.failed).toEqual([]);
	const key = result.tasks[0]!;
	expect(created).toHaveBeenCalledWith(key);
	expect(await store.task(key)).toMatchObject({
		title: 'in-project',
		provider: 'claude',
		status: 'done',
		hasStarted: true,
	});
	const { records, issue } = await store.journal(key);
	expect(issue).toBeNull();
	expect(records.map(({ event }) => event.kind)).toEqual([
		'session.started',
		'turn.started',
		'message.delta',
		'turn.completed',
		'host.stopped',
	]);
	// The task goes on in the copy; the moments are the conversation's own.
	expect(records[0]!.event).toMatchObject({ sessionId: 'fixture-session' });
	expect(records[1]).toMatchObject({ at: '2026-12-26T07:00:01.000Z' });
	expect(await readFile(path)).toEqual(before);
	expect(await service.list(project.id)).toEqual([]);
	// A journal that exists is never replaced.
	await expect(store.writeJournal(key, [])).rejects.toThrow();
});
it('opens the folder of a conversation without a project once', async () => {
	await conversation('first-one', join(root, 'kit'));
	await conversation('second-one', join(root, 'kit'));
	const { tasks } = await chats().add([ref('first-one'), ref('second-one')], null);
	expect(tasks).toHaveLength(2);
	expect(tasks[0]!.projectId).toBe(tasks[1]!.projectId);
	expect((await readWorkspace({ dataDir: join(root, 'data') })).projects).toHaveLength(2);
});
it('leaves nothing behind when the agent refuses, and still adds nothing twice', async () => {
	await conversation('in-project', join(root, 'choice'));
	const refused = await chats('normal').add([ref('in-project'), ref('unknown-one')], project.id);
	expect(refused.tasks).toEqual([]);
	expect(refused.failed.map(({ id }) => id)).toEqual(['in-project', 'unknown-one']);
	expect(refused.failed[0]!.message).toContain('cannot copy');
	expect(await readdir(join(root, 'data/projects', project.id, 'tasks')).catch(() => [])).toEqual(
		[]
	);
	expect(await chats().list(project.id)).toHaveLength(1);
});
