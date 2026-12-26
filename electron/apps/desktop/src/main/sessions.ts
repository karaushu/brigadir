import { Snapshots, releaseMergeHold } from '@brigadir/git';
import { spawn } from 'node:child_process';
import { open, access } from 'node:fs/promises';
import { join } from 'node:path';
import {
	isBusy,
	isMainTree,
	isRecord,
	promptQueue,
	samePullRequest,
	type AgentProvider,
	type QueuedPrompt,
	type ChangeView,
	type TerminalCommand,
	type TerminalEvent,
	type TerminalInfo,
	type SaveFileRequest,
	type SaveFileResult,
	type EventRecord,
	type SessionCommand,
	type SessionSnapshot,
	type TaskKey,
	type AgentTask,
	teamTalking,
} from '@brigadir/core';
import {
	atomicJson,
	safePath,
	readWorkspace,
	JournalCache,
	SessionStore,
} from '@brigadir/persistence';
import {
	connectHost,
	readIdentity,
	reclaimAbsentOwner,
	acquireOwner,
	revertTaskFile,
	saveTaskFile,
	type HostClient,
} from '@brigadir/host/client';
import { hostNeedsReplacing } from './app-updates';
const name = (key: TaskKey) => `${key.projectId}/${key.id}`;
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/**
 * spec/autonomy#task-level: a task created with a level of its own journals it (`autonomy.level` with `start`), so the chat's first row
 * `autonomy <level>` stays when the level changes later. A new task has no host and no other writer yet. A CLI task, a checker and a
 * main-tree task have no level (spec/autonomy#levels).
 */
