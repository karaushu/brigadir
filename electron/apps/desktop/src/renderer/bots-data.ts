import { useEffect, useState } from 'react';
import type { BotsState } from '@brigadir/core';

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
