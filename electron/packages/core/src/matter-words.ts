import type { MatterAsk, MatterCard } from './matters';
import { t, type Locale } from './messages';

/** What a case's card, row and notification say, the same on the computer and on the phone (spec/coordinator#bot-matters). */
export function matterAskTitle(locale: Locale, ask: MatterAsk): string {
	return ask.kind === 'task'
		? t(locale, 'Create the task «{title}»?').replace('{title}', () => ask.title)
		: ask.kind === 'send'
			? t(locale, 'Write to «{title}»?').replace('{title}', () => ask.title)
			: t(locale, 'Give it to {bot}?').replace('{bot}', () => ask.name);
}
/** What it asks, in a row under the case's title. */
export const matterAskReason = (locale: Locale, ask: MatterAsk): string =>
	ask.kind === 'task'
		? t(locale, 'New task')
		: ask.kind === 'send'
			? t(locale, 'Message to a task')
			: t(locale, 'Another bot');
export const matterAskAction = (locale: Locale, ask: MatterAsk): string =>
	t(
		locale,
		ask.kind === 'task' ? 'Create task' : ask.kind === 'send' ? 'Write to task' : 'Hand to a bot'
	);
/** What became of a settled case. */
export function matterOutcomeText(
	locale: Locale,
	{ outcome }: Pick<MatterCard, 'outcome'>
): string {
	if (!outcome) return t(locale, 'The coordinator sorts it out');
	return outcome.kind === 'task'
		? t(locale, 'Created the task «{title}»').replace('{title}', () => outcome.title)
		: outcome.kind === 'sent'
			? t(locale, 'Wrote to the task «{title}»').replace('{title}', () => outcome.title)
			: outcome.kind === 'bot'
				? t(locale, 'Given to the bot {bot}').replace('{bot}', () => outcome.name)
				: t(locale, outcome.kind === 'closed' ? 'Nothing to do' : 'Declined');
}
/** Why a case waits; null — it asks or is settled. */
export function matterWaits(locale: Locale, card: MatterCard): string | null {
	if (card.state !== 'waiting') return null;
	switch (card.hold) {
		case 'limit':
			return t(locale, 'Waits for tomorrow: the bot’s daily limit');
		case 'paused':
			return t(locale, 'Waits: Brigadir is paused');
		case 'quota':
			return t(locale, 'Waits: the agent is out of quota');
		case 'failed':
			return t(locale, 'The coordinator could not sort it out');
		default:
			return t(locale, 'The coordinator sorts it out');
	}
}
