import { expect, it, vi } from 'vitest';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';

// spec/remote-access-and-mobile#phone-push
it('opens a task, a bot’s chat or the list of what waits, and nothing a push made up', async () => {
	const listeners = new Map<string, (event: unknown) => void>(),
		show = vi.fn(async (..._args: unknown[]) => {}),
		openWindow = vi.fn(async (_address: string) => {}),
		post = vi.fn(),
		windows: unknown[] = [];
	const self = {
		addEventListener: (type: string, listener: (event: unknown) => void) =>
			listeners.set(type, listener),
		navigator: { language: 'en' },
		location: { origin: 'https://machine' },
		registration: { showNotification: show },
		clients: { matchAll: async () => windows, openWindow },
	};
	runInNewContext(await readFile(resolve(__dirname, 'public/sw.js'), 'utf8'), { self });
	const tap = async (key: string) => {
		const run = async (type: string, event: object) => {
			let work: unknown;
			listeners.get(type)!({ ...event, waitUntil: (value: unknown) => (work = value) });
			await work;
		};
		await run('push', { data: { json: () => ({ task: 'Scout', type: 'approval', key }) } });
		const [title, options] = show.mock.lastCall as [string, { body: string; data: object }];
		expect([title, options.body]).toEqual(['Scout', 'Approval required']);
		await run('notificationclick', { notification: { close: () => {}, data: options.data } });
		return openWindow.mock.lastCall?.[0];
	};
	expect(await tap('p/fix')).toBe('/#/t/p/fix');
	expect(await tap('bots/scout/chat-1')).toBe('/#/bots/scout/chat-1');
	expect(await tap('bots/scout/')).toBe('/#/bots');
	// A project may be called `bots`.
	expect(await tap('bots/scout')).toBe('/#/t/bots/scout');
	// A to-do's reminder opens the to-do; several missed ones, Today. A project may be called `todo` too.
	expect(await tap('todo/todo-ab12/item-cd34')).toBe('/#/todo/todo-ab12/item-cd34');
	expect(await tap('todo//')).toBe('/#/todo/today');
	expect(await tap('todo/fix')).toBe('/#/t/todo/fix');
	for (const key of [
		'bots/../x',
		'bots/scout/a/b',
		'other/scout/x',
		'bots//',
		'todo/x/',
		'todo/../x',
	])
		expect(await tap(key)).toBe('/');
	windows.push({ postMessage: post, focus: async () => {} });
	await tap('bots/scout/chat-1');
	expect(post).toHaveBeenCalledExactlyOnceWith({ t: 'open-bot', key: 'bots/scout/chat-1' });
	await tap('todo/todo-ab12/item-cd34');
	expect(post).toHaveBeenLastCalledWith({ t: 'open-todo', key: 'todo/todo-ab12/item-cd34' });
});
