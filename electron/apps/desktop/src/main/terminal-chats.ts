/**
 * spec/tasks#terminal-chats: lists the conversations that began in a terminal and adds the chosen ones as tasks. The agents' files are only
 * read; the task works in a copy the agent makes itself.
 */
import { mkdir, realpath, rm, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, sep } from 'node:path';
import {
	isRecord,
	terminalChatJournal,
	terminalChatKey,
	type AgentEvent,
	type Project,
	type TaskKey,
	type TaskLaunch,
	type TerminalChat,
	type TerminalChatRef,
	type TerminalChatsAdded,
} from '@brigadir/core';
import { gitText } from '@brigadir/git';
import {
	atomicJson,
	readDocument,
	readWorkspace,
	safePath,
	SessionStore,
} from '@brigadir/persistence';
import {
	AgentTransport,
	failureMessage,
	StoredChats,
	type AdapterCommand,
	type ChatFolders,
	type StoredChat,
} from '@brigadir/transport';

/** One added conversation: `source` in the agent's storage, `copy` the session its task works in. */
type Added = TerminalChatRef & { copy: string; task: TaskKey };
const isAdded = (value: unknown): value is Added =>
	isRecord(value) &&
	(value.provider === 'claude' || value.provider === 'codex') &&
	typeof value.id === 'string' &&
	typeof value.copy === 'string' &&
	isRecord(value.task) &&
	typeof value.task.projectId === 'string' &&
	typeof value.task.id === 'string';

export type TerminalChatsDeps = {
	dataDir?: string | undefined;
	openProject(path: string): Promise<Project>;
	launch(projectId: string): Promise<TaskLaunch>;
	/** The task is on disk: the windows read the workspace again. */
	created(task: TaskKey): void;
	emptyTitle(): string;
	/** Tests only. */ folders?: () => ChatFolders;
	adapter?: AdapterCommand;
	home?: string;
};
const inside = (path: string, root: string) =>
	path === root || path.startsWith(root.endsWith(sep) ? root : root + sep);

