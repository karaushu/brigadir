import { z } from 'zod';
import {
	githubEvents,
	notionEvents,
	slackTriggerEvents,
	appModules,
	defaultModules,
	toolModule,
	type AppModules,
} from '@brigadir/core';
import { servedTools, serveToolSet, text, type McpCall, type Served, type Tool } from './mcp';

export { serveToolSet, type McpCall } from './mcp';

/**
 * spec/settings-modules-and-onboarding#brigadir-chat-tools: the tools of the Brigadir chat's agent, served by main through `mcp-relay` the way
 * a task's host serves its own. Each tool hands its arguments to main (`call(name, args)`) and returns main's answer as text. English by rule 12.
 */
const relay =
	(name: string): Tool['run'] =>
	async (args, call, signal) =>
		text(await call(name, args, signal));
const tool = (name: string, description: string, shape: z.ZodRawShape, when?: string): Tool => ({
	name,
	description,
	shape,
	...(when ? { when } : {}),
	run: relay(name),
});
const task = z.string().trim().min(1).max(200);
/** spec/coordinator#bot-matters: why, for the person; asked for only while a case is sorted out. */
const caseReason = z
	.string()
	.trim()
	.max(600)
	.optional()
	.describe('Only while you sort out a case from a bot: why, for the person.');

/** spec/todo-and-slack-inbox#todo-event: a reminder that waits for an event of a task. */
const todoWhen = z
	.object({
		event: z.enum(['pr-merged', 'task-completed', 'ci-failed']),
		task: z.string().trim().min(1).max(200).optional(),
	})
	.optional();
