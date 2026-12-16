import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
	memoryActive,
	memoryLimits,
	memoryMessages,
	type MemoryDoc,
	type MemoryEntry,
} from '@brigadir/core';
import { BotMemory, BrigadirMemory, memoryWords } from './brigadir-memory';

const roots: string[] = [];
afterEach(async () => {
	for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});
async function setup() {
	const root = await mkdtemp(join(tmpdir(), 'brigadir-memory-'));
	roots.push(root);
	const changes: MemoryDoc[] = [];
	let tick = Date.parse('2026-12-08T09:00:00.000Z');
	const fresh = () =>
		new BrigadirMemory({
			root,
			changed: (doc) => changes.push(doc),
			now: () => new Date((tick += 1000)),
		});
	return { root, memory: fresh(), fresh, changes };
}
const chat = { kind: 'chat' as const, chat: 'c1', turn: 3 };
const onDisk = async (root: string) =>
	JSON.parse(await readFile(join(root, 'memory.json'), 'utf8')) as MemoryDoc;
function stored(index: number, patch: Partial<MemoryEntry> = {}): MemoryEntry {
	return {
		id: `entry-${String(index).padStart(5, '0')}`,
		kind: 'fact',
		text: `fact ${index}`,
		source: { kind: 'manual' },
		created: '2026-12-01T10:00:00.000Z',
		updated: `2026-12-01T10:00:00.${String(index).padStart(3, '0')}Z`,
		seen: true,
		...patch,
	};
}

