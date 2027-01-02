/**
 * spec/remote-access-and-mobile#phone-app: the stack in the browser's history — the only way the system «back» (the iOS edge swipe, Android's back)
 * reaches a web app. A screen is `#/`, `#/p/<project>`, `#/t/<project>/<task>` and the task's tools under it (spec/remote-access-and-mobile#phone-task-tools):
 * `/changes[/<file>]`, `/pr`, `/files[/<folder>]`, `/file/<file>`, `/terminal` — a file or a folder only by the opaque id main
 * gave it, never a path. A project's PR segment is `#/p/<project>/pr`, a PR from its list `#/p/<project>/pr/<repo>/<number>`
 * (spec/remote-access-and-mobile#phone-pr-list), its coordinator `#/p/<project>/coordinator` and the conversation about all
 * projects `#/coordinator` (spec/coordinator#coordinator-phone). The other tabs are `#/prs`, `#/bots` and `#/more`
 * (spec/remote-access-and-mobile#phone-tabs). Notes are `#/notes` and `#/notes/<note>` (spec/remote-access-and-mobile#phone-notes), to-dos
 * `#/todo`, `#/todo/today`, `#/todo/<list>` and `#/todo/<list>/<to-do>`, which opens its sheet (spec/remote-access-and-mobile#phone-todo), schedules `#/schedules` and `#/schedules/<project>/<schedule>`
 * (spec/remote-access-and-mobile#phone-schedules), bots `#/bots`, `#/bots/<bot>` and `#/bots/<bot>/<chat>`, `new` for a chat not
 * made yet (spec/remote-access-and-mobile#phone-bots). An open sheet is one more entry with
 * the same address, so «back» closes it first.
 */
import { useSyncExternalStore } from 'react';

export type Tool = 'changes' | 'pr' | 'files' | 'file' | 'terminal';
export type ProjectTab = 'pr' | 'coordinator';
export type Route =
	| { screen: 'home' }
	/** spec/remote-access-and-mobile#phone-tabs: the pull requests of every project, and the rest of the phone's sections. */
	| { screen: 'prs' }
	| { screen: 'more' }
	/** The project's segment: `pr` (spec/remote-access-and-mobile#phone-pr-list) or `coordinator` (spec/coordinator#coordinator-phone); the tasks' one has no part of its own. */
	| { screen: 'project'; projectId: string; tab?: ProjectTab }
	/** spec/coordinator#coordinator-phone: the conversation with the coordinator of all projects. */
	| { screen: 'coordinator' }
	/** spec/remote-access-and-mobile#phone-pr-list: a PR from the project's list, in the main tree's context — the repo's opaque id and the number. */
	| { screen: 'pr'; projectId: string; scopeId: string; number: number }
	| { screen: 'task'; projectId: string; taskId: string }
	/** spec/remote-access-and-mobile#phone-notes: the notes list, one note by its id. */
	| { screen: 'notes' }
	| { screen: 'note'; noteId: string }
	/** spec/remote-access-and-mobile#phone-todo: the to-do lists, one list by its id. */
	| { screen: 'todo' }
	| { screen: 'todo-today' }
	| { screen: 'todo-list'; listId: string; itemId?: string }
	/** spec/remote-access-and-mobile#phone-schedules: the schedules, one of a project by its id. */
	| { screen: 'schedules' }
	| { screen: 'schedule'; projectId: string; scheduleId: string }
	/** spec/remote-access-and-mobile#phone-bots: the bots, one bot, its chat — null for a new one. */
	| { screen: 'bots' }
	| { screen: 'bot'; botId: string }
	| { screen: 'bot-chat'; botId: string; chatId: string | null }
	| { screen: 'tool'; projectId: string; taskId: string; tool: Tool; item?: string };
export type Sheet =
	| { kind: 'filter' }
	| { kind: 'machine' }
	| { kind: 'theme' }
	| { kind: 'quota' }
	| { kind: 'menu' }
	| { kind: 'limit' }
	| { kind: 'model' }
	| { kind: 'new'; projectId: string | null }
	| { kind: 'agent'; planId: string; partId: string }
	| { kind: 'dialog'; id: number }
	| { kind: 'menu-remote'; id: number }
	| { kind: 'review' }
	| { kind: 'merge' }
	/** spec/remote-access-and-mobile#phone-commit, spec/remote-access-and-mobile#phone-comments: over the task's changes. */
	| { kind: 'commit' }
	| { kind: 'push' }
	| { kind: 'comment'; id: string | null }
	| { kind: 'file-actions' }
	/** spec/remote-access-and-mobile#phone-pr-list: the PR list's repo picker, a PR's «Ревʼю з агентом» and «Розвести конфлікт», a board move to confirm. */
	| { kind: 'repo' }
	/** spec/remote-access-and-mobile#phone-bot-context: what to add to a message to a bot; the bot to ask about a task. */
	| { kind: 'context'; tab: 'task' | 'pr' | 'project' }
	| { kind: 'ask-bot' }
	| { kind: 'pr-agent'; mode: 'review' | 'conflict' }
	| { kind: 'move'; taskId: string; column: 'backlog' | 'progress' | 'completed' }
	/** spec/remote-access-and-mobile#phone-notes: a note's ⋯, its project, deleting it. */
	| { kind: 'note-actions' }
	| { kind: 'note-project' }
	| { kind: 'note-delete' }
	/** spec/remote-access-and-mobile#phone-todo: a list's ⋯, its name, its project, deleting it; a to-do, its reminder, another list for it. */
	| { kind: 'todo-actions' }
	| { kind: 'todo-rename' }
	| { kind: 'todo-project' }
	| { kind: 'todo-delete' }
	| { kind: 'todo-item'; itemId: string }
	| { kind: 'todo-remind'; itemId: string }
	| { kind: 'todo-move'; itemId: string }
	/** spec/remote-access-and-mobile#phone-more: whose files to open. */
	| { kind: 'files-project' };
