import type { AgentEvent, AgentProvider } from './agent';
import { botPromptIntro } from './bots';
import { t, type Locale, type MessageKey } from './messages';
import { isAttachmentList, type PromptAttachment } from './attachments';
import { slackUserEvents, slackUserScopes } from './slack-inbox';
import { memoryRules } from './brigadir-memory';
import { isPromptContextList, type PromptContext } from './prompt-context';
import { isUserQuestion } from './session';
import { coordinatorIntro, coordinatorRules } from './coordinator';
import { isMatterCard } from './matters';
import { isGoalCard } from './goals';
import { isOrderCard, isTasksCard } from './coordinator-work';
import { isTodoOffer, todoOfferRule } from './todo-offer';

/**
 * spec/settings-modules-and-onboarding#brigadir-chat: the Brigadir chat — the rail section's chats with Brigadir's own agent. Each chat is
 * `assistant/chats/<id>/chat.json` (title, times) and `events.jsonl`: the person's messages, the agent's normalized events (rule 2), the
 * cards its tools showed (each new state of a card is a new row with the same card id) and the end of each answer.
 */
export type BrigadirChatChoice = {
	provider: AgentProvider;
	model: string | null;
	/** spec/bots#agent: a bot's own effort; absent — the model's default. */
	effort?: string | null;
};
export type BrigadirCardValue = string | number | boolean | null;
/** A setting card's value as the person reads it: On, Off, Default or the value itself. */
export const brigadirCardValueText = (locale: Locale, value: BrigadirCardValue) =>
	value === true
		? t(locale, 'On')
		: value === false
			? t(locale, 'Off')
			: value === null
				? t(locale, 'Default')
				: String(value);
/** The last part of a setting's place: the row's own name, as Settings shows it. */
export const brigadirPlaceLabel = (place: string) => place.split(' ▸ ').slice(-2).join(' ▸ ');
export type BrigadirCard =
	| import('./joint-chat').JointCard
	| import('./coordinator').DecisionCard
	| import('./coordinator-work').TasksCard
	| import('./coordinator-work').OrderCard
	| import('./goals').GoalCard
	| {
			type: 'dispatch';
			id: string;
			text: string;
			candidates: { id: string; name: string; paused: boolean }[];
			closed?: boolean;
	  }
	| {
			type: 'handoff';
			id: string;
			bot: string;
			name: string;
			chat: string;
			text: string;
			answer?: boolean;
			responsibility?: string;
			result?: 'chat' | 'slack';
	  }
	| { type: 'trigger'; id: string }
	| import('./matters').MatterCard
	| {
			type: 'covered';
			id: string;
			trigger: string;
			key: string;
			task: import('./session').TaskKey;
			title: string;
	  }
	| {
			type: 'question';
			choices?: { id: string; name: string }[];
			bot?: { id: string; name: string };
			id: string;
			question: string;
			state: 'waiting' | 'answered' | 'declined' | 'expired';
			/** A question with a deadline outlives a restart (spec/bots#question-deadline). */
			until?: string;
			reply?: string;
	  }
	| {
			type: 'setting';
			id: string;
			key: string;
			place: string;
			before: BrigadirCardValue;
			after: BrigadirCardValue;
			/** `pending` waits for Apply; `done` saved; `undone` put back; `cancelled` the person said no. */
			state: 'pending' | 'done' | 'undone' | 'cancelled';
			/** Set for a pending change: what turning it on or off removes or allows. */
			fact?: string;
	  }
	| { type: 'steps'; id: string; setup: BrigadirSetupKind; title: string; steps: BrigadirStep[] }
	| {
			type: 'secret';
			id: string;
			kind: BrigadirSecretKind;
			state: 'waiting' | 'checking' | 'connected' | 'scopes' | 'error' | 'closed';
			/** The check's result as the card says it: `@Jarvis · acme`, the missing scopes, Slack's error. Never the value. */
			result?: string;
			/** A link that fixes what the check found (the app's OAuth page). */
			link?: string;
			/** spec/settings-modules-and-onboarding#secret-guide: the app's page where the token is made; `api.slack.com/apps` while the app's id is unknown. */
			page?: string;
	  }
	| {
			type: 'link';
			id: string;
			url: string;
			label: string;
			title: string;
			detail: string;
			opened: boolean;
	  }
	/** spec/todo-and-slack-inbox#todo-chat-tools: a to-do the agent added; `Open list` shows the list in the Todo section. */
	| {
			type: 'todo';
			id: string;
			list: string;
			item: string;
			title: string;
			listName: string;
			project: string | null;
			/** spec/todo-and-slack-inbox#todo-chat-tools: the reminder it was added with, for the card's chip. */
			remind?: import('./todo-reminder').TodoRemind;
			/** spec/todo-and-slack-inbox#todo-event: what it was added to wait for. */
			on?: import('./todo-event').TodoEvent;
	  }
	/** spec/todo-and-slack-inbox#todo-offer: a to-do the agent offers; it is on no list until the person adds it. */
	| {
			type: 'todo-offer';
			id: string;
			offer: import('./todo-offer').TodoOffer;
			/** The project's name. */ project: string | null;
	  }
	/** A note the agent saved; `Open note` shows it on the Notes screen. */
	| { type: 'note'; id: string; note: string; title: string; project: string | null }
	/** A watched event of a task: CI ended, its PR merged, a turn ended, the task completed. */
	| {
			type: 'event';
			id: string;
			text: string;
			tone: 'green' | 'red' | 'amber' | 'accent';
			link: string | null;
			task: { projectId: string; id: string } | null;
	  }
	| {
			type: 'task';
			id: string;
			project: string;
			title: string;
			prompt: string;
			base: string | null;
			state: 'proposed' | 'started' | 'declined';
			task?: { projectId: string; id: string };
	  }
	/** spec/bots#agent: a bot asked for what its permissions do not allow; `Open settings` opens its Settings tab. */
	| { type: 'permission'; id: string; bot: string; name: string; need: 'tasks' };
