/**
 * The chat's rows as the log shows them (spec/chat#tool-groups groups, spec/chat#subagents subagent blocks, answers split into markdown blocks): one model
 * for the computer's Conversation and the phone's chat (spec/remote-access-and-mobile#phone-app). No React, no styles: a pure projection of the journal.
 */
import {
	activityProjector,
	activityRows,
	callShown,
	isTodoOfferCall,
	subagentView,
	toolRuns,
	type ActivityRow,
	type ChatCalls,
	type ChatDayRow,
	type EventRecord,
	type MemoryEntry,
	type AutonomyLevel,
	type SubagentRow,
	type SubagentView,
	type AgentTask,
	type TeamTalk,
	type TurnStatus,
} from '@brigadir/core';
import { markTableLevels } from './answer-table';
import { markdown, type MarkdownTokens } from './markdown';
/** spec/todo-and-slack-inbox#todo-offer: an offered to-do is a card of its own, so it ends a run of calls as a message does. */
const inRun = (row: ActivityRow) => row.kind === 'tool' && !isTodoOfferCall(row.tool);
export type ToolRow = Extract<ActivityRow, { kind: 'tool' }>;
export type ThoughtRow = Extract<ActivityRow, { kind: 'message' }>;
/** spec/chat#tool-groups: tool calls in a row, with the thoughts between them; `tools` are the calls only. */
export type ToolGroupRow = {
	id: string;
	kind: 'toolGroup';
	tools: ToolRow[];
	items: (ToolRow | ThoughtRow)[];
};
/** spec/chat#subagents: a subagent block; `items` are its own rows as the log shows them, `answer` its answer as markdown blocks. */
export type SubagentDisplayRow = {
	id: string;
	kind: 'subagentBlock';
	row: SubagentRow;
	view: SubagentView;
	items: DisplayRow[];
	answer: MarkdownRow[];
};
export type DisplayRow =
	| Exclude<ActivityRow, { kind: 'subagent' }>
	/** spec/chat#calls-in-chat: a failed call that stands alone among the agent's text. */
	| (ToolRow & { plate: true })
	| ToolGroupRow
	| SubagentDisplayRow
	| { id: string; kind: 'markdown'; html: string; tokens: MarkdownTokens; startedAt: number }
	| { id: string; kind: 'turnStatus'; status: TurnStatus }
	/** spec/settings-modules-and-onboarding#memory-notices: a fact the memory pass kept from this turn; the computer's log only. */
	| { id: string; kind: 'memory'; entry: MemoryEntry }
	/** spec/team#talk: what the task's agents said to each other; `last` — nothing in the log came after it. */
	| { id: string; kind: 'team'; talk: TeamTalk; last: boolean }
	/** spec/autonomy#task-level: the first row of a task with its own level. */
	| { id: string; kind: 'autonomyStart'; level: AutonomyLevel }
	/** spec/chat#day-lines: the line over the first row of another day. */
	| ChatDayRow;
/** spec/chat#day-lines: when the row came into the log; a row without a moment of its own (or one that moves, as a plan's) starts no day. */
export function rowMoment(row: DisplayRow): string | number | undefined {
	switch (row.kind) {
		case 'message':
		case 'markdown':
		case 'tool':
			return row.startedAt;
		case 'toolGroup':
			return row.items[0]?.startedAt;
		case 'subagentBlock':
			return row.row.startedAt;
		case 'team':
			return row.talk.startedAt;
		case 'event':
			// Its row stays where the plan first came and takes the record of the latest change.
			return ['plan.changed', 'plan.document'].includes(row.record.event.kind)
				? undefined
				: row.record.at;
		default:
			return undefined;
	}
}
/**
 * spec/team#talk: each talk stands by the turn it led to: under the task's text for a new task, over the message for a task that had worked;
 * without a turn yet, at the end. Until the writer starts, the task's text stands over the talk.
 */
export function withTeamTalks(
	rows: readonly DisplayRow[],
	talks: readonly TeamTalk[],
	task: Pick<AgentTask, 'prompt' | 'attachments'>
): DisplayRow[] {
	const out = [...rows];
	const prompt = (row: DisplayRow) => row.kind === 'message' && row.role === 'user';
	talks.forEach((talk, index) => {
		const began = Date.parse(talk.startedAt),
			turn = out.findIndex(
				(row) =>
					row.kind === 'message' &&
					row.role === 'user' &&
					(talk.attachment
						? !!row.attachments?.some((item) => item.id === talk.attachment)
						: row.startedAt >= began)
			);
		const row: DisplayRow = {
			id: `team-${talk.id}`,
			kind: 'team',
			talk,
			last: turn < 0 && index === talks.length - 1,
		};
		if (turn < 0) out.push(row);
		else out.splice(talk.joined ? turn : turn + 1, 0, row);
	});
	if (talks.length && task.prompt && !out.some(prompt))
		out.unshift({
			id: 'team-prompt',
			kind: 'message',
			role: 'user',
			text: task.prompt,
			startedAt: Date.parse(talks[0]!.startedAt),
			...(task.attachments?.length ? { attachments: task.attachments } : {}),
		});
	return out;
}
const plates = new WeakMap<ToolRow, ToolRow & { plate: true }>();
/** One object per call, so a mounted row is not drawn again while the answer streams (spec/chat#streaming-cost). */
function plate(row: ToolRow) {
	let shown = plates.get(row);
	if (!shown) plates.set(row, (shown = { ...row, plate: true }));
	return shown;
}
/**
 * spec/chat#calls-in-chat: the log without the calls the person left out, and without thoughts. `kept` are calls the person was led to
 * («In chat» of the browser), which stay whatever the choice. A subagent's block keeps its own calls.
 */