describe('Brigadir memory store (spec/settings-modules-and-onboarding#memory-store)', () => {
	it('adds a fact, keeps the same one, and changes the one of the same person', async () => {
		const { root, memory, fresh, changes } = await setup();
		expect(await memory.read()).toEqual({ schemaVersion: 1, entries: [] });
		const added = await memory.save(
			{ kind: 'person', text: '  Olia   leads QA ', person: { name: 'Olia', slackId: 'U3QA' } },
			chat
		);
		expect(added.change).toBe('added');
		expect(added.entry).toMatchObject({
			kind: 'person',
			text: 'Olia leads QA',
			person: { name: 'Olia', slackId: 'U3QA' },
			source: chat,
			seen: false,
		});
		expect(added.entry.id).toMatch(/^[a-z0-9-]{8,64}$/);
		// The file is JSON with sorted keys and a schema version (rule 10); the windows hear of the change.
		const text = await readFile(join(root, 'memory.json'), 'utf8');
		expect(Object.keys(JSON.parse(text))).toEqual(['entries', 'schemaVersion']);
		expect(text).toContain('\n  "entries": [');
		expect(changes.at(-1)?.entries).toHaveLength(1);

		await memory.seen([added.entry.id]);
		const same = await memory.save(
			{ kind: 'person', text: 'Olia leads QA', person: { name: 'olia' } },
			{
				kind: 'manual',
			}
		);
		expect(same.change).toBe('same');
		expect(same.entry.id).toBe(added.entry.id);
		expect(same.entry.seen).toBe(true);

		const updated = await memory.save(
			{
				kind: 'person',
				text: 'Olia leads QA and releases',
				person: { name: 'O.', slackId: 'U3QA' },
			},
			{ kind: 'slack', channel: 'qa' }
		);
		expect(updated.change).toBe('updated');
		expect(updated.entry).toMatchObject({
			id: added.entry.id,
			text: 'Olia leads QA and releases',
			previous: 'Olia leads QA',
			person: { name: 'O.', slackId: 'U3QA' },
			source: { kind: 'slack', channel: 'qa' },
			seen: false,
		});
		// Another instance reads what this one wrote.
		expect((await fresh().read()).entries).toHaveLength(1);
		expect((await onDisk(root)).entries[0]!.text).toBe('Olia leads QA and releases');
	});
	it('refuses a secret and an empty fact, and a new one past 1000 facts', async () => {
		const { root, memory, fresh } = await setup();
		// save and update check the text before they queue: the refusal is thrown at the call, as the callers' `await` in a try sees it.
		await expect(async () =>
			memory.save({ kind: 'fact', text: 'token: 0a1b2c3d4e' }, chat)
		).rejects.toThrow(memoryMessages.secret);
		await expect(async () =>
			memory.save({ kind: 'fact', text: 'пароль: qwerty123' }, chat)
		).rejects.toThrow(memoryMessages.secret);
		await expect(async () => memory.save({ kind: 'fact', text: '   ' }, chat)).rejects.toThrow(
			'The fact is empty.'
		);
		const first = await memory.save({ kind: 'fact', text: 'Deploys on Fridays' }, chat);
		await expect(async () =>
			memory.update(first.entry.id, 'xoxb-1234567890-abcdefghij')
		).rejects.toThrow(memoryMessages.secret);
		// A refused change leaves the queue working.
		expect((await memory.update(first.entry.id, 'Deploys on Thursdays')).change).toBe('updated');

		const full = Array.from({ length: memoryLimits.entries }, (_, index) => stored(index));
		// Taken-back facts do not count against the limit.
		full.push(stored(5000, { undone: { text: 'gone', removed: true } }));
		await writeFile(join(root, 'memory.json'), JSON.stringify({ schemaVersion: 1, entries: full }));
		const again = fresh();
		await expect(again.save({ kind: 'fact', text: 'one more' }, chat)).rejects.toThrow(
			memoryMessages.full
		);
		// A fact that changes an entry is still saved when memory is full.
		expect((await again.save({ kind: 'fact', text: 'fact 7' }, chat)).change).toBe('same');
		expect((await again.read()).entries).toHaveLength(memoryLimits.entries + 1);
	});
	it('takes a new fact back out of memory and gives an updated one its old text', async () => {
		const { memory } = await setup();
		const fresh = await memory.save({ kind: 'fact', text: 'Releases go to #qa' }, chat);
		const undone = await memory.undo(fresh.entry.id, 'Releases go to #qa');
		expect(undone.undone).toEqual({ text: 'Releases go to #qa', removed: true });
		expect(memoryActive(undone)).toBe(false);
		// Its row stays for the notice; a second Undo finds it gone, and the same text is a new fact again.
		expect((await memory.read()).entries).toHaveLength(1);
		await expect(memory.undo(fresh.entry.id, 'Releases go to #qa')).rejects.toThrow(
			memoryMessages.gone
		);
		const back = await memory.save({ kind: 'fact', text: 'Releases go to #qa' }, chat);
		expect(back.change).toBe('added');
		expect(back.entry.id).not.toBe(fresh.entry.id);

		const changed = await memory.update(back.entry.id, 'Releases go to #qa-releases');
		expect(changed.entry.previous).toBe('Releases go to #qa');
		const reverted = await memory.undo(back.entry.id, ' Releases go to #qa-releases ');
		expect(reverted).toMatchObject({
			text: 'Releases go to #qa',
			undone: { text: 'Releases go to #qa-releases' },
		});
		expect(reverted.previous).toBeUndefined();
		expect(memoryActive(reverted)).toBe(true);
	});
	it('refuses Undo once the fact changed since its notice', async () => {
		const { memory } = await setup();
		const saved = await memory.save({ kind: 'preference', text: 'Answer in Ukrainian' }, chat);
		await memory.update(saved.entry.id, 'Answer in English');
		await expect(memory.undo(saved.entry.id, 'Answer in Ukrainian')).rejects.toThrow(
			memoryMessages.changed
		);
		expect((await memory.read()).entries[0]).toMatchObject({ text: 'Answer in English' });
		// The same text is no change.
		expect((await memory.update(saved.entry.id, 'Answer  in English')).change).toBe('same');
		await expect(memory.update('entry-missing', 'x')).rejects.toThrow(memoryMessages.gone);
	});
	it('forgets a fact and puts it back as it was with restore', async () => {
		const { memory } = await setup();
		const saved = await memory.save({ kind: 'fact', text: 'Standup at 10' }, chat);
		const gone = (await memory.act({ kind: 'forget', id: saved.entry.id })) as MemoryEntry;
		expect(gone.text).toBe('Standup at 10');
		expect((await memory.read()).entries).toEqual([]);
		await expect(memory.forget(saved.entry.id)).rejects.toThrow(memoryMessages.gone);
		await memory.act({ kind: 'restore', entry: gone });
		expect((await memory.read()).entries).toEqual([gone]);
		// Restoring twice keeps one.
		await memory.act({ kind: 'restore', entry: gone });
		expect((await memory.read()).entries).toHaveLength(1);
	});
	it('adds by hand as seen, edits kind and project, and marks what an agent used', async () => {
		const { memory } = await setup();
		const added = (await memory.act({
			kind: 'add',
			text: 'Ship on Tuesdays',
			fact: 'procedure',
			project: 'p1',
		})) as MemoryEntry;
		expect(added).toMatchObject({ source: { kind: 'manual' }, project: 'p1', seen: false });
		expect((await memory.read()).entries[0]!.seen).toBe(true);
		const edited = (await memory.act({
			kind: 'edit',
			id: added.id,
			text: 'Ship on Wednesdays',
			fact: 'fact',
			project: null,
		})) as MemoryEntry;
		expect(edited).toMatchObject({
			kind: 'fact',
			text: 'Ship on Wednesdays',
			previous: 'Ship on Tuesdays',
		});
		expect(edited.project).toBeUndefined();
		await memory.used([added.id]);
		expect((await memory.read()).entries[0]!.used).toMatch(/^2026-12-08T/);
	});
	it('keeps at most 200 taken-back facts, dropping the oldest', async () => {
		const { root, fresh } = await setup();
		const gone = Array.from({ length: 201 }, (_, index) =>
			stored(index, { undone: { text: `fact ${index}`, removed: true } })
		);
		await writeFile(join(root, 'memory.json'), JSON.stringify({ schemaVersion: 1, entries: gone }));
		const memory = fresh();
		await memory.save({ kind: 'fact', text: 'a new one' }, chat);
		const entries = (await onDisk(root)).entries;
		expect(entries).toHaveLength(201);
		expect(entries.some((entry) => entry.id === 'entry-00000')).toBe(false);
		expect(entries.filter(memoryActive).map((entry) => entry.text)).toEqual(['a new one']);
	});
	it('keeps a byte cursor per task beside the memory', async () => {
		const { root, memory, fresh } = await setup();
		const a = { projectId: 'p1', id: 't1' },
			b = { projectId: 'p1', id: 't2' };
		expect(await memory.cursor(a)).toBeNull();
		await Promise.all([memory.setCursor(a, 120), memory.setCursor(b, 7)]);
		expect(await memory.cursor(a)).toBe(120);
		expect(await fresh().cursor(b)).toBe(7);
		const doc = JSON.parse(await readFile(join(root, 'memory-cursors.json'), 'utf8'));
		expect(doc).toEqual({ schemaVersion: 1, tasks: { 'p1/t1': 120, 'p1/t2': 7 } });
		await writeFile(
			join(root, 'memory-cursors.json'),
			JSON.stringify({ schemaVersion: 1, tasks: { 'p1/t1': -4, 'p1/t2': 'x' } })
		);
		expect(await memory.cursor(a)).toBeNull();
		expect(await memory.cursor(b)).toBeNull();
	});
});

