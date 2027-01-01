import { isNotionId } from './trigger-sources';
import {
	isReviewerSettings,
	reviewActions,
	type SupervisionAction,
	type ReviewerRow,
	type ReviewerSettings,
} from './pr-reviewer';
import { isTriggerCommand, type TriggerCommand, type TriggerView } from './bot-triggers';
import { isSlackMemberId } from './slack';
import { isHelperRun, type HelperRun } from './settings';
import {
	isProjectIcon,
	isProjectIconPick,
	type ProjectIcon,
	type ProjectIconPick,
} from './project-icon';
import { isBrigadirChatMeta, type BrigadirChatMeta } from './brigadir-chat';
import type { Matter } from './matters';
import { isId, isRecord } from './workspace';
import type { TaskKey } from './session';

/**
 * spec/bots#concept: a bot is a named Brigadir — a chat agent with its own name, icon, instructions, projects, agent, permissions,
 * triggers and memory. Brigadir is the bot every installation has (`brigadir`); it cannot be deleted.
 */
export const brigadirBotId = 'brigadir';
/** spec/bots#permissions: what the bot may do on its own, lowest first. */
export const botPermissionLevels = ['read', 'tasks', 'post'] as const;
export type BotPermissions = (typeof botPermissionLevels)[number];
/** spec/bots#trust: the actions a bot may take, each with its own leave. */
export const botActs = ['hand', 'tasks', 'steer', 'posts', 'dms'] as const;
export type BotAct = (typeof botActs)[number];
export const botLeaves = ['never', 'ask', 'auto'] as const;
export type BotLeave = (typeof botLeaves)[number];
export type BotTrust = Partial<Record<BotAct, BotLeave>>;
const levelTrust: Record<BotPermissions, Record<BotAct, BotLeave>> = {
	read: { hand: 'auto', tasks: 'never', steer: 'never', posts: 'ask', dms: 'never' },
	tasks: { hand: 'auto', tasks: 'auto', steer: 'auto', posts: 'ask', dms: 'ask' },
	post: { hand: 'auto', tasks: 'auto', steer: 'auto', posts: 'auto', dms: 'auto' },
};
/** What the bot may do: its own leave for the action, else what its level gives. */
export const botLeave = (bot: Pick<Bot, 'permissions' | 'trust'>, act: BotAct): BotLeave =>
	bot.trust?.[act] ?? levelTrust[bot.permissions][act];
/** A message to a running task and a case for the coordinator have nothing to hold them for an answer, so they have no `ask`. */
export const actLeaves = (act: BotAct): readonly BotLeave[] =>
	act === 'steer' || act === 'hand' ? ['never', 'auto'] : botLeaves;
/** spec/bots#daily-limits: what a bot may do in a day without asking; null — no limit. */
export const botLimitKinds = ['tasks', 'posts', 'hands'] as const;
export type BotLimitKind = (typeof botLimitKinds)[number];
export type BotDailyLimits = Partial<Record<BotLimitKind, number | null>>;
export const defaultDailyLimits: Record<BotLimitKind, number> = {
	tasks: 20,
	posts: 50,
	hands: 10,
};
export const dailyLimit = (bot: Pick<Bot, 'limits'>, kind: BotLimitKind): number | null =>
	bot.limits?.[kind] === undefined ? defaultDailyLimits[kind] : bot.limits[kind];
export const botPanelTabs = ['overview', 'trust', 'triggers', 'memory', 'settings'] as const;
export type BotPanelTab = (typeof botPanelTabs)[number];
/** spec/bots#main-area: the panel's width — 320–500, 400 by default. */
export const botPanelWidth = { min: 320, max: 500, default: 400 } as const;
/** spec/bots#sidebar: what the section's list shows; Brigadir's panel keeps the choice. */
export const botLists = ['cases', 'bots'] as const;
export type BotList = (typeof botLists)[number];
export type BotPanel = { width: number; open: boolean; tab: BotPanelTab; list?: BotList };
/** spec/bots#slack: `brigadir` — through Brigadir's app (the default); `own` — the bot's own Slack app. */
export const botSlackSteps = [
	'create',
	'install',
	'approval',
	'bot',
	'app',
	'member',
	'done',
] as const;
export type BotSlackState = 'Listening' | 'Connecting' | 'Offline' | 'Paused' | 'Access lost';
export type BotSlackIssue =
	| 'refused'
	| 'permissions'
	| 'workspace'
	| 'app'
	| 'unreachable'
	| 'member'
	| 'duplicate'
	| 'failed';
