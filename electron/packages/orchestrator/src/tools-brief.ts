import {
	humanToolsAllowed,
	simulatorQueued,
	type CrewProcessRole,
	type WorkspaceTools,
} from './tools';
/**
 * spec/agents-and-providers#tools-awareness: an agent uses only the tools it knows about. English by rule 12. Built from the modules that are on (spec/settings-modules-and-onboarding#module-off) and
 * the role of the session; a module switched off is never named. Three texts: the MCP `instructions`, a short line of
 * the first-prompt brief for Codex and the CLI, which may not show those instructions to the model, and the foreman's
 * sentence about its crew's tools.
 */
/** `a, b and c`; falsy items are left out. */
function words(items: readonly (string | false | undefined)[], last: 'and' | 'or'): string {
	const kept = items.filter((item): item is string => Boolean(item));
	return kept.length > 1
		? `${kept.slice(0, -1).join(', ')} ${last} ${kept.at(-1)}`
		: (kept[0] ?? '');
}
/** The workspace modules, plus Slack: `slack_post` is the person's tool, so only the root agent of a task hears of it. */
export type BriefTools = WorkspaceTools & {
	slack?: boolean;
	/** spec/notifications-slack-notes-and-schedules#slack-bot-name: the name the bot has in Slack; `null` — unknown. */
	slackBot?: string | null;
	/** spec/agents-and-providers#session-brief: the `schedules` module is on, so `create_task` can propose a schedule. */
	schedules?: boolean;
	/** spec/todo-and-slack-inbox#todo-agent-tools: the `todo` module is on, so the person's reminders are to-dos (`todo_add`). */
	todo?: boolean;
	/** spec/crew#pr-review-brief: the session is the foreman of a PR review, whose agents get no parts. */
	prReview?: boolean;
};
/** spec/crew#smoke: a foreman or a lead changes no files, so it is never told to check a change of its own. */
const leads = (role: CrewProcessRole | null) => role === 'foreman' || role === 'lead';
/**
 * spec/notifications-slack-notes-and-schedules#slack-agent-post: a task's Slack messages come from Brigadir's bot unless the person asks for their own name;
 * spec/notifications-slack-notes-and-schedules#slack-bot-name: the agent knows the bot by the name it has in Slack.
 */
export function slackRule(bot?: string | null): string {
	const name = bot?.replace(/^@/, '').trim();
	const known = name
		? ` In Slack this bot is @${name}: when the person asks ${name} (or @${name}) to post, write, reply or tell something in Slack, that is slack_post.`
		: '';
	return `Every Slack message you send goes through slack_post, from Brigadir's bot, also when the person only says to write or reply in Slack.${known} ${slackRuleRest}`;
}
const slackRuleRest =
	"Another Slack tool or connector of yours posts under the person's own name: send with it only when the person asks in words for a message from themselves; reading Slack with it is fine. When slack_post cannot post, tell the person the reason and do not post as them instead.";
const sharedSimulator =
	'You get a device of your own when one can start, and your own Metro port (RCT_METRO_PORT, in your session and terminals): start Metro in your worktree on it. When no device can start (the device cap, low memory), you share one with your crew: while another agent uses it, your call waits up to 60 seconds; if it is still busy, do other work and retry later.';
const deviceKinds =
	'Pass device to any simulator tool to use another kind (iPhone, iPad, Android, a model such as iPhone 17 Pro); simulator_state lists the devices and who holds each.';
/** spec/search-menus-and-commands#task-ports: a task without a range has no variable, so the sentence says how to tell. */
const taskPorts =
	'When BRIGADIR_PORT is set in your environment, ten ports from it on belong to this task alone: start your servers on them, so they do not take a port of another task.';
