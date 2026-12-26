import { isId, isRecord, type AgentTask } from './workspace';
import { isLaunchInput, type TaskLaunch } from './launch';
import { isAttachmentIds } from './attachments';
import type { AgentProvider } from './agent';
import type { PromptAttachment } from './attachments';
import type { SessionFork } from './rewind';
import type { EventRecord } from './session';
export type RelaySelection = { summary: boolean; diff: boolean; fullPatch: boolean };
export const isRelaySelection = (value: unknown): value is RelaySelection =>
	isRecord(value) &&
	typeof value.summary === 'boolean' &&
	typeof value.diff === 'boolean' &&
	typeof value.fullPatch === 'boolean';
export type RelayDiff = { stat: string; patch: string; files: string[]; truncated: boolean };
/** spec/tasks#relay-message: a new task from the person's message at `seq` of another; `files` — its worktree starts with the files as they were then. */
export type RelayPoint = { seq: number; files: boolean };
export const isRelayPoint = (value: unknown): value is RelayPoint =>
	isRecord(value) &&
	Number.isSafeInteger(value.seq) &&
	Number(value.seq) > 0 &&
	typeof value.files === 'boolean' &&
	Object.keys(value).length === 2;
/** The message itself, for the New task page; its attachments are copied to the page's draft. */
export type RelayMessage = RelayPoint & {
	at: string;
	text: string;
	attachments: PromptAttachment[];
};
/** Each repo as it was at the message: `path` relative to the working folder, the commit it stood on, its files. */
export type RelayRepo = { path: string; head: string; tree: string };
export type RelayDraft = {
	id: string;
	source: AgentTask;
	launch: TaskLaunch;
	diff: RelayDiff;
	summary: string | null;
	from?: RelayMessage;
};
export type RelayCreate = {
	draftId: string;
	text: string;
	provider: 'claude' | 'codex';
	transport: 'gui' | 'terminal';
	backlog: boolean;
	launch: TaskLaunch;
	selection: RelaySelection;
	/** Attachments of the page's draft (spec/tasks#relay-message). */
	attachments?: string[];
	attachmentDraft?: string;
};
export function isRelayCreate(value: unknown): value is RelayCreate {
	return (
		isRecord(value) &&
		isId(value.draftId) &&
		typeof value.text === 'string' &&
		value.text.length <= 1_000_000 &&
		(value.provider === 'claude' || value.provider === 'codex') &&
		(value.transport === 'gui' || value.transport === 'terminal') &&
		typeof value.backlog === 'boolean' &&
		isLaunchInput(value.launch) &&
		isRelaySelection(value.selection) &&
		(value.attachments === undefined || isAttachmentIds(value.attachments)) &&
		(value.attachmentDraft === undefined || isId(value.attachmentDraft))
	);
}
/** spec/tasks#relay-message: the conversation the new task's session begins with. `fork` null — it goes as text. */
export type RelayStart = {
	seq: number;
	provider: AgentProvider;
	fork: SessionFork | null;
	repos: RelayRepo[];
};
export type RelayHandoff = {
	sourceId: string;
	attachmentIds: string[];
	files: string[];
	from?: RelayStart;
};
const isRelayPath = (path: unknown) =>
	typeof path === 'string' &&
	path.length <= 4096 &&
	!path.startsWith('/') &&
	!path.includes('\0') &&
	(path === '' ||
		!path.split('/').some((part) => !part || part === '.' || part === '..' || part === '.git'));
const isObjectId = (value: unknown) =>
	typeof value === 'string' && /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/.test(value);
const isRelayStart = (value: unknown): value is RelayStart =>
	isRecord(value) &&
	Number.isSafeInteger(value.seq) &&
	(value.provider === 'claude' || value.provider === 'codex') &&
	(value.fork === null ||
		(isRecord(value.fork) &&
			typeof value.fork.sessionId === 'string' &&
			typeof value.fork.cursorId === 'string')) &&
	Array.isArray(value.repos) &&
	value.repos.length <= 1000 &&
	value.repos.every(
		(repo) =>
			isRecord(repo) && isRelayPath(repo.path) && isObjectId(repo.head) && isObjectId(repo.tree)
	);
export function isRelayHandoff(value: unknown): value is RelayHandoff {
	return (
		isRecord(value) &&
		isId(value.sourceId) &&
		isAttachmentIds(value.attachmentIds) &&
		Array.isArray(value.files) &&
		value.files.length <= 20 &&
		value.files.every((path) => path !== '' && isRelayPath(path)) &&
		(value.from === undefined || isRelayStart(value.from))
	);
}
export type PromptResource = { name: string; uri: string };
export const estimatedTokens = (text: string) => Math.ceil(text.length / 4);
/** Bounded source material for a disposable summary call, never the new task's prompt. */
export function relayJournal(records: readonly EventRecord[], limit = 48000): string {
	const chunks: string[] = [];
	let length = 0,
		truncated = false,
		assistant = '';
	const append = (chunk: string) => {
		if (!chunk) return true;
		if (length + chunk.length + 2 > limit) {
			truncated = true;
			return false;
		}
		chunks.push(chunk);
		length += chunk.length + 2;
		return true;
	};
	const flush = () => {
		const value = assistant;
		assistant = '';
		return !value || append(`Assistant: ${value}`);
	};
	for (let i = records.length - 1; i >= 0; i--) {
		const event = records[i]!.event;
		let chunk = '';
		if (
			event.kind === 'message.delta' &&
			event.role === 'assistant' &&
			event.content.kind === 'text'
		) {
			const next = event.content.text + assistant;
			if (next.length > 6000) truncated = true;
			assistant = next.slice(-6000);
			continue;
		}
		if (!flush()) break;
		if (event.kind === 'turn.started' && event.origin !== 'agent')
			chunk = `User: ${event.text.slice(0, 6000)}`;
		if (event.kind === 'tool.changed' && (event.patch.title || event.patch.output))
			chunk = `Tool (${event.patch.status ?? 'unknown'}): ${(event.patch.title ?? '').slice(0, 500)} ${(event.patch.output ?? '').slice(-1000)}`;
		if (event.kind === 'session.failed') chunk = `Failure: ${event.message.slice(0, 1000)}`;
		if (event.kind === 'turn.completed') chunk = `Turn finished: ${event.reason}`;
		if (!append(chunk)) break;
	}
	flush();
	const first = records.find(
		(record) => record.event.kind === 'turn.started' && record.event.origin !== 'agent'
	)?.event;
	return `${truncated ? '[Some earlier events or long messages omitted]\nOriginal request: ' + (first?.kind === 'turn.started' ? first.text.slice(0, 4000) : '') + '\n\n' : ''}${chunks.reverse().join('\n\n')}`;
}

/** spec/bots#follow-through: what the agent said last in its last turn, one line, cut at `max`; empty when it said nothing. */
export function lastWords(records: readonly EventRecord[], max = 2000): string {
	let id: string | null | undefined,
		text = '';
	for (let i = records.length - 1; i >= 0; i--) {
		const event = records[i]!.event;
		if (event.kind === 'turn.started') break;
		if (
			event.kind !== 'message.delta' ||
			event.role !== 'assistant' ||
			event.content.kind !== 'text'
		)
			continue;
		if (event.subagentId || event.parentId) continue;
		if (id !== undefined && event.messageId !== id) break;
		id = event.messageId;
		text = event.content.text + text;
	}
	const line = text.trim().replace(/\s+/g, ' ');
	return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}
