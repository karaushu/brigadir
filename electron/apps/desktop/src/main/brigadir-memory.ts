import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { mkdir, open } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { atomicJson, readDocument } from '@brigadir/persistence';
import {
	brigadirBotId,
	isMemoryEntry,
	isId,
	isRecord,
	memoryActive,
	memoryDocOf,
	memoryLimits,
	memoryLayers,
	memoryMatch,
	memoryMessages,
	memorySecret,
	type MemoryAction,
	type MemoryDoc,
	type MemoryEntry,
	type MemoryKind,
	type MemoryPerson,
	type MemorySource,
	type MemoryTask,
} from '@brigadir/core';

type Move = { token: string; original: MemoryEntry; replaced?: MemoryEntry };

export type MemorySave = {
	kind: MemoryKind;
	text: string;
	/** A project's id. */
	project?: string | null;
	person?: MemoryPerson | null;
	overrides?: string;
	shared?: boolean;
};
/** What a save did: a new entry, a changed one (its old text in `previous`), or nothing new. */
export type MemorySaved = { entry: MemoryEntry; change: 'added' | 'updated' | 'same' };

/**
 * spec/settings-modules-and-onboarding#memory-store: `assistant/memory.json`, owned by main. Writes queue; every change reaches the windows
 * (`changed`). The memory pass's byte cursors per task live beside it in `memory-cursors.json`.
 */
