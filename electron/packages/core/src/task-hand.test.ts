import { expect, test } from 'vitest';
import { backlogColumn, teamColumns, youColumn } from './board';
import type { Bot, BotView } from './bots';
import { handRefusal } from './task-hand';
import type { AgentTask } from './workspace';

const bot = (id: string, extra: Partial<Bot> = {}) =>
	({ id, name: id, projects: ['p'], permissions: 'tasks', paused: false, ...extra }) as Bot;
const view = (id: string, extra: Partial<Bot> = {}) => ({ bot: bot(id, extra) }) as BotView;
const task = (id: string, extra: Partial<AgentTask> = {}): AgentTask => ({
	id,
	projectId: 'p',
	title: id,
	status: 'working',
	...extra,
});
const by = (id: string) => ({ startedBy: { bot: id, name: id, reason: '' } });

test('a bot takes only a backlog task it may start (spec/bots#hand-task)', () => {
	const backlog = task('t', { status: 'backlog' });
	expect(handRefusal(backlog, bot('b'))).toBeNull();
	expect(handRefusal(task('t'), bot('b'))).toBe('Only a backlog task can be handed to a bot.');
	expect(handRefusal(backlog, bot('b', { paused: true }))).toBe('This bot is paused.');
	expect(handRefusal(backlog, bot('b', { permissions: 'read' }))).toBe(
		'This bot is not allowed to start tasks.'
	);
	expect(handRefusal(backlog, bot('b', { trust: { tasks: 'never' } }))).toBe(
		'This bot is not allowed to start tasks.'
	);
	expect(handRefusal(backlog, bot('b', { trust: { tasks: 'ask' } }))).toBeNull();
	expect(handRefusal(backlog, bot('b', { projects: [] }))).toBe(
		'This bot does not work in this project.'
	);
	expect(handRefusal(backlog, bot('brigadir', { projects: [] }))).toBeNull();
});
test('the team: backlog, the person, then the bots of the project (spec/projects-and-board#team-columns)', () => {
	const now = Date.parse('2026-03-10T00:00:00Z');
	const columns = teamColumns({
		projectId: 'p',
		now,
		bots: [view('brigadir'), view('b'), view('other', { projects: ['q'] })],
		tasks: [
			task('mine'),
			task('gone', by('deleted')),
			task('bots', by('b')),
			task('later', { status: 'backlog', ...by('b') }),
			task('recent', { status: 'completed', completedAt: '2026-03-08T00:00:00Z', ...by('b') }),
			task('old', { status: 'completed', completedAt: '2026-02-08T00:00:00Z', ...by('b') }),
		],
	});
	expect(columns.map(({ id }) => id)).toEqual([backlogColumn, youColumn, 'b']);
	expect(columns.map(({ tasks }) => tasks.map(({ id }) => id).sort())).toEqual([
		['later'],
		['gone', 'mine'],
		['bots'],
	]);
	expect(columns[2]!.completed).toBe(1);
	const all = teamColumns({
		projectId: null,
		now,
		bots: [view('brigadir'), view('other', { projects: ['q'] })],
		tasks: [task('own', by('brigadir'))],
	});
	expect(all.map(({ id }) => id)).toEqual([backlogColumn, youColumn, 'brigadir', 'other']);
});