describe('the person’s new words in a task (spec/settings-modules-and-onboarding#memory-sources)', () => {
	let seq = 0;
	const line = (event: Record<string, unknown>) =>
		`${JSON.stringify({ seq: ++seq, at: '2026-12-08T09:00:00.000Z', event })}\n`;
	const turn = (text: string, extra: Record<string, unknown> = {}) =>
		line({ kind: 'turn.started', text, ...extra });
	const steer = (text: string, command: Record<string, unknown> = {}) =>
		line({
			kind: 'prompt.steered',
			prompt: { id: `q${seq}`, command: { kind: 'prompt', text, ...command }, attachments: [] },
		});
	async function journal(text: string) {
		const root = await mkdtemp(join(tmpdir(), 'brigadir-memory-words-'));
		roots.push(root);
		const file = join(root, 'events.jsonl');
		await writeFile(file, text);
		return file;
	}

	it('reads only the person’s turns and steers, never the agent’s or the crew’s', async () => {
		seq = 0;
		const text =
			turn('Olia leads QA, remember that') + // seq 1
			line({ kind: 'agent.message', text: 'Remember: the agent said this' }) +
			turn('', { origin: 'agent' }) + // seq 3
			turn('Part 2: write the tests', { crew: { role: 'worker' } }) + // seq 4
			steer('also release notes go to #qa') + // seq 5, after turn 4
			steer('crew steer', { crew: { role: 'worker' } }) +
			steer('agent steer', { origin: 'agent' }) +
			line({ kind: 'prompt.steered', prompt: { id: 'x', command: { kind: 'stop' } } }) +
			turn('   ') +
			'not json\n' +
			turn('and Petro is on vacation');
		const file = await journal(text);
		const read = await memoryWords(file, 0);
		expect(read.words).toEqual([
			{ turn: 1, text: 'Olia leads QA, remember that' },
			{ turn: 4, text: 'also release notes go to #qa' },
			{ turn: 10, text: 'and Petro is on vacation' },
		]);
		expect(read.cursor).toBe(Buffer.byteLength(text));
		// From the cursor on there is nothing new.
		expect(await memoryWords(file, read.cursor)).toEqual({ words: [], cursor: read.cursor });
	});
	it('stops at the last whole line, and reads it once it is whole', async () => {
		seq = 0;
		const whole = turn('first');
		const half = turn('second').slice(0, 20);
		const file = await journal(whole + half);
		const read = await memoryWords(file, 0);
		expect(read).toEqual({ words: [{ turn: 1, text: 'first' }], cursor: Buffer.byteLength(whole) });
		seq = 1;
		await writeFile(file, whole + turn('second'));
		expect((await memoryWords(file, read.cursor)).words).toEqual([{ turn: 2, text: 'second' }]);
	});
	it('starts a task with no cursor at its last 64 KiB, dropping the part line', async () => {
		seq = 0;
		const old = turn('old words, long ago');
		const padding = Array.from({ length: 80 }, () =>
			line({ kind: 'agent.message', text: 'x'.repeat(1000) })
		).join('');
		const recent = turn('Releases go to #qa');
		const text = old + padding + recent;
		expect(Buffer.byteLength(text)).toBeGreaterThan(memoryLimits.read);
		const file = await journal(text);
		const read = await memoryWords(file, null);
		expect(read.words.map((word) => word.text)).toEqual(['Releases go to #qa']);
		expect(read.cursor).toBe(Buffer.byteLength(text));
	});
	it('reads at most 64 KiB a run and goes on from where it stopped', async () => {
		seq = 0;
		const first = turn('first');
		const padding = Array.from({ length: 70 }, () =>
			line({ kind: 'agent.message', text: 'x'.repeat(1000) })
		).join('');
		const last = turn('last');
		const file = await journal(first + padding + last);
		const one = await memoryWords(file, 0);
		expect(one.words.map((word) => word.text)).toEqual(['first']);
		expect(one.cursor).toBeLessThanOrEqual(memoryLimits.read);
		const two = await memoryWords(file, one.cursor);
		expect(two.words.map((word) => word.text)).toEqual(['last']);
		expect(two.cursor).toBe(Buffer.byteLength(first + padding + last));
	});
	it('gets past a line longer than 64 KiB instead of stopping at it', async () => {
		seq = 0;
		const big = line({ kind: 'agent.message', text: 'x'.repeat(70_000) });
		const mine = turn('Olia leads QA');
		const file = await journal(big + mine);
		let cursor = 0;
		const words: string[] = [];
		for (let run = 0; run < 2 && !words.length; run++) {
			const read = await memoryWords(file, cursor);
			expect(read.cursor).toBeGreaterThan(cursor);
			cursor = read.cursor;
			words.push(...read.words.map((word) => word.text));
		}
		expect(words).toEqual(['Olia leads QA']);
		expect(cursor).toBe(Buffer.byteLength(big + mine));
	});
	it('starts over when the journal is shorter than the cursor, and has nothing when it is missing', async () => {
		seq = 0;
		const file = await journal(turn('again'));
		expect((await memoryWords(file, 10_000)).words).toEqual([{ turn: 1, text: 'again' }]);
		expect(await memoryWords(join(file, '..', 'none.jsonl'), 42)).toEqual({
			words: [],
			cursor: 42,
		});
		expect(await memoryWords(join(file, '..', 'none.jsonl'), null)).toEqual({
			words: [],
			cursor: 0,
		});
	});
});

