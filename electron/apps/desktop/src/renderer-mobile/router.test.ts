import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Route, Sheet } from './router';

/*
 * spec/remote-access-and-mobile#phone-notes, spec/remote-access-and-mobile#phone-app: the router reads `location.hash` when it
 * loads, so the page's globals are stubbed before the module is imported.
 */
const history = {
	pushState: vi.fn(),
	replaceState: vi.fn(),
	go: vi.fn(),
	back: vi.fn(),
};
let popstate: ((event: { state: unknown }) => void) | null = null;
let router: typeof import('./router');
beforeAll(async () => {
	vi.stubGlobal('location', { hash: '#/notes/note-opened' });
	vi.stubGlobal('history', history);
	vi.stubGlobal(
		'addEventListener',
		(type: string, listener: (event: { state: unknown }) => void) => {
			if (type === 'popstate') popstate = listener;
		}
	);
	router = await import('./router');
});

describe('note addresses (spec/remote-access-and-mobile#phone-notes)', () => {
	it('opens the notes list and one note by its id', () => {
		expect(router.parseRoute('#/notes')).toEqual({ screen: 'notes' });
		expect(router.parseRoute('#notes')).toEqual({ screen: 'notes' });
		expect(router.parseRoute('#/notes/')).toEqual({ screen: 'notes' });
		expect(router.parseRoute('#/notes/note-mj2k9x1234')).toEqual({
			screen: 'note',
			noteId: 'note-mj2k9x1234',
		});
		expect(router.parseRoute('#/notes/note-A_b-9')).toEqual({
			screen: 'note',
			noteId: 'note-A_b-9',
		});
		expect(router.parseRoute(`#/notes/note-${'x'.repeat(122)}`)).toEqual({
			screen: 'note',
			noteId: `note-${'x'.repeat(122)}`,
		});
	});
	it('falls back to the list for anything that is not a note id', () => {
		for (const id of [
			'abc',
			'note-',
			'note',
			'Note-abc',
			`note-${'x'.repeat(123)}`,
			'note-a.b',
			'note-a%20b',
			'note-%2E%2E',
			'note-%E0',
			'%6Eote-abc%2Fx',
			'settings',
		])
			expect([id, router.parseRoute(`#/notes/${id}`)]).toEqual([id, { screen: 'notes' }]);
	});
	it('reads an escaped note id as main gave it', () => {
		expect(router.parseRoute('#/notes/%6Eote-abc')).toEqual({ screen: 'note', noteId: 'note-abc' });
	});
	it('does not take a note id from another screen', () => {
		expect(router.parseRoute('#/note/note-abc')).toEqual({ screen: 'home' });
		expect(router.parseRoute('#/p/note-abc')).toEqual({ screen: 'project', projectId: 'note-abc' });
	});
	it('writes each route as an address that reads back as the same route', () => {
		const routes: Route[] = [
			{ screen: 'home' },
			{ screen: 'notes' },
			{ screen: 'note', noteId: 'note-mj2k9x1234' },
			{ screen: 'note', noteId: `note-${'Z'.repeat(122)}` },
			{ screen: 'project', projectId: 'p1' },
			{ screen: 'project', projectId: 'p1', tab: 'pr' },
			{ screen: 'pr', projectId: 'p1', scopeId: 's1', number: 42 },
			{ screen: 'task', projectId: 'p1', taskId: 't1' },
			{ screen: 'tool', projectId: 'p1', taskId: 't1', tool: 'terminal' },
			{ screen: 'tool', projectId: 'p1', taskId: 't1', tool: 'file', item: 'a'.repeat(64) },
		];
		for (const route of routes) expect(router.parseRoute(router.routeHash(route))).toEqual(route);
		expect(router.routeHash({ screen: 'notes' })).toBe('#/notes');
		expect(router.routeHash({ screen: 'note', noteId: 'note-x' })).toBe('#/notes/note-x');
	});
});

describe('to-do and schedule addresses (spec/remote-access-and-mobile#phone-todo, spec/remote-access-and-mobile#phone-schedules)', () => {
	it('writes each route as an address that reads back as the same route', () => {
		const routes: Route[] = [
			{ screen: 'todo' },
			{ screen: 'todo-list', listId: 'todo-mj2k9x1234' },
			{ screen: 'schedules' },
			{ screen: 'schedule', projectId: 'p1', scheduleId: 's_abc123def456' },
		];
		for (const route of routes) expect(router.parseRoute(router.routeHash(route))).toEqual(route);
	});
	it('falls back to the section for anything that is not an id of it', () => {
		for (const id of ['note-abcd', 'todo-', 'todo-A_b', 'todo-abc', 'todo-a%2Fb', '%E0'])
			expect([id, router.parseRoute(`#/todo/${id}`)]).toEqual([id, { screen: 'todo' }]);
		for (const id of [
			'p1',
			'p1/',
			'p1/s_',
			'p1/note-abc',
			'p1/s_ABCDEF',
			'../s_abc123',
			'a%20b/s_abc123',
		])
			expect([id, router.parseRoute(`#/schedules/${id}`)]).toEqual([id, { screen: 'schedules' }]);
	});
});

