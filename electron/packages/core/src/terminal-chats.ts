/**
 * spec/tasks#terminal-chats: conversations with Claude Code or Codex that began in a terminal. Main lists and adds them
 * (`apps/desktop/src/main/terminal-chats.ts`); the words, the filter and the journal of an added one are here.
 */
import type { AgentEvent, AgentProvider } from './agent';
import { hostIdleReason, type SessionEvent, type TaskKey } from './session';
import type { Locale } from './messages';
import { addDays, dayKey, dayStart } from './slack-inbox';
import { formatTime } from './date-time';
import { isId, isRecord } from './workspace';

export type TerminalChatRef = { provider: AgentProvider; id: string };
export type TerminalChat = TerminalChatRef & {
	title: string;
	/** The name of the folder the conversation ran in; `~` for the home folder. */ folder: string;
	branch: string | null;
	/** When it was last active, ISO. */ at: string;
	messages: number;
	/** The project whose folder contains the conversation's; null — adding opens the folder as a project. */
	projectId: string | null;
};
export type TerminalChatsAdded = {
	tasks: TaskKey[];
	failed: (TerminalChatRef & { message: string })[];
};
export const terminalChatsLimit = 100;
export function isTerminalChatRef(value: unknown): value is TerminalChatRef {
	return (
		isRecord(value) &&
		Object.keys(value).length === 2 &&
		(value.provider === 'claude' || value.provider === 'codex') &&
		typeof value.id === 'string' &&
		/^[A-Za-z0-9-]{8,100}$/.test(value.id)
	);
}
export function isTerminalChatsAdd(refs: unknown, projectId: unknown): boolean {
	return (
		Array.isArray(refs) &&
		refs.length > 0 &&
		refs.length <= terminalChatsLimit &&
		refs.every(isTerminalChatRef) &&
		(projectId === null || isId(projectId))
	);
}
export const terminalChatKey = (chat: TerminalChatRef) => `${chat.provider}/${chat.id}`;

/** spec/tasks#terminal-chats-dialog: the rows of the switch and the search. `projectId` null — `All`. */
export function filterTerminalChats(
	chats: readonly TerminalChat[],
	projectId: string | null,
	query: string
): TerminalChat[] {
	const words = query.toLocaleLowerCase().split(/\s+/).filter(Boolean);
	return chats.filter((chat) => {
		if (projectId !== null && chat.projectId !== projectId) return false;
		const text = `${chat.title} ${chat.folder} ${chat.branch ?? ''}`.toLocaleLowerCase();
		return words.every((word) => text.includes(word));
	});
}
/** `today, 11:20`, `yesterday`, then `December 23`, with the year when it is not this one. */
export function terminalChatWhen(locale: Locale, at: string, now = Date.now()): string {
	const day = dayKey(Date.parse(at)),
		today = dayKey(now);
	if (day === today) return `${locale === 'uk' ? 'сьогодні' : 'today'}, ${formatTime(at)}`;
	if (day === addDays(today, -1)) return locale === 'uk' ? 'вчора' : 'yesterday';
	return new Intl.DateTimeFormat(locale, {
		month: 'long',
		day: 'numeric',
		...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }),
	}).format(new Date(dayStart(day) + 12 * 3_600_000));
}
const kept: ReadonlySet<AgentEvent['kind']> = new Set([
	'message.delta',
	'tool.changed',
	'subagent.started',
	'subagent.changed',
	'plan.changed',
	'plan.document',
	'plan.removed',
	'context.compacted',
]);
/**
 * spec/tasks#terminal-chats-add: the journal of an added conversation. `history` is what the agent replayed, `started` the session of the
 * copy the task works in. A message of the person opens a turn; what the agent did before the first one is a turn it began itself. `times`
 * holds the moments the agent recorded by message id; an event without one takes the moment before it, so time never runs back.
 */
export function terminalChatJournal(
	history: readonly AgentEvent[],
	started: Extract<AgentEvent, { kind: 'session.started' }>,
	times: ReadonlyMap<string, string>,
	begun: string
): { at: string; event: SessionEvent }[] {
	const entries: { at: string; event: SessionEvent }[] = [{ at: begun, event: started }];
	let at = begun,
		open = false,
		prompt: { id: string | null; text: string } | null = null;
	const push = (event: SessionEvent) => entries.push({ at, event });
	const move = (id: string | null) => {
		const next = id === null ? undefined : times.get(id);
		if (next && next > at) at = next;
	};
	const end = () => {
		if (open) push({ kind: 'turn.completed', reason: 'end_turn' });
		open = false;
	};
	const flush = () => {
		if (!prompt) return;
		end();
		move(prompt.id);
		push({ kind: 'turn.started', text: prompt.text });
		open = true;
		prompt = null;
	};
	for (const event of history) {
		if (event.kind === 'message.delta' && event.role === 'user') {
			if (event.subagentId || event.parentId) continue;
			if (prompt && prompt.id !== event.messageId) flush();
			prompt ??= { id: event.messageId, text: '' };
			if (event.content.kind === 'text') prompt.text += event.content.text;
			continue;
		}
		if (!kept.has(event.kind)) continue;
		flush();
		if (event.kind === 'message.delta') move(event.messageId);
		if (!open) {
			push({ kind: 'turn.started', text: '', origin: 'agent' });
			open = true;
		}
		push(event);
	}
	flush();
	end();
	push({ kind: 'host.stopped', reason: hostIdleReason });
	return entries;
}
