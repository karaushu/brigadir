import {
	brigadirBotId,
	type Bot,
	type BotActivity,
	type HandoffOrigin,
	type RosterEntry,
} from '@brigadir/core';
import type { BrigadirChats } from './brigadir-chats';

export type HandoffTools = {
	ask(question: string, signal: AbortSignal): Promise<string | null>;
	proposed?(): Promise<void>;
};
export type Dispatcher = {
	joint?: {
		people(): Promise<import('@brigadir/core').Member[]>;
		projects?(): Promise<import('@brigadir/core').Member[]>;
		get(id: string): Promise<Bot>;
		chats(id: string): Pick<BrigadirChats, 'speak' | 'slackJoint'>;
		stopped(
			origin: Extract<HandoffOrigin, { channel: string }>,
			name: string,
			chat: string
		): Promise<void>;
		deliver(
			origin: Extract<HandoffOrigin, { channel: string }>,
			name: string,
			text: string
		): Promise<void>;
	};
	list(): Promise<RosterEntry[]>;
	prepare(
		id: string,
		text: string,
		from:
			| Extract<HandoffOrigin, { chat: string }>
			| (Extract<HandoffOrigin, { channel: string }> & {
					slack: string | null;
					channelName: string;
			  })
	): Promise<{
		bot: Bot;
		chat: string;
		run(tools: HandoffTools): Promise<string | null | undefined>;
	} | null>;
};
// spec/bots#handoff: save the return address before starting the agent. Only the receiving chat runs the request.
export function dispatcher(deps: {
	joint?: Dispatcher['joint'];
	list: Dispatcher['list'];
	get(id: string): Promise<Bot>;
	chats(id: string): Pick<BrigadirChats, 'create' | 'receiveHandoff'>;
	record(id: string, entry: Omit<BotActivity, 'at'>): Promise<void>;
}): Dispatcher {
	return {
		list: deps.list,
		...(deps.joint ? { joint: deps.joint } : {}),
		async prepare(id, text, from) {
			if (id === brigadirBotId) throw Error('Invalid handoff');
			const bot = await deps.get(id);
			if (bot.paused) return null;
			const chats = deps.chats(id);
			const source = 'chat' in from ? 'chat' : 'slack';
			const chat = await chats.create(null, false, {
				text,
				source,
				origin:
					'chat' in from
						? from
						: {
								channel: from.channel,
								thread: from.thread,
								requester: from.requester,
								language: from.language,
							},
				...('slack' in from ? { slackLink: from.slack } : {}),
			});
			const entry = {
				kind: 'handed-over' as const,
				source,
				outcome: chat.title,
				...('channelName' in from ? { channel: from.channelName } : {}),
			};
			await Promise.all([
				deps.record(brigadirBotId, {
					...entry,
					destination: bot.name,
					...('chat' in from ? { chat: from.chat } : {}),
				}),
				deps.record(id, { ...entry, destination: bot.name, chat: chat.id }),
			]);
			return { bot, chat: chat.id, run: (tools) => chats.receiveHandoff(chat, text, tools) };
		},
	};
}