export type BotSlackView = {
	state: BotSlackState;
	enabled: boolean;
	checking?: boolean;
	issue?: BotSlackIssue;
	conflict?: string;
	replace?: 'bot' | 'app';
};
export type BotSlack = {
	step?: (typeof botSlackSteps)[number];
	deferred?: boolean;
	teamId?: string;
	appId?: string;
	mode: 'brigadir' | 'own';
	handle?: string;
	team?: string;
	memberId?: string;
};
export const botTemplateIds = [
	'blank',
	'prReviewer',
	'ciWatcher',
	'dailyStandup',
	'releaseNotes',
	'docsUpkeep',
	'notionTriage',
] as const;
export type BotTemplateId = (typeof botTemplateIds)[number];
export const botLimits = { name: 40, instructions: 8000, projects: 64, people: 64 } as const;
/** spec/bots#storage: `~/.brigadir/bots/<id>/bot.json` (rule 10). Brigadir keeps its panel, visit, pause and fold state. */
export const overviewSections = [
	'needs',
	'bots',
	'activity',
	'progress',
	'waiting',
	'done',
	'suggestions',
	'triggers',
] as const;
export type OverviewSection = (typeof overviewSections)[number];
type Folded = Partial<Record<OverviewSection, string[]>>;
function readFolds(value: unknown): Folded {
	const folds: Folded = {};
	if (isRecord(value))
		for (const key of overviewSections) {
			const ids = value[key];
			if (isIds(ids, 1000)) folds[key] = ids;
		}
	return folds;
}
export type Bot = {
	folded?: Folded;
	/** Epoch milliseconds of the newest activity shown in All bots. */
	visited?: number;
	id: string;
	name: string;
	/** spec/bots#icon: a project icon without the `repo` kind; null — the monogram before the agent has picked (Brigadir: the helmet). */
	icon: ProjectIcon | null;
	/** The agent's last pick with its reason, for the picker. */
	iconPick?: ProjectIconPick;
	instructions: string;
	template: BotTemplateId;
	/** Project ids it may read and act in; none — general conversation only. */
	projects: string[];
	/** null — `Same as Default agent`. */
	agent: HelperRun | null;
	permissions: BotPermissions;
	/** spec/bots#trust: leaves that differ from the level. */ trust?: BotTrust;
	/** spec/bots#daily-limits: absent — the defaults. */ limits?: BotDailyLimits;
	slack: BotSlack;
	/** Slack member ids allowed to ask it besides the person. */
	access: { people: string[] };
	paused: boolean;
	/** spec/bots#stop-all: paused by `Stop all bots`, so `Resume bots` starts it again. */ stopped?: boolean;
	/** spec/bots#fold: its chats are folded in the sidebar. */
	collapsed: boolean;
	panel: BotPanel;
	scheduledChecks: boolean;
	/** Template groups of Settings (the PR reviewer's). */
	settings?: Record<string, unknown>;
	createdAt: string;
};
export type BotDoc = { schemaVersion: 1 } & Bot;
export type BotsOrderDoc = { schemaVersion: 1; order: string[] };
/** spec/bots#activity: one action the bot took, from `activity.jsonl`. */
export const botActivityKinds = [
	'posted',
	'started-task',
	/** spec/bots#follow-through: a task of its trigger finished, or got its one retry. */
	'finished-task',
	'retried-task',
	'replied',
	/** spec/bots#activity: a post or a task waits for the person's approval. */
	'asked',
	'handed-over',
	'checked',
	'skipped',
	'failed',
	'remembered',
] as const;
export type BotActivityKind = (typeof botActivityKinds)[number];
export type BotActivity = {
	channel?: string;
	at: string;
	kind: BotActivityKind;
	/** Where it came from: `chat`, `trigger`, `slack`… */
	source: string;
	/** What happened, as the row's title (`Started a task · Stabilize the login test`). */
	outcome: string;
	destination?: string;
	trigger?: string;
	/** The trigger's run this row tells about, by its event key. */ run?: string;
	task?: TaskKey;
	chat?: string;
};
// spec/bots#attention: a request belongs to its source. Its id is stable across every projection.
export type BotRequest = { id: string; at: string; title: string; project?: string } & (
	| { kind: 'review'; row: ReviewerRow }
	| { kind: 'proposal'; chat: string; prompt: string }
	| {
			kind: 'question';
			chat: string;
			choices?: { id: string; name: string }[];
			/** When the bot stops waiting (spec/bots#question-deadline). */
			until?: string;
	  }
	| {
			kind: 'trigger';
			bot: string;
			trigger: string;
			key: string;
			message?: string;
			reason: 'approval' | 'missed' | 'access' | 'stopped';
			blocked?: 'Paused' | 'Access lost';
			destination: string;
			task?: TaskKey;
	  }
	| { kind: 'post' | 'missed' | 'access' | 'ready'; destination: string }
);
export function botRequests(views: readonly BotView[]) {
	const seen = new Set<string>();
	return views
		.flatMap((view, slot) => (view.requests ?? []).map((request) => ({ request, view, slot })))
		.sort((a, b) => b.request.at.localeCompare(a.request.at))
		.filter(({ request }) => {
			if (seen.has(request.id)) return false;
			seen.add(request.id);
			return true;
		});
}
export type Suggestion = {
	id: string;
	project: string;
	title: string;
	kind: string;
	evidence: string;
	at: string;
	todo?: { listId: string; itemId: string; listName: string };
};
export type BotGap = {
	at: number;
	duration: number;
	slack: boolean;
	runs: { trigger: string; name: string; due: number }[];
};
export type BotView = {
	/** spec/bots#daily-limits: done today without asking. */ today?: Record<BotLimitKind, number>;
	gap?: BotGap;
	suggestions?: Suggestion[];
	checking?: boolean;
	reviews?: ReviewerRow[];
	invalidSupervision?: boolean;
	githubViewer?: string;
	slackAccount?: string;
	slack?: BotSlackView;
	slackReady?: boolean;
	missingReactions?: boolean;
	missingCustomize?: boolean;
	answering?: string;
	slackListening?: boolean;
	requests?: BotRequest[];
	/** spec/bots#to-coordinator: what it handed to coordinators, open or settled today. */ matters?: Matter[];
	triggers?: TriggerView[];
	invalidTriggers?: string[];
	bot: Bot;
	chats: BrigadirChatMeta[];
	archived: BrigadirChatMeta[];
	activity: BotActivity[];
	activityTotal?: number;
	sinceVisit?: Partial<Record<BotActivityKind, number>>;
	startedTasks?: TaskKey[];
	/** The agent is picking its icon / Codex is drawing one (spec/bots#icon). */
	iconPicking?: boolean;
	iconGenerating?: boolean;
};
export type BotsState = { bots: BotView[]; error?: boolean };
// spec/bots#overview: only external blockers go in Waiting. A person’s decision belongs in Needs you.
export function botWork(
	views: readonly BotView[],
	tasks: readonly import('./workspace').AgentTask[]
) {
	const byKey = new Map(
		tasks.filter((task) => !task.archived).map((task) => [task.projectId + '/' + task.id, task])
	);
	return views.flatMap((view) =>
		[
			...(view.startedTasks ?? botStartedTasks(view.activity)),
			...tasks.filter((task) => task.startedBy?.bot === view.bot.id),
		].flatMap((key) => {
			const id = key.projectId + '/' + key.id;
			const task = byKey.get(id);
			if (
				!task ||
				task.startedBy?.bot !== view.bot.id ||
				view.reviews?.some((row) => row.task?.id === task.id) ||
				!['queued', 'working', 'preparing', 'rate-limited'].includes(task.status)
			)
				return [];
			byKey.delete(id);
			return [{ view, task, waiting: task.status === 'queued' || task.status === 'rate-limited' }];
		})
	);
}
/** spec/bots#new-bot: what the New bot sheet creates. */
export type BotDraft = {
	notionDatabase?: string;
	enabledTriggers?: number[];
	/** spec/pull-requests-and-ci#pr-queue-idle: the PR reviewer's own choices, in place before its first look at the PRs. */ settings?: ReviewerSettings;
	name: string;
	template: BotTemplateId;
	instructions: string;
	icon: ProjectIcon | null;
	projects: string[];
	agent: HelperRun | null;
	permissions: BotPermissions;
	slack: 'brigadir' | 'own';
};
/** A change from Settings ▸ Bot, Projects, Agent, Permissions or Slack; every field saves at once. */
export type BotPatch = Partial<
	Pick<
		Bot,
		| 'scheduledChecks'
		| 'name'
		| 'instructions'
		| 'icon'
		| 'projects'
		| 'agent'
		| 'permissions'
		| 'trust'
		| 'limits'
		| 'settings'
	>
