import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
	todoProgress,
	type AgentTask,
	type TaskPR,
	type TodoFacts,
	type TodoItem,
	type TodoList,
} from '@brigadir/core';
import { nowLists } from './CoordinatorNow';
import { TodoPRChip, TodoProgressCard, TodoWorkLine } from './TodoProgress';

const text = (html: string) => html.replace(/<[^>]+>/g, '|').replace(/\|+/g, '|');
const todo = (id: string, extra: Partial<TodoItem> = {}): TodoItem => ({
	id: `item-${id}`,
	title: id,
	description: '',
	done: false,
	doneAt: null,
	open: false,
	createdAt: '2026-01-01T00:00:00.000Z',
	source: null,
	...extra,
});
const of = (id: string, extra = {}) => ({ task: { projectId: 'p', id, title: id, ...extra } });
const task = (id: string, status: AgentTask['status']) =>
	({ projectId: 'p', id, title: id, status }) as AgentTask;
const facts: TodoFacts = {
	tasks: [task('pr', 'done'), task('run', 'working'), task('closed', 'done')],
	prOf: (one) =>
		one.id === 'pr'
			? ({ number: 433, title: '', base: 'main', stage: 'ready', checks: 'pass' } as TaskPR)
			: null,
	waits: (one) => one.id === 'pr',
	closed: (one) => one.id === 'closed',
};
const list: TodoList = {
	id: 'todo-l',
	name: 'Release',
	project: 'p',
	createdAt: '',
	updatedAt: '',
	items: [
		todo('a', of('pr')),
		todo('b', of('run', { ready: true })),
		todo('c', of('closed')),
		todo('d'),
		todo('e', {
			...of('gone', {
				settled: true,
				pr: { number: 431, url: 'https://github.com/o/r/pull/431', merged: true },
			}),
			done: true,
			doneBy: 'agent',
		}),
	],
};
it('says how far a list is, in both languages (spec/todo-and-slack-inbox#todo-progress)', () => {
	const progress = todoProgress(list, facts);
	const show = (locale: 'en' | 'uk', name?: string) =>
		text(
			renderToStaticMarkup(
				<TodoProgressCard progress={progress} locale={locale} {...(name ? { name } : {})} />
			)
		);
	expect(show('en')).toBe(
		'|1 of 5 done|2 PRs · 1 merged|1 done|1 waits for you|1 in progress|2 yours|'
	);
	expect(show('uk')).toContain('|1 чекає тебе|1 у роботі|2 твої|');
	expect(show('en', 'Release')).toBe('|Release|1 of 5|1 waits for you|1 in progress|2 yours|');
});
it('says under a to-do what happens to it, with its pull request', () => {
	const { works } = todoProgress(list, facts);
	const line = (item: TodoItem) => {
		const props = { item, work: works.get(item.id)!, locale: 'en' as const };
		return text(
			renderToStaticMarkup(
				<>
					<TodoWorkLine {...props} />
					<TodoPRChip {...props} />
				</>
			)
		);
	};
	expect(list.items.map(line)).toEqual([
		'|Ready to merge|#433|',
		'|Ready, the rest is in progress|',
		'|PR closed, the to-do stays open|',
		'',
		'|Done by agent|#431|',
	]);
});
it('puts a list into Now while a task of it is open (spec/coordinator#now-lists)', () => {
	expect(nowLists([list], 'p', facts)).toHaveLength(1);
	expect(nowLists([list], 'other', facts)).toEqual([]);
	expect(nowLists([list], 'p', { ...facts, tasks: [] })).toEqual([]);
});
