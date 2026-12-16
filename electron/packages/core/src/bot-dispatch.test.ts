import { describe, it, expect } from 'vitest';
import { responsibility, botRoster, botRosterPrompt, handoffCandidates } from './bot-dispatch';
import { botWork, brigadirBot, type BotView } from './bots';
import { isAgentTask, type AgentTask } from './workspace';
import { startedByMatches, personTasks } from './sidebar';
import { slackAgentSteps } from './slack-mentions';
import { slackManifest } from './brigadir-chat';

const next = '2026-03-04T09:00:00Z';
const primary: BotView = { bot: brigadirBot(null), activity: [], chats: [], archived: [] };
const scout: BotView = {
	...primary,
	bot: {
		...primary.bot,
		id: 'scout',
		name: 'Scout',
		instructions: 'PR reviews\nUse the checklist.',
		projects: ['p'],
		slack: { mode: 'own', memberId: 'U123' },
	},
	triggers: [
		{
			schemaVersion: 1,
			id: 'r',
			name: 'Review',
			createdAt: next,
			paused: false,
			draft: false,
			completed: false,
			runOnce: false,
			runs: [],
			failed: false,
			listensTo: 'github',
			event: 'PR opened',
			filters: {},
			action: { kind: 'reply', chat: 'first', instructions: 'secret=hidden' },
			next,
		},
	],
};
const task: AgentTask = {
	id: 'a',
	projectId: 'p',
	title: 'Review #418',
	status: 'working',
	startedBy: { bot: 'scout', chat: 'c' },
};
const docs: BotView = {
	...primary,
	bot: { ...primary.bot, id: 'docs', name: 'Docs', instructions: 'Write guides', paused: true },
};
const projects = [{ id: 'p', name: 'choice' }];
describe('spec/bots#roster', () => {
	it('exposes responsibilities, active work and trigger outcomes without connection or prompt data', () => {
		const roster = botRoster(
			[
				primary,
				{
					...scout,
					requests: [{ kind: 'question', title: 'Which branch?', at: next, id: 'q', chat: 'c' }],
				},
				docs,
			],
			projects,
			[task]
		);
		expect(roster).toMatchObject([
			{
				name: 'Scout',
				projects: ['choice'],
				summary: 'PR reviews',
				triggers: ['github · PR opened → Reply in chat'],
				reach: 'Own Slack app',
				state: 'active',
				requests: ['Which branch?'],
				running: [{ title: task.title }],
			},
			{ name: 'Docs', state: 'paused', reach: 'Through Brigadir' },
		]);
		expect(botRoster([scout], projects, [])[0]).toMatchObject({ state: 'idle', next });
		for (const origin of ['chat', 'slack'] as const) {
			const prompt = botRosterPrompt(roster, origin);
			expect(prompt).toContain(JSON.stringify(roster));
			expect(prompt).not.toMatch(/U123|hidden|checklist/);
		}
	});
	it('prefers a named bot, otherwise respects the agent’s responsibility matches, including several or none', () => {
		const roster = botRoster([scout, docs], projects, []);
		expect(handoffCandidates(roster, 'Scout', '@Docs, review the guide')).toEqual([roster[1]]);
		expect(handoffCandidates(roster, 'Scout', 'Ask whoever reviews PRs in choice')).toEqual([
			roster[0],
		]);
		expect(handoffCandidates(roster, ['Scout', 'Docs'], 'Review a guide')).toEqual(roster);
		expect(handoffCandidates(roster, [], 'What is the weather?')).toEqual([]);
	});
	it('limits Slack dispatch actions to commands and keeps customize specific to Brigadir', () => {
		expect(slackAgentSteps('ACTION bots_list {}').actions).toEqual([{ kind: 'bots_list' }]);
		expect(
			slackAgentSteps('ACTION bot_handoff {"bot":"Scout","text":"read","origin":"chat"}').actions
		).toEqual([]);
		expect(slackManifest('Brigadir').oauth_config.scopes.bot).toContain('chat:write.customize');
		expect(slackManifest('Scout', true).oauth_config.scopes.bot).not.toContain(
			'chat:write.customize'
		);
	});
});
it('spec/bots#bot-tasks: chat origins survive validation, You excludes them, and filters keep crews and quiet runs intact', () => {
	expect(isAgentTask(task)).toBe(true);
	const worker = { ...task, id: 'child', crewTaskId: 'a', startedBy: { bot: 'docs' } };
	const own: AgentTask = { id: 'b', projectId: 'p', status: 'working', title: 'My work' };
	const tasks = [task, worker, own];
	expect(tasks.filter((t) => startedByMatches(t, 'scout', tasks))).toEqual([task, worker]);
	expect(tasks.filter((t) => startedByMatches(t, 'you', tasks))).toEqual([own]);
	const quiet = { ...task, scheduleRun: { scheduleId: 's', due: next, quiet: true } };
	expect(personTasks([quiet])).toEqual([]);
	expect(personTasks([quiet], true)).toEqual([quiet]);
});

it('bounds all roster lists, includes overflow counts and shares a single public line', () => {
	const view = {
		...scout,
		triggers: Array(7).fill(scout.triggers![0]),
		requests: Array(4).fill({ title: 'question' }),
	};
	const roster = botRoster(
		Array(23).fill(view),
		projects,
		Array.from({ length: 6 }, (_, i) => ({ ...task, id: String(i) }))
	);
	expect(roster).toHaveLength(20);
	expect(roster.at(-1)).toMatchObject({ moreBots: '+3 more' });
	expect(roster[0]).toMatchObject({
		moreTriggers: '+2 more',
		moreRunning: '+3 more',
		moreRequests: '+1 more',
	});
	expect(roster[0]!.triggers).toHaveLength(5);
	expect(roster[0]!.requests).toHaveLength(3);
	expect(roster[0]!.running).toHaveLength(3);
	expect(responsibility(roster[0]!)).toBe('PR reviews · choice');
	expect(responsibility({ summary: 'a'.repeat(90), projects: [] })).toHaveLength(80);
});
it('matches only a leading address, even when other bots are mentioned', () => {
	const roster = botRoster([scout, docs], projects, []);
	for (const text of [
		'Scout, ask Docs',
		'@Scout about Docs',
		'Scout review Docs',
		'Ask Docs to help',
		'Scoutish Docs',
	])
		expect(handoffCandidates(roster, 'Scout', text)).toEqual([roster[0]]);
	expect(handoffCandidates(roster, 'Docs', 'Scout, ask Docs')).toEqual([roster[0]]);
});
it('activity alone cannot turn personal work into bot work', () => {
	const mine: AgentTask = { id: 'mine', projectId: 'p', title: 'Mine', status: 'working' };
	const tasks = [mine, task];
	expect(botWork([{ ...primary, startedTasks: tasks }], tasks)).toEqual([]);
	expect(startedByMatches(mine, 'you', tasks)).toBe(true);
	expect(botWork([scout], tasks).map((row) => row.task)).toEqual([task]);
});