export type BrigadirSetupKind = 'slack' | 'remoteAccess';
export type BrigadirSecretKind = 'slackBotToken' | 'slackAppToken' | 'slackUserToken';
/**
 * spec/settings-modules-and-onboarding#secret-guide: what a secret card's token is and how to get it — catalog keys (rule 8). `{page}` in
 * the first step is the link to the app's page, `{scopes}` the scopes the token needs.
 */
export type SetupSecretKind = BrigadirSecretKind | 'notionToken';
export const brigadirSecretGuides: Record<
	SetupSecretKind,
	{ what: MessageKey; page: 'oauth' | 'general'; pageName: string; steps: MessageKey[] }
> = {
	notionToken: {
		what: 'Brigadir reads the databases shared with this integration.',
		page: 'general',
		pageName: 'Develop or manage integrations',
		steps: [
			'Create an internal integration and copy its secret.',
			'Share the database with the integration.',
		],
	},
	slackBotToken: {
		what: "The bot's token: Brigadir posts and hears mentions as the bot.",
		page: 'oauth',
		pageName: 'OAuth & Permissions',
		steps: [
			'Press Install to Workspace, then Allow.',
			'Copy the Bot User OAuth Token (xoxb-…) and paste it here.',
		],
	},
	slackAppToken: {
		what: 'The app-level token: it keeps Brigadir connected to Slack (Socket Mode).',
		page: 'general',
		pageName: 'Basic Information',
		steps: [
			'Under App-Level Tokens, press Generate Token and Scopes, add connections:write and press Generate.',
			'Copy the token (xapp-…) and paste it here.',
		],
	},
	slackUserToken: {
		what: 'Your own Slack token: Brigadir reads your mentions with it.',
		page: 'oauth',
		pageName: 'OAuth & Permissions',
		steps: [
			'Under User Token Scopes, add the ones that are missing: {scopes}.',
			'Press Reinstall to Workspace, then Allow.',
			'Copy the User OAuth Token (xoxp-…) and paste it here.',
		],
	},
};
/** The page of the person's Slack app where a token is made; the list of their apps while the app's id is unknown. */
export function brigadirSecretPage(
	kind: SetupSecretKind,
	appId: string | null | undefined
): string {
	if (kind === 'notionToken') return 'https://www.notion.so/my-integrations';
	return appId
		? `https://api.slack.com/apps/${appId}/${brigadirSecretGuides[kind].page}`
		: 'https://api.slack.com/apps';
}
/** The scopes a secret card names: the Slack section's user scopes for a user token. */
export function brigadirSecretScopes(kind: SetupSecretKind): string {
	return kind === 'slackUserToken' ? slackUserScopes.join(', ') : '';
}
export type BrigadirStep = { name: string; detail: string; done: boolean };
export type BrigadirChatEntry =
	/** `attachments`: the files and images the message carries; their tokens stand in `text` (spec/composer#chat-composer). */
	| {
			kind: 'prompt';
			text: string;
			choice?: BrigadirChatChoice;
			attachments?: PromptAttachment[];
			/** spec/composer#chat-context: the tasks and pull requests the message names, whose summaries the bot read. */
			context?: PromptContext[];
	  }
	| { kind: 'event'; event: AgentEvent }
	| { kind: 'card'; card: BrigadirCard }
	| { kind: 'done'; milliseconds: number; stopped: boolean }
	| { kind: 'failed'; message: string };