export async function journalStartLevel(store: SessionStore, task: AgentTask) {
	if (!task.autonomy || task.transport === 'terminal' || task.readOnlyAgent || isMainTree(task))
		return;
	const writer = await store.writer(task);
	try {
		if (writer.records.some((record) => record.event.kind === 'autonomy.level')) return;
		await writer.append({
			kind: 'autonomy.level',
			level: task.autonomy,
			by: 'person',
			scope: 'task',
			start: true,
		});
	} finally {
		await writer.close();
	}
}
export class Sessions {
	private clients = new Map<string, HostClient>();
	private attachments = new Map<string, Promise<HostClient | null>>();
	private starts = new Map<string, Promise<SessionSnapshot>>();
	private consoleStarts = new Set<Promise<SessionSnapshot>>();
	private consoleEpoch = 0;
	/** Journals of tasks without a live host, parsed once and then read from the appended tail. */
	private journals = new JournalCache(2);
	private consolesClosing = false;
	private consoleClose: Promise<void> | null = null;
	/** Terminals the renderer has read and not unwatched, per task: a reconnected host hears them again (TUI-02). */
	private watching = new Map<string, Set<string>>();
	private owners = new Map<string, Promise<void>>();
	/**
	 * spec/architecture-and-platform#auto-update: the running app version when hosts of another version are replaced (packaged builds); null in
	 * development. A host started from an older bundle hears `retire` on attach and stops at its next turn boundary; the next
	 * message starts a host of this app and resumes the session.
	 */
	appVersion: string | null = null;
	/** Live-delivery hooks: the first snapshot after attach seeds notifications; detach clears them. */
	onAttached: (key: TaskKey, snapshot: SessionSnapshot | null) => void = () => {};
	onDetached: (key: TaskKey) => void = () => {};
	openWindow() {
		this.consolesClosing = false;
	}
	/** BG-09 (spec/architecture-and-platform#host-lifecycle): the selected task's host never stops for idleness. A host hears it on every change and on attach; an older host ignores it. */
	private visible: TaskKey | null = null;
	setVisible(key: TaskKey | null) {
		const previous = this.visible;
		this.visible = key;
		if (previous && (!key || name(previous) !== name(key)))
			void this.clients
				.get(name(previous))
				?.visible(false)
				.catch(() => {});
		if (key) {
			const client = this.clients.get(name(key));
			if (client) void client.visible(true).catch(() => {});
			else void this.attach(key).catch(() => {});
		}
	}
	get isClosingConsoles() {
		return this.consoleClose !== null;
	}
	constructor(
		readonly dataDir: string | undefined,
		readonly services: string,
		readonly publish: (key: TaskKey, record: EventRecord | null) => void,
		readonly terminalEvent: (key: TaskKey, event: TerminalEvent) => void = () => {},
		readonly browserCall: (
			key: TaskKey,
			method: string,
			params: unknown
		) => Promise<unknown> = async () => {
			throw new Error('Browser is unavailable');
		}
	) {}
	private async attach(key: TaskKey): Promise<HostClient | null> {
		const current = this.clients.get(name(key));
		if (current) return current;
		const pending = this.attachments.get(name(key));
		if (pending) return pending;
		const promise = this.connect(key).finally(() => this.attachments.delete(name(key)));
		this.attachments.set(name(key), promise);
		return promise;
	}
	/**
	 * spec/crew#auto-move: a host that stopped because its task moved into a worktree starts the next host itself, in the new folder. The window
	 * follows it: once the next host is up it is attached and the task's records are read again.
	 */
	private async followMovedHost(key: TaskKey, instance: string) {
		const store = await SessionStore.at(this.dataDir);
		const last = (await this.journals.read(store, key)).records.at(-1)?.event;
		if (last?.kind !== 'host.stopped' || last.reason !== 'moved') return;
		const end = Date.now() + 90_000;
		while (Date.now() < end) {
			await delay(200);
			if (this.clients.has(name(key))) return;
			const identity = await readIdentity(store, key).catch(() => null);
			if (!identity || identity.instance === instance) continue;
			if (await this.attach(key)) {
				this.publish(key, null);
				return;
			}
		}
	}
	private async connect(key: TaskKey): Promise<HostClient | null> {
		const store = await SessionStore.at(this.dataDir);
		const identity = await readIdentity(store, key);
		if (!identity) return null;
		let client: HostClient | undefined;
		try {
			client = await connectHost(
				identity,
				(record) => this.publish(key, record),
				() => {
					if (client && this.clients.get(name(key)) === client) {
						this.clients.delete(name(key));
						this.onDetached(key);
						this.publish(key, null);
						void this.followMovedHost(key, identity.instance).catch(() => {});
					}
				},
				(event) => this.terminalEvent(key, event),
				(method, params) => this.browserCall(key, method, params)
			);
			this.clients.set(name(key), client);
			const attached = client;
			if (hostNeedsReplacing(identity.appVersion, this.appVersion))
				void attached.command({ kind: 'retire' }).catch((error: unknown) => {
					// A host older than `retire` keeps running until it stops by itself.
					console.error(
						`[update] host of ${name(key)} (${identity.appVersion ?? 'unknown version'}) was not retired: ${error instanceof Error ? error.message : String(error)}`
					);
				});
			if (this.visible && name(this.visible) === name(key))
				void attached.visible(true).catch(() => {});
			for (const id of this.watching.get(name(key)) ?? [])
				void attached.terminal({ kind: 'read', id }).catch(() => {
					this.watching.get(name(key))?.delete(id);
				});
			void attached.snapshot().then(
				(snapshot) => {
					if (this.clients.get(name(key)) === attached) this.onAttached(key, snapshot);
				},
				() => {
					if (this.clients.get(name(key)) === attached) this.onAttached(key, null);
				}
			);
			return client;
		} catch {
			return null;
		}
	}
	async workspace() {
		const workspace = await readWorkspace(this.dataDir ? { dataDir: this.dataDir } : {});
		await Promise.all(
			workspace.tasks.map(async (task) => {
				// spec/team#talk: the talk goes on without the task's own host.
				if (teamTalking(task.team)) return;
				if (!task.provider || !['working', 'needs-you', 'rate-limited'].includes(task.status))
					return;
				try {
					if (!(await this.attach(task)) && task.status !== 'rate-limited')
						task.status = 'interrupted';
					if (
						task.status === 'rate-limited' &&
						task.rateLimit?.resetsAt !== null &&
						task.rateLimit?.resetsAt !== undefined &&
						task.rateLimit.resetsAt * 1000 <= Date.now()
					) {
						task.status = 'interrupted';
						task.rateLimit = null;
					}
				} catch {
					workspace.issues.push({
						path: `projects/${task.projectId}/tasks/${task.id}/host.json`,
						code: 'unsupported_schema',
					});
				}
			})
		);
		return workspace;
	}
	/** `afterSeq` returns only newer records: readers that already hold the history ask for the tail (CHAT-07). */
	async read(key: TaskKey, afterSeq = 0): Promise<SessionSnapshot> {
		const store = await SessionStore.at(this.dataDir);
		await store.task(key);
		const client = await this.attach(key);
		if (client) {
			try {
				return await client.snapshot(afterSeq);
			} catch {
				this.clients.delete(name(key));
			}
		}
		const journal = await this.journals.read(store, key);
		return {
			key,
			records: journal.records.slice(Math.min(afterSeq, journal.records.length)),
			issue: journal.issue,
			connected: false,
		};
	}
	/** Readiness, a running turn and whether an agent ever started, without sending the journal (BG-04, IPC-02). */
	async activity(key: TaskKey): Promise<{ connected: boolean; busy: boolean; started: boolean }> {
		const store = await SessionStore.at(this.dataDir);
		await store.task(key);
		const client = await this.attach(key);
		if (client) {
			try {
				const status = await client.status();
				if (status.busy !== undefined)
					return {
						connected: status.connected,
						busy: status.busy,
						started: status.started !== null,
					};
				// A host started before `busy` existed: its snapshot answers once.
				const snapshot = await client.snapshot();
				return {
					connected: snapshot.connected,
					busy: isBusy(snapshot.records),
					started: snapshot.records.some((record) => record.event.kind === 'session.started'),
				};
			} catch {
				this.clients.delete(name(key));
			}
		}
		const { records } = await this.journals.read(store, key);
		return {
			connected: false,
			busy: isBusy(records),
			started: records.some((record) => record.event.kind === 'session.started'),
		};
	}
	/** Readiness without the journal: ScopePanel and pollers ask this on events, not for the records. */
	async connected(key: TaskKey): Promise<boolean> {
		const client = await this.attach(key);
		if (!client) return false;
		try {
			return (await client.status()).connected;
		} catch {
			return false;
		}
	}
	async start(key: TaskKey, allowScopeConflict = false): Promise<SessionSnapshot> {
		await this.ensure(key, false, allowScopeConflict);
		const client = await this.attach(key);
		if (!client) throw new Error('Host is not connected');
		await client.startAgent(allowScopeConflict);
		return client.snapshot();
	}
	private ensure(key: TaskKey, consoleOnly: boolean, allowScopeConflict = false) {
		const current = this.starts.get(name(key));
		if (current) return current;
		const promise = this.launch(key, consoleOnly, allowScopeConflict).finally(() => {
			this.starts.delete(name(key));
			this.consoleStarts.delete(promise);
		});
		this.starts.set(name(key), promise);
		if (consoleOnly) this.consoleStarts.add(promise);
		return promise;
	}
	async terminal(key: TaskKey, command: TerminalCommand) {
		const epoch = this.consoleEpoch;
		const check = () => {
			if (this.consolesClosing || epoch !== this.consoleEpoch) throw new Error('Window is closing');
		};
		check();
		let client = await this.attach(key);
		check();
		if (!client) {
			if (command.kind !== 'create' && command.kind !== 'list' && command.kind !== 'run')
				throw new Error('Host is not connected');
			await this.ensure(key, true);
			client = await this.attach(key);
		}
		check();
		if (!client) throw new Error('Host is not connected');
		if (command.kind === 'read') {
			const ids = this.watching.get(name(key)) ?? new Set<string>();
			ids.add(command.id);
			this.watching.set(name(key), ids);
		}
		if (command.kind === 'unwatch' || command.kind === 'close')
			this.watching.get(name(key))?.delete(command.id);
		return client.terminal(command);
	}
	/** spec/search-menus-and-commands#project-commands: the command tabs of a task whose host already runs; unlike `list`, never starts one. */
	async commandRuns(key: TaskKey): Promise<TerminalInfo[]> {
		const client = await this.attach(key);
		if (!client) return [];
		const all = await client.terminal({ kind: 'list' });
		return Array.isArray(all) ? (all as TerminalInfo[]).filter((item) => item.run) : [];
	}
	/** spec/task-window-workspace#restore-window: every terminal of a task whose host already runs; `null` without a host — nothing is started for it. */
	async liveTerminals(key: TaskKey, waitMs = 1000): Promise<TerminalInfo[] | null> {
		// A busy host does not hold the surface write: without an answer in time the folders stay as last written.
		let timer: ReturnType<typeof setTimeout> | undefined;
		const late = new Promise<null>((resolve) => {
			timer = setTimeout(() => resolve(null), waitMs);
		});
		const list = (async () => {
			const client = await this.attach(key).catch(() => null);
			if (!client) return null;
			const all = await client.terminal({ kind: 'list' }).catch(() => null);
			return Array.isArray(all) ? (all as TerminalInfo[]) : null;
		})();
		try {
			return await Promise.race([list, late]);
		} finally {
			clearTimeout(timer);
		}
	}
	/**
	 * The renderer went away (reload, closed window): nothing of it is mounted, so no host keeps sending that output — except
	 * what `keep` says another client (a phone, a device) still shows (spec/remote-access-and-mobile#outbox).
	 */
	unwatchAll(keep: (task: string, id: string) => boolean = () => false) {
		for (const [task, ids] of this.watching) {
			const client = this.clients.get(task);
			for (const id of [...ids]) {
				if (keep(task, id)) continue;
				ids.delete(id);
				void client?.terminal({ kind: 'unwatch', id }).catch(() => {});
			}
			if (!ids.size) this.watching.delete(task);
		}
	}
	private async launch(
		key: TaskKey,
		consoleOnly = false,
		allowScopeConflict = false
	): Promise<SessionSnapshot> {
		const connected = await this.attach(key);
		if (connected) return connected.snapshot();
		const store = await SessionStore.at(this.dataDir);
		await store.task(key);
		const journal = await store.journal(key);
		if (journal.issue) throw new Error(journal.issue);
		const dir = await store.taskDir(key);
		await reclaimAbsentOwner(store, key, join(this.services, 'process-owner'));
		const configPath = await safePath(dir, 'host-config.json');
		await atomicJson(configPath, {
			schemaVersion: 1,
			consoleOnly,
			allowScopeConflict,
			dataDir: store.root,
			key,
			mcpEntry: join(this.services, 'mcp-relay'),
			runtime: process.execPath,
			...(process.env.BRIGADIR_TEST_AGENT
				? { adapter: { command: process.execPath, args: [process.env.BRIGADIR_TEST_AGENT] } }
				: {}),
		});
		const log = await open(await safePath(dir, 'host.log'), 'a', 0o600);
		const child = spawn(process.execPath, [join(this.services, 'host.cjs'), configPath], {
			detached: true,
			stdio: ['ignore', log.fd, log.fd],
			env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
		});
		await log.close();
		child.unref();
		let failure: Error | null = null;
		child.once('error', (e) => {
			failure = e;
		});
		let end = Date.now() + 90_000;
		while (Date.now() < end) {
			if (failure) throw failure;
			if (child.exitCode !== null || child.signalCode !== null)
				throw new Error('Host stopped during startup. See host.log.');
			const client = await this.attach(key);
			if (client) {
				if (consoleOnly) return client.snapshot();
				// Poll the small status; the full snapshot crosses the socket once, when the agent has started.
				const status = await client.status();
				// spec/agents-and-providers#adapter-launch: allow the full startup window after a shared download.
				if ((status.installing ?? 0) > journal.records.length) end = Date.now() + 90_000;
				// The start is journaled while the transport is still coming up; commands are accepted once the host says connected.
				if (status.connected && (status.started ?? 0) > journal.records.length)
					return client.snapshot();
				if ((status.failed ?? 0) > journal.records.length)
					throw new Error('Agent startup failed. See the conversation.');
			}
			await delay(100);
		}
		throw new Error('Host startup timed out');
	}
	/** A task without a host is written by this process: writers of one task wait for each other instead of failing on the owner lock. */
	private async own(store: SessionStore, key: TaskKey) {
		const id = `${key.projectId}/${key.id}`,
			helper = join(this.services, 'process-owner'),
			previous = this.owners.get(id) ?? Promise.resolve();
		let finish!: () => void;
		const turn = new Promise<void>((resolve) => (finish = resolve));
		this.owners.set(id, turn);
		const done = () => {
			finish();
			if (this.owners.get(id) === turn) this.owners.delete(id);
		};
		await previous;
		try {
			await reclaimAbsentOwner(store, key, helper);
			const release = await acquireOwner(store, key, helper);
			return async () => {
				try {
					await release();
				} finally {
					done();
				}
			};
		} catch (error) {
			done();
			throw error;
		}
	}
	async command(key: TaskKey, command: SessionCommand) {
		const client = await this.attach(key);
		if (client) return client.command(command);
		// spec/tasks#move-to-worktree: a task whose host sleeps moves too; its host starts for it, without the agent.
		if (command.kind === 'moveToWorktree') {
			await this.ensure(key, false);
			const started = await this.attach(key);
			if (!started) throw new Error('Host is not connected');
			return started.command(command);
		}
		// spec/agents-and-providers#task-budget: without a host the budget is a field of task.json; a waiting question needs the host to answer it.
		if (command.kind === 'setTokenBudget') {
			const store = await SessionStore.at(this.dataDir),
				current = await store.task(key);
			if (current.tokenHold?.state === 'asked') throw new Error('Host is not connected');
			const next = { ...(current.tokenBudget ?? {}) };
			if (command.budget === null) delete next[command.provider];
			else next[command.provider] = command.budget;
			await store.updateTask(key, { tokenBudget: next });
			if (
				current.tokenHold &&
				current.tokenHold.provider === command.provider &&
				next[command.provider] !== current.tokenHold.budget
			)
				await store.updateTask(key, { tokenHold: null });
			return;
		}
		if (
			command.kind !== 'checkpoint' &&
			command.kind !== 'setScope' &&
			command.kind !== 'addScope' &&
			command.kind !== 'recordPullRequest' &&
			command.kind !== 'recordDevice' &&
			command.kind !== 'quickAsk' &&
			command.kind !== 'setAutonomy'
		)
			throw new Error('Host is not connected');
		const store = await SessionStore.at(this.dataDir);
		await store.task(key);
		const release = await this.own(store, key);
		try {
			const writer = await store.writer(key);
			try {
				// spec/autonomy#change: without a host the task's own level is a field of task.json; the agent hears it at its next prompt.
				// It needs only task.json and the journal: a task whose worktree is not prepared yet has no snapshots to open.
				if (command.kind === 'setAutonomy') {
					const current = await store.task(key);
					if ((current.autonomy ?? null) === command.level) return;
					// The journal first: a write that stops halfway leaves an entry, never a silent level.
					await writer.append({
						kind: 'autonomy.level',
						level: command.level,
						by: 'person',
						scope: 'task',
					});
					await store.updateTask(key, { autonomy: command.level });
					this.publish(key, null);
					return;
				}
				const snapshots = await Snapshots.open(store, key),
					journal = await store.journal(key);
				if (journal.issue) throw new Error(journal.issue);
				if (
					journal.records.findLast((record) =>
						['turn.started', 'turn.completed', 'host.stopped', 'session.failed'].includes(
							record.event.kind
						)
					)?.event.kind === 'turn.started'
				)
					await writer.append({ kind: 'host.stopped', reason: 'recovered_before_refresh' });
				if (command.kind === 'recordDevice') {
					await writer.append({
						kind: 'simulator.device',
						device: command.device,
						metroPort: command.metroPort,
						lowMemory: command.lowMemory,
					});
					this.publish(key, null);
					return;
				}
				if (command.kind === 'recordPullRequest') {
					if (!snapshots.current.scopes.some((scope) => scope.id === command.scopeId))
						throw new Error('Repo is unavailable');
					const current = await store.task(key);
					if (samePullRequest(current.pullRequests?.[command.scopeId], command.pr)) return;
					await writer.append({
						kind: 'pull-request.changed',
						scopeId: command.scopeId,
						pr: command.pr,
					});
					await store.updateTask(key, {
						pullRequests: { ...current.pullRequests, [command.scopeId]: command.pr },
					});
					this.publish(key, null);
					return;
				}
				const revision = snapshots.scopeRevision,
					point =
						command.kind === 'setScope'
							? await snapshots.setScope(command.update)
							: command.kind === 'addScope'
								? await snapshots.addScope(command.choice)
								: await snapshots.capture(
										command.kind === 'quickAsk' ? `quick-${command.phase}` : 'refresh'
									);
				// spec/crew#open-merge: the person finished or aborted the merge while no host runs.
				await releaseMergeHold(store, key, snapshots.current.scopes);
				if (revision !== snapshots.scopeRevision) await writer.append({ kind: 'scopes.changed' });
				if (
					point &&
					!journal.records.some(
						(record) =>
							record.event.kind === 'checkpoint.created' && record.event.checkpoint === point.id
					)
				)
					await writer.append({ kind: 'checkpoint.created', checkpoint: point.id });
				if (
					command.kind === 'quickAsk' &&
					command.phase === 'after' &&
					point &&
					point.id > command.before
				)
					await writer.append({
						kind: 'quick-ask.changed',
						question: command.question,
						files: command.files,
						before: command.before,
						after: point.id,
					});
				this.publish(key, null);
			} finally {
				await writer.close();
			}
		} finally {
			await release();
		}
	}
	/** spec/agents-and-providers#sign-in-recovery: after a sign-in every live host of this agent starts its failed turn again; a host whose last failure was not the sign-in ignores it. */
	async retryAfterSignIn(provider: 'claude' | 'codex') {
		const store = await SessionStore.at(this.dataDir);
		await Promise.all(
			[...this.clients.entries()].map(async ([id, client]) => {
				const [projectId, taskId] = id.split('/') as [string, string];
				try {
					const task = await store.task({ projectId, id: taskId });
					if (task.provider === provider && task.failure === 'auth')
						await client.command({ kind: 'retryTurn', reason: 'auth' });
				} catch {
					/* the task may be gone or busy */
				}
			})
		);
	}
	/** spec/chat-turns-plans-and-questions#background-commands: the tail of a background command's output, read by its host; no host — nothing runs, nothing to read. */
	async backgroundOutput(key: TaskKey, id: string): Promise<{ text: string; missing: boolean }> {
		const client = await this.attach(key);
		if (!client) return { text: '', missing: true };
		return client.backgroundOutput(id);
	}
	async revertFile(key: TaskKey, fileId: string, range?: ChangeView) {
		const client = await this.attach(key);
		if (client) return client.revertFile(fileId, range);
		const store = await SessionStore.at(this.dataDir);
		await store.task(key);
		const release = await this.own(store, key);
		try {
			const writer = await store.writer(key);
			try {
				const snapshots = await Snapshots.open(store, key);
				await revertTaskFile(store, key, snapshots, fileId, range, async (event) => {
					await writer.append(event);
				});
				this.publish(key, null);
			} finally {
				await writer.close();
			}
		} finally {
			await release();
		}
	}
	async saveFile(key: TaskKey, request: SaveFileRequest): Promise<SaveFileResult> {
		const client = await this.attach(key);
		if (client) return client.saveFile(request);
		const store = await SessionStore.at(this.dataDir);
		await store.task(key);
		const release = await this.own(store, key);
		try {
			const writer = await store.writer(key);
			try {
				const snapshots = await Snapshots.open(store, key);
				const result = await saveTaskFile(store, key, snapshots, request, async (event) => {
					await writer.append(event);
				});
				this.publish(key, null);
				return result;
			} finally {
				await writer.close();
			}
		} finally {
			await release();
		}
	}
	async controlHost(key: TaskKey, instance: string, action: 'stop' | 'terminate') {
		const client = await this.attach(key);
		if (!client || client.instance !== instance) throw new Error('The agent process changed');
		if (action === 'stop') {
			const task = await (await SessionStore.at(this.dataDir)).task(key);
			if (task.transport !== 'terminal') await client.command({ kind: 'pausePromptQueue' });
			await client.command({ kind: 'cancel' });
			return;
		}
		await client.command({ kind: 'shutdown' });
		let timer: ReturnType<typeof setTimeout> | undefined;
		try {
			await Promise.race([
				client.closed,
				new Promise<never>((_, reject) => {
					timer = setTimeout(() => reject(new Error('The agent did not stop')), 15000);
				}),
			]);
		} finally {
			clearTimeout(timer);
		}
	}
	/**
	 * spec/tasks#hand-over: the old agent's host stops, then the journal names the new agent and holds its first prompt, so the next host — started
	 * now or from the launch queue — sends it before anything the person queued.
	 */
	async changeAgent(
		key: TaskKey,
		change: { from: AgentProvider; provider: AgentProvider },
		prompt: QueuedPrompt
	) {
		await this.stopForRemoval(key);
		const store = await SessionStore.at(this.dataDir),
			release = await this.own(store, key);
		try {
			const writer = await store.writer(key);
			try {
				const queue = promptQueue(writer.records),
					first = queue.prompts[0];
				await writer.append({ kind: 'agent.changed', ...change });
				await writer.append({
					kind: 'prompt.queued',
					prompt,
					...(first ? { before: first.id } : {}),
				});
				if (queue.paused) await writer.append({ kind: 'queue.resumed' });
				await store.updateTask(key, {
					provider: change.provider,
					agentOptions: [],
					launchOptions: [],
					modelName: '',
					effortName: '',
					rateLimit: null,
					failure: null,
				});
			} finally {
				await writer.close();
			}
		} finally {
			await release();
		}
		this.publish(key, null);
	}
	async stopForRemoval(key: TaskKey) {
		await this.starts.get(name(key));
		const client = await this.attach(key);
		if (client) {
			await client.command({ kind: 'shutdown' });
			let timer: ReturnType<typeof setTimeout> | undefined;
			try {
				await Promise.race([
					client.closed,
					new Promise<never>((_, reject) => {
						timer = setTimeout(
							() => reject(new Error('Host did not stop; task was not removed')),
							15000
						);
					}),
				]);
			} finally {
				clearTimeout(timer);
			}
			this.clients.delete(name(key));
		}
		const store = await SessionStore.at(this.dataDir),
			lock = await safePath(await store.taskDir(key), 'host.lock');
		// Peers close before the journal and owner lock; wait for full host teardown.
		const until = Date.now() + 10000;
		while (true) {
			try {
				await access(lock);
			} catch (error) {
				if (isRecord(error) && error.code === 'ENOENT') break;
				throw error;
			}
			try {
				await reclaimAbsentOwner(store, key, join(this.services, 'process-owner'));
				break;
			} catch (error) {
				if (Date.now() >= until) throw error;
			}
			await delay(50);
		}
	}
	closeConsoles() {
		if (this.consoleClose) return this.consoleClose;
		this.consolesClosing = true;
		this.consoleEpoch++;
		const pending = (async () => {
			await Promise.allSettled([...this.consoleStarts]);
			await Promise.allSettled(
				[...this.clients.values()].map(async (client) => {
					const result = await client.terminal({ kind: 'close-consoles' });
					if (isRecord(result) && result.stopping === true) await client.closed;
				})
			);
		})();
		this.consoleClose = pending.finally(() => {
			this.consoleClose = null;
		});
		return this.consoleClose;
	}
	disconnect() {
		for (const client of this.clients.values()) client.close();
		this.clients.clear();
	}
}
