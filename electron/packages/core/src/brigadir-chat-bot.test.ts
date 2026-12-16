import { describe, expect, it } from 'vitest';
import { brigadirChatPrompt } from './brigadir-chat';
import { botPromptIntro } from './bots';

const base = {
	text: 'What is up?',
	language: 'en' as const,
	today: '2026-12-15',
	project: 'b2c',
	projects: [
		{ name: 'b2c', path: '/p/b2c' },
		{ name: 'api', path: '/p/api' },
	],
	facts: '- t1 · Login test · b2c · working',
	settings: '- theme (Appearance): light, dark, system; now system',
	setups: '- Slack · 3 of 5 · Bot token',
};
const scout = { name: 'Scout', instructions: 'Watch CI on b2c.', permissions: 'tasks' as const };
const blocks = (prompt: string) => prompt.split('\n\n');

describe('the bot chat’s prompt (spec/bots#agent)', () => {
	it('requires ask_user for a choice before acting in a bot chat (spec/bots#attention)', () => {
		const prompt = brigadirChatPrompt({
			...base,
			bot: scout,
			language: 'uk',
			text: 'Create a task for one of the two fixes.',
		});
		expect(prompt).toContain(
			'choice before acting, you must call ask_user and wait for the answer'
		);
		expect(prompt).toContain('question and all options');
		expect(prompt).toContain('Never ask for a decision in chat prose');
	});

	it('starts with the bot’s intro instead of Brigadir’s', () => {
		const prompt = brigadirChatPrompt({ ...base, bot: scout });
		expect(prompt.startsWith(botPromptIntro(scout))).toBe(true);
		expect(prompt).not.toContain("You are Brigadir's own agent");
	});
	it('has no settings, no setups and no settings or setup instructions', () => {
		const prompt = brigadirChatPrompt({ ...base, bot: scout, todo: true, memory: '' });
		expect(prompt).not.toContain("Brigadir's settings you may change");
		expect(prompt).not.toContain(base.settings);
		expect(prompt).not.toContain('Setups left unfinished');
		expect(prompt).not.toContain(base.setups);
		expect(prompt).not.toContain('settings_set');
		expect(prompt).not.toContain('settings_find');
		expect(prompt).not.toContain('setup_start');
		expect(prompt).not.toContain('secret_request');
	});
	it('lists only its projects as `Your projects`', () => {
		const prompt = brigadirChatPrompt({ ...base, bot: scout });
		expect(prompt).toContain('Your projects (name — folder):\n- b2c — /p/b2c\n- api — /p/api');
		expect(prompt).not.toContain('Every project (name — folder)');
		// A project chat of a bot keeps the scoped wording.
		const scoped = brigadirChatPrompt({
			...base,
			bot: scout,
			scoped: true,
			projects: [base.projects[0]!],
		});
		expect(scoped).toContain('The project (name — folder):\n- b2c — /p/b2c');
	});
	it('says a bot without projects only talks', () => {
		const prompt = brigadirChatPrompt({ ...base, bot: scout, project: null, projects: [] });
		expect(prompt).toContain('You have no projects: general conversation only. Do not read files.');
		expect(prompt).not.toContain('No projects yet.');
	});
	it('keeps the tasks, the work rules, memory and the message, without the tools a bot does not have', () => {
		const prompt = brigadirChatPrompt({
			...base,
			bot: scout,
			todo: true,
			memory: '- [e1] (fact) x',
		});
		expect(prompt).toContain(
			`Brigadir's tasks (id, title, project, state, branch, PR, CI):\n${base.facts}`
		);
		expect(prompt).toContain(
			'- New work: create_task. A change to work a task covers: send_to_task. Why something was done in a task: ask_task. To save their words or a summary as a note: note.'
		);
		expect(prompt).toContain('Memory (what you keep about the person');
		expect(prompt).toContain('memory_save');
		// spec/bots#agent: watch and the Todo tools are not served to a bot, so its prompt does not name them.
		expect(prompt).not.toContain('watch');
		expect(prompt).not.toContain('todo_add');
		expect(prompt.endsWith(`Message:\n${base.text}`)).toBe(true);
	});
	it('carries the permission wording of the bot', () => {
		expect(brigadirChatPrompt({ ...base, bot: { ...scout, permissions: 'read' } })).toContain(
			'create_task is not allowed'
		);
	});
});

describe('Brigadir’s own prompt without a bot stays as it was', () => {
	// The output was compared with the previous implementation for these inputs when bots arrived; these are its landmarks.
	it('keeps every block in its place', () => {
		const prompt = brigadirChatPrompt({ ...base, todo: true, memory: '' });
		const parts = blocks(prompt);
		expect(parts[0]).toBe(
			"You are Brigadir's own agent in its Brigadir chat. The person asks you about their tasks and code in any project, asks for work, or asks to change Brigadir itself (its settings, a Slack bot, remote access). Answer, look things up read-only, or act with Brigadir's tools."
		);
		expect(parts[1]).toBe('Open project: b2c — this directory.');
		expect(parts[2]).toBe('Every project (name — folder):\n- b2c — /p/b2c\n- api — /p/api');
		expect(parts[3]).toBe('Now: 2026-12-15.');
		expect(parts[4]).toBe(
			`Brigadir's tasks (id, title, project, state, branch, PR, CI):\n${base.facts}`
		);
		expect(parts[5]).toBe(
			`Brigadir's settings you may change with settings_set (key (place): values; now):\n${base.settings}`
		);
		expect(parts[6]).toBe(
			`Setups left unfinished — offer to go on with them when it fits:\n${base.setups}`
		);
		expect(prompt).toContain(
			'- To change Brigadir, use settings_set; to see the keys, settings_find. Change only what was asked. To set up Slack or remote access, use setup_start and follow the steps it returns; ask for every token with secret_request, never in the chat.'
		);
		const how = parts.indexOf('How to work:');
		expect(how).toBeGreaterThan(6);
		const rules = parts.slice(how + 1).join('\n\n');
		expect(rules).toContain(
			"To tell them here later when a task's CI ends, its PR is merged or it is done: watch."
		);
		expect(rules).toContain(
			'- A to-do for the person (something they must do, not an agent): todo_add'
		);
		expect(rules.indexOf('- Answer from the tasks above')).toBeLessThan(
			rules.indexOf('- To change Brigadir')
		);
		expect(rules.indexOf('- To change Brigadir')).toBeLessThan(
			rules.indexOf('- New work: create_task.')
		);
		expect(prompt).not.toContain('Your projects');
		expect(prompt).not.toContain('a bot in Brigadir');
	});
	it('still says `No projects yet.` and leaves out empty setups', () => {
		const prompt = brigadirChatPrompt({ ...base, project: null, projects: [], setups: '  ' });
		expect(prompt).toContain('No project is open; this directory is the first project.');
		expect(prompt).toContain('No projects yet.');
		expect(prompt).not.toContain('Setups left unfinished');
		expect(prompt).toContain("Brigadir's settings you may change with settings_set");
	});
});