/** spec/smoke-run#brief: the smoke run and Ready to look, for the agents that have them; empty without the browser and the simulator. */
export function smokeBrief(role: CrewProcessRole | null, tools: BriefTools): string {
	if (!tools.browser && !tools.simulator) return '';
	const both = words([tools.browser && 'browser', tools.simulator && 'simulator'], 'and');
	if (role === 'developer')
		return 'Run a smoke run (smoke_start, then smoke_report) only when your part prompt asks for one. As soon as a screen of your part is assembled, call ready_to_look once for it.';
	if (role !== null && role !== 'auto') return '';
	return `When a change a person can see is done, check it once with a smoke run before the review before the pull request: smoke_start with the flows it touches, go through them once with smoke_step as you begin each, then smoke_report with what passed, what failed, and what you could not check and why. The person sets its time limit; at the limit the ${both} tools stop answering until you file the report.${role === 'auto' ? ' With hired workers, run it once after their parts are back, not per part.' : ''} As soon as a screen you build is assembled, call ready_to_look once for it.`;
}
/** spec/agents-and-providers#tools-awareness: the `instructions` of `initialize`; the console line stays when every module is off (spec/terminal-and-cli-agents#agent-console-tools). */
export function toolsInstructions(role: CrewProcessRole | null, tools: BriefTools): string {
	const lines: string[] = [];
	if (tools.browser)
		lines.push(
			`- A real browser in the window of this task (browser_*). ${role === 'developer' ? 'When your task prompt asks for a check of a page, open the page yourself' : 'When you need to see a page, open it'} with browser_open, ${role === 'developer' ? 'check' : 'read'} it with browser_ui and browser_screenshot, and click, type and navigate with browser_act. Read browser_console and browser_network when something looks wrong. Local pages need no permission.`
		);
	if (tools.simulator)
		lines.push(
			`- The project simulator, an iOS Simulator or Android Emulator device (simulator_*). ${role === 'developer' ? 'For a React Native or other mobile app, check your change on the device when your task prompt asks for it' : 'When you need to see a React Native or other mobile app'}: simulator_open, simulator_ui, simulator_act, simulator_wait, simulator_screenshot, simulator_logs. ${deviceKinds}${simulatorQueued(role) ? ` ${sharedSimulator}` : ''}`
		);
	const smoke = smokeBrief(role, tools);
	if (smoke) lines.push(`- ${smoke}`);
	if (tools.commands)
		lines.push(
			`- The project's saved commands (commands_*): dev servers, builds, tests and scripts the person runs from the toolbar. Call commands_list before you start one yourself and run it with commands_run, not with your shell: it runs in the console of this task, where the person sees it, and gives you its local address. Use your shell only when no saved command fits. ${taskPorts}`
		);
	// spec/terminal-and-cli-agents#agent-console-tools: the console is in every task, so this line is always there.
	lines.push(
		'- The console of this task (console_*): the terminal tabs the person opened beside you, with the dev servers, logs and commands they run there. When the person mentions the console, a log, an error on their screen or a server they started, call console_list and read it with console_read instead of asking them to paste the output.'
	);
	if (tools.slack && humanToolsAllowed(role))
		lines.push(`- Slack (slack_post). ${slackRule(tools.slackBot)}`);
	const asks = words(
			[
				tools.browser && 'open a page',
				tools.simulator && 'tap through the app',
				tools.commands && 'start a server',
				'paste the console output',
			],
			'or'
		),
		places = words(
			[tools.browser && 'in the browser', tools.simulator && 'on the simulator'],
			'and'
		),
		seen = [places && `every action you take ${places}`, tools.commands && 'every command you run']
			.filter(Boolean)
			.join(', and ');
	return [
		'Brigadir, the app this session runs in, gives you tools a person would otherwise use for you:',
		...lines,
		`${leads(role) ? 'Do' : 'Check yourself what these tools can check: do'} not ask the person to ${asks} for you.${seen ? ` The person sees ${seen}.` : ''}`,
		...(leads(role) && !tools.prReview
			? [
					'Your agents have the same tools: a part proves itself with the command its prompt names, and one agent checks the running app once, on the integrated work.',
				]
			: role === 'auto'
				? [
						'Workers you hire have the same tools: a part proves itself with the command its prompt names; you check the running app once, on the integrated work.',
					]
				: []),
	].join('\n');
}
/** spec/agents-and-providers#tools-awareness: the same in one paragraph of the first-prompt brief; it names the console in any case (spec/terminal-and-cli-agents#agent-console-tools). */
export function toolsBrief(role: CrewProcessRole | null, tools: BriefTools): string {
	const named = [
		tools.browser && 'a real browser (browser_open, browser_ui, browser_screenshot, browser_act)',
		tools.simulator &&
			'the project simulator for a React Native or mobile app (simulator_*, with device for another kind: iPhone, iPad, Android)',
		tools.commands && "the project's saved commands (commands_*)",
		'the console of this task (console_list, console_read)',
	];
	const list = words(named, 'and');
	// spec/smoke-run#brief: a solo and an Auto agent hear of the check in the running app once, in the smoke sentence.
	const check =
		!leads(role) && (tools.browser || tools.simulator)
			? `${role === 'developer' ? ` When your task prompt asks for a check in the running app, do it yourself: open the ${words([tools.browser && 'page', tools.simulator && 'app'], 'or')}, look at it and click through it.` : ''} Do not ask the person to check what you can check; they see each of your actions.`
			: '';
	const queue =
		tools.simulator && simulatorQueued(role)
			? ' You get a simulator device and a Metro port of your own when one can start; otherwise a call may wait for the shared device, and if it stays busy, retry later.'
			: '';
	const slack = tools.slack && humanToolsAllowed(role) ? ` ${slackRule(tools.slackBot)}` : '';
	const smoke = smokeBrief(role, tools);
	return `This app gives you ${list}.${check}${tools.commands ? ` ${taskPorts}` : ''}${smoke ? ` ${smoke}` : ''}${queue}${slack}`;
}
/** spec/agents-and-providers#tools-awareness, spec/crew#smoke: how the foreman's plan uses its crew's tools; empty when no module is on. */
export function crewToolsBrief(tools: WorkspaceTools): string {
	const named = [
		tools.browser && 'a real browser (browser_*)',
		tools.simulator && 'the project simulator (simulator_*)',
		tools.commands && "the project's saved commands (commands_*)",
	];
	const list = words(named, 'and');
	if (!list) return '';
	const places = words([tools.browser && 'browser', tools.simulator && 'simulator'], 'or');
	return [
		`Your agents have ${list}, as you do.`,
		...(tools.commands
			? [
					'A part that needs a dev server, a build or the tests says that the agent runs them as project commands.',
				]
			: []),
		...(places
			? [`A check in the ${places} is the one smoke described above, not a step of every part.`]
			: []),
		...(tools.simulator
			? [
					'Each of your agents gets a simulator device of its own when one can start; otherwise they take turns.',
				]
			: []),
	].join(' ');
}
