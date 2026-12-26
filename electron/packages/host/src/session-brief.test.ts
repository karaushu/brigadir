import { it, expect } from 'vitest';
import {
	parsePlanBlock,
	planBlockKinds,
	autoSpec,
	builtinAgentTemplates,
	crewPalette,
	defaultAutoBudget,
	resolveCrew,
	templateLookup,
	findSpecAgent,
	type AgentTemplate,
	type CrewTemplate,
} from '@brigadir/core';
import {
	checklistBrief,
	reviewQuestionsBrief,
	commandsBrief,
	contextBrief,
	sourcesBrief,
	crewBrief,
	planApprovalBrief,
	answerDrawingsBrief,
	planBlocksBrief,
	subagentBrief,
	sessionBrief,
	schedulesBrief,
	todoBrief,
	worktreeBrief,
	type CrewContext,
} from './crew';
import { toolsBrief } from '@brigadir/orchestrator';

const crew: CrewTemplate = {
	schemaVersion: 1,
	id: 'c',
	name: 'C',
	builtin: false,
	root: {
		id: 'root',
		name: 'Бригадир',
		template: 'foreman-default',
		agents: [{ id: 'dev', name: 'Розробник', template: 'developer' }],
	},
};
const spec = resolveCrew(crew, {
	lookup: templateLookup([]),
	defaultProvider: 'claude',
	defaults: () => null,
	now: '2026-10-01T10:00:00.000Z',
});
const key = { projectId: 'p', id: 't' };
const foreman: CrewContext = {
	role: 'foreman',
	crewKey: key,
	spec,
	node: spec.root,
	parent: null,
	parentKey: null,
	isRoot: true,
};
const worker: CrewContext = {
	role: 'developer',
	crewKey: key,
	spec,
	node: findSpecAgent(spec.root, 'dev')!,
	parent: spec.root,
	parentKey: key,
	isRoot: false,
};

it('gives a session without a crew the checklist sentence, Claude the plan sentence, and both the context sentence (spec/chat-turns-plans-and-questions#checklist-tools, spec/chat-turns-plans-and-questions#plan-approval, spec/agents-and-providers#context-tools)', () => {
	expect(sessionBrief(null, 'codex')).toBe(
		`${checklistBrief}\n\n${reviewQuestionsBrief}\n\n${worktreeBrief}\n\n${planBlocksBrief}\n\n${answerDrawingsBrief(true)}\n\n${contextBrief}\n\n${sourcesBrief}`
	);
	expect(sessionBrief(null, 'claude')).toBe(
		`${checklistBrief}\n\n${reviewQuestionsBrief}\n\n${worktreeBrief}\n\n${planApprovalBrief}\n\n${planBlocksBrief}\n\n${answerDrawingsBrief(true)}\n\n${contextBrief}\n\n${sourcesBrief}`
	);
});

it('puts the checklist and context sentences after the role brief of the foreman, without the plan-mode sentence: it plans through propose_plan (spec/chat-turns-plans-and-questions#plan-approval, spec/crew#plan, spec/agents-and-providers#context-tools)', () => {
	const brief = sessionBrief(foreman, 'claude');
	expect(brief.startsWith(crewBrief(foreman))).toBe(true);
	expect(
		brief.endsWith(
			`\n\n${checklistBrief}\n\n${worktreeBrief}\n\n${answerDrawingsBrief(false)}\n\n${contextBrief}\n\n${sourcesBrief}`
		)
	).toBe(true);
	expect(brief).not.toContain('EnterPlanMode');
	expect(
		sessionBrief(foreman, 'codex').endsWith(
			`\n\n${checklistBrief}\n\n${worktreeBrief}\n\n${answerDrawingsBrief(false)}\n\n${contextBrief}\n\n${sourcesBrief}`
		)
	).toBe(true);
});

it('gives a crew worker neither the plan nor the context sentence (spec/chat-turns-plans-and-questions#plan-approval, spec/agents-and-providers#context-tools)', () => {
	const brief = sessionBrief(worker, 'claude');
	expect(brief.startsWith(crewBrief(worker))).toBe(true);
	expect(
		brief.endsWith(`\n\n${checklistBrief}\n\n${reviewQuestionsBrief}\n\n${worktreeBrief}`)
	).toBe(true);
	expect(brief).not.toContain('EnterPlanMode');
	expect(brief).not.toContain('editor_state');
});