> & { slack?: 'brigadir' | 'own' };
/** spec/bots#storage: the renderer acts through `bots:action`; main owns every file. */
const slackActions = [
	'create',
	'approval',
	'check',
	'installed',
	'bot',
	'app',
	'later',
	'continue',
	'disconnect',
	'test',
	'retry',
	'open',
] as const;
export type BotSlackAction = { kind: 'slack'; id: string } & (
	| { action: (typeof slackActions)[number] }
	| { action: 'member' | 'add' | 'remove'; member: string }
);
export type SlackDirectory = {
	channels: { label: string; value: string }[];
	people: { label: string; value: string }[];
	emoji: string[];
};
export type BotAction =
	| { kind: 'notion'; token?: string }
	| { kind: 'dismissGap'; at: number }
	| { kind: 'suggest'; id: string }
	| {
			kind: 'suggestion';
			id: string;
			suggestion: string;
			op: 'dismiss' | 'never' | 'todo' | 'undo';
	  }
	| SupervisionAction
	| { kind: 'slackDirectory'; id: string }
	| TriggerCommand
	| BotSlackAction
	| { kind: 'fold'; id: string; section: OverviewSection; requests: string[] | null }
	| { kind: 'visit'; id: string; at: number }
	| { kind: 'activity'; id: string; before: number }
	| { kind: 'create'; draft: BotDraft }
	| { kind: 'update'; id: string; patch: BotPatch }
	| { kind: 'duplicate'; id: string }
	| { kind: 'delete'; id: string }
	| { kind: 'pause'; id: string; paused: boolean }
	/** spec/bots#stop-all: pauses every running bot, or resumes the ones it paused. */
	| { kind: 'stopAll'; stop: boolean }
	/** `id` null — every bot (⌥-click). */
	| { kind: 'collapse'; id: string | null; collapsed: boolean }
	| { kind: 'panel'; id: string; panel: Partial<BotPanel> }
	| { kind: 'move'; id: string; index: number }
	| { kind: 'chat'; id: string }
	| { kind: 'iconPick'; id: string }
	| { kind: 'iconImage'; id: string; png: Uint8Array; by?: 'agent' | 'person' }
	| { kind: 'iconReadImage'; id: string }
	| { kind: 'iconGenerate'; id: string; hint: string }
	/** spec/bots#icon: `Generate with Codex` in the New bot sheet, before the bot exists — returns the PNG. */
	| { kind: 'iconDraw'; name: string; instructions: string; hint: string };