export type BrigadirChatRow = { seq: number; at: string } & BrigadirChatEntry;
export type HandoffOrigin =
	| { chat: string; card: string }
	| { channel: string; thread: string; requester: string; language: 'en' | 'uk' };
export type BrigadirChatMeta = {
	joint?: import('./joint-chat').JointChat;
	openHandoff?: HandoffOrigin;
	fromBrigadir?: 'chat' | 'slack';
	slackLink?: string | null;
	id: string;
	title: string;
	createdAt: string;
	updatedAt: string;
	archived: boolean;
	/** spec/settings-modules-and-onboarding#project-chat: the project the chat is about; absent — a chat about everything. */
	project?: string;
	/** spec/voice#voice-session: a voice session made the chat; it always runs on Codex. */
	voice?: true;
};
export type BrigadirChatState = {
	meta: BrigadirChatMeta;
	rows: BrigadirChatRow[];
	busy: boolean;
	choice: BrigadirChatChoice | null;
};
export type BrigadirSetupState = {
	kind: BrigadirSetupKind;
	/** `Not set up`, `3 of 5 · Bot token`, `On · LAN`: the list's second line. */
	status: string;
	done: boolean;
	/** The chat that runs it, to open on a click. */
	chat: string | null;
};
/** A setup the person began and left unfinished: the rail tile's dot and the second line of the chat that runs it. */
export function setupInProgress(setup: BrigadirSetupState): boolean {
	return !setup.done && setup.status !== 'Not set up';
}
export type BrigadirChatEvent =
	| { kind: 'open-bot'; bot: string; id: string }
	| { kind: 'row'; id: string; row: BrigadirChatRow }
	| { kind: 'busy'; id: string; busy: boolean }
	| {
			kind: 'list';
			chats: BrigadirChatMeta[];
			archived: BrigadirChatMeta[];
			setups: BrigadirSetupState[];
	  };
export const brigadirChatLimits = { message: 20_000, title: 80 } as const;
const record = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);
const member = (x: unknown) =>
	record(x) && typeof x.id === 'string' && typeof x.name === 'string' && !!x.name;
