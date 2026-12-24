import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { OrderCard, TasksCard } from '@brigadir/core';
import { DecidedList } from './CoordinatorWork';
import { TasksCardView } from './TasksCard';

const text = (html: string) => html.replace(/<[^>]+>/g, '|');
const order = (id: string, state: OrderCard['state']): OrderCard => ({
	type: 'order',
	id,
	at: '2026-01-02T10:00:00.000Z',
	task: { projectId: 'p1', id: 'b' },
	title: 'B',
	after: { id: 'a', title: 'A' },
	before: null,
	reason: '',
	state,
});
it('offers Undo for an order that still stands (spec/coordinator#decided-itself)', () => {
	const show = (state: OrderCard['state']) =>
		text(
			renderToStaticMarkup(
				<DecidedList
					decided={[
						{ kind: 'order', at: order('o', state).at, chat: 'c', card: order('o', state) },
					]}
					locale="en"
					onOpenTask={() => {}}
				/>
			)
		);
	expect(show('done')).toContain('«B» starts after «A»');
	expect(show('done')).toContain('|Undo|');
	expect(show('undone')).not.toContain('|Undo|');
	expect(show('undone')).toContain('Undone');
});
it('says when each task starts and counts the checked ones (spec/coordinator#propose-tasks)', () => {
	const card: TasksCard = {
		type: 'tasks',
		id: 'c',
		project: 'b2c',
		title: 'Discounts',
		state: 'proposed',
		items: [
			{ title: 'A', prompt: '', start: 'now', chosen: true },
			{ title: 'B', prompt: '', start: 'now', after: 0, note: 'same files', chosen: true },
			{ title: 'C', prompt: '', start: 'backlog', chosen: false },
		],
	};
	const show = (value: TasksCard, locale: 'en' | 'uk' = 'en') =>
		text(
			renderToStaticMarkup(
				<TasksCardView card={value} locale={locale} onAnswer={() => {}} onOpenTask={() => {}} />
			)
		);
	const html = show(card);
	for (const part of [
		'Starts now',
		'After «A» · same files',
		'Waits in the backlog',
		'Create 2 tasks',
	])
		expect(html).toContain(part);
	expect(show(card, 'uk')).toContain('Створити 2 задачі');
	const done = show({
		...card,
		state: 'created',
		items: [
			{ ...card.items[0]!, task: { projectId: 'p1', id: '1' } },
			{ ...card.items[1]!, failed: true },
			card.items[2]!,
		],
	});
	for (const part of ['Started', 'Could not create', 'Not created']) expect(done).toContain(part);
});
