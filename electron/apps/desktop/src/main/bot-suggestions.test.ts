import { afterEach, expect, it, vi } from 'vitest';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { brigadirBot, type WorkspaceSnapshot } from '@brigadir/core';
import { jsonText } from '@brigadir/persistence';
import { BotSuggestions } from './bot-suggestions';
import { TodoStore } from './todo-store';

const roots: string[] = [];
afterEach(async () => {
	for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});
async function fixture() {
	const root = await mkdtemp(join(tmpdir(), 'suggestions-'));
	roots.push(root);
	const store = new TodoStore(root);
	const bot = { ...brigadirBot(null), id: 'bot', projects: ['p'] };
	const workspace: WorkspaceSnapshot = {
		projects: [
			{ id: 'p', name: 'Choice', path: '/p' },
			{ id: 'other', name: 'Secret project', path: '/private' },
		],
		tasks: [{ id: 'other', projectId: 'other', title: 'Private task', status: 'working' }],
		issues: [],
	};
	const row = { title: 'Fix rounding', kind: 'tests', evidence: '3 failures', project: 'p' };
	const enabled = vi.fn(() => true);
	const generate = vi.fn(async (_bot: unknown, _prompt: string) =>
		JSON.stringify([row, row, { ...row, project: 'other' }])
	);
	const deps = {
		root,
		bot: async () => bot,
		todo: async () => store,
		enabled,
		changed: vi.fn(),
		locale: () => 'en' as const,
		generate,
		workspace: async () => workspace,
		record: vi.fn(async () => {}),
	};
	const service = new BotSuggestions(deps);
	const rows = async () =>
		(await new BotSuggestions(deps).view(bot, () => store.lists())).suggestions;
	const check = (scheduled = false) => service.check(bot.id, scheduled);
	const action = (suggestion: string, op: 'todo' | 'undo' | 'dismiss' | 'never') =>
		service.action({ kind: 'suggestion', id: bot.id, suggestion, op });
	return { deps, rows, action, generate, check, store, bot, row, workspace, enabled, root };
}
it('uses a read-only text turn scoped to granted projects and ignores action output', async () => {
	const h = await fixture();
	h.generate.mockResolvedValueOnce('[{"tool":"create_task","project":"p"}]');
	await h.check(true);
	expect(h.generate).not.toHaveBeenCalled();
	h.bot.scheduledChecks = true;
	await h.check(true);
	await h.check(true);
	expect(h.generate).toHaveBeenCalledOnce();
	const prompt = h.generate.mock.calls[0]![1];
	expect(prompt).toContain('Never invoke tools');
	expect(prompt).toContain('Choice');
	expect(prompt).not.toMatch(/Private task|Secret project|\/private/);
	expect(h.workspace.tasks).toHaveLength(1);
	expect(await h.rows()).toEqual([]);
	expect(await h.store.lists()).toEqual([]);
});
it('matches normalized project titles against tasks and to-dos, including completed items', async () => {
	const h = await fixture();
	h.workspace.tasks.push({ projectId: 'p', id: 'a', title: ' FIX   rounding ', status: 'done' });
	await h.check();
	expect(await h.rows()).toEqual([]);
	h.workspace.tasks.pop();
	const list = await h.store.createList('p', 'Inbox');
	const item = await h.store.createItem(list.id, 'Fix rounding', '');
	await h.store.updateItem(list.id, item, { done: true });
	await h.check();
	expect(await h.rows()).toEqual([]);
	await h.store.setProject(list.id, 'other');
	await h.check();
	await h.check();
	expect(await h.rows()).toHaveLength(1);
});
it('keeps dismissals until new evidence and blocks kinds even with a new title', async () => {
	const h = await fixture();
	await h.check();
	const first = (await h.rows())[0]!;
	await h.action(first.id, 'dismiss');
	h.row.evidence = ' 3   failures ';
	await h.check();
	expect(await h.rows()).toEqual([]);
	h.row.evidence = '4 failures';
	await h.check();
	expect(await h.rows()).toHaveLength(1);
	await h.action((await h.rows())[0]!.id, 'never');
	h.row.title = 'New recommendation';
	await h.check();
	expect(await h.rows()).toEqual([]);
	const file = await readFile(join(h.root, 'bots', 'bot', 'suggestions.json'), 'utf8');
	expect(JSON.parse(file).schemaVersion).toBe(1);
	expect(file).toBe(jsonText(JSON.parse(file)));
});
it('adds once to project Inbox, opens by item ID, undoes only that item and refuses Todo when off', async () => {
	const h = await fixture();
	await h.check();
	const row = (await h.rows())[0]!;
	h.enabled.mockReturnValue(false);
	await expect(h.action(row.id, 'todo')).rejects.toThrow('Todo disabled');
	h.enabled.mockReturnValue(true);
	await Promise.all([h.action(row.id, 'todo'), h.action(row.id, 'todo')]);
	const target = (await h.rows())[0]!.todo!;
	expect(await h.store.read(target.listId)).toMatchObject({
		name: 'Inbox',
		project: 'p',
		items: [{ id: target.itemId, title: row.title, description: row.evidence }],
	});
	await h.store.createItem(target.listId, 'Keep', '');
	await h.action(row.id, 'undo');
	expect((await h.store.read(target.listId)).items.map((i) => i.title)).toEqual(['Keep']);
	expect(await h.rows()).toEqual([row]);
});