export function withoutCalls(
	rows: DisplayRow[],
	calls: ChatCalls,
	kept: ReadonlySet<string> = new Set()
): DisplayRow[] {
	if (calls === 'all') return rows;
	const call = (row: ToolRow): DisplayRow[] =>
		!kept.has(row.id) && !callShown(row.tool, calls)
			? []
			: [row.tool.status === 'failed' ? plate(row) : row];
	return rows.flatMap((row): DisplayRow[] =>
		row.kind === 'toolGroup'
			? row.tools.flatMap(call)
			: row.kind === 'tool'
				? call(row)
				: row.kind === 'message' && row.role === 'thought'
					? []
					: [row]
	);
}
export type MarkdownRow = Extract<DisplayRow, { kind: 'markdown' }>;
/** Parsed answers by message id: a streamed delta re-parses only the message it grew (perf review CHAT-01). */
export type MarkdownCache = Map<string, { text: string; blocks: MarkdownRow[] }>;
export function displayRows(
	records: readonly EventRecord[],
	cache: MarkdownCache = new Map()
): DisplayRow[] {
	const display = displayOf(cache),
		result = display.rows(activityRows(records));
	display.prune();
	return result;
}
/**
 * `displayRows` over a journal that grows by appending (spec/chat#streaming-cost). Rows before the last boundary of the log (anything but
 * a call or a thought) are settled: they are shown again only when one of them changes.
 */
export function displayProjector(cache: MarkdownCache = new Map()) {
	const project = activityProjector();
	let held: ActivityRow[] = [],
		cut = 0,
		settled: DisplayRow[] = [];
	return (records: readonly EventRecord[]): DisplayRow[] => {
		const rows = project(records),
			display = displayOf(cache);
		if (held.length > rows.length || held.slice(0, cut).some((row, at) => row !== rows[at])) {
			cut = 0;
			settled = [];
		}
		// The whole log goes through `display` only then, so only then the answers it no longer has are known.
		const whole = cut === 0;
		let next = rows.length - 1;
		while (next > cut && !display.closes(rows[next - 1]!)) next--;
		if (next > cut) {
			settled = [...settled, ...display.rows(rows.slice(cut, next))];
			cut = next;
		}
		held = rows;
		const result = [...settled, ...display.rows(rows.slice(cut))];
		if (whole) display.prune();
		return result;
	};
}
function displayOf(cache: MarkdownCache) {
	const seen = new Set<string>();
	const blocks = (id: string, text: string, startedAt: number): MarkdownRow[] => {
		seen.add(id);
		const cached = cache.get(id);
		if (cached?.text === text) return cached.blocks;
		const row = { id, text };
		// Unchanged leading blocks keep their objects, so rows above the growing tail are not re-rendered.
		const previous = new Map(cached?.blocks.map((block) => [block.id, block]));
		const tokens = markdown.parse(row.text, {});
		const blocks: MarkdownRow[] = [];
		let from = 0;
		for (let i = 0; i < tokens.length; i++)
			if (tokens[i]!.level === 0 && tokens[i]!.nesting !== 1) {
				if (tokens[from]!.type === 'table_open') markTableLevels(tokens.slice(from, i + 1));
				const id = `${row.id}/${from}`,
					html = markdown.renderer.render(tokens.slice(from, i + 1), markdown.options, {}),
					old = previous.get(id);
				blocks.push(
					old?.html === html
						? old
						: { id, kind: 'markdown', tokens: tokens.slice(from, i + 1), html, startedAt }
				);
				from = i + 1;
			}
		cache.set(row.id, { text: row.text, blocks });
		return blocks;
	};
	// spec/chat#tool-groups: every run of two calls or more folds into one group, failed calls and Edit/Write included; an agent message,
	// a card or a user message closes it, a thought between calls stays inside. spec/chat#subagents: a subagent block closes it too, and its
	// own rows fold the same way inside it.
	const display = (rows: ActivityRow[]): DisplayRow[] =>
		toolRuns(
			rows.flatMap((row): DisplayRow[] => {
				if (row.kind === 'subagent') {
					const view = subagentView(row);
					return [
						{
							id: row.id,
							kind: 'subagentBlock',
							row,
							view,
							items: display(view.rows),
							answer: view.answer ? blocks(`${row.id}/answer`, view.answer, row.startedAt) : [],
						},
					];
				}
				return row.kind === 'message' && row.role === 'assistant'
					? blocks(row.id, row.text, row.startedAt)
					: [row];
			}),
			(row) =>
				row.kind === 'tool' && inRun(row)
					? 'tool'
					: row.kind === 'message' && row.role === 'thought'
						? 'thought'
						: 'break'
		).map((run): DisplayRow =>
			run.kind === 'row'
				? run.row
				: {
						id: `group-${run.tools[0]!.id}`,
						kind: 'toolGroup',
						tools: run.tools as ToolRow[],
						items: run.items as (ToolRow | ThoughtRow)[],
					}
		);
	return {
		rows: display,
		/** The row ends a run of calls whatever follows it; an answer without a visible block does not. */
		closes: (row: ActivityRow) =>
			row.kind === 'message'
				? row.role === 'user' ||
					(row.role === 'assistant' && blocks(row.id, row.text, row.startedAt).length > 0)
				: !inRun(row),
		/** Drops the answers the log no longer has. */
		prune() {
			for (const id of cache.keys()) if (!seen.has(id)) cache.delete(id);
		},
	};
}