it('points a Codex or CLI session at the saved project commands, a crew worker too (spec/search-menus-and-commands#agent-command-tools, spec/agents-and-providers#tools-awareness)', () => {
	expect(sessionBrief(null, 'codex', { commands: true })).toBe(
		`${checklistBrief}\n\n${reviewQuestionsBrief}\n\n${worktreeBrief}\n\n${planBlocksBrief}\n\n${answerDrawingsBrief(true)}\n\n${contextBrief}\n\n${sourcesBrief}\n\n${commandsBrief}`
	);
	// The MCP instructions say it to a Claude session; a CLI session may not see them.
	expect(sessionBrief(null, 'claude', { commands: true })).not.toContain(commandsBrief);
	expect(sessionBrief(null, 'claude', { commands: true, cli: true })).toContain(commandsBrief);
	expect(
		sessionBrief(foreman, 'codex', { commands: true }).endsWith(
			`\n\n${contextBrief}\n\n${sourcesBrief}\n\n${commandsBrief}`
		)
	).toBe(true);
	expect(sessionBrief(worker, 'codex', { commands: true })).toBe(
		`${crewBrief(worker)}\n\n${checklistBrief}\n\n${reviewQuestionsBrief}\n\n${worktreeBrief}\n\n${commandsBrief}`
	);
	expect(commandsBrief).toContain('Start a dev server as a project command');
});

it('tells a solo agent and a crew developer, not a foreman, that they answer their reviewers with prompt_task (spec/reviews#reviewer-questions)', () => {
	expect(sessionBrief(null, 'codex')).toContain(reviewQuestionsBrief);
	expect(sessionBrief(foreman, 'claude')).not.toContain(reviewQuestionsBrief);
	expect(sessionBrief(worker, 'codex')).toContain(reviewQuestionsBrief);
	expect(reviewQuestionsBrief).toContain('prompt_task');
});

it('tells every session, a crew worker too, not to create worktrees of its own (spec/tasks#agent-worktrees)', () => {
	for (const context of [null, foreman, worker])
		for (const provider of ['claude', 'codex'] as const)
			expect(sessionBrief(context, provider)).toContain(worktreeBrief);
	expect(worktreeBrief).toContain('git worktree add');
});

it('teaches a plan with examples of every block that the app draws, to sessions that present a plan to the person (spec/chat-turns-plans-and-questions#plan-blocks)', () => {
	const shown = [...planBlocksBrief.matchAll(/^```(plan-\w+)\n([\s\S]*?)^```$/gm)].map(
		([, info, text]) => parsePlanBlock(info!, text!)?.kind
	);
	expect(shown.toSorted()).toEqual([...planBlockKinds].toSorted());
	for (const provider of ['claude', 'codex'] as const) {
		expect(sessionBrief(null, provider)).toContain(planBlocksBrief);
		expect(sessionBrief(foreman, provider)).not.toContain(planBlocksBrief);
		expect(sessionBrief(worker, provider)).not.toContain(planBlocksBrief);
	}
});

it('tells sessions that talk to the person to draw in an answer only when it helps, with the syntax where no plan brief gives it (spec/chat#answer-drawings)', () => {
	for (const provider of ['claude', 'codex'] as const) {
		expect(sessionBrief(null, provider)).toContain(answerDrawingsBrief(true));
		expect(sessionBrief(foreman, provider)).toContain(answerDrawingsBrief(false));
		expect(sessionBrief(worker, provider)).not.toContain('Payment path');
		expect(sessionBrief(foreman, provider, { cli: true })).not.toContain('Payment path');
	}
	expect(answerDrawingsBrief(true)).not.toContain('plan-rollout');
	expect(answerDrawingsBrief(false)).toContain('```plan-rollout\n');
});

