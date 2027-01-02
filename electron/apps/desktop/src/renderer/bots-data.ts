import { createContext, useContext, useEffect, useState } from 'react';
import {
	brigadirBotId,
	redactSecrets,
	responsibility,
	t,
	type Bot,
	type BotsState,
	type Locale,
	type Project,
} from '@brigadir/core';

/** spec/bots#brigadir: Brigadir's name follows the UI language; other bots keep the name the person gave. */
export const botName = (bot: Pick<Bot, 'id' | 'name'>, locale: Locale) =>
	bot.id === brigadirBotId ? t(locale, 'Brigadir (section)') : bot.name;

/** spec/bots#sidebar: the bots with their chats and activity, kept in step with main by `bots:changed`. */
export function useBots() {
	const [state, setState] = useState<BotsState | null>(null);
	useEffect(() => {
		let active = true;
		let changed = false;
		const off = window.brigadir.onBotsChanged((next) => {
			changed = true;
			if (active) setState(next);
		});
		void window.brigadir.readBots().then(
			(value) => active && !changed && setState(value),
			() => active && !changed && setState({ bots: [], error: true })
		);
		return () => {
			active = false;
			off();
		};
	}, []);
	return state;
}

/** What a bot is for, in a line: the first words of its instructions and its projects. */
export const botDuty = (
	bot: Pick<Bot, 'instructions' | 'projects'>,
	projects: readonly Pick<Project, 'id' | 'name'>[]
) =>
	responsibility({
		summary: redactSecrets(bot.instructions.trim().split('\n')[0] ?? ''),
		projects: projects.filter((item) => bot.projects.includes(item.id)).map((item) => item.name),
	});
// The current window's roster is shared by the chat, filters and every visible task card.
export const BotDirectory = createContext<{ bots: BotsState['bots']; create(): void }>({
	bots: [],
	create: () => {},
});
export function useBotDirectory() {
	return useContext(BotDirectory);
}