export class BrigadirMemory {
	private readonly writes: { queue: Promise<unknown> };
	private cache: MemoryDoc | null = null;
	// Undo snapshots stay in the private file and never go to agents or windows.
	private moves: Move[] = [];
	private closed = false;
	readonly layers = new Map<string, BrigadirMemory>();
	get bot() {
		return basename(this.deps.root);
	}
	async close() {
		this.closed = true;
		await this.writes.queue;
	}
	checkOpen() {
		if (this.closed) throw new Error('This bot is gone.');
	}
	constructor(
		private readonly deps: {
			/** Shared in `assistant/` or private in `bots/<id>/`. */
			root: string;
			shared?: BrigadirMemory;
			changed(doc: MemoryDoc): void;
			now?(): Date;
		}
	) {
		this.writes = deps.shared?.writes ?? { queue: Promise.resolve() };
		deps.shared?.layers.set(this.bot, this);
	}
	private now() {
		return (this.deps.now?.() ?? new Date()).toISOString();
	}
	private get file() {
		return join(this.deps.root, 'memory.json');
	}
	async read(): Promise<MemoryDoc> {
		if (this.cache) return this.cache;
		const doc = await readDocument(this.file, 32 * 1024 * 1024)
			.then((data) => {
				if (!this.cache && this.deps.shared && Array.isArray(data?.moves))
					this.moves = data.moves.filter(
						(item): item is Move =>
							isRecord(item) &&
							isId(item.token) &&
							isMemoryEntry(item.original) &&
							(item.replaced === undefined || isMemoryEntry(item.replaced))
					);
				return memoryDocOf(data);
			})
			.catch((error: unknown) => {
				if (isRecord(error) && error.code === 'ENOENT') return memoryDocOf(null);
				throw error;
			});
		this.cache ??= doc;
		return this.cache;
	}
	/** One read-modify-write at a time; the file and the windows get the result. */
	private change<T>(work: (entries: MemoryEntry[]) => T | Promise<T>): Promise<T> {
		const run = this.writes.queue.then(async () => {
			this.checkOpen();
			const entries = (await this.read()).entries.map((entry) => ({ ...entry }));
			this.checkOpen();
			const result = await work(entries);
			await this.write(entries);
			return result;
		});
		this.writes.queue = run.catch(() => {});
		return run;
	}
	private async write(entries: MemoryEntry[]) {
		this.checkOpen();
		const doc: MemoryDoc = { schemaVersion: 1, entries };
		await mkdir(this.deps.root, { recursive: true, mode: 0o700 });
		await atomicJson(this.file, this.moves.length ? { ...doc, moves: this.moves } : doc);
		this.cache = doc;
		this.deps.changed(doc);
	}
	// spec/bots#memory: both layers share one write queue. Commit the destination first so a failed move never loses a fact.
	move(
		action: Extract<MemoryAction, { kind: 'edit' }>,
		target: BrigadirMemory,
		source?: MemorySource
	) {
		if (target === this || target.writes !== this.writes) throw new Error('Invalid memory scope');
		return this.change(async (entries) => {
			const entry = live(entries, action.id);

			const original = { ...entry };
			delete original.move;
			editFact(entry, action, this.now());
			const dest = (await target.read()).entries.slice();
			if (dest.some((e) => e.id === entry.id)) throw new Error(memoryMessages.changed);
			const shared = target === this.deps.shared;
			const overridden =
				shared && entry.overrides
					? dest.find((item) => item.id === entry.overrides && memoryActive(item))
					: undefined;
			const conflict = shared
				? memoryLayers(dest, [entry]).conflicts.get(entry.id)
				: memoryLayers([entry], dest).conflicts.get(entry.id);
			const replaced =
				overridden ??
				conflict ??
				memoryMatch(
					dest.filter((item) => item.project === entry.project),
					entry
				);
			if (!replaced && dest.filter(memoryActive).length >= memoryLimits.entries)
				throw new Error(memoryMessages.full);
			// Never expose a previous private value in a shared notice or through Undo.
			delete entry.previous;
			delete entry.undone;
			delete entry.overrides;
			if (source) {
				entry.source = source;
				entry.seen = false;
			}
			if (replaced) {
				entry.id = replaced.id;
				entry.created = replaced.created;
				if (replaced.text !== entry.text) entry.previous = replaced.text;
				dest.splice(dest.indexOf(replaced), 1);
			}
			const own = shared ? this : target;
			own.checkOpen();
			const token = randomUUID();
			entry.move = { bot: own.bot, token };
			// There can be at most one live move per destination entry in either layer.
			const liveMoves = new Set([...entries, ...dest].map((item) => item.move?.token));
			own.moves = own.moves.filter((move) => liveMoves.has(move.token));
			own.moves.push({ token, original, ...(replaced ? { replaced } : {}) });
			await target.write([...dest, entry]);
			entries.splice(entries.indexOf(entry), 1);
			return entry;
		});
	}
	/** spec/settings-modules-and-onboarding#memory-tools: `memory_save` — a new entry, or the entry of the same person or text changed. */
	save(input: MemorySave, source: MemorySource): Promise<MemorySaved> {
		const text = clean(input.text);
		return this.change((entries) => {
			const now = this.now();
			const found =
				(input.overrides &&
					entries.find((e) => e.overrides === input.overrides && memoryActive(e))) ||
				memoryMatch(entries, {
					kind: input.kind,
					text,
					...(input.person ? { person: input.person } : {}),
				});
			if (found) {
				const same = found.text.trim() === text;
				if (!same) {
					delete found.move;
					found.previous = found.text;
					found.text = text;
					delete found.undone;
				}
				if (input.overrides) found.overrides = input.overrides;
				if (input.person) found.person = { ...found.person, ...input.person };
				if (input.project) found.project = input.project;
				found.source = source;
				found.updated = now;
				found.seen = same ? found.seen : false;
				return { entry: { ...found }, change: same ? ('same' as const) : ('updated' as const) };
			}
			if (entries.filter(memoryActive).length >= memoryLimits.entries)
				throw new Error(memoryMessages.full);
			const entry: MemoryEntry = {
				id: randomUUID(),
				...(input.overrides ? { overrides: input.overrides } : {}),
				kind: input.kind,
				text,
				...(input.project ? { project: input.project } : {}),
				...(input.person ? { person: input.person } : {}),
				source,
				created: now,
				updated: now,
				seen: false,
			};
			entries.push(entry);
			prune(entries);
			return { entry, change: 'added' as const };
		});
	}
	/** `memory_update`: the entry's new text; the old one stays as `previous` for Undo. */
	update(id: string, value: string, source?: MemorySource): Promise<MemorySaved> {
		const text = clean(value);
		return this.change((entries) => {
			const entry = live(entries, id);
			if (entry.text.trim() === text) return { entry: { ...entry }, change: 'same' as const };
			delete entry.move;
			entry.previous = entry.text;
			entry.text = text;
			delete entry.undone;
			if (source) entry.source = source;
			entry.updated = this.now();
			entry.seen = false;
			return { entry: { ...entry }, change: 'updated' as const };
		});
	}
	/** `memory_forget` and Forget on the screen: the entry is gone, its notices too. */
	forget(id: string): Promise<MemoryEntry> {
		return this.change((entries) => {
			const index = entries.findIndex((entry) => entry.id === id);
			if (index < 0) throw new Error(memoryMessages.gone);
			return entries.splice(index, 1)[0]!;
		});
	}
	/**
	 * spec/settings-modules-and-onboarding#memory-notices: Undo of a notice — a new entry leaves memory (its row stays, `Undone`), an updated
	 * one gets its old text back; only while the entry still holds the text the notice showed.
	 */
	undo(
		id: string,
		shown: string,
		resolve?: (bot: string) => Promise<BrigadirMemory>
	): Promise<MemoryEntry> {
		return this.change(async (entries) => {
			const entry = entries.find((item) => item.id === id);
			if (!entry || !memoryActive(entry)) throw new Error(memoryMessages.gone);
			if (entry.undone || entry.text.trim() !== shown.trim())
				throw new Error(memoryMessages.changed);
			if (entry.move) {
				const { bot, token } = entry.move;
				const own = this.deps.shared ? this : (this.layers.get(bot) ?? (await resolve?.(bot)));
				if (!own || own.bot !== bot || own.writes !== this.writes)
					throw new Error(memoryMessages.changed);
				own.checkOpen();
				await own.read();
				const snapshot = own.moves.find((move) => move.token === token);
				if (!snapshot) throw new Error(memoryMessages.changed);
				const origin = this.deps.shared ?? own;
				const dest = (await origin.read()).entries;
				if (dest.some((item) => item.id === snapshot.original.id))
					throw new Error(memoryMessages.changed);
				if (dest.filter(memoryActive).length >= memoryLimits.entries)
					throw new Error(memoryMessages.full);
				const restored = {
					...snapshot.original,
					source: entry.source,
					updated: this.now(),
					undone: { text: this.deps.shared ? snapshot.original.text : entry.text },
				};
				delete restored.previous;
				own.moves = own.moves.filter((move) => move !== snapshot);
				await origin.write([...dest, restored]);
				entries.splice(
					entries.indexOf(entry),
					1,
					...(snapshot.replaced ? [snapshot.replaced] : [])
				);
				return restored;
			}
			if (entry.previous) {
				entry.undone = { text: entry.text };
				entry.text = entry.previous;
				delete entry.previous;
			} else entry.undone = { text: entry.text, removed: true };
			entry.updated = this.now();
			return { ...entry };
		});
	}
	/** spec/settings-modules-and-onboarding#memory-screen: what the window asks — edit, forget, undo, add, restore, seen. */
	async act(
		action: MemoryAction,
		resolve?: (bot: string) => Promise<BrigadirMemory>
	): Promise<unknown> {
		switch (action.kind) {
			case 'edit':
				return this.change((entries) => {
					const entry = live(entries, action.id);
					editFact(entry, action, this.now());
					return { ...entry };
				});
			case 'forget':
				return this.forget(action.id);
			case 'undo':
				return this.undo(action.id, action.text, resolve);
			case 'add':
				return this.save(
					{ kind: action.fact, text: action.text, project: action.project },
					{ kind: 'manual' }
				).then((saved) => this.seen([saved.entry.id]).then(() => saved.entry));
			case 'restore':
				return this.change((entries) => {
					if (entries.some((entry) => entry.id === action.entry.id)) return null;
					entries.push({ ...action.entry });
					return null;
				});
			case 'seen':
				return this.seen(action.ids);
		}
	}
	seen(ids: readonly string[]) {
		return this.change((entries) => {
			for (const entry of entries) if (ids.includes(entry.id)) entry.seen = true;
		});
	}
	/** spec/settings-modules-and-onboarding#memory-recall: an agent used these; they lead the next block. */
	async used(ids: readonly string[]) {
		if (!ids.length) return;
		const now = this.now();
		await this.change((entries) => {
			for (const entry of entries) if (ids.includes(entry.id)) entry.used = now;
		});
	}
	// ---------- the memory pass's cursors ----------
	private get cursorFile() {
		return join(this.deps.root, 'memory-cursors.json');
	}
	private cursorQueue: Promise<unknown> = Promise.resolve();
	async cursor(task: MemoryTask): Promise<number | null> {
		const doc = await readDocument(this.cursorFile).catch(() => null);
		const value = isRecord(doc?.tasks) ? doc.tasks[`${task.projectId}/${task.id}`] : undefined;
		return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
	}
	setCursor(task: MemoryTask, at: number) {
		const run = this.cursorQueue.then(async () => {
			const doc = await readDocument(this.cursorFile).catch(() => null);
			const tasks = isRecord(doc?.tasks) ? { ...doc.tasks } : {};
			tasks[`${task.projectId}/${task.id}`] = at;
			await mkdir(this.deps.root, { recursive: true, mode: 0o700 });
			await atomicJson(this.cursorFile, { schemaVersion: 1, tasks });
		});
		this.cursorQueue = run.catch(() => {});
		return run;
	}
}
function clean(value: string) {
	const text = value.trim().replace(/\s+/g, ' ').slice(0, memoryLimits.text);
	if (!text) throw new Error('The fact is empty.');
	if (memorySecret(text)) throw new Error(memoryMessages.secret);
	return text;
}
function live(entries: MemoryEntry[], id: string) {
	const entry = entries.find((item) => item.id === id);
	if (!entry || !memoryActive(entry)) throw new Error(memoryMessages.gone);
	return entry;
}
/** Taken-back facts are kept for their rows; past 200 of them the oldest go. */
function prune(entries: MemoryEntry[]) {
	const gone = entries.filter((entry) => !memoryActive(entry));
	if (gone.length <= 200) return;
	const drop = new Set(
		gone
			.sort((a, b) => a.updated.localeCompare(b.updated))
			.slice(0, gone.length - 200)
			.map((entry) => entry.id)
	);
	for (let index = entries.length - 1; index >= 0; index--)
		if (drop.has(entries[index]!.id)) entries.splice(index, 1);
}
/**
 * spec/settings-modules-and-onboarding#memory-sources: the person's new words in a task's journal since the cursor — `turn.started` without
 * `origin: 'agent'` or `crew`, and steered prompts — at most 64 KiB per run; the new cursor ends at the last whole line read. A task with no
 * cursor starts at its last 64 KiB.
 */