it.each([
	'{broken',
	JSON.stringify({ schemaVersion: 1, day: '', rows: [], blocked: [], dismissed: [null] }),
	'null',
])('quarantines corrupt suggestions once and continues scheduled checks (%s)', async (bad) => {
	const h = await fixture();
	h.bot.scheduledChecks = true;
	const path = join(h.root, 'bots', 'bot', 'suggestions.json');
	await mkdir(join(h.root, 'bots', 'bot'), { recursive: true });
	await writeFile(path, bad);
	const log = vi.spyOn(console, 'warn').mockImplementation(() => {});
	try {
		await h.check(true);
		expect(await readFile(path + '.invalid', 'utf8')).toBe(bad);
		expect(await h.rows()).toHaveLength(1);
		await new BotSuggestions(h.deps).check('bot', true);
		expect(h.generate).toHaveBeenCalledOnce();
		expect(h.deps.record).toHaveBeenCalledExactlyOnceWith('bot', true, expect.any(String));
		expect(log).toHaveBeenCalledOnce();
	} finally {
		log.mockRestore();
	}
});

it('guards the day in memory before opening suggestions after a manual check', async () => {
	const h = await fixture();
	h.bot.scheduledChecks = true;
	await h.check();
	const path = join(h.root, 'bots', 'bot', 'suggestions.json');
	await writeFile(path, 'broken');
	await h.check(true);
	expect(await readFile(path, 'utf8')).toBe('broken');
	expect(h.generate).toHaveBeenCalledOnce();
	expect(h.deps.record).toHaveBeenCalledOnce();
});

it('suppresses rewording and lower counts across restarts but scopes dismissals to kind, project and title', async () => {
	const h = await fixture();
	await h.check();
	await h.action((await h.rows())[0]!.id, 'dismiss');
	h.row.title = ' FIX  rounding';
	h.row.kind = 'Tests';
	for (const text of [
		'Rounding failed 3 times',
		'3 failures in the last 7 days',
		'2 of the reviews found rounding errors',
		'Rounding failed again',
	]) {
		h.row.evidence = text;
		await new BotSuggestions(h.deps).check('bot');
		expect(await h.rows()).toEqual([]);
	}
	h.row.kind = 'review';
	await h.check();
	expect(await h.rows()).toHaveLength(1);
	h.bot.projects.push('other');
	h.row.kind = 'tests';
	h.row.project = 'other';
	await h.check();
	expect((await h.rows()).some((r) => r.project === 'other')).toBe(true);
});

it.each([
	['PR #99', 'pull request 99', 'PR #8'],
	['commit abc1234', 'ABC1234', 'commit bcd2345'],
	['task APP-32', 'APP-32', 'task APP-4'],
	['2026-01-03', '2026-01-03', '2026-01-02'],
])('remembers source references across dismissals for %s', async (first, same, next) => {
	const h = await fixture();
	const check = async (evidence: string) => {
		h.row.evidence = evidence;
		await h.check();
		return h.rows();
	};
	await h.action((await check('3 failures in ' + first))[0]!.id, 'dismiss');
	expect(await check(same + ' failed 3 times')).toEqual([]);
	await h.action((await check('1 failure in ' + next))[0]!.id, 'dismiss');
	expect(await check('2 failures in ' + first)).toEqual([]);
	expect(await check('4 failures in ' + next)).toHaveLength(1);
});

it('retains saved dismissals without a kind and preserves blocked categories', async () => {
	const h = await fixture();
	await mkdir(join(h.root, 'bots', 'bot'), { recursive: true });
	const path = join(h.root, 'bots', 'bot', 'suggestions.json');
	await writeFile(
		path,
		jsonText({
			schemaVersion: 1,
			day: '',
			rows: [],
			blocked: ['review'],
			dismissed: [JSON.stringify(['p', 'fix rounding', '3 failures'])],
		})
	);
	h.row.evidence = 'Failed 3 times';
	await h.check();
	expect(await h.rows()).toEqual([]);
	h.row.kind = 'review';
	h.row.evidence = '10 failures';
	await h.check();
	expect(await h.rows()).toEqual([]);
	expect(JSON.parse(await readFile(path, 'utf8')).blocked).toEqual(['review']);
});
