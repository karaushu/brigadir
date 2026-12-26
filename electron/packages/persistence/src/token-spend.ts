import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import {
	budgetRoot,
	chosenOptionNames,
	countedTokens,
	dayKey,
	isRecord,
	isSessionEvent,
	spendDays,
	TOKEN_SPEND_DAYS,
	type AgentTask,
	type TaskKey,
	type TokenSpend,
	type TokenSpendRow,
} from '@brigadir/core';
import { safePath, type SessionStore } from './session';

type Entry = {
	dev: number;
	ino: number;
	size: number;
	mtimeMs: number;
	/** Where the last complete line ended. */ offset: number;
	model: string | null;
	/** Counted tokens per day and model; `provider` — of an agent before a hand-over (spec/tasks#hand-over), null — the task's own. */ days: Map<
		string,
		{ day: string; model: string | null; tokens: number; provider: AgentTask['provider'] | null }
	>;
};
const markers = ['turn.usage', 'session.started', 'options.changed', 'agent.changed'].map((kind) =>
		Buffer.from(`"kind":"${kind}"`)
	),
	CHUNK = 1024 * 1024;

function takeLine(entry: Entry, line: Buffer) {
	// A marker inside a message is escaped in JSON, so nearly every line is dropped without parsing it.
	if (!markers.some((marker) => line.includes(marker))) return;
	let record: unknown;
	try {
		record = JSON.parse(line.toString('utf8'));
	} catch {
		return;
	}
	if (!isRecord(record) || typeof record.at !== 'string' || !isSessionEvent(record.event)) return;
	const event = record.event;
	if (event.kind === 'session.started' || event.kind === 'options.changed')
		entry.model = chosenOptionNames(event.options).modelName ?? entry.model;
	if (event.kind === 'agent.changed') {
		entry.model = null;
		for (const [key, used] of [...entry.days])
			if (used.provider === null) {
				entry.days.delete(key);
				const past = `${event.from}/${key}`,
					known = entry.days.get(past);
				if (known) known.tokens += used.tokens;
				else entry.days.set(past, { ...used, provider: event.from });
			}
	}
	if (event.kind !== 'turn.usage') return;
	const at = Date.parse(record.at),
		tokens = countedTokens(event);
	if (!Number.isFinite(at) || tokens <= 0) return;
	const day = dayKey(at),
		key = `${day}/${entry.model ?? ''}`,
		known = entry.days.get(key);
	if (known) known.tokens += tokens;
	else entry.days.set(key, { day, model: entry.model, tokens, provider: null });
}

/**
 * spec/agents-and-providers#token-history: the tokens of the last 60 days from the task journals. A journal nobody wrote to in that time is
 * not opened, a read one costs an fstat until it grows, and then only its new lines are read. Journals are read one at a time.
 */
export class TokenSpendReader {
	private entries = new Map<string, Entry>();
	private running: Promise<TokenSpend> | null = null;

	read(store: SessionStore, tasks: readonly AgentTask[], now = Date.now()): Promise<TokenSpend> {
		return (this.running ??= this.readNow(store, tasks, now).finally(() => {
			this.running = null;
		}));
	}
	private async readNow(
		store: SessionStore,
		tasks: readonly AgentTask[],
		now: number
	): Promise<TokenSpend> {
		const today = dayKey(now),
			first = spendDays(today, TOKEN_SPEND_DAYS)[0]!,
			rows: TokenSpendRow[] = [],
			seen = new Set<string>();
		for (const task of tasks) {
			let entry: Entry | null;
			try {
				entry = await this.scan(store, task, first, seen);
			} catch {
				// One unreadable journal leaves the others counted.
				continue;
			}
			if (!entry) continue;
			const { projectId, id: taskId } = budgetRoot(task, tasks);
			for (const { day, model, tokens, provider } of entry.days.values())
				if (day >= first && day <= today)
					rows.push({
						projectId,
						taskId,
						day,
						provider: provider ?? task.provider ?? 'claude',
						model,
						tokens,
					});
		}
		for (const path of this.entries.keys()) if (!seen.has(path)) this.entries.delete(path);
		return { today, rows };
	}
	private async scan(
		store: SessionStore,
		key: TaskKey,
		first: string,
		seen: Set<string>
	): Promise<Entry | null> {
		const path = await safePath(await store.taskDir(key), 'events.jsonl');
		let file;
		try {
			file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
		} catch (e) {
			if (isRecord(e) && e.code === 'ENOENT') return null;
			throw e;
		}
		try {
			const stat = await file.stat();
			if (dayKey(stat.mtimeMs) < first) return null;
			seen.add(path);
			const old = this.entries.get(path),
				same = old && old.dev === stat.dev && old.ino === stat.ino;
			if (same && old.size === stat.size && old.mtimeMs === stat.mtimeMs) return old;
			const entry: Entry =
				same && stat.size > old.size
					? old
					: {
							dev: stat.dev,
							ino: stat.ino,
							size: 0,
							mtimeMs: 0,
							offset: 0,
							model: null,
							days: new Map(),
						};
			let rest = Buffer.alloc(0),
				position = entry.offset;
			while (position < stat.size) {
				const chunk = Buffer.alloc(Math.min(CHUNK, stat.size - position)),
					{ bytesRead } = await file.read(chunk, 0, chunk.length, position);
				if (!bytesRead) break;
				position += bytesRead;
				const bytes = Buffer.concat([rest, chunk.subarray(0, bytesRead)]);
				let start = 0,
					end: number;
				while ((end = bytes.indexOf(0x0a, start)) >= 0) {
					takeLine(entry, bytes.subarray(start, end));
					entry.offset += end + 1 - start;
					start = end + 1;
				}
				rest = bytes.subarray(start);
			}
			entry.size = stat.size;
			entry.mtimeMs = stat.mtimeMs;
			this.entries.set(path, entry);
			return entry;
		} finally {
			await file.close();
		}
	}
}