const text = (value: unknown, max: number) =>
	typeof value === 'string' && value.length <= max && !value.includes('\0');
/** spec/bots#bot-settings: a name is required and trimmed; uniqueness is the store's check. */
export function botNameValid(name: string): boolean {
	const trimmed = name.trim();
	return trimmed.length > 0 && trimmed.length <= botLimits.name;
}
/** Names are unique without regard to case. */
export function botNameTaken(
	name: string,
	bots: readonly Pick<Bot, 'id' | 'name'>[],
	self?: string
) {
	const needle = name.trim().toLocaleLowerCase();
	return bots.some((bot) => bot.id !== self && bot.name.trim().toLocaleLowerCase() === needle);
}
export function isBotTrust(value: unknown): value is BotTrust {
	return (
		isRecord(value) &&
		Object.entries(value).every(
			([act, leave]) =>
				botActs.includes(act as BotAct) && actLeaves(act as BotAct).includes(leave as BotLeave)
		)
	);
}
export function isBotDailyLimits(value: unknown): value is BotDailyLimits {
	return (
		isRecord(value) &&
		Object.entries(value).every(
			([kind, n]) =>
				botLimitKinds.includes(kind as BotLimitKind) &&
				(n === null || (Number.isSafeInteger(n) && (n as number) >= 0 && (n as number) <= 1000))
		)
	);
}
export function isBotPermissions(value: unknown): value is BotPermissions {
	return botPermissionLevels.includes(value as BotPermissions);
}
export function isBotTemplateId(value: unknown): value is BotTemplateId {
	return botTemplateIds.includes(value as BotTemplateId);
}
/** `repo` is a project's own kind. */
export function isBotIcon(value: unknown): value is ProjectIcon {
	return isProjectIcon(value) && value.kind !== 'repo';
}
const isIds = (value: unknown, max: number): value is string[] =>
	Array.isArray(value) && value.length <= max && value.every(isId);
