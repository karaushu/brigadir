import type { TaskKey } from './session';

/** spec/search-menus-and-commands#search-chats: a task with a message of the person or the agent that holds the query. */
export type ChatHit = {
	projectId: string;
	taskId: string;
	/** The newest message with the query: when it was written, its line around the match and where the match is in it. */
	at: string;
	snippet: string;
	range: [number, number];
	/** How many messages of the task hold the query. */
	count: number;
};
export type ChatMessage = { at: string; text: string };

export const chatSearchMinimum = 3;
export const chatSearchLimit = 50;
/** The query as typed, with runs of spaces as one. */
export function chatQuery(query: string): string {
	return query.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}
export function chatSearchReady(query: string, tab: string): boolean {
	return (tab === 'all' || tab === 'agents') && chatQuery(query).length >= chatSearchMinimum;
}
const wordChar = /[\p{L}\p{N}]/u;
/** Where the query starts a word of the text, or -1: «port» finds «ports», never «report». */
export function wordStartAt(text: string, query: string): number {
	const value = text.toLocaleLowerCase();
	if (!query) return -1;
	for (let at = value.indexOf(query); at >= 0; at = value.indexOf(query, at + 1))
		if (at === 0 || !wordChar.test(value[at - 1]!) || !wordChar.test(query[0]!)) return at;
	return -1;
}
/** One line around the match: up to 40 characters before it, cut at a word, 160 in all. */
export function chatSnippet(
	text: string,
	query: string
): { snippet: string; range: [number, number] } | null {
	const at = wordStartAt(text, query);
	if (at < 0) return null;
	let from = Math.max(0, at - 40);
	if (from > 0) {
		const space = text.indexOf(' ', from);
		from = space >= 0 && space < at ? space + 1 : at;
	}
	const lead = from > 0 ? '…' : '',
		end = Math.min(text.length, Math.max(from + 160, at + query.length)),
		start = lead.length + at - from;
	return {
		snippet: lead + text.slice(from, end) + (end < text.length ? '…' : ''),
		range: [start, start + query.length],
	};
}
/** The hit of one chat, from its messages in order; null when no message has the query. */
export function chatHit(
	key: TaskKey,
	messages: readonly ChatMessage[],
	query: string
): ChatHit | null {
	const found = messages.filter((message) => wordStartAt(message.text, query) >= 0),
		newest = found.at(-1),
		line = newest && chatSnippet(newest.text, query);
	return newest && line
		? {
				projectId: key.projectId,
				taskId: key.id,
				at: newest.at,
				...line,
				count: found.length,
			}
		: null;
}
