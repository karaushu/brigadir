import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BotDraft } from '@brigadir/core';
import { BrigadirMemory } from './brigadir-memory';
import { BotStore, type BotIconDeps } from './bots';

const roots: string[] = [];
afterEach(async () => {
	for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});
async function setup() {
	const dir = await mkdtemp(join(tmpdir(), 'brigadir-bots-'));
	roots.push(dir);
	const root = join(dir, 'bots');
	const changed = vi.fn();
	return { root, changed, store: new BotStore({ root, changed }) };
}
const draft = (extra: Partial<BotDraft> = {}): BotDraft => ({
	name: 'Scout',
	template: 'blank',
	instructions: 'Watch CI.',
	icon: null,
	projects: ['p1'],
	agent: null,
	permissions: 'read',
	slack: 'brigadir',
	...extra,
});
const json = async (path: string) => {
	const text = await readFile(path, 'utf8');
	return { text, doc: JSON.parse(text) as Record<string, unknown> };
};
/** Rule 10: sorted keys at every level, 2-space indent, a schema version. */
function expectRule10(text: string) {
	const doc = JSON.parse(text) as Record<string, unknown>;
	expect(doc.schemaVersion).toBe(1);
	const sortedDeep = (value: unknown): unknown =>
		Array.isArray(value)
			? value.map(sortedDeep)
			: value && typeof value === 'object'
				? Object.fromEntries(
						Object.keys(value)
							.sort()
							.map((key) => [key, sortedDeep((value as Record<string, unknown>)[key])])
					)
				: value;
	expect(text).toBe(`${JSON.stringify(sortedDeep(doc), null, 2)}\n`);
}

