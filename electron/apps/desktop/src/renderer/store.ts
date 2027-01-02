import { create } from 'zustand';
import {
	brigadirBotId,
	defaultChatFont,
	defaultInterfaceFont,
	defaultModules,
	defaultTypography,
	selectLocale,
	type AgentTask,
	type BotPanelTab,
	type Appearance,
	type SlackInboxTarget,
	type WorkspaceSnapshot,
} from '@brigadir/core';
/** spec/todo-and-slack-inbox#slack-inbox-entry: what the Slack section's list shows — the folders, the people or the archive with a month open. */
export type SlackPlace =
	{ kind: 'inbox' } | { kind: 'people' } | { kind: 'archive'; month: string | null };
/** Opening the section shows the inbox. */
export const slackHome: SlackPlace = { kind: 'inbox' };
type State = {
	workspace: WorkspaceSnapshot | null;
	appearance: Appearance;
	error: boolean;
	selectedProject: string | null;
	/** Grows with every `selectProject`, so choosing the open project again is still a navigation (spec/tasks#new-task-page). */
	projectVisits: number;
	selectProject(id: string): void;
	selectedTask: { projectId: string; id: string } | null;
	load(): Promise<void>;
	setAppearance(value: Appearance): void;
	/** spec/pull-requests-and-ci#pr-agent: a PR's agent opens its PR; `full` — the agent's own files and changes. */
	selectTask(projectId: string, id: string, options?: { full?: boolean }): void;
	/** spec/tasks#quick-tasks: a repo's main tree is a hidden task record of the project; `scopeId` is the repo row it was opened from. */
	mainTree: { task: AgentTask; scopeId: string | null } | null;
	openMainTree(projectId: string, scopeId: string | null): Promise<AgentTask>;
	/** spec/notifications-slack-notes-and-schedules#notes: the Notes screen in the main area and the note it shows; null — the screen is closed. */
	notes: { note: string | null } | null;
	openNotes(note?: string | null): void;
	closeNotes(): void;
	/** spec/agents-and-providers#token-history: the Token usage page in the main area. */ spend: boolean;
	openSpend(): void;
	closeSpend(): void;
	/** spec/notifications-slack-notes-and-schedules#schedules: the Schedules section — the schedule its screen shows, or `all` for the table; null — closed. A run's
	 *  task opened from the history shows in the main area while the section stays (`openScheduleTask`). */
	schedules: { schedule: { projectId: string; id: string } | 'all' } | null;
	openSchedules(schedule?: { projectId: string; id: string } | 'all'): void;
	openScheduleTask(projectId: string, id: string): void;
	closeSchedules(): void;
	/** spec/settings-modules-and-onboarding#brigadir-chat-entry: the Brigadir section — its open chat (null — none, the example tiles) and a
	 *  message to send in a new chat (Search Everywhere's `Ask Brigadir`); null — the section is closed. `project` — the new chat is
	 *  that project's (spec/settings-modules-and-onboarding#project-chat). */
	brigadir: {
		/** spec/bots#section: the bot whose chat is open; `brigadir` — Brigadir. */
		bot: string;
		chat: string | null;
		ask?: string;
		/** spec/bots#ask-bot: what the composer of a new chat starts with. */ draft?: string;
		/** spec/bots#panel: the panel opens on this tab once (`Bot settings`, `Brigadir memory`); `lit` — the memory entry `Open memory` came for. */
		tab?: { tab: BotPanelTab; lit?: string | null; at: number };
		/** spec/bots#all-bots: the All bots column is open. */
		all?: boolean;
		/** spec/bots#case-page: the case in the main area, in place of a chat. */
		case?: string;
	} | null;
	openBrigadir(chat?: string | null, ask?: string): void;
	/** spec/coordinator#coordinator-view: the project's screen on its coordinator; `ask` — a message to send there, `task` — whose card to show. */
	coordinator: ({ project: string; at: number } & CoordinatorWants) | null;
	openCoordinator(project: string, wants?: CoordinatorWants): void;
	/** spec/bots#sidebar: a bot's chat (null — its first-chat screen), optionally with its panel on a tab. */
	openBot(bot: string, chat?: string | null, tab?: BotPanelTab, lit?: string | null): void;
	/** spec/bots#ask-bot: a new chat with the bot, with a task's or a PR's pill in the composer. */
	askBot(bot: string, pill: string): void;
	draftTaken(): void;
	openAllBots(): void;
	/** spec/bots#case-page: a case by its id. */
	openCase(id: string): void;
	/** spec/bots#memory: Brigadir with its panel on Memory. */
	openMemory(lit?: string | null): void;
	closeBrigadir(): void;
	/** spec/todo-and-slack-inbox#todo-entry: the Todo section — its open list (null — none); null — the section is closed. */
	todo: { list: string | null; focus?: { item: string; at: number } } | null;
	/** spec/todo-and-slack-inbox#todo-reminder: `item` — a reminder's banner or center row asks for that to-do. */
	openTodo(list?: string | null, item?: string): void;
	closeTodo(): void;
	/**
	 * spec/todo-and-slack-inbox#slack-inbox-entry: the Slack section — the list's place and what the reader shows (a conversation, a day's or a
	 * week's summary; null — nothing); null — closed. `openSlack()` keeps both; a new place with no `open` clears the reader.
	 */
	slack: { place: SlackPlace; open: SlackInboxTarget | null } | null;
	openSlack(place?: SlackPlace, open?: SlackInboxTarget | null): void;
	closeSlack(): void;
};
/** `matter` — the card of a bot's case to show, `draft` — the start of a message left in the composer. */
type CoordinatorWants = { ask?: string; task?: string; matter?: string; draft?: string };
let loadGeneration = 0;
/** Counts the appearances main published: a load that began before one must not put its older reading back. */
let appearancePublished = 0;
const texts = new WeakMap<object, string>();
const serialized = (task: object) => {
	let text = texts.get(task);
	if (text === undefined) {
		text = JSON.stringify(task);
		texts.set(task, text);
	}
	return text;
};
/** Unchanged tasks keep their previous objects, so memoized sidebar rows skip a reload that did not touch them. */
function shareTasks(
	previous: WorkspaceSnapshot | null,
	next: WorkspaceSnapshot
): WorkspaceSnapshot {
	if (!previous) return next;
	const known = new Map(previous.tasks.map((task) => [`${task.projectId}/${task.id}`, task]));
	return {
		...next,
		tasks: next.tasks.map((task) => {
			const old = known.get(`${task.projectId}/${task.id}`);
			return old && serialized(old) === serialized(task) ? old : task;
		}),
	};
}
/** Set by the window with the Pull requests section: opens the PR of a PR's agent; false — the task is no such agent. */
let openAgentPR: ((task: AgentTask) => boolean) | null = null;
export function setAgentPROpener(open: (task: AgentTask) => boolean) {
	openAgentPR = open;
	return () => {
		if (openAgentPR === open) openAgentPR = null;
	};
}
export const useWorkspace = create<State>((set, get) => ({
	workspace: null,
	appearance: {
		suggestNextPrompt: false,
		modules: { ...defaultModules },
		dark: false,
		accent: '',
		accentColor: 'system',
		locale: selectLocale(navigator.language),
		toolbarLabels: 'icons',
		interfaceFont: defaultInterfaceFont,
		chatFont: defaultChatFont,
		typography: defaultTypography,
		fonts: null,
		missingFonts: [],
		diffBase: 'task',
		notificationMode: 'needs-you',
		editing: { languageServers: true, closeBrackets: true, closeTags: true, callParens: true },
	},
	error: false,
	selectedTask: null,
	selectedProject: null,
	projectVisits: 0,
	mainTree: null,
	notes: null,
	spend: false,
	schedules: null,
	brigadir: null,
	todo: null,
	slack: null,
	selectProject: (id) =>
		set((state) => ({
			selectedProject: id,
			projectVisits: state.projectVisits + 1,
			selectedTask: null,
			mainTree: null,
			notes: null,
			spend: false,
			schedules: null,
			brigadir: null,
			todo: null,
			slack: null,
		})),
	coordinator: null,
	openCoordinator: (project, wants) => {
		get().selectProject(project);
		set({ coordinator: { project, at: Date.now(), ...wants } });
	},
	openBrigadir: (chat, ask) =>
		set((state) => ({
			brigadir: {
				bot: brigadirBotId,
				chat:
					chat === undefined
						? state.brigadir?.bot === brigadirBotId
							? state.brigadir.chat
							: null
						: chat,
				...(ask ? { ask } : {}),
			},
			todo: null,
			selectedTask: null,
			mainTree: null,
			notes: null,
			spend: false,
			schedules: null,
			slack: null,
		})),
	openBot: (bot, chat, tab, lit) =>
		set((state) => ({
			brigadir: {
				bot,
				chat:
					chat === undefined ? (state.brigadir?.bot === bot ? state.brigadir.chat : null) : chat,
				...(tab ? { tab: { tab, lit: lit ?? null, at: Date.now() } } : {}),
			},
			todo: null,
			selectedTask: null,
			mainTree: null,
			notes: null,
			spend: false,
			schedules: null,
			slack: null,
		})),
	askBot: (bot, pill) => {
		get().openBot(bot, null);
		set((state) => ({ brigadir: state.brigadir && { ...state.brigadir, draft: `${pill} ` } }));
	},
	draftTaken: () =>
		set((state) => {
			if (!state.brigadir?.draft) return {};
			const { draft: _taken, ...brigadir } = state.brigadir;
			return { brigadir };
		}),
	openAllBots: () =>
		set((state) => ({
			brigadir: { bot: state.brigadir?.bot ?? brigadirBotId, chat: null, all: true },
			todo: null,
			selectedTask: null,
			mainTree: null,
			notes: null,
			spend: false,
			schedules: null,
			slack: null,
		})),
	openCase: (id) =>
		set((state) => ({
			brigadir: { bot: state.brigadir?.bot ?? brigadirBotId, chat: null, case: id },
			todo: null,
			selectedTask: null,
			mainTree: null,
			notes: null,
			spend: false,
			schedules: null,
			slack: null,
		})),
	openMemory: (lit) =>
		set((state) => ({
			brigadir: {
				bot: brigadirBotId,
				chat: state.brigadir?.bot === brigadirBotId ? state.brigadir.chat : null,
				tab: { tab: 'memory', lit: lit ?? null, at: Date.now() },
			},
			todo: null,
			selectedTask: null,
			mainTree: null,
			notes: null,
			spend: false,
			schedules: null,
			slack: null,
		})),
	closeBrigadir: () => set({ brigadir: null }),
	openTodo: (list, item) =>
		set((state) => ({
			todo: {
				list: list === undefined ? (state.todo?.list ?? null) : list,
				...(item ? { focus: { item, at: Date.now() } } : {}),
			},
			selectedTask: null,
			mainTree: null,
			notes: null,
			spend: false,
			schedules: null,
			brigadir: null,
			slack: null,
		})),
	closeTodo: () => set({ todo: null }),
	openSlack: (place, open) =>
		set((state) => ({
			slack: {
				place: place ?? state.slack?.place ?? slackHome,
				open: open !== undefined ? open : place ? null : (state.slack?.open ?? null),
			},
			selectedTask: null,
			mainTree: null,
			notes: null,
			spend: false,
			schedules: null,
			brigadir: null,
			todo: null,
		})),
	closeSlack: () => set({ slack: null }),
	openNotes: (note) =>
		set((state) => ({
			notes: { note: note === undefined ? (state.notes?.note ?? null) : note },
			spend: false,
			selectedTask: null,
			mainTree: null,
			schedules: null,
			brigadir: null,
			todo: null,
			slack: null,
		})),
	closeNotes: () => set({ notes: null }),
	openSpend: () =>
		set({
			spend: true,
			selectedTask: null,
			mainTree: null,
			notes: null,
			schedules: null,
			brigadir: null,
			todo: null,
			slack: null,
		}),
	closeSpend: () => set({ spend: false }),
	openSchedules: (schedule) =>
		set((state) => ({
			schedules: { schedule: schedule ?? state.schedules?.schedule ?? 'all' },
			selectedTask: null,
			mainTree: null,
			notes: null,
			spend: false,
			brigadir: null,
			todo: null,
			slack: null,
		})),
	openScheduleTask: (projectId, id) =>
		set((state) => ({
			schedules: state.schedules ?? { schedule: 'all' },
			selectedProject: projectId,
			selectedTask: { projectId, id },
			mainTree: null,
			notes: null,
			spend: false,
			brigadir: null,
			todo: null,
			slack: null,
		})),
	closeSchedules: () => set({ schedules: null }),
	async openMainTree(projectId, scopeId) {
		const task = await window.brigadir.openMainTree(projectId);
		set({
			selectedProject: projectId,
			selectedTask: null,
			mainTree: { task, scopeId },
			notes: null,
			spend: false,
			schedules: null,
			brigadir: null,
			todo: null,
			slack: null,
		});
		return task;
	},
	async load() {
		const generation = ++loadGeneration,
			published = appearancePublished;
		set((state) => (state.error ? { error: false } : state));
		try {
			const [workspace, appearance] = await Promise.all([
				window.brigadir.readWorkspace(),
				window.brigadir.readAppearance(),
			]);
			if (generation !== loadGeneration) return;
			// An unchanged appearance keeps its identity so fonts and editors do not remeasure.
			set((state) => ({
				workspace: shareTasks(state.workspace, workspace),
				// spec/appearance#theme: an appearance published while this load ran is newer than what it read.
				appearance:
					published !== appearancePublished ||
					JSON.stringify(appearance) === JSON.stringify(state.appearance)
						? state.appearance
						: appearance,
				selectedTask: workspace.tasks.some(
					(task) =>
						task.id === state.selectedTask?.id && task.projectId === state.selectedTask.projectId
				)
					? state.selectedTask
					: null,
			}));
		} catch {
			if (generation === loadGeneration) set({ error: true });
		}
	},
	setAppearance: (appearance) => {
		appearancePublished++;
		const before = get().appearance.diffBase;
		set((state) =>
			JSON.stringify(appearance) === JSON.stringify(state.appearance) ? state : { appearance }
		);
		// spec/diff-and-review#diff-base: the sidebar totals and Unreviewed follow the base, so a switch re-reads the workspace.
		if (appearance.diffBase !== before) void get().load();
	},
	selectTask: (projectId, id, options) => {
		const task = get().workspace?.tasks.find(
			(item) => item.projectId === projectId && item.id === id
		);
		// spec/pull-requests-and-ci#pr-agent: a PR's agent is shown on its PR; `full` — its own files and changes.
		if (task && !options?.full && get().appearance.modules.pullRequests && openAgentPR?.(task))
			return;
		set({
			selectedProject: projectId,
			selectedTask: { projectId, id },
			mainTree: null,
			notes: null,
			spend: false,
			schedules: null,
			brigadir: null,
			todo: null,
			slack: null,
		});
	},
}));
