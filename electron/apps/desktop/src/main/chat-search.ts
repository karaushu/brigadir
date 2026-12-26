import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import {
	chatHit,
	chatQuery,
	chatSearchLimit,
	chatSearchMinimum,
	isRecord,
	type ChatHit,
	type ChatMessage,
	type TaskKey,
} from '@brigadir/core';

type Chat = { identity: string; messages: ChatMessage[]; size: number };
/** Text of read chats kept between keystrokes, in characters. */
const kept = 64 * 1024 * 1024;
const markers = [
	'"kind":"turn.started"',
	'"kind":"message.delta"',
	'"kind":"prompt.steered"',
	'"kind":"conversation.rewound"',
];

/** What the person and the agent wrote in one journal: no thoughts, tools or subagents. Unreadable lines are skipped. */
export async function readChat(lines: AsyncIterable<string>): Promise<ChatMessage[]> {
	const messages: ChatMessage[] = [],
		/** The record each message began with (spec/chat-turns-plans-and-questions#rewind). */ seqs: number[] =
			[];
	let answer: { at: string; seq: number; id: string | null; parts: string[] } | null = null;
	const add = (at: string, seq: number, text: string) => {
		const line = text.replace(/\s+/g, ' ').trim();
		if (!line) return;
		messages.push({ at, text: line });
		seqs.push(seq);
	};
	const flush = () => {
		if (answer) add(answer.at, answer.seq, answer.parts.join(''));
		answer = null;
	};
	for await (const line of lines) {
		if (!markers.some((marker) => line.includes(marker))) {
			// A tool between two parts of an answer splits it, as in the chat.
			if (line.includes('"kind":"tool.changed"')) flush();
			continue;
		}
		let record: unknown;
		try {
			record = JSON.parse(line);
		} catch {
			continue;
		}
		if (!isRecord(record) || typeof record.at !== 'string' || !isRecord(record.event)) continue;
		const { at, event } = record,
			seq = Number(record.seq);
		if (event.kind === 'turn.started') {
			flush();
			if (typeof event.text === 'string') add(at, seq, event.text);
		} else if (event.kind === 'conversation.rewound') {
			flush();
			// What the person went back over is not in the chat.
			const from = seqs.findIndex((item) => item >= Number(event.seq));
			if (from >= 0) messages.length = seqs.length = from;
		} else if (event.kind === 'prompt.steered') {
			flush();
			const command = isRecord(event.prompt) ? event.prompt.command : null;
			if (isRecord(command) && typeof command.text === 'string') add(at, seq, command.text);
		} else if (
			event.kind === 'message.delta' &&
			event.role === 'assistant' &&
			!event.subagentId &&
			!event.parentId &&
			isRecord(event.content) &&
			typeof event.content.text === 'string'
		) {
			const id = typeof event.messageId === 'string' ? event.messageId : null;
			if (answer && answer.id !== id) flush();
			answer ??= { at, seq, id, parts: [] };
			answer.at = at;
			answer.parts.push(event.content.text);
		}
	}
	flush();
	return messages;
}
/**
 * spec/search-menus-and-commands#search-chats: the chats of the tasks, read from their journals. A chat is read once and
 * again only when its file changed; a newer query stops the one before it.
 */
export class ChatSearches {
	private chats = new Map<string, Chat>();
	private size = 0;
	private latest = new Map<string, number>();
	constructor(
		private tasks: () => Promise<TaskKey[]>,
		private journal: (key: TaskKey) => Promise<string>
	) {}
	/** `client` — whose search it is: only its own newer query stops it. */
	async search(asked: string, client = ''): Promise<ChatHit[]> {
		const query = chatQuery(asked),
			mine = (this.latest.get(client) ?? 0) + 1,
			current = () => mine === this.latest.get(client);
		this.latest.set(client, mine);
		if (query.length < chatSearchMinimum) return [];
		const hits: ChatHit[] = [],
			tasks = await this.tasks();
		let index = 0;
		await Promise.all(
			Array.from({ length: 4 }, async () => {
				while (index < tasks.length && current()) {
					const key = tasks[index++]!;
					// A chat that cannot be read has no hits; the task itself shows what is wrong with its journal.
					const messages = await this.read(key).catch(() => []),
						hit = chatHit(key, messages, query);
					if (hit) hits.push(hit);
				}
			})
		);
		if (!current()) return [];
		return hits.sort((a, b) => b.at.localeCompare(a.at)).slice(0, chatSearchLimit);
	}
	private async read(key: TaskKey): Promise<ChatMessage[]> {
		const path = await this.journal(key);
		let file;
		try {
			file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
		} catch (error) {
			if (isRecord(error) && error.code === 'ENOENT') return [];
			throw error;
		}
		try {
			const stat = await file.stat();
			if (!stat.isFile()) return [];
			const identity = `${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeMs}`,
				held = this.chats.get(path);
			if (held?.identity === identity) {
				this.chats.delete(path);
				this.chats.set(path, held);
				return held.messages;
			}
			const messages = await readChat(
					createInterface({
						input: file.createReadStream({ encoding: 'utf8', autoClose: false }),
						crlfDelay: Infinity,
					})
				),
				chat = {
					identity,
					messages,
					size: messages.reduce((sum, message) => sum + message.text.length, 0),
				};
			this.size += chat.size - (this.chats.get(path)?.size ?? 0);
			this.chats.delete(path);
			this.chats.set(path, chat);
			for (const [old, value] of this.chats) {
				if (this.size <= kept || old === path) break;
				this.chats.delete(old);
				this.size -= value.size;
			}
			return messages;
		} finally {
			await file.close();
		}
	}
}
