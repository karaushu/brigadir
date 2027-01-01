import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import {
	botCases,
	brigadirBot,
	isBrigadirChatRow,
	type BotView,
	type Matter,
	type MatterCard,
} from '@brigadir/core';
import { MatterCardView } from './MatterCard';
import { DecidedList } from './CoordinatorWork';
import { withMatters } from './matters-data';

const now = new Date().toISOString();
const text = (html: string) => html.replace(/<[^>]+>/g, '|');
const matter = (over: Partial<MatterCard> = {}): MatterCard => ({
	type: 'matter',
	id: 'm1',
	at: now,
	scope: 'choice',
	bot: 'scout',
	name: 'Scout',
	chat: 'c1',
	title: 'Payment fails in Safari',
	text: 'Three clients say so.',
	why: 'Needs code.',
	state: 'waiting',
	...over,
});
const asking = matter({
	state: 'asks',
	ask: { kind: 'task', projects: ['choice'], title: 'Fix Safari', prompt: 'Do it' },
	note: 'No open task covers it.',
});
const settled = matter({
	id: 'm2',
	state: 'done',
	decided: now,
	outcome: { kind: 'sent', task: { projectId: 'choice', id: 't' }, title: 'Time zone' },
});
const show = (card: MatterCard, cards = [card], locale: 'en' | 'uk' = 'en') =>
	text(
		renderToStaticMarkup(
			<MatterCardView
				card={card}
				cards={cards}
				chatId="coordinator-choice"
				projectName={() => 'choice'}
				locale={locale}
				onOpenTask={() => {}}
			/>
		)
	);
it('shows what was found and what the coordinator asks, then one row (spec/coordinator#bot-matters)', () => {
	const html = show(asking);
	for (const part of [
		'Three clients say so.',
		'Needs code.',
		'Create the task «Fix Safari»?',
		'No open task covers it.',
		'Decline',
		'Create task',
	])
		expect(html).toContain(part);
	const row = show(settled, undefined, 'uk');
	expect(row).toContain('Дописав у задачу «Time zone»');
	expect(row).not.toContain('Three clients');
});
it('joins the cases over the daily limit on one card', () => {
	const held = ['a', 'b'].map((id) => matter({ id, title: id, hold: 'limit' }));
	expect(show(held[0]!, held, 'uk')).toContain('Ще 2 справи від Scout');
	expect(show(held[1]!, held)).toBe('');
});
it('keeps a handed case with its bot, out of Needs you (spec/bots#cases)', () => {
	const view = (cards: MatterCard[]): BotView => ({
		bot: { ...brigadirBot(null), id: 'scout', name: 'Scout' },
		chats: [],
		archived: [],
		activity: [],
		matters: cards.map((card): Matter => ({ chat: 'coordinator-choice', card })),
	});
	expect(botCases([view([asking, settled])], []).map(({ group }) => group)).toEqual([
		'waiting',
		'done',
	]);
});
it('lists what was decided without the person, not what they answered (spec/coordinator#decided-itself)', () => {
	const list = (card: MatterCard) =>
		text(
			renderToStaticMarkup(
				<DecidedList
					decided={withMatters(null, [{ chat: 'c', card }], 'choice', Date.now())}
					locale="en"
					onOpenTask={() => {}}
				/>
			)
		);
	expect(list(settled)).toContain('From Scout');
	expect(list({ ...settled, answered: true })).toBe('');
});
it('reads only whole cards from the journal', () => {
	const row = (card: unknown) => isBrigadirChatRow({ seq: 1, at: now, kind: 'card', card });
	expect([asking, settled, matter()].every(row)).toBe(true);
	expect(row({ ...asking, ask: undefined })).toBe(false);
	expect(row({ ...settled, outcome: { kind: 'sent' } })).toBe(false);
});