export const brigadirChatTools: readonly Tool[] = [
	tool(
		'bots_list',
		'List the other bots, responsibilities, projects, triggers, current work, state and Slack route.',
		{}
	),
	tool(
		'bot_handoff',
		'Pass a request to another bot. Prefer a name only if the request starts by addressing that bot. Otherwise match responsibility, projects and triggers. Supply all matching names as an array if ambiguous, [] if none.',
		{
			bot: z.union([task, z.array(task)]),
			text: z.string().trim().min(1).max(20000),
			origin: z.literal('chat'),
			reason: caseReason,
		}
	),
	// spec/bots#to-coordinator
	tool(
		'coordinator_handoff',
		"Hand work that is outside your role to the project's coordinator, who decides what to do with it. title: what it is, short. text: what you found, complete on its own: facts, numbers, names, where. why: why you do not do it yourself, one sentence. project: the name of one of your projects, only when you know it. link: the https address of the pull request, thread, error or page it is about. Write title, text and why in the language of the person. Returns what happens next.",
		{
			title: z.string().trim().min(1).max(120),
			text: z.string().trim().min(1).max(6000),
			why: z.string().trim().min(1).max(600),
			project: z.string().trim().min(1).max(200).optional(),
			link: z
				.string()
				.trim()
				.max(1000)
				.regex(/^https:\/\/\S+$/)
				.optional(),
		},
		'Use it once per case. Never for your own work, and not when the person only asked a question.'
	),
	// spec/coordinator#bot-matters: only the session that sorts a case out has it.
	tool(
		'matter_close',
		'Close the case: a task already handles it in full, or there is nothing to do.',
		{ reason: z.string().trim().min(1).max(600) }
	),
	tool(
		'settings_find',
		"Find Brigadir's settings by words in any language, by key or by place in Settings. Returns each setting's key, place, allowed values, current value and whether the person must confirm a change.",
		{ query: z.string().max(200).optional() },
		'Call it before settings_set when you are not sure of the key or the values.'
	),
	tool(
		'settings_set',
		"Change one of Brigadir's settings. The person sees a card with the old and the new value and Undo; a setting that removes part of the app or lets agents act without asking first shows Apply and Cancel, and the call waits for that.",
		{
			key: z.string().trim().min(1).max(200),
			value: z.union([z.string().max(200), z.number(), z.boolean(), z.null()]),
		},
		'Use it when the person asks to change how Brigadir looks or works. Change only what they asked for.'
	),
	tool(
		'settings_open',
		'Open the Settings window at the row of a setting, lit for a moment.',
		{ key: z.string().trim().min(1).max(200) },
		'Use it when the person wants to see or set something themselves.'
	),
	tool(
		'setup_start',
		'Start or continue a guided setup and show its steps in the chat. kind: "slack" — the person\'s own Slack bot; "remoteAccess" — control of this machine from another computer (opens its settings, which ask for a password). Returns the steps and which are done.',
		{ kind: z.enum(['slack', 'remoteAccess']), name: z.string().trim().min(1).max(80).optional() },
		'Use it when the person asks to set up, connect or turn on one of these. For slack, pass name: what the bot is called (ask them if they did not say; Brigadir by default).'
	),
	tool(
		'secret_request',
		'Show a secret field in the chat for the person to paste a token into. The value goes from the field to Brigadir and the system key store; you never see it. kind: "slackBotToken" (xoxb-…), "slackAppToken" (xapp-…) or "slackUserToken" (xoxp-…, the person\'s own User OAuth Token for the Slack section). Waits until the person pastes it or closes the card, then returns the check: connected as @bot, the scopes that are missing, or Slack\'s error.',
		{ kind: z.enum(['slackBotToken', 'slackAppToken', 'slackUserToken']) },
		"Never ask the person to paste a token, key or password into the chat itself: use this card. Before it, say in a sentence what the token is for; the card itself shows the steps to get it with a link to the Slack app's page. A user token needs the person's own Slack app: unless you know Slack is set up, call setup_start kind slack first, which says which tokens are connected."
	),
	tool(
		'open_link',
		'Show a button for a link a setup built (the Slack app pages); it opens in the browser when the person clicks it. Other links are refused.',
		{ url: z.string().url().max(8000), label: z.string().trim().min(1).max(80) }
	),
	tool(
		'ask_user',
		'Ask the person a question and wait for their reply.',
		{ question: z.string().trim().min(1).max(500) },
		'Use when work cannot proceed without their answer. Never request secrets.'
	),
	tool(
		'trigger_propose',
		'Show one editable draft for confirmation. Never claim it is active. For Once use {kind:"once",at:ISO timestamp}. Repeat takes a rule such as {kind:"weekly",days:[1,2,3,4,5],times:["09:00"]} (Mon=1), hourly, interval or cron. Time zone is IANA. Use a project name for tasks. For Issue opened and Issue labeled, filters.label lists labels, comma-separated. No secrets.',
		{
			name: z.string().trim().min(1).max(120),
			event: z.enum([
				'Once',
				'Repeat',
				'Task finished',
				'Task needs you',
				'Task failed or hit a limit',
				'Review passed',
				'Review returned fixes',
				'New to-do',
				'New note with tag',
				...githubEvents,
				...notionEvents,
				...slackTriggerEvents,
			]),
			rule: z.record(z.string(), z.unknown()).optional(),
			timeZone: z.string().optional(),
			missed: z.enum(['catch-up', 'ask', 'skip']).optional(),
			runOnce: z.boolean().optional(),
			action: z.enum(['reply', 'task', 'post']),
			target: z.enum(['channel', 'dm', 'thread']).optional(),
			channel: z.string().optional(),
			filters: z
				.object({
					database: z.string().optional(),
					property: z.string().optional(),
					status: z.string().optional(),
					assignee: z.string().optional(),
					filterProperty: z.string().optional(),
					value: z.string().optional(),
					repo: z.string().optional(),
					branch: z.string().optional(),
					authorMode: z.enum(['only', 'except']).optional(),
					authors: z.string().optional(),
					fromTasks: z.literal('yes').optional(),
					label: z.string().optional(),
					channel: z.string().optional(),
					people: z.string().optional(),
					phrase: z.string().optional(),
					emoji: z.string().optional(),
				})
				.optional(),
			instructions: z.string().trim().min(1).max(8000),
			project: z.string().optional(),
			approval: z.enum(['start', 'ask', 'post']).optional(),
			startedBy: z.string().optional(),
			list: z.string().optional(),
			tag: z.string().optional(),
		}
	),
	tool(
		'create_task',
		'Propose a new task: a card with Start and Decline in the chat; waits for the person except during a handoff, when the proposal stays in Needs you and you continue immediately. projects: the main project first, the others join as folders. base: the branch to start from, only when the person named one. Returns the task id, or declined.',
		{
			projects: z.array(z.string().trim().min(1).max(200)).min(1).max(10),
			title: z.string().trim().min(1).max(80),
			prompt: z.string().trim().min(1).max(20000),
			base: z.string().trim().min(1).max(200).optional(),
			reason: caseReason,
		},
		'Use it for new work no task covers. The prompt must be complete on its own.'
	),
	tool(
		'propose_tasks',
		'Propose several tasks at once: one card with a check mark per task and one button; waits for the person. project: its name, only in the chat of all projects. title: what the split is for, in the language of the person. after: the title of an earlier task of this list, or the id of an open task; the task then starts by itself once that one is completed. start: backlog when it should wait for the person. note: one short line for the person, such as when it starts or why. optional: true leaves it unchecked. list: the id of a to-do list from todo_lists when this is a split of that list; then todos of each task are the ids of the to-dos it covers, each in one task at most. The card shows the to-dos of no task as left for the person, who can move them. Returns what was created, or declined.',
		{
			project: z.string().trim().min(1).max(200).optional(),
			title: z.string().trim().min(1).max(120),
			tasks: z
				.array(
					z.object({
						title: z.string().trim().min(1).max(80),
						prompt: z.string().trim().min(1).max(20000),
						after: z.string().trim().min(1).max(200).optional(),
						start: z.enum(['now', 'backlog']).optional(),
						note: z.string().trim().max(300).optional(),
						optional: z.boolean().optional(),
						todos: z.array(z.string().trim().min(1).max(200)).min(1).max(50).optional(),
					})
				)
				.min(1)
				.max(12),
			list: z.string().trim().min(1).max(200).optional(),
		},
		'Use it for work of more than one part. Every prompt must be complete on its own.'
	),
	tool(
		'task_after',
		'Let a backlog task start by itself once another task of the same project is completed; without after it stops waiting and stays in the backlog. reason: one short sentence for the person, in their language.',
		{
			task,
			after: z.string().trim().min(1).max(200).optional(),
			reason: z.string().trim().min(1).max(300),
		},
		'Use it when the person asks for an order of tasks or agrees to the one you advised.'
	),
	tool(
		'goal_set',
		'Set a goal: several tasks of one project under one name and due date, with their progress over the task list. Without goal it makes a new one; with goal (its id from the list of goals) it changes that one. add, remove: titles or ids of tasks. due: YYYY-MM-DD, or none to remove the date. close: true when the person no longer needs it. The person can undo it on its card.',
		{
			goal: z.string().trim().min(1).max(100).optional(),
			title: z.string().trim().min(1).max(80).optional(),
			due: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.literal('none')]).optional(),
			add: z.array(z.string().trim().min(1).max(200)).max(40).optional(),
			remove: z.array(z.string().trim().min(1).max(200)).max(40).optional(),
			close: z.boolean().optional(),
		},
		'Use it when the person names a goal, a release or a deadline for several tasks, or changes one.'
	),
	tool(
		'send_to_task',
		"Send a message to another task's agent, as the person would from that task's composer.",
		{ task, text: z.string().trim().min(1).max(12000), reason: caseReason },
		'Use it when the person asks to change or tell something to work a task already covers.'
	),
	tool(
		'ask_task',
		"Ask a task's agent a question in its own side session, without stopping or steering it. Returns its answer.",
		{ task, question: z.string().trim().min(1).max(4000) },
		'Use it for why something was done or what was decided in a task.'
	),
	tool(
		'open_task',
		'Open a task in Brigadir.',
		{ task },
		'Use it when the person wants to look at a task.'
	),
	tool(
		'note',
		"Save a note in Brigadir's Notes: the person's own words, or a summary of this chat they asked for. project: a project's name, or none.",
		{
			text: z.string().trim().min(1).max(20000),
			title: z.string().trim().min(1).max(200).optional(),
			project: z.string().trim().min(1).max(200).optional(),
		},
		'Use it when the person asks to save, note or remember something. Keep their words as they wrote them.'
	),
	tool(
		'watch',
		'Tell the person in this chat when something happens to a task: kinds "ci" (a CI run of its PR ends), "merged" (its PR is merged), "done" (a turn ends or the task is completed). Each kind tells once.',
		{
			task,
			kinds: z
				.array(z.enum(['ci', 'merged', 'done']))
				.min(1)
				.max(3),
		},
		'Use it when the person asks to let them know, ping or tell them about a task later.'
	),
	tool('unwatch', 'Stop telling about a task in this chat; without task, about every task.', {
		task: task.optional(),
	}),
	// spec/todo-and-slack-inbox#todo-chat-tools: the person's own to-do lists (the Todo module).
	tool(
		'todo_add',
		"Add a to-do to the person's Todo: title, an optional Markdown description, the project by name (none — No project) and the list by name (a missing list in that project is made; none — the project's most recently changed list, else a new list Inbox). remind: a reminder at a time — at is ISO 8601 (with an offset, or a local time like 2026-12-08T17:00 in the computer's zone), repeat daily, weekdays, weekly or monthly, sound an installed sound's name or none (left out — the person's default). At its time Brigadir shows a notification and plays the sound. when, instead of remind: the reminder waits for an event of a task — event pr-merged (its pull request is merged), task-completed or ci-failed; task is the task's id or name. The person sees a card with Open list.",
		{
			title: z.string().trim().min(1).max(500),
			description: z.string().max(20000).optional(),
			project: z.string().trim().min(1).max(200).optional(),
			list: z.string().trim().min(1).max(120).optional(),
			remind: z
				.object({
					at: z.string().trim().min(1).max(40),
					repeat: z.enum(['daily', 'weekdays', 'weekly', 'monthly']).optional(),
					sound: z.string().trim().min(1).max(64).optional(),
				})
				.optional(),
			when: todoWhen,
		},
		'Use it when the person asks to remember to do something themselves, or to add it to a to-do list; «remind me at 17:00 to call» is one call with remind. Not for work an agent should do: that is create_task.'
	),
	// spec/todo-and-slack-inbox#todo-offer
	tool(
		'todo_suggest',
		"Offer the person a to-do without adding it: they see a card with the title, the description and the reminder, and add it to their Todo with one click or leave it. title in the person's language; description: optional Markdown; project by name (none — No project); remind: at (ISO 8601) and repeat. Nothing is on a list until they add it, so do not say that it is.",
		{
			title: z.string().trim().min(1).max(500),
			description: z.string().max(20000).optional(),
			project: z.string().trim().min(1).max(200).optional(),
			remind: z
				.object({
					at: z.string().trim().min(1).max(40),
					repeat: z.enum(['daily', 'weekdays', 'weekly', 'monthly']).optional(),
				})
				.optional(),
		},
		'Use it when the talk leaves something the person has to do themselves later and they did not ask you to write it down. When they ask for it, call todo_add.'
	),
	tool(
		'todo_remind',
		"Set, change or remove the reminder of an existing to-do. item: the to-do's id from todo_lists (item-…) or its title. at: ISO 8601 (with an offset, or a local time in the computer's zone); left out — the reminder is removed. repeat: daily, weekdays, weekly or monthly. sound: an installed sound's name or none. when, instead of at: the reminder waits for an event of a task — event pr-merged, task-completed or ci-failed; task is its id or name.",
		{
			item: z.string().trim().min(1).max(500),
			at: z.string().trim().min(1).max(40).optional(),
			repeat: z.enum(['daily', 'weekdays', 'weekly', 'monthly']).optional(),
			sound: z.string().trim().min(1).max(64).optional(),
			when: todoWhen,
		},
		'Use it when the person asks to be reminded of a to-do that is already on a list, or to move or drop its reminder.'
	),
	tool(
		'todo_lists',
		"The person's to-do lists: each list's id and name, project, how many items are done and its open items with their ids. project: only that project's lists (a name, or \"none\" for lists without one).",
		{ project: z.string().trim().min(1).max(200).optional() },
		'Call it before todo_add when you are not sure which list fits.'
	),
	// spec/settings-modules-and-onboarding#memory-tools: Brigadir memory — facts from the person's own words, kept across chats.
	tool(
		'memory_save',
		"Remember a fact from the person's own words in Brigadir memory. kind: person (a person, their role, projects, Slack member ID), place (a Slack channel and what goes there), procedure (a step that recurs), preference (how the person wants Brigadir to work), fact (anything they asked to remember). text: one short line in their language. project: a project's name, only when the fact is about one project. person: {name, slackId} for a fact about a person. A fact of the same person, or the same text, updates that entry. The person sees «Remembered: …» with Undo. Returns the entry id, or why it was refused.",
		{
			shared: z.boolean().optional(),
			kind: z.enum(['person', 'place', 'procedure', 'preference', 'fact']),
			text: z.string().trim().min(1).max(500),
			project: z.string().trim().min(1).max(200).optional(),
			person: z
				.object({
					name: z.string().trim().min(1).max(120),
					slackId: z.string().trim().max(30).optional(),
				})
				.optional(),
		},
		'Use it, without asking, when the person tells something that will matter again: who does what, where to write, a step that recurs, how they want things done, or «remember this». Only their own words: never what someone else said, the content of one piece of work, what code, git or tasks show, secrets or judgments about people.'
	),
	tool(
		'memory_update',
		'Change the text of a fact in Brigadir memory by its id (from the Memory block or memory_search). The old text stays for Undo.',
		{
			shared: z.boolean().optional(),
			id: z.string().trim().min(1).max(64),
			text: z.string().trim().min(1).max(500),
		},
		'Use it when the person says something that changes a fact you have: «now the lead QA is Olia».'
	),
	tool(
		'memory_forget',
		'Remove a fact from Brigadir memory by its id.',
		{ id: z.string().trim().min(1).max(64) },
		'Use it when the person says a fact is wrong, no longer true, or asks to forget it.'
	),
	tool(
		'memory_search',
		'Find facts in Brigadir memory by words in any language: id, kind, text, project and person of each.',
		{ query: z.string().max(200) },
		'Use it when the Memory block above does not have what you need: a person, a channel, a step.'
	),
];
const jointTools = {
	joint_plan: tool(
		'joint_plan',
		'Post the plan first. Give one short assignment per bot, including yourself. Use the exact names supplied.',
		{ lines: z.array(z.object({ name: task, work: z.string().trim().min(1).max(500) })).min(2) }
	),
	joint_summary: tool(
		'joint_summary',
		'Post the final summary. Include Markdown links to evidence in each relevant section.',
		{
			dateRange: z
				.string()
				.trim()
				.max(80)
				.optional()
				.describe(
					'Short date range covered by the findings, in the requester’s language, if specified.'
				),
			changed: z.string().min(1),
			risks: z.string().min(1),
			findings: z.string().min(1),
		}
	),
};
const served = new Map<string, Served>();
/** spec/bots#agent: Brigadir's own tools — its settings and setups; another bot's chat has none of them. */
export const brigadirOnlyTools: readonly string[] = [
	'bots_list',
	'bot_handoff',
	'settings_find',
	'settings_set',
	'settings_open',
	'setup_start',
	'secret_request',
	'open_link',
];
/** spec/coordinator#coordinator-agent: only a coordinator has these. */
export const coordinatorTools: readonly string[] = ['propose_tasks', 'task_after', 'goal_set'];
/** spec/coordinator#bot-matters: what the session that sorts out a case has; the first four settle it. */
export const matterActs: readonly string[] = [
	'send_to_task',
	'bot_handoff',
	'create_task',
	'matter_close',
];
export const matterTools: readonly string[] = [
	...matterActs,
	'ask_task',
	'bots_list',
	'memory_search',
];
/** Brigadir's and the coordinators' chats have neither: they are for a bot and for a case. */
export const matterOnlyTools: readonly string[] = ['coordinator_handoff', 'matter_close'];
/** spec/bots#agent: a bot's chat acts on work only — tasks, notes and memory. Everything else the Brigadir chat has is not served to it. */
export const botChatTools: readonly string[] = [
	'watch',
	'unwatch',
	'trigger_propose',
	'ask_user',
	'coordinator_handoff',
	'create_task',
	'send_to_task',
	'ask_task',
	'open_task',
	'note',
	'memory_save',
	'memory_update',
	'memory_forget',
	'memory_search',
];
/** spec/notifications-slack-notes-and-schedules#notes: the only tool of a note's chat — the to-do it offers. */
export const noteDroppedTools: readonly string[] = brigadirChatTools
	.map((item) => item.name)
	.filter((name) => name !== 'todo_suggest');