/** `under`: the screen «back» returns to, so the back button names where it goes (a task opened from the home says «Проєкти»). */
/** `depth`: how many entries lie under this one, down to the home at 0. */
type Entry = { route: Route; sheet: Sheet | null; under?: Route; depth?: number };

const id = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/;
const tools: readonly Tool[] = ['changes', 'pr', 'files', 'file', 'terminal'];
/** Main's file and folder ids: a sha256 in hex (core `isFileId`). */
const item = /^[a-f0-9]{64}$/;
/** A broken escape (`%E0`, from any link) is no id: the address opens the home instead of throwing (security review W2). */
const decode = (part: string) => {
	try {
		return decodeURIComponent(part);
	} catch {
		return '';
	}
};
/** A note's id as main gives it (core `isNoteId`). */
const noteId = /^note-[a-zA-Z0-9_-]{1,122}$/;
/** A to-do list's and a schedule's ids (core `isTodoListId`, `isScheduleId`). */
const listId = /^todo-[a-z0-9]{4,40}$/;
const todoItemId = /^item-[a-z0-9]{4,40}$/;
const scheduleId = /^s_[a-z0-9]{6,24}$/;
/** A PR's number as GitHub gives it: a positive integer, no leading zero. */
const prNumber = /^[1-9][0-9]{0,9}$/;
export function parseRoute(hash: string): Route {
	const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decode);
	if (parts[0] === 'prs') return { screen: 'prs' };
	if (parts[0] === 'more') return { screen: 'more' };
	if (parts[0] === 'coordinator') return { screen: 'coordinator' };
	if (parts[0] === 'notes')
		return noteId.test(parts[1] ?? '')
			? { screen: 'note', noteId: parts[1]! }
			: { screen: 'notes' };
	if (parts[0] === 'todo')
		return listId.test(parts[1] ?? '')
			? {
					screen: 'todo-list',
					listId: parts[1]!,
					...(todoItemId.test(parts[2] ?? '') ? { itemId: parts[2]! } : {}),
				}
			: { screen: parts[1] === 'today' ? 'todo-today' : 'todo' };
	if (parts[0] === 'schedules')
		return id.test(parts[1] ?? '') && scheduleId.test(parts[2] ?? '')
			? { screen: 'schedule', projectId: parts[1]!, scheduleId: parts[2]! }
			: { screen: 'schedules' };
	if (parts[0] === 'bots') {
		if (!id.test(parts[1] ?? '')) return { screen: 'bots' };
		return id.test(parts[2] ?? '')
			? {
					screen: 'bot-chat',
					botId: parts[1]!,
					chatId: parts[2] === 'new' ? null : parts[2]!,
				}
			: { screen: 'bot', botId: parts[1]! };
	}
	if (parts[0] === 'p' && id.test(parts[1] ?? '')) {
		if (parts[2] === 'pr' && id.test(parts[3] ?? '') && prNumber.test(parts[4] ?? ''))
			return {
				screen: 'pr',
				projectId: parts[1]!,
				scopeId: parts[3]!,
				number: Number(parts[4]),
			};
		return parts[2] === 'pr' || parts[2] === 'coordinator'
			? { screen: 'project', projectId: parts[1]!, tab: parts[2] }
			: { screen: 'project', projectId: parts[1]! };
	}
	if (parts[0] === 't' && id.test(parts[1] ?? '') && id.test(parts[2] ?? '')) {
		const tool = parts[3] as Tool | undefined,
			id = parts[4];
		if (!tool || !tools.includes(tool) || (tool === 'file' && !item.test(id ?? '')))
			return { screen: 'task', projectId: parts[1]!, taskId: parts[2]! };
		return {
			screen: 'tool',
			projectId: parts[1]!,
			taskId: parts[2]!,
			tool,
			...(id && item.test(id) && tool !== 'pr' && tool !== 'terminal' ? { item: id } : {}),
		};
	}
	return { screen: 'home' };
}
export function routeHash(route: Route): string {
	switch (route.screen) {
		case 'home':
			return '#/';
		case 'prs':
			return '#/prs';
		case 'more':
			return '#/more';
		case 'coordinator':
			return '#/coordinator';
		case 'project':
			return `#/p/${route.projectId}${route.tab ? `/${route.tab}` : ''}`;
		case 'pr':
			return `#/p/${route.projectId}/pr/${route.scopeId}/${route.number}`;
		case 'task':
			return `#/t/${route.projectId}/${route.taskId}`;
		case 'tool':
			return `#/t/${route.projectId}/${route.taskId}/${route.tool}${route.item ? `/${route.item}` : ''}`;
		case 'notes':
			return '#/notes';
		case 'note':
			return `#/notes/${route.noteId}`;
		case 'todo':
			return '#/todo';
		case 'todo-list':
			return `#/todo/${route.listId}${route.itemId ? `/${route.itemId}` : ''}`;
		case 'todo-today':
			return '#/todo/today';
		case 'schedules':
			return '#/schedules';
		case 'schedule':
			return `#/schedules/${route.projectId}/${route.scheduleId}`;
		case 'bots':
			return '#/bots';
		case 'bot':
			return `#/bots/${route.botId}`;
		case 'bot-chat':
			return `#/bots/${route.botId}/${route.chatId ?? 'new'}`;
	}
}
const listeners = new Set<() => void>();
let current: Entry = { route: parseRoute(location.hash), sheet: null };
const isEntry = (value: unknown): value is Entry =>
	typeof value === 'object' && value !== null && 'route' in value && 'sheet' in value;