const allOn = { browser: true, simulator: true, commands: true };
it('names the tools in the brief of Codex and the CLI only, built from the modules that are on (spec/agents-and-providers#tools-awareness)', () => {
	expect(sessionBrief(null, 'claude', { tools: allOn })).not.toContain('browser_open');
	expect(sessionBrief(null, 'codex', { tools: allOn })).toBe(
		`${checklistBrief}\n\n${reviewQuestionsBrief}\n\n${worktreeBrief}\n\n${planBlocksBrief}\n\n${answerDrawingsBrief(true)}\n\n${contextBrief}\n\n${sourcesBrief}\n\n${toolsBrief(null, allOn)}`
	);
	expect(sessionBrief(null, 'claude', { tools: allOn, cli: true })).toContain(
		toolsBrief(null, allOn)
	);
	const browserOnly = sessionBrief(null, 'codex', {
		tools: { browser: true, simulator: false, commands: false },
	});
	expect(browserOnly).toContain('browser_open');
	expect(browserOnly).not.toMatch(/simulator|commands_/);
	// spec/terminal-and-cli-agents#agent-console-tools: with every module off the brief still names the console.
	const none = { browser: false, simulator: false, commands: false };
	expect(sessionBrief(null, 'codex', { tools: none })).toBe(
		`${checklistBrief}\n\n${reviewQuestionsBrief}\n\n${worktreeBrief}\n\n${planBlocksBrief}\n\n${answerDrawingsBrief(true)}\n\n${contextBrief}\n\n${sourcesBrief}\n\n${toolsBrief(null, none)}`
	);
	expect(toolsBrief(null, none)).toBe(
		'This app gives you the console of this task (console_list, console_read).'
	);
	expect(toolsBrief('developer', allOn)).toContain('a Metro port of your own');
	expect(toolsBrief(null, allOn)).not.toContain('a Metro port of your own');
	expect(toolsBrief(null, allOn)).toContain('device for another kind');
	// spec/notifications-slack-notes-and-schedules#slack-agent-post: Codex and the CLI hear the Slack rule in the first prompt.
	expect(toolsBrief(null, { ...allOn, slack: true })).toContain('goes through slack_post');
	expect(toolsBrief('developer', { ...allOn, slack: true })).not.toContain('slack_post');
	expect(toolsBrief(null, allOn)).not.toContain('slack_post');
});

// spec/agents-and-providers#tools-awareness: the whole first-prompt brief of a solo agent, a foreman and a worker, with every module on, as goldens.
it('keeps the briefs of a solo agent, a foreman and a worker as goldens (spec/agents-and-providers#tools-awareness)', async () => {
	const options = { commands: true, tools: allOn };
	// spec/reviews#classes: a solo agent that writes code states its class before its first edit.
	await expect(sessionBrief(null, 'codex', { ...options, classes: 'solo' })).toMatchFileSnapshot(
		'../fixtures/briefs/solo-codex.txt'
	);
	await expect(sessionBrief(foreman, 'codex', options)).toMatchFileSnapshot(
		'../fixtures/briefs/foreman-codex.txt'
	);
	await expect(sessionBrief(worker, 'codex', options)).toMatchFileSnapshot(
		'../fixtures/briefs/worker-codex.txt'
	);
	await expect(sessionBrief(worker, 'claude', options)).toMatchFileSnapshot(
		'../fixtures/briefs/worker-claude.txt'
	);
});