export async function memoryWords(
	file: string,
	from: number | null
): Promise<{ words: { turn: number; text: string }[]; cursor: number }> {
	let handle;
	try {
		handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW);
	} catch (error) {
		if (isRecord(error) && error.code === 'ENOENT') return { words: [], cursor: from ?? 0 };
		throw error;
	}
	try {
		const stat = await handle.stat();
		if (!stat.isFile()) return { words: [], cursor: from ?? 0 };
		let start = from ?? Math.max(0, stat.size - memoryLimits.read);
		if (start > stat.size) start = 0;
		const length = Math.min(stat.size - start, memoryLimits.read);
		if (length <= 0) return { words: [], cursor: start };
		const buffer = Buffer.alloc(length);
		const { bytesRead } = await handle.read(buffer, 0, length, start);
		let chunk = buffer.subarray(0, bytesRead);
		let skip = 0;
		// Starting mid-file (no cursor yet) the first part line is dropped.
		if (from === null && start > 0) {
			const first = chunk.indexOf(0x0a);
			if (first < 0) return { words: [], cursor: start + bytesRead };
			skip = first + 1;
		}
		const end = chunk.lastIndexOf(0x0a);
		// A line longer than the window: step past what was read; the next run drops the rest of it as an unparsable line.
		if (end < skip)
			return { words: [], cursor: bytesRead === memoryLimits.read ? start + bytesRead : start };
		chunk = chunk.subarray(skip, end + 1);
		const words: { turn: number; text: string }[] = [];
		let lastTurn = 0;
		for (const line of chunk.toString('utf8').split('\n')) {
			if (!line) continue;
			let record: unknown;
			try {
				record = JSON.parse(line);
			} catch {
				continue;
			}
			if (!isRecord(record) || !isRecord(record.event) || !Number.isSafeInteger(record.seq))
				continue;
			const event = record.event;
			if (event.kind === 'turn.started') {
				lastTurn = record.seq as number;
				if (event.origin === 'agent' || event.crew !== undefined) continue;
				if (typeof event.text === 'string' && event.text.trim())
					words.push({ turn: lastTurn, text: event.text });
			} else if (event.kind === 'prompt.steered' && isRecord(event.prompt)) {
				const command = isRecord(event.prompt.command) ? event.prompt.command : {};
				if (
					command.kind === 'prompt' &&
					command.crew === undefined &&
					command.origin !== 'agent' &&
					typeof command.text === 'string' &&
					command.text.trim()
				)
					words.push({ turn: lastTurn || (record.seq as number), text: command.text });
			}
		}
		return { words, cursor: start + skip + chunk.length };
	} finally {
		await handle.close();
	}
}