describe('BotStore (spec/bots#storage)', () => {
	it('makes Brigadir’s bot.json on the first read, Brigadir first', async () => {
		const { root, store } = await setup();
		const bots = await store.list();
		expect(bots.map((bot) => [bot.id, bot.name])).toEqual([['brigadir', 'Brigadir']]);
		const { text, doc } = await json(join(root, 'brigadir', 'bot.json'));
		expectRule10(text);
		expect(doc).toMatchObject({
			id: 'brigadir',
			name: 'Brigadir',
			permissions: 'tasks',
			collapsed: false,
		});
	});
	it('creates a bot last in the order, with a unique trimmed name, in its own folder', async () => {
		const { root, store, changed } = await setup();
		const one = await store.create(draft({ name: '  Scout  ' }));
		const two = await store.create(draft({ name: 'Herald', template: 'prReviewer' }));
		expect(one.name).toBe('Scout');
		expect(changed).toHaveBeenCalled();
		expect((await store.list()).map((bot) => bot.name)).toEqual(['Brigadir', 'Scout', 'Herald']);
		const order = await json(join(root, 'bots.json'));
		expectRule10(order.text);
		expect(order.doc.order).toEqual([one.id, two.id]);
		const saved = await json(join(root, one.id, 'bot.json'));
		expectRule10(saved.text);
		expect(saved.doc).toMatchObject({
			id: one.id,
			name: 'Scout',
			instructions: 'Watch CI.',
			projects: ['p1'],
			permissions: 'read',
			slack: { mode: 'brigadir' },
			access: { people: [] },
			paused: false,
			collapsed: false,
			panel: { width: 400, open: true, tab: 'overview' },
			template: 'blank',
		});
		expect(two.template).toBe('prReviewer');
		// Template triggers are not created in this slice.
		await expect(stat(join(root, two.id, 'triggers'))).rejects.toThrow();
	});
	it('refuses a taken name in any case, and Brigadir’s in both languages', async () => {
		const { store } = await setup();
		await store.create(draft());
		for (const name of ['scout', ' SCOUT ', 'Brigadir', 'brigadir', 'Бригадир', 'бригадир'])
			await expect(store.create(draft({ name })), name).rejects.toThrow('exists');
		expect((await store.list()).length).toBe(2);
	});
	it('never grants posting on create (spec/bots#permissions)', async () => {
		const { store } = await setup();
		const bot = await store.create(draft({ permissions: 'post' }));
		expect(bot.permissions).toBe('tasks');
		expect((await store.get(bot.id)).permissions).toBe('tasks');
		expect((await store.create(draft({ name: 'B', permissions: 'tasks' }))).permissions).toBe(
			'tasks'
		);
	});
	it('updates a bot field by field, refusing Brigadir and a taken name', async () => {
		const { store } = await setup();
		const scout = await store.create(draft());
		await store.create(draft({ name: 'Herald' }));
		await expect(store.update('brigadir', { instructions: 'x' })).rejects.toThrow('Settings');
		await expect(store.update(scout.id, { name: 'herald' })).rejects.toThrow('exists');
		await expect(store.update(scout.id, { name: 'BRIGADIR' })).rejects.toThrow('exists');
		// Its own name in another case is its own.
		const renamed = await store.update(scout.id, { name: ' SCOUT ' });
		expect(renamed.name).toBe('SCOUT');
		const next = await store.update(scout.id, {
			instructions: 'New',
			projects: ['p1', 'p2', 'p1'],
			permissions: 'post',
			slack: 'own',
		});
		expect(next).toMatchObject({
			name: 'SCOUT',
			instructions: 'New',
			projects: ['p1', 'p2'],
			permissions: 'post',
			slack: { mode: 'own' },
		});
		expect(await store.get(scout.id)).toMatchObject({ instructions: 'New', permissions: 'post' });
	});
	it('keeps the leaves and limits, and a chosen level clears the leaves (spec/bots#trust)', async () => {
		const { store } = await setup();
		const bot = await store.create(draft());
		await store.update(bot.id, { trust: { posts: 'auto' }, limits: { posts: 5 } });
		expect(await store.get(bot.id)).toMatchObject({
			trust: { posts: 'auto' },
			limits: { posts: 5 },
		});
		await store.update(bot.id, { permissions: 'read' });
		expect(await store.get(bot.id)).toMatchObject({ trust: {}, limits: { posts: 5 } });
		await store.update('brigadir', { trust: { posts: 'auto' }, limits: { tasks: null } });
		expect(await store.get('brigadir')).toMatchObject({
			trust: { posts: 'auto' },
			limits: { tasks: null },
		});
		await expect(store.update('brigadir', { permissions: 'post' })).rejects.toThrow();
	});
	it('remembers which bots the stop paused until they are resumed (spec/bots#stop-all)', async () => {
		const { store } = await setup();
		const bot = await store.create(draft());
		expect((await store.pause(bot.id, true, true)).stopped).toBe(true);
		expect((await store.get(bot.id)).stopped).toBe(true);
		expect(await store.pause(bot.id, false)).not.toHaveProperty('stopped');
		expect(await store.pause(bot.id, true)).not.toHaveProperty('stopped');
	});
	it('pauses a bot, Brigadir included, keeping Brigadir’s identity', async () => {
		const { store } = await setup();
		const scout = await store.create(draft());
		await store.pause(scout.id, true);
		await store.pause('brigadir', true);
		const [brigadir, saved] = await store.list();
		expect(saved!.paused).toBe(true);
		expect(brigadir).toMatchObject({
			id: 'brigadir',
			name: 'Brigadir',
			paused: true,
			permissions: 'tasks',
		});
		await store.pause(scout.id, false);
		expect((await store.get(scout.id)).paused).toBe(false);
	});
	it('folds one bot, or every bot with collapse(null) (spec/bots#fold)', async () => {
		const { root, store } = await setup();
		const scout = await store.create(draft());
		const herald = await store.create(draft({ name: 'Herald' }));
		await store.collapse(scout.id, true);
		expect((await store.list()).map((bot) => bot.collapsed)).toEqual([false, true, false]);
		await store.collapse(null, true);
		expect((await store.list()).map((bot) => bot.collapsed)).toEqual([true, true, true]);
		// It survives a relaunch: a new store reads the files.
		const again = new BotStore({ root, changed: () => {} });
		expect((await again.list()).map((bot) => bot.collapsed)).toEqual([true, true, true]);
		await store.collapse(null, false);
		expect((await store.list()).map((bot) => bot.collapsed)).toEqual([false, false, false]);
		expect((await json(join(root, herald.id, 'bot.json'))).doc.collapsed).toBe(false);
		expect((await json(join(root, 'brigadir', 'bot.json'))).doc.collapsed).toBe(false);
	});
	it('keeps the panel per bot, its width clamped to 320–500 (spec/bots#main-area)', async () => {
		const { store } = await setup();
		const scout = await store.create(draft());
		expect((await store.panel(scout.id, { width: 1000 })).panel).toEqual({
			width: 500,
			open: true,
			tab: 'overview',
		});
		expect((await store.panel(scout.id, { width: 10 })).panel.width).toBe(320);
		expect((await store.panel(scout.id, { open: false, tab: 'memory' })).panel).toEqual({
			width: 320,
			open: false,
			tab: 'memory',
		});
		await store.panel('brigadir', { width: 450.4 });
		expect((await store.list())[0]!.panel.width).toBe(450);
	});
	it('moves a bot in the order; Brigadir stays first', async () => {
		const { root, store } = await setup();
		const a = await store.create(draft({ name: 'A' }));
		const b = await store.create(draft({ name: 'B' }));
		const c = await store.create(draft({ name: 'C' }));
		await store.move(c.id, 0);
		expect((await store.list()).map((bot) => bot.name)).toEqual(['Brigadir', 'C', 'A', 'B']);
		await store.move(c.id, 99);
		expect((await store.list()).map((bot) => bot.name)).toEqual(['Brigadir', 'A', 'B', 'C']);
		await store.move('brigadir', 2);
		expect((await store.list()).map((bot) => bot.name)).toEqual(['Brigadir', 'A', 'B', 'C']);
		expect((await json(join(root, 'bots.json'))).doc.order).toEqual([a.id, b.id, c.id]);
	});
	it('puts a bot folder missing from the order last', async () => {
		const { root, store } = await setup();
		const a = await store.create(draft({ name: 'A' }));
		await mkdir(join(root, 'zz-manual'), { recursive: true });
		await writeFile(
			join(root, 'zz-manual', 'bot.json'),
			JSON.stringify({ schemaVersion: 1, id: 'zz-manual', name: 'Manual' })
		);
		const fresh = new BotStore({ root, changed: () => {} });
		expect((await fresh.list()).map((bot) => bot.name)).toEqual(['Brigadir', 'A', 'Manual']);
		expect((await json(join(root, 'bots.json'))).doc.order).toEqual([a.id, 'zz-manual']);
	});
	it('duplicates a bot as `Name 2`, then `Name 3`, after the source, without Slack or fold state', async () => {
		const { store } = await setup();
		const scout = await store.create(draft({ permissions: 'tasks', slack: 'own' }));
		const tail = await store.create(draft({ name: 'Tail' }));
		await store.pause(scout.id, true);
		await store.collapse(scout.id, true);
		const copy = await store.duplicate(scout.id);
		expect(copy).toMatchObject({
			name: 'Scout 2',
			instructions: 'Watch CI.',
			projects: ['p1'],
			permissions: 'tasks',
			slack: { mode: 'brigadir' },
			paused: false,
			collapsed: false,
		});
		expect(copy.id).not.toBe(scout.id);
		expect((await store.duplicate(scout.id)).name).toBe('Scout 3');
		expect((await store.list()).map((bot) => bot.id).slice(0, 3)).toEqual([
			'brigadir',
			scout.id,
			expect.any(String),
		]);
		expect((await store.list()).at(-1)!.id).toBe(tail.id);
		await expect(store.duplicate('brigadir')).rejects.toThrow('cannot be duplicated');
	});
	// The free name is checked as it is saved: a 40-character name gives up its end for the suffix.
	it('gives a duplicate of a 40-character name a name of its own', async () => {
		const { store } = await setup();
		const long = await store.create(draft({ name: 'x'.repeat(40) }));
		const copy = await store.duplicate(long.id);
		expect(copy.name.length).toBeLessThanOrEqual(40);
		expect(copy.name.toLowerCase()).not.toBe(long.name.toLowerCase());
		expect(copy.name.endsWith(' 2')).toBe(true);
	});
	it('deletes a bot and its folder, never Brigadir', async () => {
		const { root, store } = await setup();
		const scout = await store.create(draft());
		const herald = await store.create(draft({ name: 'Herald' }));
		await store.record(scout.id, { kind: 'replied', source: 'chat', outcome: 'Replied' });
		await expect(store.remove('brigadir')).rejects.toThrow('cannot be deleted');
		await store.remove(scout.id);
		await expect(stat(join(root, scout.id))).rejects.toThrow();
		expect((await store.list()).map((bot) => bot.id)).toEqual(['brigadir', herald.id]);
		expect((await json(join(root, 'bots.json'))).doc.order).toEqual([herald.id]);
		await expect(store.get(scout.id)).rejects.toThrow('gone');
		await expect(store.pause(scout.id, true)).rejects.toThrow('gone');
	});
	it('refuses ids that are not ids', async () => {
		const { store } = await setup();
		await expect(store.remove('../x')).rejects.toThrow();
		await expect(store.activity('../x')).rejects.toThrow('Invalid');
	});
	it('records activity and reads the last 200, newest first (spec/bots#activity)', async () => {
		const { root, store, changed } = await setup();
		const scout = await store.create(draft());
		expect(await store.activity(scout.id)).toEqual([]);
		changed.mockClear();
		for (let n = 1; n <= 210; n++)
			await store.record(scout.id, { kind: 'replied', source: 'chat', outcome: `Reply ${n}` });
		expect(changed).toHaveBeenCalledTimes(210);
		const activity = await store.activity(scout.id);
		expect(activity).toHaveLength(200);
		expect(activity[0]!.outcome).toBe('Reply 210');
		expect(activity.at(-1)!.outcome).toBe('Reply 11');
		expect(typeof activity[0]!.at).toBe('string');
		const lines = (await readFile(join(root, scout.id, 'activity.jsonl'), 'utf8'))
			.trim()
			.split('\n');
		expect(lines).toHaveLength(210);
	});
	it('skips a torn last line of the activity', async () => {
		const { root, store } = await setup();
		const scout = await store.create(draft());
		await store.record(scout.id, {
			kind: 'started-task',
			source: 'chat',
			outcome: 'Started a task · Login',
			task: { projectId: 'p1', id: 't1' },
		});
		await writeFile(join(root, scout.id, 'activity.jsonl'), '{"at":"x","kind":', { flag: 'a' });
		const activity = await store.activity(scout.id);
		expect(activity.map((entry) => entry.outcome)).toEqual(['Started a task · Login']);
	});
	// Two windows creating the same name at once: the store's uniqueness check must hold (writes go through one queue).
	it('keeps names unique when two creates of the same name race', async () => {
		const { store } = await setup();
		await store.list();
		const results = await Promise.allSettled([store.create(draft()), store.create(draft())]);
		expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
		expect((await store.list()).filter((bot) => bot.name === 'Scout')).toHaveLength(1);
	});
});

