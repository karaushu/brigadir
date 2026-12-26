/**
 * spec/tasks#terminal-chats-list: the conversations Claude Code and Codex keep on this computer. The files belong to those
 * programs: they are opened for reading only, and a file this code does not understand is left out.
 */
import { createReadStream } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { createZstdDecompress } from 'node:zlib';
import { isRecord, type AgentProvider } from '@brigadir/core';

export type StoredChat = {
	provider: AgentProvider;
	id: string;
	path: string;
	title: string;
	cwd: string;
	branch: string | null;
	/** The first and the last moment, ISO. */ begun: string;
	at: string;
	messages: number;
	/** Typed in the agent's own terminal interface. */ terminal: boolean;
};
export type ChatFolders = { claude: string; codex: string };
export const chatFolders = (env: NodeJS.ProcessEnv = process.env): ChatFolders => ({
	claude: env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'),
	codex: env.CODEX_HOME || join(homedir(), '.codex'),
});
type Found = { provider: AgentProvider; path: string; mtimeMs: number; size: number };

const list = (path: string) => readdir(path, { withFileTypes: true }).catch(() => []);
async function claudeFiles(root: string): Promise<string[]> {
	const projects = join(root, 'projects'),
		folders = (await list(projects)).filter((entry) => entry.isDirectory());
	const files = await Promise.all(
		folders.map(async (folder) => {
			const path = join(projects, folder.name);
			// Subagents keep theirs one level deeper.
			return (await list(path))
				.filter((entry) => entry.isFile() && entry.name.endsWith('.jsonl'))
				.map((entry) => join(path, entry.name));
		})
	);
	return files.flat();
}
async function codexFiles(path: string, depth = 0): Promise<string[]> {
	const entries = await list(path);
	if (depth === 3)
		return entries
			.filter((entry) => entry.isFile() && /^rollout-.*\.jsonl(\.zst)?$/.test(entry.name))
			.map((entry) => join(path, entry.name));
	const deeper = await Promise.all(
		entries
			.filter((entry) => entry.isDirectory() && /^\d+$/.test(entry.name))
			.map((entry) => codexFiles(join(path, entry.name), depth + 1))
	);
	return deeper.flat();
}
async function newest(provider: AgentProvider, paths: string[], limit: number): Promise<Found[]> {
	const found = await Promise.all(
		paths.map(async (path) => {
			const info = await stat(path).catch(() => null);
			return info && { provider, path, mtimeMs: info.mtimeMs, size: info.size };
		})
	);
	return found
		.filter((file) => file !== null)
		.sort((a, b) => b.mtimeMs - a.mtimeMs)
		.slice(0, limit);
}
/** The file's lines, chunk by chunk, so a long conversation neither stays in memory whole nor holds the process. */
async function eachLine(path: string, line: (text: string) => void): Promise<void> {
	const file = createReadStream(path, { highWaterMark: 256 * 1024 }),
		source = path.endsWith('.zst') ? file.pipe(createZstdDecompress()) : file,
		decoder = new StringDecoder('utf8');
	if (source !== file) file.on('error', (error) => source.destroy(error));
	let tail: string[] = [];
	for await (const chunk of source) {
		const parts = decoder.write(chunk as Buffer).split('\n');
		tail.push(parts[0]!);
		if (parts.length === 1) continue;
		line(tail.join(''));
		for (const part of parts.slice(1, -1)) line(part);
		tail = [parts.at(-1)!];
	}
	const last = tail.join('') + decoder.end();
	if (last) line(last);
}
function record(line: string): Record<string, unknown> | null {
	try {
		const value: unknown = JSON.parse(line);
		return isRecord(value) ? value : null;
	} catch {
		return null;
	}
}
const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null);
/** What a message says: its string, or its text parts joined. */
function said(content: unknown): string | null {
	if (!Array.isArray(content)) return text(content);
	return text(
		content
			.map((part) => (isRecord(part) && typeof part.text === 'string' ? part.text : ''))
			.join('\n')
	);
}
const oneLine = (value: string) => value.replace(/\s+/g, ' ').trim().slice(0, 200);
/** Claude Code writes commands, their output and notes to the model as the person's messages, each in a tag of its own. */
const service = /^\s*(<[a-z][\w-]*[\s>]|\[Request interrupted by user)/;

type Reading = {
	line(text: string): void;
	chat(): Omit<StoredChat, 'provider' | 'path'> | null;
	/** Moments by the message ids the agent's adapter replays. */ times: Map<string, string>;
};
function claudeReading(): Reading {
	const times = new Map<string, string>(),
		answers = new Set<string>();
	let id = '',
		cwd = '',
		branch: string | null = null,
		begun = '',
		at = '',
		prompts = 0,
		first: string | null = null,
		named: string | null = null,
		generated: string | null = null,
		terminal = false,
		side = false;
	return {
		times,
		line(line) {
			if (line.startsWith('{"type":"api-request')) return;
			const title = line.includes('-title"') || line.includes('"summary"');
			const talk = line.includes('"role":"user"') || line.includes('"role":"assistant"');
			if ((!title && !talk) || line.includes('"tool_result"')) return;
			const entry = record(line);
			if (!entry) return;
			if (entry.type === 'custom-title') named = text(entry.customTitle) ?? named;
			if (entry.type === 'ai-title') generated = text(entry.aiTitle) ?? generated;
			if (entry.type === 'summary') generated = text(entry.summary) ?? generated;
			if ((entry.type !== 'user' && entry.type !== 'assistant') || !isRecord(entry.message)) return;
			if (entry.isSidechain === true) side = true;
			if (entry.isMeta === true || entry.isCompactSummary === true) return;
			const content = said(entry.message.content),
				moment = text(entry.timestamp);
			if (typeof entry.sessionId === 'string') id = entry.sessionId;
			// The conversation belongs to the folder it began in; the branch is the last one.
			if (!cwd && typeof entry.cwd === 'string') cwd = entry.cwd;
			if (typeof entry.gitBranch === 'string') branch = entry.gitBranch;
			if (entry.entrypoint === 'cli') terminal = true;
			if (moment) {
				begun ||= moment;
				at = moment;
			}
			if (entry.type === 'assistant') {
				const message = entry.message.id;
				if (typeof message !== 'string') return;
				if (moment && !times.has(message)) times.set(message, moment);
				if (content) answers.add(message);
				return;
			}
			if (moment && typeof entry.uuid === 'string') times.set(entry.uuid, moment);
			if (content && service.test(content)) return;
			prompts++;
			first ??= content;
		},
		chat() {
			const title = named ?? generated ?? first;
			return side || !id || !cwd || !at || !prompts || !title
				? null
				: {
						id,
						title: oneLine(title),
						cwd,
						branch,
						begun,
						at,
						messages: prompts + answers.size,
						terminal,
					};
		},
	};
}
const terminalOriginators: readonly unknown[] = ['codex-tui', 'codex_cli_rs'];
function codexReading(names: ReadonlyMap<string, string>): Reading {
	const times = new Map<string, string>();
	let meta: Record<string, unknown> | null = null,
		begun = '',
		at = '',
		messages = 0,
		first: string | null = null;
	const message = (role: 'user' | 'agent', words: string | null, moment: string | null) => {
		if (moment) at = moment;
		messages++;
		if (role === 'user') first ??= words;
	};
	return {
		times,
		line(line) {
			if (!(
				(!meta && line.includes('"session_meta"')) ||
				line.includes('"item_completed"') ||
				line.includes('"user_message"') ||
				line.includes('"agent_message"')
			))
				return;
			const entry = record(line),
				payload = entry && isRecord(entry.payload) ? entry.payload : null;
			if (!entry || !payload) return;
			const moment = text(entry.timestamp);
			if (entry.type === 'session_meta' && !meta) {
				meta = payload;
				begun = at = moment ?? '';
				return;
			}
			if (entry.type !== 'event_msg') return;
			// Rollouts of older Codex versions name the message in the event itself.
			if (payload.type === 'user_message') message('user', text(payload.message), moment);
			if (payload.type === 'agent_message') message('agent', null, moment);
			const item =
				payload.type === 'item_completed' && isRecord(payload.item) ? payload.item : null;
			if (!item) return;
			if (typeof item.id === 'string' && moment) times.set(item.id, moment);
			if (item.type === 'UserMessage') message('user', said(item.content), moment);
			if (item.type === 'AgentMessage') message('agent', null, moment);
		},
		chat() {
			if (!meta || typeof meta.id !== 'string' || typeof meta.cwd !== 'string' || !at) return null;
			const title = names.get(meta.id) ?? first;
			if (!title || !messages) return null;
			const git = isRecord(meta.git) ? meta.git : null;
			return {
				id: meta.id,
				title: oneLine(title),
				cwd: meta.cwd,
				branch: git ? text(git.branch) : null,
				begun,
				at,
				messages,
				terminal:
					(terminalOriginators.includes(meta.originator) || meta.source === 'cli') &&
					(meta.thread_source === undefined || meta.thread_source === 'user') &&
					!isRecord(meta.source),
			};
		},
	};
}
/** Codex appends a line each time a conversation gets a name; the last one counts. */
async function codexNames(root: string): Promise<Map<string, string>> {
	const names = new Map<string, string>(),
		lines = (await readFile(join(root, 'session_index.jsonl'), 'utf8').catch(() => '')).split('\n');
	for (const line of lines) {
		const entry = line ? record(line) : null,
			name = entry && text(entry.thread_name);
		if (entry && typeof entry.id === 'string' && name) names.set(entry.id, name);
	}
	return names;
}
export class StoredChats {
	private read = new Map<string, { mark: string; chat: StoredChat | null }>();
	constructor(
		private readonly folders: () => ChatFolders = chatFolders,
		private readonly limit = 300
	) {}
	/** Every conversation of the newest files, newest first. */
	async list(): Promise<StoredChat[]> {
		const folders = this.folders(),
			names = await codexNames(folders.codex);
		const files = [
			...(await newest('claude', await claudeFiles(folders.claude), this.limit)),
			...(await newest('codex', await codexFiles(join(folders.codex, 'sessions')), this.limit)),
		];
		const known = new Set(files.map((file) => file.path));
		for (const path of this.read.keys()) if (!known.has(path)) this.read.delete(path);
		const queue = [...files];
		const next = async () => {
			for (let file = queue.shift(); file; file = queue.shift()) {
				const mark = `${file.mtimeMs}/${file.size}`;
				if (this.read.get(file.path)?.mark === mark) continue;
				const chat = await this.reading(file.provider, file.path, names).then(
					(reading) => reading.chat(),
					() => null
				);
				this.read.set(file.path, {
					mark,
					chat: chat && { ...chat, provider: file.provider, path: file.path },
				});
			}
		};
		await Promise.all([next(), next(), next(), next()]);
		return files
			.flatMap((file) => {
				const chat = this.read.get(file.path)?.chat;
				if (!chat) return [];
				const name = chat.provider === 'codex' ? names.get(chat.id) : undefined;
				return [name ? { ...chat, title: oneLine(name) } : chat];
			})
			.sort((a, b) => b.at.localeCompare(a.at));
	}
	/** The moments of a conversation's messages, by the ids its agent replays them with. */
	async times(chat: Pick<StoredChat, 'provider' | 'path'>): Promise<ReadonlyMap<string, string>> {
		return this.reading(chat.provider, chat.path, new Map()).then(
			(reading) => reading.times,
			() => new Map<string, string>()
		);
	}
	private async reading(
		provider: AgentProvider,
		path: string,
		names: ReadonlyMap<string, string>
	): Promise<Reading> {
		const reading = provider === 'claude' ? claudeReading() : codexReading(names);
		await eachLine(path, (line) => reading.line(line));
		return reading;
	}
}