function editFact(
	entry: MemoryEntry,
	action: Extract<MemoryAction, { kind: 'edit' }>,
	now: string
) {
	const text = clean(action.text);
	if (text !== entry.text) {
		delete entry.move;
		entry.previous = entry.text;
		entry.text = text;
		delete entry.undone;
	}
	if (action.fact) entry.kind = action.fact;
	if (action.project !== undefined) {
		if (action.project) entry.project = action.project;
		else delete entry.project;
	}
	entry.updated = now;
}

// spec/bots#memory: the agent sees effective facts. The two unmerged documents stay available to the person.
export class BotMemory {
	constructor(
		readonly shared: BrigadirMemory,
		readonly own: BrigadirMemory
	) {}
	async read(): Promise<MemoryDoc> {
		const [shared, own] = await Promise.all([this.shared.read(), this.own.read()]);
		return { schemaVersion: 1, entries: memoryLayers(shared.entries, own.entries).entries };
	}
	save(input: MemorySave, source: MemorySource) {
		this.own.checkOpen();
		const shared = input.shared ?? this.own.bot === brigadirBotId;
		return (shared ? this.shared : this.own).save(input, source);
	}
	private async layer(id: string) {
		this.own.checkOpen();
		return (await this.own.read()).entries.some((entry) => entry.id === id)
			? this.own
			: this.shared;
	}
	async update(
		id: string,
		text: string,
		source: MemorySource,
		shared = this.own.bot === brigadirBotId
	): Promise<MemorySaved> {
		const layer = await this.layer(id);
		if (layer === this.shared && !shared) {
			const entry = live((await layer.read()).entries, id);
			return this.own.save(
				{
					kind: entry.kind,
					project: entry.project ?? null,
					person: entry.person ?? null,
					text,
					overrides: id,
				},
				source
			);
		}
		if (layer === this.own && shared) {
			const entry = await this.own.move({ kind: 'edit', id, text }, this.shared, source);
			return { entry, change: 'updated' };
		}
		return layer.update(id, text, source);
	}
	async forget(id: string) {
		const layer = await this.layer(id);
		if (layer === this.shared && this.own.bot !== brigadirBotId) return null;
		return layer.forget(id);
	}
	async used(ids: readonly string[]) {
		const own = new Set((await this.own.read()).entries.map((e) => e.id));
		await Promise.all([
			this.shared.used(ids.filter((id) => !own.has(id))),
			this.own.used(ids.filter((id) => own.has(id))),
		]);
	}
}