export class TerminalChats {
	private readonly stored: StoredChats;
	private writes: Promise<unknown> = Promise.resolve();
	constructor(private readonly deps: TerminalChatsDeps) {
		this.stored = new StoredChats(deps.folders);
	}
	private get home() {
		return this.deps.home ?? homedir();
	}
	private store() {
		return SessionStore.at(this.deps.dataDir);
	}
	private async added(store: SessionStore): Promise<Added[]> {
		try {
			const doc = await readDocument(
				await safePath(store.root, 'terminal-chats.json'),
				8 * 1024 * 1024
			);
			if (!Array.isArray(doc.added) || !doc.added.every(isAdded))
				throw new Error('Invalid terminal chats');
			return doc.added;
		} catch (error) {
			if (isRecord(error) && error.code === 'ENOENT') return [];
			throw error;
		}
	}
	private remember(store: SessionStore, entry: Added): Promise<void> {
		const work = this.writes
			.catch(() => {})
			.then(async () => {
				const added = await this.added(store);
				await mkdir(store.root, { recursive: true, mode: 0o700 });
				await atomicJson(await safePath(store.root, 'terminal-chats.json'), {
					schemaVersion: 1,
					added: [...added, entry],
				});
			});
		this.writes = work;
		return work;
	}
	/** The conversations a person may add now, with the project each belongs to. */
	private async available(fallback: string | null) {
		const store = await this.store(),
			[chats, added, workspace] = await Promise.all([
				this.stored.list(),
				this.added(store),
				readWorkspace(this.deps.dataDir ? { dataDir: this.deps.dataDir } : {}),
			]);
		const tasks = new Set(workspace.tasks.map((task) => `${task.projectId}/${task.id}`)),
			hidden = new Set<string>();
		for (const entry of added) {
			hidden.add(terminalChatKey({ provider: entry.provider, id: entry.copy }));
			if (tasks.has(`${entry.task.projectId}/${entry.task.id}`)) hidden.add(terminalChatKey(entry));
		}
		// The CLI of a task's own terminal keeps its conversation in the same place.
		await Promise.all(
			workspace.tasks
				.filter((task) => task.transport === 'terminal' && task.provider)
				.map(async (task) => {
					const { records } = await store.journal(task).catch(() => ({ records: [] }));
					for (const { event } of records)
						if (event.kind === 'session.started')
							hidden.add(terminalChatKey({ provider: task.provider!, id: event.sessionId }));
				})
		);
		const actual = (path: string) => realpath(path).catch(() => path);
		const projects = await Promise.all(
			workspace.projects.map(async (project) => ({
				id: project.id,
				path: await actual(project.path),
			}))
		);
		const home = await actual(this.home),
			root = await actual(store.root),
			folders = new Map<string, Promise<{ path: string; exists: boolean }>>();
		const folder = (cwd: string) => {
			let found = folders.get(cwd);
			if (!found)
				folders.set(
					cwd,
					(found = (async () => ({
						path: await actual(cwd),
						exists: await stat(cwd).then(
							(info) => info.isDirectory(),
							() => false
						),
					}))())
				);
			return found;
		};
		const rows = await Promise.all(
			chats.map(async (chat) => {
				if (!chat.terminal || hidden.has(terminalChatKey(chat)) || !isAbsolute(chat.cwd))
					return null;
				const { path, exists } = await folder(chat.cwd);
				if (inside(path, root)) return null;
				const own = projects
						.filter((project) => inside(path, project.path))
						.sort((a, b) => b.path.length - a.path.length)[0],
					loose = path === home || path === dirname(path);
				// The home folder is no project: scanning it for repos would read everything the person has.
				const projectId = own?.id ?? (loose ? fallback : null);
				if (!projectId && (loose || !exists)) return null;
				return { chat, projectId, path, folder: path === home ? '~' : basename(path) || path };
			})
		);
		return { store, rows: rows.filter((row) => row !== null) };
	}
	async list(projectId: string | null): Promise<TerminalChat[]> {
		const { rows } = await this.available(projectId);
		return rows.map(({ chat, projectId, folder }) => ({
			provider: chat.provider,
			id: chat.id,
			title: chat.title,
			folder,
			branch: chat.branch === 'HEAD' ? null : chat.branch,
			at: chat.at,
			messages: chat.messages,
			projectId,
		}));
	}
	/** One after another: each starts an agent, and two of one new folder must meet the same project. */
	async add(refs: TerminalChatRef[], projectId: string | null): Promise<TerminalChatsAdded> {
		const { store, rows } = await this.available(projectId),
			result: TerminalChatsAdded = { tasks: [], failed: [] };
		for (const ref of refs) {
			const row = rows.find(({ chat }) => terminalChatKey(chat) === terminalChatKey(ref));
			try {
				if (!row) throw new Error('The conversation is no longer available');
				const project = row.projectId
					? await store.project(row.projectId)
					: await this.deps.openProject(
							await gitText(row.path, ['rev-parse', '--show-toplevel']).then(
								(path) => path.trim() || row.path,
								() => row.path
							)
						);
				result.tasks.push(await this.addOne(store, row.chat, project));
			} catch (error) {
				result.failed.push({ ...ref, message: failureMessage(error).slice(0, 300) });
			}
		}
		return result;
	}
	private async addOne(store: SessionStore, chat: StoredChat, project: Project): Promise<TaskKey> {
		const times = await this.stored.times(chat),
			history: AgentEvent[] = [];
		let started: Extract<AgentEvent, { kind: 'session.started' }> | null = null;
		const transport = await AgentTransport.start({
			provider: chat.provider,
			cwd: project.path,
			copySessionId: chat.id,
			...(this.deps.adapter ? { adapter: this.deps.adapter } : {}),
			// Nothing is asked of the agent here, so nothing is allowed.
			requestPermission: async () => null,
			onEvent: (event) => {
				if (event.kind === 'session.started') started ??= event;
				else if (!started) history.push(event);
			},
		});
		transport.close();
		await transport.closed.catch(() => {});
		if (!started) throw new Error('The agent did not open the conversation');
		const session: Extract<AgentEvent, { kind: 'session.started' }> = started,
			journal = terminalChatJournal(history, session, times, chat.begun);
		if (!journal.some(({ event }) => event.kind === 'turn.started'))
			throw new Error('The conversation is empty');
		// In the backlog until its journal is whole: nothing starts it meanwhile.
		const task = await store.createTask(
			project.id,
			chat.title,
			chat.provider,
			'gui',
			this.deps.emptyTitle(),
			'backlog',
			await this.deps.launch(project.id)
		);
		try {
			await store.writeJournal(task, journal);
			await store.updateTask(task, { hasStarted: true, activitySeq: journal.length });
			await this.remember(store, {
				provider: chat.provider,
				id: chat.id,
				copy: session.sessionId,
				task: { projectId: task.projectId, id: task.id },
			});
			await store.setStatus(task, 'done');
		} catch (error) {
			await rm(await store.taskDir(task), { recursive: true, force: true }).catch(() => {});
			throw error;
		}
		const key = { projectId: task.projectId, id: task.id };
		this.deps.created(key);
		return key;
	}
}
