import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Project, TodoItem, TodoList } from '@brigadir/core';

const hoisted = vi.hoisted(() => ({ lists: [] as TodoList[] }));
vi.mock('./todo-data', () => ({
	useTodoLists: () => hoisted.lists,
	addTodoListToCache: () => {},
	markFreshTodoList: () => {},
}));
vi.stubGlobal('window', { brigadir: {} });
const { SidebarTodo } = await import('./SidebarTodo');

const at = '2026-03-01T00:00:00.000Z';
const project: Project = { id: 'shop', name: 'Shop', path: '/work/shop' };
const item = (id: string, value: Partial<TodoItem> = {}): TodoItem => ({
	id,
	title: id,
	description: '',
	done: false,
	doneAt: null,
	open: true,
	createdAt: at,
	source: null,
	...value,
});
const list = (id: string, owner: string | null, items: TodoItem[] = []): TodoList => ({
	id,
	name: id,
	project: owner,
	createdAt: at,
	updatedAt: at,
	items,
});
const groups = () =>
	renderToStaticMarkup(
		<SidebarTodo locale="en" projects={[project]} tasks={[]} selected={null} onOpen={() => {}} />
	)
		.split('<section')
		.slice(1)
		.map((html) => ({
			rows: [...html.matchAll(/data-sidebar-todo-list="([^"]*)"/g)].map((match) => match[1]),
			html,
		}));

describe('spec/todo-and-slack-inbox#todo-entry the Todo sidebar', () => {
	it('puts lists without a project first, and a list of a project that is gone with them', () => {
		hoisted.lists = [list('release', 'shop'), list('home', null), list('old', 'gone')];
		expect(groups().map(({ rows }) => rows)).toEqual([['home', 'old'], ['release']]);
	});
	it('marks a list with a due reminder and says how much is done', () => {
		const remind = { at, timeZone: 'Europe/Kyiv', repeat: null, firedAt: at };
		hoisted.lists = [
			list('home', null, [item('a', { remind }), item('b', { done: true, doneAt: at })]),
			list('release', 'shop', [item('c')]),
		];
		const [home, release] = groups();
		expect(home!.html).toContain('aria-label="Reminder"');
		expect(home!.html).toContain('1 of 2 done');
		expect(release!.html).not.toContain('aria-label="Reminder"');
	});
	it('has Today over the lists, with what is due or comes today (spec/todo-and-slack-inbox#todo-today)', () => {
		const show = () =>
			renderToStaticMarkup(
				<SidebarTodo
					locale="en"
					projects={[project]}
					tasks={[]}
					selected={null}
					onOpen={() => {}}
				/>
			).split('<section')[0]!;
		const remind = { at, timeZone: 'Europe/Kyiv', repeat: null, firedAt: at };
		hoisted.lists = [
			list('home', null, [item('a', { remind })]),
			list('release', 'shop', [item('b', { remind }), item('c')]),
		];
		expect(show()).toContain('data-sidebar-todo-today');
		expect(show()).toContain('2 to-dos');
		hoisted.lists = [list('home', null, [item('c')])];
		expect(show()).toContain('Nothing for today');
		hoisted.lists = [];
		expect(show()).not.toContain('data-sidebar-todo-today');
	});
});