describe('spec/bots#memory', () => {
	it('isolates private facts, including Brigadir’s, while explicit shared facts reach both', async () => {
		const { root, memory: shared } = await setup();
		const layer = (id: string) =>
			new BotMemory(
				shared,
				new BrigadirMemory({ shared, root: join(root, 'bots', id), changed: () => {} })
			);
		const a = layer('brigadir'),
			b = layer('scout');
		const saved = await a.save({ kind: 'fact', text: 'My team', shared: false }, chat);
		const common = await b.save({ kind: 'fact', text: 'Our team', shared: true }, chat);
		expect((await a.read()).entries).toEqual([saved.entry, common.entry]);
		expect((await b.read()).entries).toEqual([common.entry]);
		expect((await onDisk(join(root, 'bots', 'brigadir'))).entries).toEqual([saved.entry]);
		const copy = await b.update(common.entry.id, 'Another team', chat);
		expect(copy.entry.overrides).toBe(common.entry.id);
		expect((await b.read()).entries).toEqual([copy.entry]);
		expect((await shared.read()).entries).toEqual([common.entry]);
		await b.own.undo(copy.entry.id, copy.entry.text);
		expect((await b.read()).entries).toEqual([common.entry]);
	});
	it('moves without losing provenance or a concurrent write and refuses a secret before moving', async () => {
		const { root, memory: shared } = await setup();
		const own = new BrigadirMemory({ root: join(root, 'scout'), shared, changed: () => {} });
		const { entry } = await own.save({ kind: 'fact', text: 'Team' }, chat);
		const action = { kind: 'edit' as const, id: entry.id, text: 'Team', moveTo: null };
		await expect(own.move({ ...action, text: 'password: abcdefgh' }, shared)).rejects.toThrow(
			memoryMessages.secret
		);
		expect((await own.read()).entries).toEqual([entry]);
		await Promise.all([
			own.move(action, shared),
			shared.save({ kind: 'place', text: '#qa' }, chat),
		]);
		expect((await own.read()).entries).toEqual([]);
		expect((await shared.read()).entries).toHaveLength(2);
		expect((await shared.read()).entries[0]).toMatchObject({ id: entry.id, source: chat });
	});
	it.each(['chat', 'screen'])(
		'undo restores the private original after sharing from %s, across restart',
		async (where) => {
			const { root, memory: shared, fresh } = await setup();
			const path = join(root, 'scout');
			const own = new BrigadirMemory({ root: path, shared, changed: () => {} });
			const memory = new BotMemory(shared, own);
			const { entry } = await memory.save({ kind: 'fact', text: 'Private original' }, chat);
			const moved =
				where === 'screen'
					? await own.move({ kind: 'edit', id: entry.id, text: entry.text, moveTo: null }, shared)
					: (await memory.update(entry.id, 'Public version', { ...chat, turn: 5 }, true)).entry;
			expect((await own.read()).entries).toEqual([]);
			if (where === 'chat') expect(JSON.stringify(await onDisk(root))).not.toContain(entry.text);
			const again = fresh();
			const privateAgain = new BrigadirMemory({ root: path, shared: again, changed: () => {} });
			await again.act({ kind: 'undo', id: moved.id, text: moved.text });
			expect((await again.read()).entries).toEqual([]);
			expect((await privateAgain.read()).entries).toMatchObject([
				{ id: entry.id, text: entry.text, undone: { text: moved.text } },
			]);
			expect(memoryActive((await privateAgain.read()).entries[0]!)).toBe(true);
		}
	);
	it('restores a displaced shared fact and its private override, and undoes moves in the other direction', async () => {
		const { root, memory: shared } = await setup();
		const own = new BrigadirMemory({ root: join(root, 'scout'), shared, changed: () => {} });
		const memory = new BotMemory(shared, own);
		const base = await shared.save({ kind: 'fact', text: 'Original' }, chat);
		const copy = await memory.update(base.entry.id, 'Private', chat);
		const moved = await memory.update(copy.entry.id, 'Published', chat, true);
		await shared.undo(moved.entry.id, 'Published');
		expect((await shared.read()).entries).toEqual([base.entry]);
		expect((await own.read()).entries).toMatchObject([
			{ id: copy.entry.id, overrides: base.entry.id, text: 'Private' },
		]);
		await own.forget(copy.entry.id);
		const privateMove = await shared.move(
			{ kind: 'edit', id: base.entry.id, text: 'New private' },
			own
		);
		await own.undo(privateMove.id, privateMove.text);
		expect((await own.read()).entries).toEqual([]);
		expect((await shared.read()).entries).toMatchObject([{ id: base.entry.id, text: 'Original' }]);
		expect(JSON.stringify(await onDisk(root))).not.toContain('New private');
	});
	it('never overwrites a newer layer schema', async () => {
		const { root, memory } = await setup();
		const file = join(root, 'memory.json'),
			raw = '{"schemaVersion":2,"entries":[]}';
		await writeFile(file, raw);
		await expect(memory.save({ kind: 'fact', text: 'Hi' }, chat)).rejects.toThrow();
		expect(await readFile(file, 'utf8')).toBe(raw);
	});
});
