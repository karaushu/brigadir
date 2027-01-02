import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { TaskLabels } from './task-labels';
import type { Preparations } from './preparations';
import type { Boards } from './boards';
import { boardColumn, boardMove, type BoardColumn } from '@brigadir/core';
import { app, shell } from 'electron';
import { SessionStore, safePath, readWorkspace } from '@brigadir/persistence';
import {
	brigadirBotId,
	handRefusal,
	selectLocale,
	t,
	taskCount,
	fileCount,
	taskDescendants,
	taskMenuIcons,
	commandMenuIcons,
	projectMenuIcons,
	commandAccelerator,
	defaultKeymap,
	menuCommands,
	type KeymapSettings,
	stoppableStatuses,
	type TaskRowAction,
	type AgentTask,
	type TaskKey,
	type MessageKey,
	type Locale,
	type MenuIcon,
	type NativeMenuItem,
	type AutonomyLevel,
	type AutonomySettings,
	autonomyInProject,
	autonomyLevelLabel,
	autonomyPresets,
	autonomyTable,
	isMainTree,
	hasOpenPR,
	taskLaterLabel,
	taskLaterOffer,
	taskLaterTimes,
} from '@brigadir/core';
import { askBotItems } from './ask-bot-menu';
import type { ClientUi } from './client-ui';
import type { Client } from './clients';
import type { Sessions } from './sessions';
import type { Files } from './files';
import type { Browsers } from './browser';
import type { LaunchQueue } from './launch-queue';
import type { Goals } from './goals';
import type { TaskOrder } from './task-order';
import type { TaskArchives } from './task-archive';
import type { TaskLaterStore } from './task-later';
import { personMoveRefusal } from './move-worktree';
const name = (key: TaskKey) => `${key.projectId}/${key.id}`;
export class SidebarMenus {
	labels?: TaskLabels;
	boards?: Boards;
	preparations?: Preparations;
	archives?: TaskArchives;
	/** spec/coordinator#task-order: a backlog task that starts after another one. */
	order?: Pick<TaskOrder, 'set'>;
	/** spec/coordinator#goals: the task's menu puts it in a goal of its project or takes it out. */
	goals?: Pick<Goals, 'list' | 'toggle'>;
	/** spec/notifications-slack-notes-and-schedules#schedules: whether the schedules module is on — the task menu then offers `Repeat`. */
	schedules: () => boolean = () => false;
	/** spec/autonomy#task-level: the global level the task menu's `As in Settings` names, and the one command that changes a task's or a project's level. */
	autonomy?: {
		settings(): Pick<AutonomySettings, 'level' | 'custom' | 'projects'>;
		set(target: TaskKey | { projectId: string }, level: AutonomyLevel | null): Promise<unknown>;
	};
	/** spec/tasks#task-later: put a task off and bring it back; `merges` — the Pull requests module is on, so a merge is noticed. */
	later?: Pick<TaskLaterStore, 'decorate' | 'set' | 'wake'>;
	merges: () => boolean = () => false;
	/** The applied keymap: an item shows the key the menu bar has for its command on this platform. */
	keymap: () => KeymapSettings = () => defaultKeymap;
	private removing = new Set<string>();
	constructor(
		readonly dataDir: string | undefined,
		readonly ui: ClientUi,
		readonly sessions: Sessions,
		readonly files: Files,
		readonly browsers: Browsers,
		readonly launches: LaunchQueue,
		readonly settle: () => Promise<unknown>,
		readonly locale: () => Locale = () => selectLocale(app.getLocale())
	) {}
	busy(target: unknown) {
		if (typeof target === 'string') return this.removing.has(target);
		if (target && typeof target === 'object' && 'projectId' in target && 'id' in target) {
			const key = target as TaskKey;
			return this.removing.has(key.projectId) || this.removing.has(name(key));
		}
		return false;
	}
	/**
	 * `icons`: the menu's glyph per item id (spec/search-menus-and-commands#menu-glyphs). `accelerator` only shows the menu-bar shortcut beside the item
	 * (spec/tasks#archive: «Archive ⌃⌘A»), read from the keymap; the menu bar owns the key. `copy` and `reveal` finish where the menu shows (spec/remote-access-and-mobile#client-ui-seam):
	 * the clipboard of the machine the person sits at, the file manager only on this machine.
	 */
	private shortcut(id: string): { accelerator?: string } {
		const command = menuCommands.find((item) => item.id === id),
			key = command && commandAccelerator(command, this.keymap());
		return key ? { accelerator: key } : {};
	}
	private choose(
		client: Client,
		items: ({
			id: string;
			label: MessageKey;
			enabled?: boolean;
			accelerator?: string;
			sublabel?: MessageKey;
			copy?: string;
			reveal?: string;
			/** Already in the interface language: a submenu's items name things, like `As in Settings · Medium`. */
			submenu?: (NativeMenuItem | null)[];
		} | null)[],
		icons: Readonly<Record<string, MenuIcon>>
	) {
		const locale = this.locale();
		return this.ui.menu(
			client,
			items.map((item) =>
				item
					? {
							id: item.id,
							label: t(locale, item.label),
							...(icons[item.id] ? { icon: icons[item.id] } : {}),
							enabled: item.enabled ?? true,
							...(item.accelerator ? { accelerator: item.accelerator } : {}),
							...(item.sublabel ? { sublabel: t(locale, item.sublabel) } : {}),
							...(item.copy !== undefined ? { copy: item.copy } : {}),
							...(item.reveal !== undefined ? { reveal: item.reveal } : {}),
							...(item.submenu ? { submenu: item.submenu } : {}),
						}
					: null
			)
		);
	}
	async task(
		key: TaskKey,
		client: Client
	): Promise<
		| 'open'
		| 'edit'
		| 'rename'
		| 'relay'
		| 'duplicate'
		| 'repeat'
		| 'diff'
		| 'deleted'
		| 'archived'
		| 'restored'
		| `ask:${string}`
		| 'move'
		| 'later'
		| null
	> {
		const store = await SessionStore.at(this.dataDir),
			stored = await store.task(key);
		if (stored.archived) return this.archivedTask(key, stored, client);
		const task = this.labels ? await this.labels.task(stored) : stored,
			session = await this.sessions.activity(key),
			connected = session.connected;
		// spec/tasks#archive: Archive is there for every task, inactive while an agent works in it or its crew.
		const archivable = this.archives ? await this.archives.can(key) : false;
		const moves: ({ id: string; label: MessageKey; enabled?: boolean } | null)[] = this.boards
			? (['backlog', 'progress', 'completed'] as BoardColumn[])
					.filter((column) => boardMove(boardColumn(task.status), column))
					.map((column) => ({
						id: `move:${column}`,
						label:
							column === 'backlog'
								? 'Add to backlog'
								: column === 'completed'
									? 'Mark completed'
									: task.status === 'backlog'
										? 'Start task'
										: 'Move to in progress',
					}))
			: [];
		const bots = stored.crewTaskId ? [] : ((await this.boards?.bots?.list().catch(() => [])) ?? []),
			asks = askBotItems(this.locale(), bots, key.projectId);
		// spec/bots#hand-task: a backlog task goes to a bot from the menu as by a drop; a bot that cannot take it says why.
		const hands =
			task.status === 'backlog'
				? bots
						.filter((bot) => bot.id !== brigadirBotId)
						.map((bot): NativeMenuItem => {
							const refusal = handRefusal(stored, bot);
							return {
								id: `hand:${bot.id}`,
								label: bot.name,
								enabled: !refusal,
								...(refusal ? { sublabel: t(this.locale(), refusal) } : {}),
							};
						})
				: [];
		// spec/crew#auto-dismiss: a worker of an Auto task can be dismissed from its row; the Auto task's host does it.
		const autoCrew =
			stored.crewTaskId && stored.status !== 'completed'
				? await store
						.task({ projectId: key.projectId, id: stored.crewTaskId })
						.then((owner) => (owner.auto ? owner : null))
						.catch(() => null)
				: null;
		// spec/tasks#move-to-worktree: one rule with the host; a refusal stays visible as the item's second line.
		const moveRefused = await personMoveRefusal(store, key, stored, this.launches.isQueued(key));
		// spec/autonomy#task-level: a GUI task outside the main tree has a level of its own; a crew member runs at its crew's, and a
		// read-only agent (a checker's role) at Off (spec/autonomy#levels).
		const autonomy =
			this.autonomy &&
			task.transport !== 'terminal' &&
			!isMainTree(key) &&
			!stored.crewTaskId &&
			!stored.readOnlyAgent
				? this.autonomyMenu(
						autonomyInProject(this.autonomy.settings(), key.projectId),
						stored.autonomy ?? null,
						'As in Settings · {level}',
						stored.launch ? stored.launch.scopes.some((scope) => scope.name === '.') : true
					)
				: null;
		const goals: NativeMenuItem[] =
			this.goals && !stored.crewTaskId && !isMainTree(key)
				? (await this.goals.list(key.projectId).catch(() => [])).map((goal) => ({
						id: `goal:${goal.id}`,
						label: goal.title,
						checked: goal.tasks.some((item) => item.id === key.id),
					}))
				: [];
		// spec/tasks#task-later: read with the whole workspace, a crew's worker may be the one who waits.
		const laterOffer =
				this.later && !isMainTree(key)
					? await this.sessions
							.workspace()
							.then((workspace) => this.later!.decorate(workspace))
							.then(({ tasks }) => {
								const found = tasks.find((item) => name(item) === name(key));
								return found ? taskLaterOffer(found, tasks) : null;
							})
							.catch(() => null)
					: null,
			laterTimes = laterOffer === 'offer' ? taskLaterTimes() : [];
		const canContinue =
			Boolean(task.provider) &&
			!connected &&
			!this.launches.isQueued(key) &&
			!['preparing', 'backlog', 'rate-limited'].includes(task.status);
		const action = await this.choose(
			client,
			[
				{ id: 'open', label: 'Open task' },
				null,
				...(canContinue
					? [
							{
								id: 'resume',
								label: session.started
									? ('Continue with a new agent' as const)
									: ('Start task' as const),
							},
						]
					: []),
				...(task.status !== 'backlog' && task.status !== 'preparing'
					? [{ id: 'relay', label: 'Continue in a new task' as const }]
					: []),
				null,
				{ id: 'duplicate', label: 'Duplicate task' },
				...(this.schedules() ? [{ id: 'repeat', label: 'Repeat' as const }] : []),
				{ id: 'diff', label: 'Show task diff' },
				null,
				...(task.status === 'backlog' && !task.hasStarted
					? [{ id: 'edit', label: 'Edit task' as const }]
					: []),
				...moves,
				...(this.order && task.status === 'backlog' && task.after
					? [{ id: 'unwait', label: 'Do not wait for another task' as const }]
					: []),
				...(goals.length ? [{ id: 'goal', label: 'Goal' as const, submenu: goals }] : []),
				...(hands.length ? [{ id: 'hand', label: 'Hand to a bot' as const, submenu: hands }] : []),
				...(asks.length ? [{ id: 'ask', label: 'Ask a bot' as const, submenu: asks }] : []),
				...(this.labels
					? [
							{ id: 'rename', label: 'Rename task' as const },
							{ id: 'pin', label: task.pinned ? ('Unpin task' as const) : ('Pin task' as const) },
						]
					: []),
				...(laterOffer === 'offer'
					? [
							{
								id: 'later',
								label: 'Snooze' as const,
								submenu: [
									...laterTimes.map(({ choice, at }) => ({
										id: `later:${choice}`,
										label: taskLaterLabel(this.locale(), choice, at),
									})),
									...(this.merges() && hasOpenPR(stored)
										? [null, { id: 'later:merge', label: taskLaterLabel(this.locale(), 'merge') }]
										: []),
								],
							},
						]
					: []),
				...(laterOffer === 'on' ? [{ id: 'wake', label: 'Bring back' as const }] : []),
				{ id: 'copy', label: 'Copy task title', copy: task.title },
				...(moveRefused === 'worktree'
					? []
					: [
							{
								id: 'move-worktree',
								label: 'Move to a worktree' as const,
								enabled: moveRefused === null,
								...(moveRefused ? { sublabel: moveRefused } : {}),
							},
						]),
				...(autonomy ? [{ id: 'autonomy', label: 'Autonomy' as const, submenu: autonomy }] : []),
				...(connected || stoppableStatuses.includes(task.status) || this.launches.isQueued(key)
					? [{ id: 'stop', label: 'Stop' as const }]
					: []),
				...(autoCrew ? [{ id: 'dismiss', label: 'Dismiss worker' as const }] : []),
				null,
				...(this.archives
					? [
							{
								id: 'archive',
								label: 'Archive' as const,
								enabled: archivable,
								...this.shortcut('archive-task'),
							},
						]
					: []),
				{ id: 'delete', label: 'Delete task' },
			],
			taskMenuIcons
		);
		if (action === 'archive') {
			await this.archives!.archive(key);
			return 'archived';
		}
		if (action === 'duplicate' || action === 'diff' || action === 'repeat') return action;
		if (action?.startsWith('ask:')) return action as `ask:${string}`;
		if (action === 'rename') return 'rename';
		if (action === 'pin') return this.act(key, task.pinned ? 'unpin' : 'pin', client);
		if (action === 'wake') return this.act(key, 'wake', client);
		if (action?.startsWith('later:')) {
			const choice = action.slice(6),
				at = laterTimes.find((item) => item.choice === choice)?.at;
			if (at === undefined && choice !== 'merge') return null;
			await this.later!.set(key, {
				until: at === undefined ? null : new Date(at).toISOString(),
				from: (await store.task(key)).status,
			});
			return 'later';
		}
		if (action === 'relay') return 'relay';
		if (action === 'edit') return 'edit';
		if (action === 'unwait') {
			await this.order!.set(key, null);
			return null;
		}
		if (action?.startsWith('move:')) {
			await this.boards!.move(key, action.slice(5) as BoardColumn);
			return null;
		}
		if (action?.startsWith('goal:')) {
			await this.goals!.toggle(key, stored.title, action.slice(5));
			return null;
		}
		if (action?.startsWith('hand:')) {
			await this.boards!.hand(key, action.slice(5));
			return null;
		}
		if (action === 'open') return 'open';
		if (action === 'move-worktree') return 'move';
		if (action?.startsWith('autonomy:') && this.autonomy) {
			const level = action.slice(9);
			await this.autonomy.set(key, level === 'settings' ? null : (level as AutonomyLevel));
			return null;
		}
		if (action === 'dismiss' && autoCrew) {
			await this.sessions.command(autoCrew, { kind: 'dismissWorker', taskId: key.id });
			return null;
		}
		if (action === 'resume') {
			const current = await store.task(key);
			if (
				(await this.sessions.connected(key)) ||
				this.launches.isQueued(key) ||
				['preparing', 'backlog', 'rate-limited'].includes(current.status)
			)
				throw new Error('Task state changed');
			await this.launches.request(key);
			return 'open';
		}
		if (action === 'stop' || action === 'delete') return this.act(key, action, client);
		return null;
	}
	/** spec/tasks#row-actions: the menu's actions that main runs itself, from the menu and from the buttons beside a row. */
	async act(
		key: TaskKey,
		action: TaskRowAction,
		client: Client
	): Promise<'deleted' | 'archived' | null> {
		if (action === 'pin' || action === 'unpin') {
			await this.labels?.pin(key, action === 'pin');
			return null;
		}
		if (action === 'wake') {
			await this.later?.wake(key);
			return null;
		}
		if (action === 'delete') {
			const archivable = this.archives ? await this.archives.can(key) : false,
				removed = await this.remove(client, key.projectId, key, true, false, false, archivable);
			if (removed === 'archive') {
				await this.archives!.archive(key);
				return 'archived';
			}
			return removed ? 'deleted' : null;
		}
		const store = await SessionStore.at(this.dataDir),
			task = await store.task(key),
			{ connected } = await this.sessions.activity(key);
		// The row may be behind: a turn that ended meanwhile has nothing to stop, and the task keeps its status.
		if (!connected && !stoppableStatuses.includes(task.status) && !this.launches.isQueued(key))
			return null;
		if (await this.preparations?.cancel(key)) return null;
		if (!(await this.launches.dequeue(key))) {
			if (connected && task.transport !== 'terminal')
				await this.sessions.command(key, { kind: 'pausePromptQueue' });
			await this.sessions.stopForRemoval(key);
			await store.setStatus(key, 'interrupted');
		}
		return null;
	}
	/**
	 * spec/autonomy#project-level: the project's menu has the same list under `As for all projects · <level>`.
	 * spec/autonomy#task-level: `As in Settings · <level>`, then the levels (Custom once the table exists), as radio items: the task's own is chosen.
	 * spec/autonomy#worktree: without a git repository a level whose pull request is the agent's is disabled with the reason.
	 * One radio group, no separator: Electron makes each run of radio items between separators a group and checks one in each.
	 */
	private autonomyMenu(
		global: Pick<AutonomySettings, 'level' | 'custom'>,
		own: AutonomyLevel | null,
		follow: 'As in Settings · {level}' | 'As for all projects · {level}',
		git: boolean
	): NativeMenuItem[] {
		const locale = this.locale(),
			levels: AutonomyLevel[] = global.custom
				? [...autonomyPresets, 'custom']
				: [...autonomyPresets];
		return [
			{
				id: 'autonomy:settings',
				label: t(locale, follow).replace(
					'{level}',
					t(
						locale,
						autonomyLevelLabel[global.level === 'custom' && !global.custom ? 'off' : global.level]
					)
				),
				icon: 'gauge',
				checked: own === null,
				radio: true,
			},
			...levels.map((level) => {
				const blocked = !git && autonomyTable(level, global.custom).pullRequest === 'agent';
				return {
					id: `autonomy:${level}`,
					label: t(locale, autonomyLevelLabel[level]),
					checked: own === level,
					radio: true,
					...(blocked ? { enabled: false, sublabel: t(locale, 'Needs a Git repository.') } : {}),
				};
			}),
		];
	}
	/** spec/tasks#archive: the menu of an archive row: open, restore, the diff, the title, delete. */
	private async archivedTask(
		key: TaskKey,
		task: AgentTask,
		client: Client
	): Promise<'open' | 'diff' | 'deleted' | 'restored' | null> {
		const action = await this.choose(
			client,
			[
				{ id: 'open', label: 'Open task' },
				{ id: 'restore', label: 'Restore from archive' },
				null,
				{ id: 'diff', label: 'Show task diff' },
				{ id: 'copy', label: 'Copy task title', copy: task.title },
				null,
				{ id: 'delete', label: 'Delete task' },
			],
			taskMenuIcons
		);
		if (action === 'open' || action === 'diff') return action;
		if (action === 'restore') {
			await this.archives?.restore(key);
			return 'restored';
		}
		if (action === 'delete' && (await this.remove(client, key.projectId, key))) return 'deleted';
		return null;
	}
	/**
	 * spec/tasks#archive-window: the Archive window asked already in its own dialog, which named the uncommitted files too.
	 * One task that cannot be deleted stays in the archive; the rest are still deleted.
	 */
	async deleteArchived(
		keys: readonly TaskKey[],
		client: Client
	): Promise<{ removed: number; failed: number }> {
		const store = await SessionStore.at(this.dataDir);
		let removed = 0,
			failed = 0;
		for (const key of keys) {
			// A crew worker deleted along with its lead is already gone: nothing failed.
			const task = await store.task(key).catch(() => null);
			if (!task?.archived) continue;
			try {
				if (await this.remove(client, key.projectId, key, false, false, true)) removed++;
			} catch (error) {
				failed++;
				console.warn('Archive: could not delete a task', key, error);
			}
		}
		return { removed, failed };
	}
	/** spec/search-menus-and-commands#project-commands: the right-click menu of a command row; the set stays the same, what does not apply is disabled. */
	async command(
		state: {
			running: boolean;
			shown: boolean;
			port: boolean;
		},
		client: Client
	): Promise<
		'run' | 'stop' | 'restart' | 'show' | 'open' | 'edit' | 'duplicate' | 'delete' | null
	> {
		return (await this.choose(
			client,
			[
				state.running ? { id: 'stop', label: 'Stop' } : { id: 'run', label: 'Run' },
				{ id: 'restart', label: 'Restart', enabled: state.running },
				{ id: 'show', label: 'Show in console', enabled: state.shown },
				{ id: 'open', label: 'Open in browser', enabled: state.port },
				null,
				{ id: 'edit', label: 'Edit (action)' },
				{ id: 'duplicate', label: 'Duplicate' },
				{ id: 'delete', label: 'Delete' },
			],
			commandMenuIcons
		)) as 'run' | 'stop' | 'restart' | 'show' | 'open' | 'edit' | 'duplicate' | 'delete' | null;
	}
	async project(
		id: string,
		client: Client
	): Promise<
		| 'new-task'
		| 'terminal-chats'
		| 'coordinator'
		| 'main-tree'
		| 'knowledge'
		| 'icon'
		| 'review-notes'
		| 'removed'
		| null
	> {
		const project = await (await SessionStore.at(this.dataDir)).project(id);
		const action = await this.choose(
			client,
			[
				{ id: 'new-task', label: 'New task' },
				// spec/tasks#terminal-chats
				{ id: 'terminal-chats', label: 'Conversations from the terminal' },
				// spec/coordinator#coordinator-view
				{ id: 'coordinator', label: 'Coordinator' },
				// spec/task-window#repo-line: the main tree's way in; the sidebar has no Repos block.
				{ id: 'main-tree', label: 'Open main tree' },
				{ id: 'knowledge', label: 'Project knowledge' },
				// spec/sidebar#project-groups: the picker from the menu too, not only from the icon.
				{ id: 'icon', label: 'Project icon' },
				// spec/pull-requests-and-ci#review-notes
				{ id: 'review-notes', label: 'Review notes' },
				...(this.autonomy
					? [
							{
								id: 'autonomy',
								label: 'Autonomy' as const,
								submenu: this.autonomyMenu(
									this.autonomy.settings(),
									this.autonomy.settings().projects?.[id] ?? null,
									'As for all projects · {level}',
									await stat(join(project.path, '.git')).then(
										() => true,
										() => false
									)
								),
							},
						]
					: []),
				{ id: 'finder', label: 'Reveal in Finder', reveal: project.path },
				{ id: 'copy', label: 'Copy path', copy: project.path },
				null,
				{ id: 'remove', label: 'Remove project' },
			],
			projectMenuIcons
		);
		if (
			action === 'new-task' ||
			action === 'terminal-chats' ||
			action === 'coordinator' ||
			action === 'main-tree' ||
			action === 'knowledge' ||
			action === 'icon' ||
			action === 'review-notes'
		)
			return action;
		if (action?.startsWith('autonomy:') && this.autonomy) {
			const level = action.slice(9);
			await this.autonomy.set(
				{ projectId: id },
				level === 'settings' ? null : (level as AutonomyLevel)
			);
			return null;
		}
		if (action === 'remove' && (await this.remove(client, id))) return 'removed';
		return null;
	}
	/** Card trash (spec/projects-and-board#board): one visible task, no question, the same removal as the sidebar. */
	removeTask(key: TaskKey, client: Client) {
		return this.remove(
			client,
			key.projectId,
			{ projectId: key.projectId, id: key.id },
			false,
			true
		);
	}
	/** Header trash: one dialog names the count and the consequence, then removes every listed task. */
	async clearCompleted(tasks: TaskKey[], client: Client): Promise<number> {
		if (!tasks.length) return 0;
		const locale = this.locale();
		const all = (await readWorkspace(this.dataDir ? { dataDir: this.dataDir } : {})).tasks,
			workers = tasks.flatMap((task) => taskDescendants(task, all));
		const { uncommitted } = await this.worktreeLoss([...tasks, ...workers]);
		const answer = await this.ui.ask(client, {
			type: 'warning',
			message: `${t(locale, 'Clear the list')} ${taskCount(locale, tasks.length)}`,
			detail: [
				t(locale, 'Their worktrees and diff snapshots are removed with them.'),
				...(workers.length
					? [t(locale, 'Crew workers are deleted too: {n}.').replace('{n}', String(workers.length))]
					: []),
				...(uncommitted
					? [
							t(locale, 'Uncommitted changes in worktrees will be lost: {files}.').replace(
								'{files}',
								fileCount(locale, uncommitted)
							),
						]
					: []),
				t(
					locale,
					'Local history will move to Trash. Repository files will stay in place. Running agents and terminals will stop.'
				),
			].join('\n'),
			buttons: [t(locale, 'Cancel'), t(locale, 'Clear the list')],
			defaultId: 0,
			cancelId: 0,
			danger: 1,
		});
		if (answer !== 1) return 0;
		let removed = 0;
		for (const task of tasks) {
			if ((await (await SessionStore.at(this.dataDir)).task(task)).status !== 'completed') continue;
			if (
				await this.remove(
					client,
					task.projectId,
					{ projectId: task.projectId, id: task.id },
					false,
					true,
					true
				)
			)
				removed++;
		}
		return removed;
	}
	/** Header archive button of the Completed column: one dialog, then every task that can go to the archive does; nothing is deleted. */
	async archiveCompleted(tasks: TaskKey[], client: Client): Promise<number> {
		if (!this.archives || !tasks.length) return 0;
		const locale = this.locale(),
			ready: TaskKey[] = [];
		for (const task of tasks)
			if (await this.archives.can(task)) ready.push({ projectId: task.projectId, id: task.id });
		if (!ready.length) return 0;
		const answer = await this.ui.ask(client, {
			type: 'question',
			message: `${t(locale, 'Archive the list')} ${taskCount(locale, ready.length)}`,
			detail: t(locale, 'Archive hides the tasks and deletes nothing.'),
			buttons: [t(locale, 'Cancel'), t(locale, 'Archive')],
			defaultId: 1,
			cancelId: 0,
			danger: null,
		});
		if (answer !== 1) return 0;
		let archived = 0;
		for (const task of ready) {
			try {
				await this.archives.archive(task);
				archived++;
			} catch {}
		}
		return archived;
	}
	/** spec/tasks#delete-task: whether any of these tasks has a worktree, and how many uncommitted files removing them loses. */
	private async worktreeLoss(tasks: readonly TaskKey[]) {
		let worktree = false,
			uncommitted = 0;
		for (const task of tasks) {
			const count = await this.preparations?.uncommitted(task).catch(() => null);
			if (count === null || count === undefined) continue;
			worktree = true;
			uncommitted += count;
		}
		return { worktree, uncommitted };
	}
	/** `asked`: the caller's own dialog already named the uncommitted worktree changes (Clear the list). */
	/** `offerArchive` (spec/tasks#archive): the sheet adds Archive as its default button; choosing it returns 'archive' and removes nothing. */
	private async remove(
		client: Client,
		projectId: string,
		key?: TaskKey,
		confirm = true,
		completedOnly = false,
		asked = false,
		offerArchive = false
	): Promise<boolean | 'archive'> {
		if (this.busy(key ?? projectId)) throw new Error('Removal is in progress');
		// A project lock also covers new tasks and all of its existing task commands.
		const lock = projectId;
		let locked = false;
		try {
			const store = await SessionStore.at(this.dataDir),
				project = await store.project(projectId),
				task = key ? await store.task(key) : null;
			const workspace = await readWorkspace({
				...(this.dataDir ? { dataDir: this.dataDir } : {}),
				includeMainTrees: true,
			});
			if (workspace.issues.some((issue) => issue.path.includes(projectId)))
				throw new Error('Project data could not be read');
			// spec/tasks#delete-task: a task takes its crew workers and every task under it along.
			const withDescendants = (all: readonly AgentTask[]) =>
				key
					? [
							...all.filter((item) => item.projectId === key.projectId && item.id === key.id),
							...taskDescendants(key, all),
						]
					: all.filter((item) => item.projectId === projectId);
			let tasks = withDescendants(workspace.tasks);
			if (key && !tasks.some((item) => item.id === key.id))
				tasks = [await store.task(key), ...tasks];
			const locale = this.locale();
			const dirty = tasks.flatMap((task) => this.files.taskUnsavedPaths(task)),
				workers = key ? tasks.length - 1 : 0,
				loss = await this.worktreeLoss(tasks);
			const answer =
				confirm || dirty.length > 0 || (!asked && loss.uncommitted > 0)
					? await this.ui.ask(client, {
							type: 'warning',
							message: `${t(locale, key ? 'Delete task' : 'Remove project')} ${task?.title ?? project.name}`,
							detail: [
								...(loss.worktree
									? [t(locale, 'Task worktrees will be removed; branches stay.')]
									: []),
								...(workers
									? [
											t(locale, 'Crew workers are deleted too: {n}.').replace(
												'{n}',
												String(workers)
											),
										]
									: []),
								...(loss.uncommitted
									? [
											t(locale, 'Uncommitted changes in worktrees will be lost: {files}.').replace(
												'{files}',
												fileCount(locale, loss.uncommitted)
											),
										]
									: []),
								t(
									locale,
									'Local history will move to Trash. Repository files will stay in place. Running agents and terminals will stop.'
								),
								...(dirty.length ? [t(locale, 'There are unsaved changes.'), ...dirty] : []),
								...(offerArchive ? [t(locale, 'Archive hides the task and deletes nothing.')] : []),
							].join('\n'),
							// spec/tasks#archive: Archive first and default (↩), Delete in the middle at index 1 as before, Cancel last.
							buttons: offerArchive
								? [t(locale, 'Archive'), t(locale, 'Delete task'), t(locale, 'Cancel')]
								: [t(locale, 'Cancel'), t(locale, key ? 'Delete task' : 'Remove project')],
							defaultId: 0,
							cancelId: offerArchive ? 2 : 0,
							danger: 1,
						})
					: 1;
			if (offerArchive && answer === 0) return 'archive';
			if (answer !== 1) return false;
			if (this.removing.has(lock)) throw new Error('Removal is in progress');
			this.removing.add(lock);
			locked = true;
			if (tasks.some((task) => this.boards?.isChanging(task)))
				throw new Error('A task is changing');
			if (completedOnly && key && (await store.task(key)).status !== 'completed') return false;
			{
				const latest = await readWorkspace({
					...(this.dataDir ? { dataDir: this.dataDir } : {}),
					includeMainTrees: true,
				});
				if (latest.issues.some((issue) => issue.path.includes(projectId)))
					throw new Error('Project data could not be read');
				const current = withDescendants(latest.tasks);
				tasks =
					key && !current.some((item) => item.id === key.id)
						? [await store.task(key), ...current]
						: current;
			}
			if (
				tasks
					.flatMap((task) => this.files.taskUnsavedPaths(task))
					.some((path) => !dirty.includes(path))
			)
				throw new Error('Unsaved files changed during confirmation');
			await this.settle();
			for (const task of tasks) {
				await this.preparations?.cancel(task);
				await this.launches.dequeue(task);
				await this.sessions.stopForRemoval(task);
			}
			for (const task of tasks) {
				await this.browsers.command(task, { kind: 'discard' });
				await this.preparations?.remove(task);
			}
			await this.settle();
			if (key) for (const task of tasks) await shell.trashItem(await store.taskDir(task));
			else await shell.trashItem(await safePath(store.root, 'projects', projectId));
			for (const task of tasks) this.files.forgetTask(task);
			return true;
		} finally {
			if (locked) this.removing.delete(lock);
		}
	}
}
