/** spec/chat#calls-in-chat: which tool calls the chat of a task shows as rows. */
import type { ToolPatch } from './agent';
import type { EventRecord } from './session';
import type { MessageKey } from './messages';
import { isTodoOfferCall } from './todo-offer';
import { turnRows } from './turns';

export const chatCallChoices = ['all', 'errors', 'none'] as const;
export type ChatCalls = (typeof chatCallChoices)[number];
export const defaultChatCalls: ChatCalls = 'all';
export const isChatCalls = (value: unknown): value is ChatCalls =>
	chatCallChoices.includes(value as ChatCalls);

/** A to-do the agent offers is a card for the person, not a call, so it always stays. */
export const callShown = (tool: ToolPatch, calls: ChatCalls) =>
	calls === 'all' || isTodoOfferCall(tool) || (calls === 'errors' && tool.status === 'failed');

/** The turn's own calls the chat leaves out; a subagent's calls are its block's. */
export const hiddenTurnCalls = (records: readonly EventRecord[], seq: number, calls: ChatCalls) =>
	calls === 'all'
		? 0
		: turnRows(records, seq).filter((row) => row.kind === 'tool' && !callShown(row.tool, calls))
				.length;

export const chatCallNames = {
	all: 'Show all (calls)',
	errors: 'Errors only',
	none: 'Hide all (calls)',
} as const satisfies Record<ChatCalls, MessageKey>;
export const chatCallDetails = {
	all: 'All tool calls and thoughts.',
	errors: 'The agent’s text and failed calls.',
	none: 'Only the agent’s text.',
} as const satisfies Record<ChatCalls, MessageKey>;