function isPanel(value: unknown): value is BotPanel {
	return (
		isRecord(value) &&
		typeof value.width === 'number' &&
		Number.isFinite(value.width) &&
		typeof value.open === 'boolean' &&
		(value.list === undefined || botLists.includes(value.list as BotList)) &&
		botPanelTabs.includes(value.tab as BotPanelTab)
	);
}
function isSlack(value: unknown): value is BotSlack {
	return (
		isRecord(value) &&
		(value.mode === 'brigadir' || value.mode === 'own') &&
		(value.step === undefined || botSlackSteps.some((step) => value.step === step)) &&
		(value.deferred === undefined || typeof value.deferred === 'boolean') &&
		(value.appId === undefined ||
			(typeof value.appId === 'string' && /^A[A-Z0-9]+$/.test(value.appId))) &&
		(value.teamId === undefined || text(value.teamId, 120)) &&
		(value.handle === undefined || text(value.handle, 120)) &&
		(value.team === undefined || text(value.team, 120)) &&
		(value.memberId === undefined || text(value.memberId, 40))
	);
}
export function clampBotPanelWidth(width: number): number {
	return Math.round(Math.min(botPanelWidth.max, Math.max(botPanelWidth.min, width)));
}
export const defaultBotPanel = (): BotPanel => ({
	width: botPanelWidth.default,
	open: true,
	tab: 'overview',
});
/** A bot read from `bot.json`: what is missing or broken falls back, so one bad field never hides the bot. */
export function readBot(value: unknown, id: string): Bot | null {
	if (!isRecord(value) || value.id !== id || !isId(id)) return null;
	const name =
		typeof value.name === 'string' && botNameValid(value.name) ? value.name.trim() : null;
	if (!name) return null;
	return {
		id,
		name,
		icon: isBotIcon(value.icon) ? value.icon : null,
		...(isProjectIconPick(value.iconPick) ? { iconPick: value.iconPick } : {}),
		instructions: text(value.instructions, botLimits.instructions)
			? (value.instructions as string)
			: '',
		template: isBotTemplateId(value.template) ? value.template : 'blank',
		projects: isIds(value.projects, botLimits.projects) ? value.projects : [],
		agent: isHelperRun(value.agent) ? value.agent : null,
		permissions: isBotPermissions(value.permissions) ? value.permissions : 'read',
		...(isBotTrust(value.trust) ? { trust: value.trust } : {}),
		...(isBotDailyLimits(value.limits) ? { limits: value.limits } : {}),
		slack: isSlack(value.slack) ? value.slack : { mode: 'brigadir' },
		access: {
			people:
				isRecord(value.access) &&
				Array.isArray(value.access.people) &&
				value.access.people.length <= botLimits.people &&
				value.access.people.every((item) => text(item, 40))
					? (value.access.people as string[])
					: [],
		},
		paused: value.paused === true,
		...(value.paused === true && value.stopped === true ? { stopped: true } : {}),
		...(isRecord(value.folded) ? { folded: readFolds(value.folded) } : {}),
		...(typeof value.visited === 'number' &&
		Number.isSafeInteger(value.visited) &&
		value.visited >= 0
			? { visited: value.visited }
			: {}),
		collapsed: value.collapsed === true,
		panel: isPanel(value.panel)
			? { ...value.panel, width: clampBotPanelWidth(value.panel.width) }
			: defaultBotPanel(),
		scheduledChecks: value.scheduledChecks === true,
		...(isRecord(value.settings) ? { settings: value.settings } : {}),
		createdAt: typeof value.createdAt === 'string' ? value.createdAt : new Date(0).toISOString(),
	};
}
/** spec/bots#brigadir: Brigadir as a bot — its name, the helmet, every project; its UI and pause state are kept on disk. */
export function brigadirBot(saved: Bot | null): Bot {
	return {
		...(saved ?? {
			icon: null,
			instructions: '',
			agent: null,
			slack: { mode: 'brigadir' as const },
			access: { people: [] },
			paused: false,
			collapsed: false,
			panel: defaultBotPanel(),
			scheduledChecks: false,
			createdAt: new Date(0).toISOString(),
		}),
		id: brigadirBotId,
		name: 'Brigadir',
		icon: null,
		template: 'blank',
		projects: [],
		permissions: 'tasks',
	};
}
export function isBotActivity(value: unknown): value is BotActivity {
	return (
		isRecord(value) &&
		(value.schemaVersion === undefined || value.schemaVersion === 1) &&
		typeof value.at === 'string' &&
		Number.isFinite(Date.parse(value.at)) &&
		botActivityKinds.includes(value.kind as BotActivityKind) &&
		(value.channel === undefined || text(value.channel, 100)) &&
		text(value.source, 80) &&
		text(value.outcome, 400) &&
		(value.destination === undefined || text(value.destination, 400)) &&
		(value.trigger === undefined || isId(value.trigger)) &&
		(value.run === undefined || text(value.run, 600)) &&
		(value.chat === undefined || isId(value.chat)) &&
		(value.task === undefined ||
			(isRecord(value.task) && isId(value.task.projectId) && isId(value.task.id)))
	);
}
/** `activity.jsonl` → its valid entries, newest first; a broken line is skipped. */
export function parseBotActivity(jsonl: string): BotActivity[] {
	const out: BotActivity[] = [];
	for (const line of jsonl.split('\n')) {
		if (!line.trim()) continue;
		try {
			const value: unknown = JSON.parse(line);
			if (isBotActivity(value)) out.push(value);
		} catch {
			// a torn last line
		}
	}
	return out.reverse();
}
/** spec/bots#overview: the tasks a bot started that are still in the activity, newest first, each once. */
export function botStartedTasks(activity: readonly BotActivity[]): TaskKey[] {
	const seen = new Set<string>(),
		out: TaskKey[] = [];
	for (const entry of activity)
		if (entry.kind === 'started-task' && entry.task) {
			const key = `${entry.task.projectId}/${entry.task.id}`;
			if (!seen.has(key)) {
				seen.add(key);
				out.push(entry.task);
			}
		}
	return out;
}
function isDraft(value: unknown): value is BotDraft {
	return (
		isRecord(value) &&
		typeof value.name === 'string' &&
		botNameValid(value.name) &&
		isBotTemplateId(value.template) &&
		(value.notionDatabase === undefined || isNotionId(value.notionDatabase)) &&
		(value.settings === undefined || isReviewerSettings(value.settings)) &&
		(value.enabledTriggers === undefined ||
			(Array.isArray(value.enabledTriggers) &&
				value.enabledTriggers.every((n) => Number.isSafeInteger(n) && n >= 0 && n < 20))) &&
		text(value.instructions, botLimits.instructions) &&
		(value.icon === null || isBotIcon(value.icon)) &&
		isIds(value.projects, botLimits.projects) &&
		(value.agent === null || isHelperRun(value.agent)) &&
		isBotPermissions(value.permissions) &&
		(value.slack === 'brigadir' || value.slack === 'own')
	);
}
function isPatch(value: unknown): value is BotPatch {
	if (!isRecord(value)) return false;
	const known = new Set([
		'scheduledChecks',
		'settings',
		'name',
		'instructions',
		'icon',
		'projects',
		'agent',
		'permissions',
		'trust',
		'limits',
		'slack',
	]);
	return (
		Object.keys(value).every((key) => known.has(key)) &&
		(value.scheduledChecks === undefined || typeof value.scheduledChecks === 'boolean') &&
		(value.settings === undefined || isReviewerSettings(value.settings)) &&
		(value.name === undefined || (typeof value.name === 'string' && botNameValid(value.name))) &&
		(value.instructions === undefined || text(value.instructions, botLimits.instructions)) &&
		(value.icon === undefined || value.icon === null || isBotIcon(value.icon)) &&
		(value.projects === undefined || isIds(value.projects, botLimits.projects)) &&
		(value.agent === undefined || value.agent === null || isHelperRun(value.agent)) &&
		(value.permissions === undefined || isBotPermissions(value.permissions)) &&
		(value.trust === undefined || isBotTrust(value.trust)) &&
		(value.limits === undefined || isBotDailyLimits(value.limits)) &&
		(value.slack === undefined || value.slack === 'brigadir' || value.slack === 'own')
	);
}
/** The validator of `bots:action` (spec/architecture-and-platform#ipc-boundary). */
export function isBotAction(value: unknown): value is BotAction {
	if (!isRecord(value)) return false;
	const id = isId(value.id);
	switch (value.kind) {
		case 'notion':
			return value.token === undefined || text(value.token, 1024);
		case 'dismissGap':
			return Number.isSafeInteger(value.at);
		case 'suggest':
			return id;
		case 'suggestion':
			return (
				id &&
				isId(value.suggestion) &&
				['dismiss', 'never', 'todo', 'undo'].some((x) => x === value.op)
			);
		case 'review':
			return (
				id &&
				typeof value.repo === 'string' &&
				value.repo.length <= 256 &&
				Number.isSafeInteger(value.number) &&
				typeof value.head === 'string' &&
				value.head.length <= 64 &&
				reviewActions.some((x) => x === value.op)
			);
		case 'trigger':
			return isTriggerCommand(value);
		case 'slack':
			return (
				id &&
				value.id !== brigadirBotId &&
				Object.keys(value).every((key) => ['kind', 'action', 'id', 'member'].includes(key)) &&
				(value.action === 'member' || value.action === 'add' || value.action === 'remove'
					? typeof value.member === 'string' &&
						value.member.length <= 40 &&
						isSlackMemberId(value.member)
					: value.member === undefined && slackActions.some((action) => action === value.action))
			);
		case 'create':
			return isDraft(value.draft);
		case 'update':
			return id && isPatch(value.patch);
		case 'slackDirectory':
		case 'duplicate':
		case 'delete':
		case 'chat':
		case 'iconPick':
		case 'iconReadImage':
			return id;
		case 'visit':
			return id && Number.isSafeInteger(value.at) && (value.at as number) >= 0;
		case 'activity':
			return id && Number.isSafeInteger(value.before) && (value.before as number) > 0;
		case 'fold':
			return (
				id &&
				overviewSections.includes(value.section as OverviewSection) &&
				(value.requests === null || isIds(value.requests, 1000))
			);
		case 'stopAll':
			return typeof value.stop === 'boolean';
		case 'pause':
			return id && typeof value.paused === 'boolean';
		case 'collapse':
			return (value.id === null || id) && typeof value.collapsed === 'boolean';
		case 'panel':
			return (
				id &&
				isRecord(value.panel) &&
				(value.panel.width === undefined ||
					(typeof value.panel.width === 'number' && Number.isFinite(value.panel.width))) &&
				(value.panel.open === undefined || typeof value.panel.open === 'boolean') &&
				(value.panel.list === undefined || botLists.includes(value.panel.list as BotList)) &&
				(value.panel.tab === undefined || botPanelTabs.includes(value.panel.tab as BotPanelTab))
			);
		case 'move':
			return id && Number.isInteger(value.index) && (value.index as number) >= 0;
		case 'iconImage':
			return (
				id &&
				value.png instanceof Uint8Array &&
				value.png.byteLength <= 8 * 1024 * 1024 &&
				(value.by === undefined || value.by === 'agent' || value.by === 'person')
			);
		case 'iconGenerate':
			return id && text(value.hint, 400);
		case 'iconDraw':
			return (
				text(value.name, botLimits.name) &&
				text(value.instructions, botLimits.instructions) &&
				text(value.hint, 400)
			);
		default:
			return false;
	}
}
export function isBotsState(value: unknown): value is BotsState {
	return (
		isRecord(value) &&
		Array.isArray(value.bots) &&
		value.bots.every(
			(view) =>
				isRecord(view) &&
				readBot(view.bot, isRecord(view.bot) ? (view.bot.id as string) : '') !== null &&
				Array.isArray(view.chats) &&
				view.chats.every(isBrigadirChatMeta)
		)
	);
}
/**
 * spec/bots#agent: the part of a bot chat's prompt that makes the Brigadir chat this bot — its name, instructions and permission level
 * (English, rule 12). The instructions are the person's words, quoted as given.
 */
