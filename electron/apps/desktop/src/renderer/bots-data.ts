import { useEffect, useState } from 'react';
import { brigadirBotId, t, type Bot, type BotsState, type Locale } from '@brigadir/core';

/** spec/bots#brigadir: Brigadir's name follows the UI language; other bots keep the name the person gave. */
export const botName = (bot: Pick<Bot, 'id' | 'name'>, locale: Locale) =>
	bot.id === brigadirBotId ? t(locale, 'Brigadir (section)') : bot.name;

/** spec/bots#sidebar: the bots with their chats and activity, kept in step with main by `bots:changed`. */
export function useBots() {
	const [state, setState] = useState<BotsState | null>(null);
	useEffect(() => {
		let active = true;
		const off = window.brigadir.onBotsChanged((next) => active && setState(next));
		void window.brigadir.readBots().then(
			(value) => active && setState(value),
			() => active && setState({ bots: [] })
		);
		return () => {
			active = false;
			off();
		};
	}, []);
	return state;
}