function publish(entry: Entry) {
	current = entry;
	for (const listener of [...listeners]) listener();
}
let started = false;
/** The first entry: the address the page was opened at (a deep link stays), with a home under it for «back». */
export function startRouter() {
	if (started) return;
	started = true;
	const route = parseRoute(location.hash);
	const home: Route = { screen: 'home' };
	if (route.screen !== 'home') {
		history.replaceState({ route: home, sheet: null } satisfies Entry, '', '#/');
		history.pushState(
			{ route, sheet: null, under: home, depth: 1 } satisfies Entry,
			'',
			routeHash(route)
		);
	} else history.replaceState({ route, sheet: null } satisfies Entry, '', '#/');
	publish(
		route.screen === 'home' ? { route, sheet: null } : { route, sheet: null, under: home, depth: 1 }
	);
	addEventListener('popstate', (event) => {
		publish(isEntry(event.state) ? event.state : { route: parseRoute(location.hash), sheet: null });
		const tab = nextTab;
		nextTab = null;
		if (tab) openTab(tab);
	});
}
const depthOf = (entry: Entry) => entry.depth ?? 0;
/** The tab a tap chose while the browser steps back to the tabs' own entry. */
let nextTab: Route | null = null;
/**
 * spec/remote-access-and-mobile#phone-tabs: a tab opens over the home and takes the place of the tab before it, so the system
 * «back» goes from any tab to the tasks, and from the tasks out of the app — however many tabs were tried.
 */
export function openTab(route: Route) {
	const depth = depthOf(current);
	if (routeHash(route) === routeHash(current.route) && !current.sheet) return;
	if (route.screen === 'home') {
		if (depth) history.go(-depth);
	} else if (depth === 0) navigate(route);
	else if (depth === 1) {
		const entry: Entry = { route, sheet: null, under: { screen: 'home' }, depth: 1 };
		history.replaceState(entry, '', routeHash(route));
		publish(entry);
	} else {
		nextTab = route;
		history.go(1 - depth);
	}
}
export function navigate(route: Route) {
	// Over a sheet or not, the entry under the new screen is the current one.
	const entry: Entry = {
		route,
		sheet: null,
		under: current.route,
		depth: depthOf(current) + (current.sheet ? 0 : 1),
	};
	// A sheet that leads to another screen (the task menu → Changes) leaves its own entry behind: replace it.
	if (current.sheet) history.replaceState(entry, '', routeHash(route));
	else history.pushState(entry, '', routeHash(route));
	publish(entry);
}
export function openSheet(sheet: Sheet) {
	const entry: Entry = {
		route: current.route,
		sheet,
		...(current.under ? { under: current.under } : {}),
		depth: depthOf(current) + (current.sheet ? 0 : 1),
	};
	if (current.sheet) history.replaceState(entry, '', routeHash(current.route));
	else history.pushState(entry, '', routeHash(current.route));
	publish(entry);
}
/** The same screen with another item (the next file of the diff): the entry is replaced, «back» still goes to the list. */
export function replaceRoute(route: Route) {
	const entry: Entry = {
		route,
		sheet: null,
		...(current.under ? { under: current.under } : {}),
		depth: depthOf(current),
	};
	history.replaceState(entry, '', routeHash(route));
	publish(entry);
}
/** ×, a swipe down, Esc and the system «back» all close a sheet the same way. */
export function back() {
	history.back();
}
/** spec/remote-access-and-mobile#phone-notes: the open sheet and the screen under it go at once — a note or a to-do list just deleted. */
export function leaveScreen() {
	history.go(current.sheet ? -2 : -1);
}
export function closeSheet() {
	if (current.sheet) history.back();
}
export function useRouter(): Entry {
	return useSyncExternalStore(
		(listener) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		() => current
	);
}