describe('note sheets and leaving a deleted note (spec/remote-access-and-mobile#phone-notes)', () => {
	it('opens a deep link to a note over Home', () => {
		router.startRouter();
		expect(history.replaceState).toHaveBeenLastCalledWith(
			{ route: { screen: 'home' }, sheet: null },
			'',
			'#/'
		);
		expect(history.pushState).toHaveBeenLastCalledWith(
			{
				route: { screen: 'note', noteId: 'note-opened' },
				sheet: null,
				under: { screen: 'home' },
				depth: 1,
			},
			'',
			'#/notes/note-opened'
		);
	});
	it('keeps the note address under its sheets, one history entry for the sheets in a row', () => {
		const sheets: Sheet[] = [
			{ kind: 'note-actions' },
			{ kind: 'note-project' },
			{ kind: 'note-delete' },
		];
		history.pushState.mockClear();
		history.replaceState.mockClear();
		for (const sheet of sheets) router.openSheet(sheet);
		expect(history.pushState).toHaveBeenCalledTimes(1);
		expect(history.replaceState).toHaveBeenCalledTimes(2);
		expect(history.replaceState).toHaveBeenLastCalledWith(
			{
				route: { screen: 'note', noteId: 'note-opened' },
				sheet: { kind: 'note-delete' },
				under: { screen: 'home' },
				depth: 2,
			},
			'',
			'#/notes/note-opened'
		);
	});
	it('leaves the note and its open sheet at once, or the note alone without a sheet', () => {
		router.leaveScreen();
		expect(history.go).toHaveBeenLastCalledWith(-2);
		// The browser steps back to the note itself, without the sheet.
		popstate!({
			state: {
				route: { screen: 'note', noteId: 'note-opened' },
				sheet: null,
				under: { screen: 'home' },
			},
		});
		router.leaveScreen();
		expect(history.go).toHaveBeenLastCalledWith(-1);
	});
});

describe('the tabs (spec/remote-access-and-mobile#phone-tabs)', () => {
	const home = { route: { screen: 'home' }, sheet: null, depth: 0 };
	const over = (route: Route, depth: number, sheet: Sheet | null = null) => ({
		route,
		sheet,
		under: { screen: 'home' },
		depth,
	});
	const at = (state: unknown) => {
		popstate!({ state });
		for (const call of Object.values(history)) call.mockClear();
	};
	it('writes each tab as an address that reads back as the same route', () => {
		for (const route of [{ screen: 'prs' }, { screen: 'more' }] as Route[])
			expect(router.parseRoute(router.routeHash(route))).toEqual(route);
	});
	it('opens a tab over Home and puts the next one in its place', () => {
		at(home);
		router.openTab({ screen: 'prs' });
		expect(history.pushState).toHaveBeenCalledExactlyOnceWith(
			over({ screen: 'prs' }, 1),
			'',
			'#/prs'
		);
		router.openTab({ screen: 'more' });
		expect(history.pushState).toHaveBeenCalledTimes(1);
		expect(history.replaceState).toHaveBeenCalledExactlyOnceWith(
			over({ screen: 'more' }, 1),
			'',
			'#/more'
		);
		router.openTab({ screen: 'home' });
		expect(history.go).toHaveBeenCalledExactlyOnceWith(-1);
	});
	it('steps back to the tab’s entry from a section under More before it opens another tab', () => {
		at(over({ screen: 'notes' }, 2));
		router.openTab({ screen: 'bots' });
		expect(history.go).toHaveBeenCalledExactlyOnceWith(-1);
		expect(history.replaceState).not.toHaveBeenCalled();
		popstate!({ state: over({ screen: 'more' }, 1) });
		expect(history.replaceState).toHaveBeenCalledExactlyOnceWith(
			over({ screen: 'bots' }, 1),
			'',
			'#/bots'
		);
	});
	it('does nothing for the tab that is open', () => {
		at(over({ screen: 'bots' }, 1));
		router.openTab({ screen: 'bots' });
		expect(history.pushState).not.toHaveBeenCalled();
		expect(history.replaceState).not.toHaveBeenCalled();
		expect(history.go).not.toHaveBeenCalled();
	});
});

describe('bot addresses (spec/remote-access-and-mobile#phone-bots)', () => {
	it('writes each route as an address that reads back as the same route', () => {
		const routes: Route[] = [
			{ screen: 'bots' },
			{ screen: 'bot', botId: 'brigadir' },
			{ screen: 'bot-chat', botId: 'brigadir', chatId: null },
			{ screen: 'bot-chat', botId: 'scout', chatId: '11111111-1111-4111-8111-111111111111' },
		];
		for (const route of routes) expect(router.parseRoute(router.routeHash(route))).toEqual(route);
	});
	it('falls back to the section for anything that is not an id', () => {
		for (const id of ['.', 'a%2Fb', '%E0'])
			expect([id, router.parseRoute(`#/bots/${id}`)]).toEqual([id, { screen: 'bots' }]);
		expect(router.parseRoute('#/bots/scout/a%2Fb')).toEqual({ screen: 'bot', botId: 'scout' });
	});
});

it('opens a project on its coordinator and the conversation about all projects (spec/coordinator#coordinator-phone)', () => {
	const routes: [string, Route][] = [
		['#/p/shop/coordinator', { screen: 'project', projectId: 'shop', tab: 'coordinator' }],
		['#/coordinator', { screen: 'coordinator' }],
	];
	for (const [hash, route] of routes) {
		expect(router.parseRoute(hash)).toEqual(route);
		expect(router.routeHash(route)).toBe(hash);
	}
});
