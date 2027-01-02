import { describe, expect, it } from 'vitest';
import type { TodoItem, TodoList, TodoRemind } from '@brigadir/core';
import {
	todoAddTool,
	todoListsTool,
	todoProjectOf,
	todoReadyTool,
	todoRemindOf,
	todoRemindTool,
	todoSuggestTool,
	todoToolReminder,
	type TodoToolReminder,
	type TodoToolStore,
} from './todo-tools';

/**
 * spec/todo-and-slack-inbox#todo-chat-tools, spec/todo-and-slack-inbox#todo-agent-tools: the to-do tools the Brigadir chat and a
 * task's root agent share, against a stand-in for main's to-do store.
 */
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const later = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
const projects = [
	{ id: 'p1', name: 'Brigadir' },
	{ id: 'p2', name: 'B2C' },
];
const item = (id: string, title: string, patch: Partial<TodoItem> = {}): TodoItem => ({
	id,
	title,
	description: '',
	done: false,
	doneAt: null,
	open: false,
	createdAt: '2026-12-01T10:00:00.000Z',
	source: null,
	...patch,
});
const list = (
	id: string,
	name: string,
	project: string | null,
	items: TodoItem[],
	updatedAt = '2026-12-01T10:00:00.000Z'
): TodoList => ({ id, name, project, createdAt: '2026-12-01T10:00:00.000Z', updatedAt, items });
function fakeStore(lists: TodoList[] = []) {
	const added: Parameters<TodoToolStore['addItem']>[0][] = [],
		reminded: [string, string, TodoToolReminder | null][] = [];
	let answer = { listId: 'l1', listName: 'Inbox', itemId: 'item-new' };
	const store: TodoToolStore = {
		enabled: () => true,
		addItem: async (input) => {
			added.push(input);
			return { ...answer, project: input.project };
		},
		lists: async () => lists,
		setRemind: async (listId, itemId, remind) => {
			reminded.push([listId, itemId, remind]);
		},
	};
	return {
		store,
		added,
		reminded,
		answerWith: (next: Partial<typeof answer>) => {
			answer = { ...answer, ...next };
		},
	};
}

describe('todoRemindOf: a reminder from the agent’s arguments', () => {
	it('takes a future time, a repeat and a sound; `none` is no sound, left out is the person’s default', () => {
		const at = later(2);
		expect(todoRemindOf(at, undefined, undefined)).toEqual({
			at,
			timeZone: zone,
			repeat: null,
			firedAt: null,
		});
		expect(todoRemindOf(at, 'weekdays', 'Glass')).toEqual({
			at,
			timeZone: zone,
			repeat: 'weekdays',
			sound: 'Glass',
			firedAt: null,
		});
		for (const none of ['none', 'None', ' NONE '])
			expect(todoRemindOf(at, undefined, none).sound, none).toBeNull();
		// A local time without an offset is the computer's.
		const local = new Date(Date.now() + 86_400_000);
		const pad = (n: number) => String(n).padStart(2, '0');
		const wall = `${local.getFullYear()}-${pad(local.getMonth() + 1)}-${pad(local.getDate())}T${pad(local.getHours())}:${pad(local.getMinutes())}`;
		expect(todoRemindOf(wall, undefined, undefined).at).toBe(new Date(wall).toISOString());
	});
	it('refuses a past time, something that is not a time, a repeat it does not know and a bad sound name', () => {
		expect(() =>
			todoRemindOf(new Date(Date.now() - 60_000).toISOString(), undefined, undefined)
		).toThrow('at is in the past.');
		for (const at of ['soon', '', 5, undefined, null])
			expect(() => todoRemindOf(at, undefined, undefined), String(at)).toThrow('at is not a time');
		for (const repeat of ['hourly', 'Daily', 1])
			expect(() => todoRemindOf(later(1), repeat, undefined), String(repeat)).toThrow(
				'repeat takes daily, weekdays, weekly or monthly.'
			);
		for (const sound of ['../Glass', '/System/Library/Sounds/Glass.aiff', '-x'])
			expect(() => todoRemindOf(later(1), undefined, sound), sound).toThrow(
				'sound is not a sound name.'
			);
	});
});

describe('todoProjectOf: the project the agent named', () => {
	it('finds a project by id or by name in any case; `none` and nothing are No project; an unknown one is an error', () => {
		expect(todoProjectOf(projects, 'p2')).toEqual(projects[1]);
		expect(todoProjectOf(projects, 'brigadir')).toEqual(projects[0]);
		expect(todoProjectOf(projects, 'BRIGADIR')).toEqual(projects[0]);
		expect(todoProjectOf(projects, ' b2c ')).toEqual(projects[1]);
		for (const none of [null, '', 'none', 'None', ' NONE '])
			expect(todoProjectOf(projects, none), String(none)).toBeNull();
		expect(() => todoProjectOf(projects, 'nope')).toThrow('No project nope.');
		expect(() => todoProjectOf([], 'Brigadir')).toThrow('No project Brigadir.');
	});
});

