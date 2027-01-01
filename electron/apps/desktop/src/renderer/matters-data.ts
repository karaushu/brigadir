import { useEffect, useMemo } from 'react';
import {
	mattersDecided,
	type BotsState,
	type CoordinatorDecision,
	type CoordinatorWork,
	type Matter,
	type MatterCard,
} from '@brigadir/core';

/** spec/coordinator#bot-matters: the cases bots handed over, open or settled today, from the bots' state. */
export function useMatters(bots: BotsState['bots']): Matter[] {
	return useMemo(() => bots.flatMap((view) => view.matters ?? []), [bots]);
}
/** The coordinator's decisions with those on the cases among them, the newest first. */
export function withMatters(
	work: CoordinatorWork | null,
	matters: readonly Matter[],
	scope: string,
	now: number
): CoordinatorDecision[] {
	return [
		...(work?.decided ?? []),
		...mattersDecided(matters, scope, now).map((matter): CoordinatorDecision => ({
			kind: 'matter',
			at: matter.card.decided!,
			matter,
		})),
	].sort((a, b) => b.at.localeCompare(a.at));
}
/** The bot's cases over its daily limit stand as one card, in the place of the first. */
export const limitGroup = (cards: readonly MatterCard[], card: MatterCard): MatterCard[] =>
	cards.filter(
		(item) => item.state === 'waiting' && item.hold === 'limit' && item.bot === card.bot
	);
/** Runs once the case's card is in the chat; `ready` changes as the chat loads. */
export function useShownMatter(
	id: string | null | undefined,
	ready: boolean,
	show: (id: string) => boolean,
	onShown: () => void
) {
	useEffect(() => {
		if (!id || !ready) return;
		const frame = requestAnimationFrame(() => {
			show(id);
			onShown();
		});
		return () => cancelAnimationFrame(frame);
	}, [id, ready]);
}