it('keeps full activity after a torn line and persists independent visit and fold state', async () => {
	const { store, root, changed } = await setup();
	const bot = await store.create(draft());
	await writeFile(join(root, bot.id, 'activity.jsonl'), '{"torn"');
	await Promise.all(
		Array.from({ length: 52 }, (_, i) =>
			store.record(bot.id, { kind: 'replied', source: 'chat', outcome: String(i) })
		)
	);
	const at = Date.parse((await store.activity(bot.id))[0]!.at);
	await store.visit(bot.id, at);
	await store.fold(bot.id, 'needs', ['ask']);
	const fresh = new BotStore({ root, changed });
	expect(await fresh.activity(bot.id)).toHaveLength(52);
	expect(await fresh.get(bot.id)).toMatchObject({ visited: at, folded: { needs: ['ask'] } });
	expect((await fresh.get('brigadir')).visited).toBeUndefined();
	expect((await fresh.duplicate(bot.id)).visited).toBe(0);
});

it('hides a removing bot before close, blocks writes and drains an in-flight save before deleting the folder', async () => {
	const { store, root } = await setup();
	const { id } = await store.create(draft());
	const path = join(root, id);
	const shared = new BrigadirMemory({ root: join(root, 'assistant'), changed: () => {} });
	const own = new BrigadirMemory({ root: path, shared, changed: () => {} });
	let release!: () => void;
	const blocked = new Promise<void>((resolve) => {
		release = resolve;
	});
	const read = vi.spyOn(own, 'read').mockImplementationOnce(async () => {
		await blocked;
		return { schemaVersion: 1 as const, entries: [] };
	});
	const save = expect(
		own.save({ kind: 'fact', text: 'Pending' }, { kind: 'manual' })
	).rejects.toThrow('gone');
	await vi.waitFor(() => expect(read).toHaveBeenCalled());
	const activity = { kind: 'replied' as const, source: 'chat', outcome: 'Late' };
	await store.remove(id, async () => {
		const closing = own.close();
		expect(store.available(id)).toBe(false);
		expect((await store.list()).map((bot) => bot.id)).not.toContain(id);
		await expect(store.record(id, activity)).rejects.toThrow('gone');
		release();
		await closing;
	});
	await save;
	await expect(own.save({ kind: 'fact', text: 'Late' }, { kind: 'manual' })).rejects.toThrow(
		'gone'
	);
	await expect(store.record(id, activity)).rejects.toThrow('gone');
	await expect(stat(path)).rejects.toMatchObject({ code: 'ENOENT' });
});
it('pages retained activity across new appends and keeps the visit baseline when an old line breaks', async () => {
	const { store, root, changed } = await setup();
	const bot = await store.create(draft());
	const file = join(root, bot.id, 'activity.jsonl');
	const start = Date.parse('2026-01-02T00:00:00Z');
	const lines = Array.from({ length: 5001 }, (_, i) =>
		JSON.stringify({
			at: new Date(start + i).toISOString(),
			kind: i === 350 ? 'started-task' : 'replied',
			source: 'chat',
			outcome: String(i),
			...(i === 350 ? { task: { projectId: 'p1', id: 't1' } } : {}),
		})
	);
	await writeFile(file, lines.join('\n') + '\n');
	const state = await store.activityState(bot);
	expect(state.activity).toHaveLength(200);
	expect(state.activityTotal).toBe(5000);
	expect(state.startedTasks).toEqual([{ projectId: 'p1', id: 't1' }]);
	const before = Date.parse(state.activity.at(-1)!.at);
	await store.visit(bot.id, start + 4999);
	await store.visit(bot.id, start + 1);
	await store.record(bot.id, { kind: 'checked', source: 'chat', outcome: 'New' });
	const page = await store.activity(bot.id, before);
	expect(page).toHaveLength(200);
	expect(page[0]?.outcome).toBe('4800');
	const trimmed = (await readFile(file, 'utf8')).trim().split('\n');
	expect(trimmed.length).toBeLessThanOrEqual(5000);
	trimmed[0] = '{broken';
	await writeFile(file, trimmed.join('\n'));
	const fresh = new BotStore({ root, changed });
	const after = await fresh.activityState(await fresh.get(bot.id));
	expect(after.sinceVisit).toEqual({ checked: 1, replied: 1 });
});