function validJointCard(c: Record<string, unknown>) {
	switch (c.type) {
		case 'joint-message':
			return member(c.speaker) && typeof c.text === 'string' && typeof c.at === 'string';
		case 'joint-plan':
			return (
				Array.isArray(c.lines) &&
				c.lines.every(
					(x) => member(x) && typeof x.work === 'string' && typeof x.paused === 'boolean'
				)
			);
		case 'joint-summary':
			return (
				record(c.summary) &&
				(c.summary.dateRange === undefined || typeof c.summary.dateRange === 'string') &&
				[c.summary.changed, c.summary.risks, c.summary.findings].every((x) => typeof x === 'string')
			);
		case 'joint-limit':
			return c.closed === undefined || typeof c.closed === 'boolean';
		case 'joint-choice':
			return (
				typeof c.text === 'string' && (c.closed === undefined || typeof c.closed === 'boolean')
			);
		default:
			return true;
	}
}
function validDecision(c: Record<string, unknown>) {
	return (
		record(c.task) &&
		typeof c.task.projectId === 'string' &&
		typeof c.task.id === 'string' &&
		typeof c.title === 'string' &&
		typeof c.request === 'string' &&
		['waiting', 'answered', 'withdrawn'].includes(String(c.state)) &&
		(c.ask === 'question'
			? isUserQuestion(c.question) && (c.reply == null || typeof c.reply === 'string')
			: c.ask === 'plan' &&
				typeof c.plan === 'string' &&
				(c.approve === null ||
					(record(c.approve) &&
						typeof c.approve.optionId === 'string' &&
						(c.approve.returnMode === null || typeof c.approve.returnMode === 'string'))))
	);
}
const cardTypes = new Set([
	'joint-message',
	'joint-plan',
	'joint-summary',
	'joint-choice',
	'joint-limit',
	'dispatch',
	'handoff',
	'question',
	'setting',
	'steps',
	'secret',
	'link',
	'task',
	'note',
	'event',
	'todo',
	'todo-offer',
	'permission',
	'trigger',
	'covered',
	'decision',
	'tasks',
	'order',
	'goal',
	'matter',
]);
export function isBrigadirChatRow(value: unknown): value is BrigadirChatRow {
	if (!record(value) || !Number.isSafeInteger(value.seq) || typeof value.at !== 'string')
		return false;
	switch (value.kind) {
		case 'prompt':
			return (
				typeof value.text === 'string' &&
				(value.attachments === undefined || isAttachmentList(value.attachments)) &&
				(value.context === undefined || isPromptContextList(value.context))
			);
		case 'event':
			return record(value.event) && typeof value.event.kind === 'string';
		case 'card':
			return (
				record(value.card) &&
				cardTypes.has(value.card.type as string) &&
				validJointCard(value.card) &&
				typeof value.card.id === 'string' &&
				(value.card.type !== 'dispatch' ||
					(typeof value.card.text === 'string' &&
						Array.isArray(value.card.candidates) &&
						value.card.candidates.every(
							(x) =>
								record(x) &&
								typeof x.id === 'string' &&
								typeof x.name === 'string' &&
								typeof x.paused === 'boolean'
						))) &&
				(value.card.type !== 'question' ||
					value.card.choices === undefined ||
					(Array.isArray(value.card.choices) && value.card.choices.every(member))) &&
				(value.card.type !== 'question' ||
					value.card.until === undefined ||
					(typeof value.card.until === 'string' &&
						Number.isFinite(Date.parse(value.card.until)))) &&
				(value.card.type !== 'question' ||
					value.card.bot === undefined ||
					(record(value.card.bot) &&
						typeof value.card.bot.id === 'string' &&
						typeof value.card.bot.name === 'string')) &&
				(value.card.type !== 'decision' || validDecision(value.card)) &&
				(value.card.type !== 'tasks' || isTasksCard(value.card)) &&
				(value.card.type !== 'order' || isOrderCard(value.card)) &&
				(value.card.type !== 'goal' || isGoalCard(value.card)) &&
				(value.card.type !== 'matter' || isMatterCard(value.card)) &&
				(value.card.type !== 'todo-offer' || isTodoOffer(value.card.offer)) &&
				(value.card.type !== 'handoff' ||
					((value.card.answer === undefined || typeof value.card.answer === 'boolean') &&
						(value.card.result === undefined ||
							value.card.result === 'chat' ||
							value.card.result === 'slack') &&
						(value.card.responsibility === undefined ||
							typeof value.card.responsibility === 'string') &&
						[value.card.bot, value.card.name, value.card.chat, value.card.text].every(
							(x) => typeof x === 'string'
						)))
			);
		case 'done':
			return typeof value.milliseconds === 'number' && typeof value.stopped === 'boolean';
		case 'failed':
			return typeof value.message === 'string';
		default:
			return false;
	}
}
export function isBrigadirChatMeta(value: unknown): value is BrigadirChatMeta {
	return (
		record(value) &&
		typeof value.id === 'string' &&
		/^[a-z0-9-]{8,64}$/.test(value.id) &&
		typeof value.title === 'string' &&
		typeof value.createdAt === 'string' &&
		typeof value.updatedAt === 'string' &&
		typeof value.archived === 'boolean' &&
		(value.joint === undefined ||
			(record(value.joint) &&
				Array.isArray(value.joint.members) &&
				value.joint.members.length >= 2 &&
				value.joint.members.every(member) &&
				Array.isArray(value.joint.projects) &&
				value.joint.projects.every(member) &&
				Number.isSafeInteger(value.joint.count) &&
				Number.isSafeInteger(value.joint.start) &&
				['running', 'limit', 'choice', 'done', 'stopped'].includes(String(value.joint.state)) &&
				(value.joint.origin === undefined ||
					(record(value.joint.origin) &&
						typeof value.joint.origin.channel === 'string' &&
						typeof value.joint.origin.thread === 'string' &&
						(value.joint.origin.closed === undefined ||
							typeof value.joint.origin.closed === 'boolean') &&
						typeof value.joint.origin.requester === 'string' &&
						['en', 'uk'].includes(String(value.joint.origin.language)))))) &&
		(value.openHandoff === undefined ||
			(record(value.openHandoff) &&
				(value.fromBrigadir === 'chat'
					? typeof value.openHandoff.chat === 'string' && typeof value.openHandoff.card === 'string'
					: value.fromBrigadir === 'slack' &&
						!('chat' in value.openHandoff) &&
						typeof value.openHandoff.channel === 'string' &&
						typeof value.openHandoff.thread === 'string' &&
						typeof value.openHandoff.requester === 'string' &&
						(value.openHandoff.language === 'en' || value.openHandoff.language === 'uk')))) &&
		(value.fromBrigadir === undefined ||
			value.fromBrigadir === 'chat' ||
			value.fromBrigadir === 'slack') &&
		(value.slackLink == null ||
			(typeof value.slackLink === 'string' &&
				/^https:\/\/[^\s/]+\.slack\.com\/\S*$/.test(value.slackLink))) &&
		(value.voice === undefined || value.voice === true) &&
		(value.project === undefined ||
			(typeof value.project === 'string' &&
				value.project.length > 0 &&
				value.project.length <= 200))
	);
}
/** The latest state of each card, in the order the cards first appeared. */
export function brigadirCards(rows: readonly BrigadirChatRow[]): BrigadirCard[] {
	const cards = new Map<string, BrigadirCard>();
	for (const row of rows) if (row.kind === 'card') cards.set(row.card.id, row.card);
	return [...cards.values()];
}
/** A chat with no title yet is named from its first message. */
export function brigadirChatTitle(text: string): string {
	const line = text.trim().split('\n')[0]!.replace(/\s+/g, ' ');
	return line.length > brigadirChatLimits.title
		? `${line.slice(0, brigadirChatLimits.title - 1)}…`
		: line;
}
const cut = (text: string, limit: number) =>
	text.length > limit ? `${text.slice(0, limit)}…` : text;
