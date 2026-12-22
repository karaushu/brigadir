import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TodoList } from '@brigadir/core';

/* spec/remote-access-and-mobile#phone-sections, spec/remote-access-and-mobile#phone-todo: what the phone reads of the machine's sections, and a to-do change on its way. */
const list = (id: string, name: string): TodoList => ({
	id,
	name,
	project: null,
	createdAt: '2026-01-01T00:00:00.000Z',
	updatedAt: '2026-01-01T00:00:00.000Z',
	items: [],
});
const later = <T>() => {
	let resolve!: (value: T) => void, reject!: (reason: unknown) => void;
	const promise = new Promise<T>((yes, no) => ((resolve = yes), (reject = no)));
	return { promise, resolve, reject };
};
const bridge = {
	readSettings: vi.fn(),
	listNotes: vi.fn(async () => []),
	listSchedules: vi.fn(async () => []),
	readBots: vi.fn(async () => ({ bots: [] })),
	todoLists: vi.fn<() => Promise<TodoList[]>>(),
	onSessionEvent: vi.fn(() => () => {}),
};
let data: typeof import('./data'), store: (typeof import('./store'))['useMobile'];
beforeEach(async () => {
	vi.resetModules();
	vi.clearAllMocks();
	vi.stubGlobal('window', { brigadir: bridge });
	data = await import('./data');
	store = (await import('./store')).useMobile;
	bridge.readSettings.mockResolvedValue({
		settings: { modules: { notes: false, schedules: true, todo: true } },
	});
	bridge.todoLists.mockResolvedValue([list('todo-aaaa', 'Before')]);
	await data.loadSections();
});
const names = () => store.getState().todo?.map((item) => item.name);

describe('sections', () => {
	it('reads only the sections whose module is on', () => {
		expect(store.getState().modules).toEqual({
			notes: false,
			schedules: true,
			bots: true,
			todo: true,
		});
		expect(bridge.listNotes).not.toHaveBeenCalled();
		expect(store.getState().notes).toBeNull();
		expect(store.getState().schedules).toEqual([]);
		expect(names()).toEqual(['Before']);
	});
	it('forgets a section whose module was switched off, and keeps the cache while the machine is away', async () => {
		bridge.readSettings.mockRejectedValueOnce(new Error('away'));
		await data.loadSections();
		expect(names()).toEqual(['Before']);
		bridge.readSettings.mockResolvedValueOnce({
			settings: { modules: { notes: false, schedules: false, todo: false } },
		});
		await data.loadSections();
		expect(store.getState().todo).toBeNull();
	});
});
describe('a to-do change', () => {
	const rename = (name: string) => () =>
		store.getState().patchTodo('todo-aaaa', (value) => ({ ...value, name }));
	it('shows at once, and a read begun before it lands does not put the old state back', async () => {
		const stale = later<TodoList[]>(),
			sent = later<void>();
		bridge.todoLists.mockReturnValueOnce(stale.promise);
		const read = data.loadSections();
		await vi.waitFor(() => expect(bridge.todoLists).toHaveBeenCalledTimes(2));
		const write = data.writeTodo(() => sent.promise, rename('After'));
		expect(names()).toEqual(['After']);
		stale.resolve([list('todo-aaaa', 'Before')]);
		await read;
		expect(names()).toEqual(['After']);
		bridge.todoLists.mockResolvedValue([list('todo-aaaa', 'After')]);
		sent.resolve();
		expect(await write).toEqual({ value: undefined });
		expect(names()).toEqual(['After']);
	});
	it('goes back when the machine refused it', async () => {
		expect(await data.writeTodo(() => Promise.reject(new Error('no')), rename('After'))).toBeNull();
		expect(names()).toEqual(['Before']);
	});
});