describe('todoAddTool (spec/todo-and-slack-inbox#todo-agent-tools)', () => {
	it('adds the item to the project’s list and says where it went', async () => {
		const fake = fakeStore();
		const added = await todoAddTool(fake.store, projects[0]!, {
			title: 'Look at the PR',
			description: 'The **review** PR',
			list: 'Release',
			reminder: null,
		});
		expect(fake.added).toEqual([
			{
				project: 'p1',
				list: 'Release',
				title: 'Look at the PR',
				description: 'The **review** PR',
				source: null,
			},
		]);
		expect(added.text).toBe('Added to Inbox (Brigadir).');
		expect(added.added).toMatchObject({ listId: 'l1', itemId: 'item-new', project: 'p1' });
	});
	it('No project, an unnamed list and a reminder are named in the answer', async () => {
		const fake = fakeStore();
		expect(
			(
				await todoAddTool(fake.store, null, {
					title: 'Call Anna',
					description: '',
					list: null,
					reminder: null,
				})
			).text
		).toBe('Added to Inbox (No project).');
		expect(fake.added[0]).toMatchObject({ project: null, list: null });
		fake.answerWith({ listName: '' });
		const remind = todoRemindOf(later(3), 'daily', 'none');
		const added = await todoAddTool(fake.store, projects[1]!, {
			title: 'Stand-up notes',
			description: '',
			list: null,
			reminder: { remind },
		});
		expect(fake.added[1]).toMatchObject({ project: 'p2', remind });
		expect(added.text).toBe(
			`Added to Untitled list (B2C), reminder ${remind.at} (${zone}), repeats daily, sound none.`
		);
	});
	it('refuses an empty title and adds nothing', async () => {
		const fake = fakeStore();
		await expect(
			todoAddTool(fake.store, null, { title: '   ', description: '', list: null, reminder: null })
		).rejects.toThrow('title is empty.');
		expect(fake.added).toEqual([]);
	});
});

describe('todoRemindTool (spec/todo-and-slack-inbox#todo-chat-tools)', () => {
	const lists = () => [
		list('l1', 'Release', 'p1', [
			item('item-1', 'Look at the PR'),
			item('item-2', 'Look at the PR draft'),
			item('item-3', 'Call Anna', { done: true, doneAt: '2026-12-02T10:00:00.000Z' }),
		]),
		list('l2', 'Inbox', null, [item('item-4', 'Call Anna'), item('item-5', 'Release notes')]),
	];
	it('finds the item by id, else by an exact title, else by a title that contains the text', async () => {
		const remind = todoRemindOf(later(5), undefined, undefined);
		const fake = fakeStore(lists());
		expect(await todoRemindTool(fake.store, 'item-5', { remind })).toBe(
			`Reminder on «Release notes»: reminder ${remind.at} (${zone}).`
		);
		// The exact title wins over the longer one that also contains it.
		await todoRemindTool(fake.store, 'look at the PR', { remind });
		// A done item with the same title is passed over.
		await todoRemindTool(fake.store, 'Call Anna', { remind });
		await todoRemindTool(fake.store, 'notes', { remind });
		expect(fake.reminded).toEqual([
			['l2', 'item-5', { remind }],
			['l1', 'item-1', { remind }],
			['l2', 'item-4', { remind }],
			['l2', 'item-5', { remind }],
		]);
	});
	it('null removes the reminder', async () => {
		const fake = fakeStore(lists());
		expect(await todoRemindTool(fake.store, 'item-2', null)).toBe(
			'Removed the reminder of «Look at the PR draft».'
		);
		expect(fake.reminded).toEqual([['l1', 'item-2', null]]);
	});
	it('several matches list their ids; no match says to read the ids; nothing changes', async () => {
		const fake = fakeStore(lists());
		await expect(todoRemindTool(fake.store, 'look', null)).rejects.toThrow(
			'Several to-dos match «look»: [item-1] Look at the PR; [item-2] Look at the PR draft. Pass the id.'
		);
		await expect(todoRemindTool(fake.store, 'groceries', null)).rejects.toThrow(
			'No to-do «groceries». Call todo_lists for the ids.'
		);
		expect(fake.reminded).toEqual([]);
	});
});