// spec/crew#auto-roles: the Auto agent's palette, as the brief gives it — each role with its rights, When to use and model — is a golden too.
it('keeps the brief of an Auto agent with the built-in roles and an own one as a golden (spec/crew#auto-brief)', async () => {
	const own: AgentTemplate = {
		id: 'vision',
		name: 'Vision developer',
		role: 'developer',
		provider: 'codex',
		choices: { configOptions: { model: 'gpt-6-astra', reasoning_effort: 'high' } },
		choiceNames: { model: 'GPT-6 Astra', reasoning_effort: 'High' },
		whenToUse: 'Parts that work from screenshots',
		instructions: '',
		builtin: false,
	};
	const agents = [...builtinAgentTemplates, own];
	const roles = crewPalette(
		agents,
		{ lookup: templateLookup(agents), defaultProvider: 'claude' },
		[]
	).templates;
	const spec = autoSpec({ provider: 'claude', createdAt: '2026-10-01T10:00:00.000Z' });
	const auto: CrewContext = {
		role: 'auto',
		crewKey: key,
		spec,
		node: spec.root,
		parent: null,
		parentKey: null,
		isRoot: true,
		auto: { roles, budget: defaultAutoBudget },
		worktree: true,
	};
	const brief = sessionBrief(auto, 'claude', { commands: true, tools: allOn, classes: 'auto' });
	expect(brief).toContain(
		'`Tester` (writes code; when to use: Writes tests, changes no production code; Claude · Sonnet)'
	);
	expect(brief).toContain(
		'`Vision developer` (writes code; when to use: Parts that work from screenshots; Codex · GPT-6 Astra · High)'
	);
	expect(brief).not.toMatch(/`Foreman` \(/);
	await expect(brief).toMatchFileSnapshot('../fixtures/briefs/auto-claude.txt');
});

// spec/agents-and-providers#subagent-model
it('tells a Claude session what to hand its subagents only when they got a model of their own', () => {
	expect(sessionBrief(null, 'claude')).not.toContain(subagentBrief);
	expect(sessionBrief(null, 'claude', { subagents: true })).toContain(subagentBrief);
	expect(sessionBrief(worker, 'claude', { subagents: true })).toContain(subagentBrief);
	// The variable reaches neither Codex nor a terminal session.
	expect(sessionBrief(null, 'codex', { subagents: true })).not.toContain(subagentBrief);
	expect(sessionBrief(null, 'claude', { subagents: true, cli: true })).not.toContain(subagentBrief);
});
// spec/tasks#agent-context
it('starts the brief of a task without a crew with its role', () => {
	const brief = sessionBrief(null, 'claude', { role: 'You work on this task alone, as Tester.' });
	expect(brief.startsWith('You work on this task alone, as Tester.\n\n')).toBe(true);
	expect(brief.endsWith(sessionBrief(null, 'claude'))).toBe(true);
	// A crew member's brief is its crew role; a role never stands beside it.
	expect(sessionBrief(worker, 'claude', { role: 'ROLE' })).not.toContain('ROLE');
});

// spec/agents-and-providers#session-brief, spec/agents-and-providers#session-timers: work for later is a schedule, never a timer inside the session.
it('tells an agent with create_task to schedule work for later, only with the schedules module on (spec/agents-and-providers#session-brief)', () => {
	const on = { tools: { ...allOn, schedules: true } };
	expect(schedulesBrief).toContain('create_task');
	expect(schedulesBrief).toContain("start: 'schedule'");
	expect(sessionBrief(null, 'claude', on)).toContain(schedulesBrief);
	expect(sessionBrief(null, 'codex', on)).toContain(schedulesBrief);
	expect(sessionBrief(foreman, 'claude', on)).toContain(schedulesBrief);
	const auto: CrewContext = { ...foreman, role: 'auto' };
	expect(sessionBrief(auto, 'claude', on)).toContain(schedulesBrief);
	// Module off or not said: no sentence.
	expect(sessionBrief(null, 'claude', { tools: { ...allOn, schedules: false } })).not.toContain(
		schedulesBrief
	);
	expect(sessionBrief(null, 'claude', { tools: allOn })).not.toContain(schedulesBrief);
	expect(sessionBrief(null, 'claude')).not.toContain(schedulesBrief);
	expect(sessionBrief(null, 'codex', { tools: allOn })).not.toContain("start: 'schedule'");
	// Crew workers and the arbiter have no create_task.
	expect(sessionBrief(worker, 'claude', on)).not.toContain(schedulesBrief);
	expect(sessionBrief(worker, 'codex', on)).not.toContain(schedulesBrief);
	expect(sessionBrief({ ...worker, role: 'lead' }, 'claude', on)).not.toContain(schedulesBrief);
	expect(sessionBrief({ ...worker, role: 'reviewer' }, 'claude', on)).not.toContain(schedulesBrief);
	expect(sessionBrief({ ...worker, role: 'arbiter' }, 'claude', on)).not.toContain(schedulesBrief);
});

// spec/agents-and-providers#session-brief, spec/todo-and-slack-inbox#todo-agent-tools: a reminder for the person is a to-do with a reminder.
it('tells the root agent that a reminder for the person is a to-do with a reminder, only with the todo module on (spec/agents-and-providers#session-brief)', () => {
	const on = { tools: { ...allOn, todo: true } };
	expect(todoBrief).toContain('todo_add');
	expect(todoBrief).toContain('remind');
	// A schedule stays for work an agent does later.
	expect(todoBrief).toMatch(/schedule/i);
	const auto: CrewContext = { ...foreman, role: 'auto' };
	for (const provider of ['claude', 'codex'] as const) {
		expect(sessionBrief(null, provider, on), provider).toContain(todoBrief);
		expect(sessionBrief(foreman, provider, on), provider).toContain(todoBrief);
		expect(sessionBrief(auto, provider, on), provider).toContain(todoBrief);
	}
	// Both modules on: both sentences.
	const both = sessionBrief(null, 'claude', { tools: { ...allOn, todo: true, schedules: true } });
	expect(both).toContain(todoBrief);
	expect(both).toContain(schedulesBrief);
	// Module off or not said: no sentence.
	expect(sessionBrief(null, 'claude', { tools: { ...allOn, todo: false } })).not.toContain(
		todoBrief
	);
	expect(sessionBrief(null, 'claude', { tools: allOn })).not.toContain(todoBrief);
	expect(sessionBrief(null, 'claude')).not.toContain(todoBrief);
	expect(sessionBrief(foreman, 'claude', { tools: { ...allOn, schedules: true } })).not.toContain(
		todoBrief
	);
	// Crew workers, reviewers and the arbiter have no to-do tools.
	for (const role of ['developer', 'lead', 'reviewer', 'arbiter'] as const)
		for (const provider of ['claude', 'codex'] as const)
			expect(sessionBrief({ ...worker, role }, provider, on), `${role} ${provider}`).not.toContain(
				todoBrief
			);
});
