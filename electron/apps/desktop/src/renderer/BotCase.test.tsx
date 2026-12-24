import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
	botCases,
	brigadirBot,
	type AgentTask,
	type BotRequest,
	type BotView,
	type TriggerView,
} from '@brigadir/core';
import { BotCase } from './BotCase';
import { SidebarCases } from './SidebarCases';

vi.stubGlobal('window', { brigadir: {} });
const now = new Date().toISOString();
const approval: BotRequest = {
	kind: 'trigger',
	id: 'trigger:scout:ci:k1',
	bot: 'scout',
	trigger: 'ci',
	key: 'k1',
	at: now,
	title: 'CI failed on main',
	reason: 'approval',
	message: 'main is red',
	destination: '#releases',
};
const post = { channel: '#releases', account: 'T1', text: 'main is red' };
const trigger = {
	id: 'ci',
	name: 'CI failed',
	enabled: true,
	listensTo: 'github',
	event: 'CI failed',
	filters: {},
	action: {
		kind: 'post',
		target: 'channel',
		channel: '#releases',
		approval: 'ask',
		instructions: 'x',
	},
	runs: [
		{
			eventKey: 'k1',
			at: now,
			outcome: 'Approval required',
			post,
			event: {
				repo: 'acme/choice',
				number: 7,
				title: 'Fix rounding',
				url: 'https://github.com/acme/choice/pull/7',
			},
		},
		{ eventKey: 'k0', at: '2020-01-01T00:00:00.000Z', outcome: 'Completed', approved: true, post },
		{
			eventKey: 'k-1',
			at: '2020-01-01T00:00:00.000Z',
			outcome: 'Completed',
			approved: true,
			edited: true,
			post,
		},
	],
} as unknown as TriggerView;
const views: BotView[] = [
	{
		bot: { ...brigadirBot(null), id: 'scout', name: 'Scout' },
		chats: [],
		archived: [],
		activity: [],
		requests: [approval],
		triggers: [trigger],
	},
];
const tasks: AgentTask[] = [
	{
		id: 'fix',
		projectId: 'p',
		title: 'Fix the flaky test',
		status: 'working',
		updatedAt: now,
		startedBy: { bot: 'scout', name: 'Scout', reason: 'CI failed' },
	},
	{
		id: 'over',
		projectId: 'p',
		title: 'Bump the lockfile',
		status: 'done',
		updatedAt: now,
		startedBy: { bot: 'scout', name: 'Scout', reason: 'CI failed' },
	},
];
const groups = botCases(views, tasks);
const page = (id: string) =>
	renderToStaticMarkup(
		<BotCase
			locale="en"
			bots={views}
			groups={groups}
			id={id}
			projects={[]}
			tasks={tasks}
			onSearch={() => {}}
			onOpenTask={() => {}}
		/>
	);
const list = (needle = '', of = groups) =>
	renderToStaticMarkup(
		<SidebarCases
			locale="en"
			bots={views}
			groups={of}
			projects={[]}
			needle={needle}
			selected={null}
			open={() => {}}
		/>
	);
const rows = (html: string) => [...html.matchAll(/data-bot-case="([^"]+)"/g)].map((m) => m[1]);

// spec/bots#case-page
describe('the case page', () => {
	it('shows the whole message, the event it came from and the earlier answers', () => {
		const html = page(approval.id);
		expect(html).toContain('main is red');
		expect(html).toContain('acme/choice #7');
		expect(html).toContain('Sent without changes: 1 of 2');
		for (const action of ['Send', 'Decline', 'Edit text', 'Open trigger'])
			expect(html).toContain(action);
	});
	it('shows a task without answers to give', () => {
		const html = page('task:p/fix');
		expect(html).toContain('Open task');
		expect(html).not.toContain('Decline');
	});
	it('renders nothing for a case that is gone', () => expect(page('gone')).toBe(''));
});
// spec/bots#cases
describe('the list of cases', () => {
	it('folds the finished ones until the filter finds them', () => {
		// A folded group keeps its rows for the motion, out of reach.
		const [open, folded] = list().split('inert=""');
		expect(rows(open!)).toEqual([approval.id, 'task:p/fix']);
		expect(rows(folded!)).toEqual(['task:p/over']);
		expect(list('lockfile')).not.toContain('inert');
		expect(rows(list('lockfile'))).toEqual(['task:p/over']);
		expect(list('nothing like it')).toContain('No matches');
	});
	it('says so when nothing needs the person', () =>
		expect(list('', [])).toContain('Nothing right now'));
});