describe('BotStore.drawIcon (spec/bots#icon, Generate with Codex before the bot exists)', () => {
	const drawn = new Uint8Array([9, 9, 9]);
	const normalized = new Uint8Array([1, 2, 3]);
	async function withIcons(icons: Partial<BotIconDeps>) {
		const { root, changed } = await setup();
		const store = new BotStore({
			root,
			changed,
			icons: {
				write: async () => null,
				normalize: () => ({ png: normalized, image: 'data:image/png;base64,AQID' }),
				thumbnail: () => null,
				lucide: new Set(),
				...icons,
			},
		});
		return { root, changed, store };
	}
	const expectNothingWritten = async (root: string, changed: () => void) => {
		await expect(stat(root)).rejects.toMatchObject({ code: 'ENOENT' });
		expect(changed).not.toHaveBeenCalled();
	};

	it('is off without icon deps or without Codex', async () => {
		const bare = await setup();
		expect(await bare.store.drawIcon('Scout', 'Watch CI.', '')).toBe('off');
		const { root, changed, store } = await withIcons({});
		expect(await store.drawIcon('Scout', 'Watch CI.', '')).toBe('off');
		await expectNothingWritten(root, changed);
	});
	it('is off when Codex draws nothing', async () => {
		const normalize = vi.fn();
		const { root, changed, store } = await withIcons({ draw: async () => null, normalize });
		expect(await store.drawIcon('Scout', 'Watch CI.', '')).toBe('off');
		expect(normalize).not.toHaveBeenCalled();
		await expectNothingWritten(root, changed);
	});
	it('fails when the draw throws or the image does not normalize', async () => {
		const throwing = await withIcons({
			draw: async () => {
				throw new Error('quota');
			},
		});
		expect(await throwing.store.drawIcon('Scout', 'Watch CI.', '')).toBe('failed');
		await expectNothingWritten(throwing.root, throwing.changed);
		const broken = await withIcons({ draw: async () => drawn, normalize: () => null });
		expect(await broken.store.drawIcon('Scout', 'Watch CI.', '')).toBe('failed');
		await expectNothingWritten(broken.root, broken.changed);
	});
	it('returns the normalized PNG, prompted with the name, instructions and hint, and saves nothing', async () => {
		const draw = vi.fn(async (_prompt: string, _signal: AbortSignal) => drawn);
		const normalize = vi.fn(() => ({ png: normalized, image: 'x' }));
		const { root, changed, store } = await withIcons({ draw, normalize });
		expect(await store.drawIcon('Lighthouse keeper', 'Watch the CI of p1.', 'a red lamp')).toEqual({
			png: normalized,
		});
		expect(normalize).toHaveBeenCalledWith(drawn);
		const prompt = draw.mock.calls[0]![0];
		expect(prompt).toContain('Lighthouse keeper');
		expect(prompt).toContain('Watch the CI of p1.');
		expect(prompt).toContain('a red lamp');
		expect(draw.mock.calls[0]![1]).toBeInstanceOf(AbortSignal);
		await expectNothingWritten(root, changed);
	});
});