describe('todoListsTool (spec/todo-and-slack-inbox#todo-chat-tools)', () => {
	const all = () => [
		list('l1', 'Release', 'p1', [item('item-1', 'Look at the PR')], '2026-12-03T10:00:00.000Z'),
		list(
			'l2',
			'Shop',
			'p2',
			[item('item-2', 'Banner', { done: true })],
			'2026-12-02T10:00:00.000Z'
		),
		list('l3', 'Inbox', null, [item('item-3', 'Call Anna')], '2026-12-01T10:00:00.000Z'),
	];
	it('lists every list, one project’s, or the lists without one', async () => {
		const { store } = fakeStore(all());
		expect(await todoListsTool(store, projects, null)).toBe(
			[
				'[l1] Release (Brigadir) — 0 of 1 done',
				'  - [item-1] Look at the PR',
				'[l2] Shop (B2C) — 1 of 1 done',
				'[l3] Inbox (No project) — 0 of 1 done',
				'  - [item-3] Call Anna',
			].join('\n')
		);
		expect(await todoListsTool(store, projects, 'brigadir')).toBe(
			'[l1] Release (Brigadir) — 0 of 1 done\n  - [item-1] Look at the PR'
		);
		expect(await todoListsTool(store, projects, 'p2')).toBe('[l2] Shop (B2C) — 1 of 1 done');
		expect(await todoListsTool(store, projects, 'none')).toBe(
			'[l3] Inbox (No project) — 0 of 1 done\n  - [item-3] Call Anna'
		);
		await expect(todoListsTool(store, projects, 'nope')).rejects.toThrow('No project nope.');
		expect(await todoListsTool(fakeStore().store, projects, null)).toBe('No to-do lists.');
	});
});
describe('a reminder on an event and an offer (spec/todo-and-slack-inbox#todo-event, spec/todo-and-slack-inbox#todo-offer)', () => {
	it('`when` waits for an event of the named task, or of the agent’s own', async () => {
		const asked: (string | null)[] = [],
			read = (args: Record<string, unknown>) =>
				todoToolReminder(args, async (ref) => {
					asked.push(ref);
					return { projectId: 'p1', id: 't1', title: 'Export' };
				});
		const target = { kind: 'task', id: 't1', title: 'Export' };
		expect(await read({ when: { event: 'pr-merged', task: ' Export ' } })).toMatchObject({
			on: { event: 'pr-merged', project: 'p1', target },
		});
		expect(await read({ when: { event: 'ci-failed' } })).toMatchObject({
			on: { event: 'ci-failed', target },
		});
		expect(asked).toEqual(['Export', null]);
		await expect(read({ when: { event: 'lunch' } })).rejects.toThrow('when.event takes');
		expect(await read({ at: later(2) })).toHaveProperty('remind');
		expect(await read({})).toBeNull();
	});
	it('an offer says that nothing is on a list; a title and a time are checked as for a to-do', () => {
		const { offer, text } = todoSuggestTool({ title: ' Call Olena ' }, 'chat/1', projects[1]!);
		expect(offer).toEqual({ key: 'chat/1', title: 'Call Olena', description: '', project: 'p2' });
		expect(text).toContain('not on a list');
		expect(() => todoSuggestTool({ title: '' }, 'k', null)).toThrow('title');
		expect(() => todoSuggestTool({ title: 'x', remind: { at: later(-2) } }, 'k', null)).toThrow();
	});
});

it('todo_ready ticks off a to-do of this task only (spec/todo-and-slack-inbox#todo-take)', async () => {
	const of = (id: string) => ({ task: { projectId: 'p1', id, title: '' } }),
		ready: string[] = [],
		{ store } = fakeStore([
			list('todo-aaaa', 'Release', 'p1', [
				item('item-aaaa', 'Cart', of('t1')),
				item('item-bbbb', 'Typo', of('t1')),
				item('item-cccc', 'Letter', of('t2')),
			]),
		]),
		own = { ...store, setReady: async (_: string, id: string) => void ready.push(id) },
		task = { projectId: 'p1', id: 't1' };
	expect(await todoReadyTool(own, task, 'item-aaaa')).toContain('1 more to go');
	expect(await todoReadyTool(own, task, 'typo')).toContain('Typo');
	await expect(todoReadyTool(own, task, 'item-cccc')).rejects.toThrow('not a to-do of this task');
	await expect(todoReadyTool(own, { ...task, id: 't9' }, 'Cart')).rejects.toThrow('no to-dos');
	expect(ready).toEqual(['item-aaaa', 'item-bbbb']);
});