const workLines = (work: string | undefined) =>
	work?.trim() ? [`Goals, the order and shared files:\n${work.trim()}`] : [];
/** What a chat's agent is told of the tasks at most: this many open ones, then the latest completed. */
export const taskFactsLimits = { open: 40, completed: 10, characters: 11_500 } as const;
/** Open tasks first, so finished work never pushes the backlog out; `tasks` come newest first. */
export function factsOrder<T>(tasks: readonly T[], completed: (task: T) => boolean): T[] {
	return [
		...tasks.filter((task) => !completed(task)).slice(0, taskFactsLimits.open),
		...tasks.filter(completed).slice(0, taskFactsLimits.completed),
	];
}
/** Whole lines that fit, and how many tasks are left out: the agent must not take the list for all there is. */
export function factsWithRest(lines: readonly string[], total: number): string {
	const kept: string[] = [];
	let size = 0;
	for (const line of lines) {
		size += line.length + 1;
		if (size > taskFactsLimits.characters) break;
		kept.push(line);
	}
	const rest = total - kept.length;
	return [
		...kept,
		...(rest > 0
			? [
					`(${rest} more ${rest === 1 ? 'task is' : 'tasks are'} not listed. Say so when the answer depends on them.)`,
				]
			: []),
	].join('\n');
}
/**
 * spec/settings-modules-and-onboarding#brigadir-chat-session: the first message of a chat's session (English, rule 12). Later messages go as
 * the person wrote them; the task list is refreshed with each one (`brigadirChatFollowUp`).
 */
