/** spec/settings-modules-and-onboarding#brigadir-chat-entry: a bot chat's journal as turns, for the computer's chat and the phone's. */
import {
	mcpCall,
	mcpVerb,
	type BrigadirChatRow,
	type Locale,
	type ToolPatch,
} from '@brigadir/core';

export type Part =
	| { kind: 'text'; text: string; key: string; at: string }
	| { kind: 'tool'; title: string; status: string; key: string; at: string; tool: ToolPatch }
	| { kind: 'card'; id: string; key: string; at: string }
	| { kind: 'row'; row: BrigadirChatRow; key: string; at: string };
export type Turn = { prompt: Extract<BrigadirChatRow, { kind: 'prompt' }> | null; parts: Part[] };
/** Rows into turns: the person's message, the agent's text and tool rows, each card once (at its first state), the end. */
export function turns(rows: readonly BrigadirChatRow[]): Turn[] {
	const out: Turn[] = [];
	let turn: Turn | null = null;
	const tools = new Map<
			string,
			{ title: string; status: string; key: string; at: string; tool: ToolPatch }
		>(),
		cards = new Set<string>();
	for (const row of rows) {
		if (row.kind === 'prompt') {
			turn = { prompt: row, parts: [] };
			out.push(turn);
			continue;
		}
		if (!turn) {
			turn = { prompt: null, parts: [] };
			out.push(turn);
		}
		if (row.kind === 'event') {
			const event = row.event;
			if (
				event.kind === 'message.delta' &&
				event.role === 'assistant' &&
				event.content.kind === 'text' &&
				!event.subagentId
			) {
				const last = turn.parts.at(-1);
				if (last?.kind === 'text') last.text += event.content.text;
				else
					turn.parts.push({
						kind: 'text',
						text: event.content.text,
						key: `t${row.seq}`,
						at: row.at,
					});
			} else if (event.kind === 'tool.changed' && !event.patch.parentId) {
				const known = tools.get(event.patch.id);
				if (known) {
					known.tool = { ...known.tool, ...event.patch };
					if (event.patch.title) known.title = event.patch.title;
					if (event.patch.status) known.status = event.patch.status;
				} else {
					// Claude's own loader of deferred tools says nothing to the person.
					if (event.patch.title === 'ToolSearch') continue;
					const part = {
						kind: 'tool' as const,
						title: event.patch.title ?? '',
						status: event.patch.status ?? '',
						key: `x${row.seq}`,
						at: row.at,
						tool: event.patch,
					};
					tools.set(event.patch.id, part);
					turn.parts.push(part);
				}
			}
		} else if (row.kind === 'card') {
			if (!cards.has(row.card.id)) {
				cards.add(row.card.id);
				turn.parts.push({ kind: 'card', id: row.card.id, key: `c${row.card.id}`, at: row.at });
			}
		} else turn.parts.push({ kind: 'row', row, key: `r${row.seq}`, at: row.at });
	}
	return out;
}
/** Brigadir's own tools read as what they did (`Changed a setting`); another tool keeps its title. */
export function toolTitle(locale: Locale, part: Extract<Part, { kind: 'tool' }>) {
	const call = mcpCall(part.tool);
	return call
		? mcpVerb(
				locale,
				call,
				part.status === 'completed' ? 'done' : part.status === 'failed' ? 'failed' : 'running'
			)
		: part.title;
}