export function botPromptIntro(
	bot: Pick<Bot, 'name' | 'instructions' | 'permissions' | 'trust'>
): string {
	const posts = botLeave(bot, 'posts'),
		tasks =
			botLeave(bot, 'tasks') === 'never'
				? 'You may answer and suggest work, but not start tasks: create_task is not allowed; when work is needed, describe the task and tell the person to change what you may do on your Trust tab.'
				: 'You may start tasks in your projects with create_task.',
		can = [
			tasks,
			posts === 'auto'
				? 'You may post to your Slack channels.'
				: posts === 'ask'
					? 'Ask before posting to Slack.'
					: 'You may not post to Slack on your own.',
		].join(' ');
	return [
		`You are ${bot.name}, a bot in Brigadir: a named Brigadir agent with its own instructions and projects. You never edit code yourself: work on code is always a task, run by an agent. You cannot change Brigadir's settings.`,
		bot.instructions.trim()
			? `Your instructions, in the person's words:\n${bot.instructions.trim().slice(0, botLimits.instructions)}`
			: 'You have no instructions yet: help with what the person asks within your projects.',
		can,
	].join('\n\n');
}

// spec/bots#suggestions. The project is part of the identity, the evidence and date are not.
export const suggestionText = (s: string) =>
	s.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu, ' ');
export function suggestionMatches(
	row: Pick<Suggestion, 'project' | 'title'>,
	project: string | null,
	title: string
) {
	return row.project === project && suggestionText(row.title) === suggestionText(title);
}