export function brigadirChatPrompt(input: {
	roster?: string;
	text: string;
	language: Locale;
	today: string;
	project: string | null;
	/** spec/settings-modules-and-onboarding#project-chat: the chat is about this project only; `projects` is just it. */
	scoped?: boolean;
	projects: { name: string; path: string }[];
	facts: string;
	/** spec/coordinator#coordinator-agent: the order of tasks and the files they share, apart from the list so a long list never cuts them. */
	work?: string;
	settings: string;
	setups: string;
	/** spec/todo-and-slack-inbox#todo-chat-tools: the Todo module is on, so todo_add and todo_lists are there. */
	todo?: boolean;
	/** spec/voice#voice-agent: the person talks; their phrases arrive as `<realtime_delegation>` blocks and the voice reads the answer aloud. */
	voice?: boolean;
	/** spec/settings-modules-and-onboarding#memory-recall: the `Memory` block; absent — no memory tools. */
	memory?: string | undefined;
	/** spec/coordinator#coordinator-agent: the chat is the project's coordinator; `history` — the end of the conversation the session does not know. */
	coordinator?: { history: string };
	/** spec/bots#agent: a bot's chat — its name, instructions and permissions; no settings and no setups. */
	bot?: Pick<import('./bots').Bot, 'name' | 'instructions' | 'permissions'>;
	/** spec/bots#to-coordinator: the bot may hand work over. */ handOver?: boolean;
}): string {
	const fallback = input.language === 'uk' ? 'Ukrainian' : 'English',
		bot = input.bot;
	return [
		bot
			? botPromptIntro(bot)
			: input.coordinator
				? coordinatorIntro(input.scoped && input.project ? cut(input.project, 200) : null)
				: "You are Brigadir's own agent in its Brigadir chat. The person asks you about their tasks and code in any project, asks for work, or asks to change Brigadir itself (its settings, a Slack bot, remote access). Answer, look things up read-only, or act with Brigadir's tools.",
		input.scoped && input.project
			? `This chat is about the project ${cut(input.project, 200)} — this directory. Answer about it and read only its files; other projects are not part of this chat.`
			: input.project
				? `Open project: ${cut(input.project, 200)} — this directory.`
				: 'No project is open; this directory is the first project.',
		input.projects.length
			? `${input.scoped ? 'The project' : bot ? 'Your projects' : 'Every project'} (name — folder):\n${input.projects.map((item) => `- ${cut(item.name, 200)} — ${cut(item.path, 500)}`).join('\n')}`
			: bot
				? 'You have no projects: general conversation only. Do not read files.'
				: 'No projects yet.',
		`Now: ${input.today}.`,
		`Brigadir's tasks (id, title, project, state, branch, PR, CI):\n${input.facts.trim() ? cut(input.facts, 12_000) : '(none)'}`,
		...workLines(input.work),
		...(bot
			? []
			: [
					`Brigadir's settings you may change with settings_set (key (place): values; now):\n${input.settings}`,
				]),
		...(!bot && input.setups.trim()
			? [`Setups left unfinished — offer to go on with them when it fits:\n${input.setups}`]
			: []),
		...(input.memory !== undefined
			? [
					`Memory (what you keep about the person's work; id, kind, text):\n${input.memory.trim() || '(empty)'}`,
					memoryRules,
				]
			: []),
		...(input.coordinator?.history ? [`Earlier in this chat:\n${input.coordinator.history}`] : []),
		'How to work:',
		...(input.coordinator ? coordinatorRules : []),
		'- Answer from the tasks above when they tell enough. Otherwise find it yourself: read the code and run commands that only read (git log, git show, gh pr list, gh run list, gh run view). Never tell the person to check what you can check. You may not edit files or run anything that changes state: such commands are declined.',
		...(bot
			? []
			: [
					'- To change Brigadir, use settings_set; to see the keys, settings_find. Change only what was asked. To set up Slack or remote access, use setup_start and follow the steps it returns; ask for every token with secret_request, never in the chat.',
				]),
		'- If you need an answer or a choice before acting, you must call ask_user and wait for the answer. Put the question and all options (including numbered choices) in the question field (500 characters total) so the request appears in Needs you. Never ask for a decision in chat prose. If declined, do not act.',
		...(input.handOver
			? [
					'- Work outside your role (your instructions do not cover it, or it needs code you do not take care of): hand it to the coordinator with coordinator_handoff, once per case, and say in one line that you did. About your own next step ask the person with ask_user instead.',
				]
			: []),
		'For an automatic action at a time or on a Brigadir, GitHub, Notion or Slack event, use trigger_propose. Answer with one line. Do not repeat the card or promise a run before confirmation.',
		`- New work: create_task. A change to work a task covers: send_to_task. Why something was done in a task: ask_task. To save their words or a summary as a note: note. To tell them here later when a task's CI ends, its PR is merged or it is done: watch.`,
		...(input.memory !== undefined
			? [
					'- Use what Memory says without saying you remembered it: «tell QA» goes to the person Memory names, in the channel it names. When it lacks something, memory_search. When the person tells something worth keeping, memory_save it at once without asking (they see it with Undo); a change to a fact you have: memory_update; a fact that is wrong or gone: memory_forget.',
					bot
						? 'Saves and updates are private to this bot by default. Pass shared: true only when the person explicitly asks to share with all bots. Only Brigadir can forget shared facts in chat.'
						: 'Saves and updates go to Shared by default. Pass shared: false only when the person says the fact is for Brigadir alone.',
				]
			: []),
		...(input.todo && !bot
			? [
					"- A to-do for the person (something they must do, not an agent): todo_add, in the list they name or the project's latest list; «remind me at 17:00 to …» is todo_add with remind, «remind me when its PR is merged» is todo_add with when. A reminder on a to-do already there: todo_remind. To see their lists and what is open: todo_lists.",
					`- ${todoOfferRule}`,
				]
			: []),
		'- Only what a tool returned happened: never say a setting changed, a task was made or a token connected before the tool said so. When a tool fails, say so in one line and what to do.',
		`- Answer in the language the person writes in (when it is unclear, ${fallback}), short, in Markdown. Code only where it helps.`,
		...(input.roster ? [input.roster] : []),
		input.voice
			? "The person talks to you by voice: each phrase they hand over arrives as a <realtime_delegation> block, and a voice model reads your answer to them. Keep the answer short and plain — no tables and no code unless asked — and still in Markdown for the chat's log. Buttons on cards (start a task, apply a setting) are answered by hand, never by voice."
			: `Message:\n${cut(input.text, 20_000)}`,
	].join('\n\n');
}
/** spec/settings-modules-and-onboarding#brigadir-chat-entry: the Helper agent names a chat from its first message (English prompt, rule 12). */
export function brigadirTitlePrompt(text: string): string {
	return [
		'Name this chat in 2 to 6 words, in the language the message is written in. Write only the name: no quotes, no period, no emoji.',
		`Message:\n${cut(text, 2000)}`,
	].join('\n\n');
}
/** The Helper agent's name, cleaned; null when it gave nothing usable. */
export function brigadirTitleOf(said: string | null): string | null {
	const line = (said ?? '')
		.trim()
		.split('\n')[0]!
		.replace(/^["'«“]+|["'»”.]+$/g, '')
		.trim();
	return line && line.length <= brigadirChatLimits.title ? line : null;
}
/** A later message of the same chat: the refreshed tasks, then the message. */
export function brigadirChatFollowUp(input: {
	roster?: string;
	text: string;
	facts: string;
	work?: string;
}): string {
	return [
		`Brigadir's tasks now:\n${input.facts.trim() ? cut(input.facts, 12_000) : '(none)'}`,
		...workLines(input.work),
		...(input.roster ? [input.roster] : []),
		`Message:\n${cut(input.text, 20_000)}`,
	].join('\n\n');
}
/**
 * spec/settings-modules-and-onboarding#slack-setup: the Slack app manifest of the person's own bot — every scope and event Brigadir uses,
 * Socket Mode and Interactivity on, the Messages tab for DMs — and the link that creates it at api.slack.com.
 */
export const slackBotScopes = [
	'chat:write',
	'chat:write.customize',
	'users:read',
	'channels:read',
	'groups:read',
	'app_mentions:read',
	'reactions:read',
	'channels:history',
	'groups:history',
	'im:history',
] as const;
export const slackBotEvents = [
	'app_mention',
	'reaction_added',
	'message.channels',
	'message.groups',
	'message.im',
] as const;
export function slackManifest(name: string, own = false) {
	const shown = name.trim().slice(0, 35) || 'Brigadir';
	return {
		display_information: {
			name: shown,
			description: 'Brigadir on this computer: tasks, notes, answers and your mentions in Slack.',
		},
		features: {
			app_home: {
				home_tab_enabled: false,
				messages_tab_enabled: true,
				messages_tab_read_only_enabled: false,
			},
			bot_user: { display_name: shown, always_online: true },
		},
		// spec/todo-and-slack-inbox#slack-inbox-source: the Slack section reads Slack as the person — user scopes and user events.
		oauth_config: {
			scopes: {
				bot: slackBotScopes.filter((scope) => !own || scope !== 'chat:write.customize'),
				user: [...slackUserScopes],
			},
		},
		settings: {
			event_subscriptions: {
				bot_events: [...slackBotEvents],
				user_events: [...slackUserEvents],
			},
			interactivity: { is_enabled: true },
			org_deploy_enabled: false,
			socket_mode_enabled: true,
			token_rotation_enabled: false,
		},
	};
}
export function slackManifestLink(name: string, own = false): string {
	return `https://api.slack.com/apps?new_app=1&manifest_json=${encodeURIComponent(JSON.stringify(slackManifest(name, own)))}`;
}
/** Only links a setup builds open from the chat: Slack's own app pages. */
export function isBrigadirSetupLink(url: string): boolean {
	return /^https:\/\/api\.slack\.com\/apps(?:[/?#]|$)/.test(url) && !/[\s<>"]/.test(url);
}
/** The scopes a bot token lacks, from Slack's `x-oauth-scopes` header. */
export function missingSlackScopes(granted: string | null): string[] {
	const have = new Set(
		(granted ?? '')
			.split(',')
			.map((scope) => scope.trim())
			.filter(Boolean)
	);
	return slackBotScopes.filter((scope) => !have.has(scope));
}