/** The Brigadir chat's tools a bot's chat does not have. */
export const botDroppedTools: readonly string[] = brigadirChatTools
	.map((item) => item.name)
	.filter((name) => !botChatTools.includes(name));
/**
 * spec/settings-modules-and-onboarding#module-off: a module switched off takes its tools from the chat (the Todo module, todo_*).
 * `drop` — tools this chat does not have (spec/bots#agent).
 */
export function brigadirChatServed(
	modules: AppModules = defaultModules,
	drop: readonly string[] = [],
	joint?: keyof typeof jointTools
): Served {
	const off = appModules.filter((module) => !modules[module]),
		key = `${joint ?? ''}|${off.join(',')}|${[...drop].sort().join(',')}`;
	let set = served.get(key);
	if (!set) {
		set = servedTools(
			[...brigadirChatTools, ...(joint ? [jointTools[joint]] : [])].filter((tool) => {
				if (drop.includes(tool.name)) return false;
				const module = toolModule(tool.name);
				return !module || modules[module];
			})
		);
		served.set(key, set);
	}
	return set;
}
export const brigadirChatInstructions =
	"These are Brigadir's own tools: its settings, guided setups, secret fields, tasks and memory. Use them instead of editing Brigadir's files or asking the person to do it in Settings. A token, key or password never goes through the chat: ask for it with secret_request. Only what a tool returned happened.";
export const botChatInstructions =
	"These are Brigadir's tools for a bot: tasks, notes and memory. You never edit code yourself: work on code is a task. Only what a tool returned happened.";
export const noteChatInstructions =
	"This is Brigadir's tool for the chat of a note: it offers the person a to-do, and they decide.";
/** Serves the Brigadir chat's tools on a socket `mcp-relay` handed over. */
export function serveBrigadirChat(
	socket: Parameters<typeof serveToolSet>[0],
	call: McpCall,
	modules: { current(): AppModules; subscribe(listener: () => void): () => void } = {
		current: () => defaultModules,
		subscribe: () => () => {},
	},
	drop: readonly string[] = [],
	joint?: keyof typeof jointTools
) {
	return serveToolSet(
		socket,
		{
			tools: () => brigadirChatServed(modules.current(), drop, joint),
			instructions: () =>
				drop.includes('note')
					? noteChatInstructions
					: drop.includes('settings_set')
						? botChatInstructions
						: brigadirChatInstructions,
			subscribe: (listener) => modules.subscribe(listener),
		},
		call
	);
}
