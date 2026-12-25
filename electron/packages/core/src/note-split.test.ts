import { expect, it } from 'vitest';
import { noteSplitAnswer, noteSplitLimit, noteSplitPrompt } from './note-split';

const card = { id: 'card', project: 'Shop', title: 'Release plan' };
const answer = (tasks: unknown) => noteSplitAnswer(`Here:\n${JSON.stringify({ tasks })}`, card);

it('offers the tasks of the answer, an undecided one unchecked and a dependent one after its first', () => {
	expect(
		answer([
			{ title: 'Add the  table', prompt: 'Create it.', after: null, optional: false },
			{ title: 'Show the table', prompt: 'On the page.', after: 'add the table', optional: true },
		])
	).toEqual({
		kind: 'tasks',
		card: {
			type: 'tasks',
			state: 'proposed',
			...card,
			items: [
				{ title: 'Add the table', prompt: 'Create it.', start: 'now', chosen: true },
				{
					title: 'Show the table',
					prompt: 'On the page.',
					start: 'backlog',
					chosen: false,
					after: 0,
				},
			],
		},
	});
});

it('starts at once a task that names an unknown or a later one, so nothing waits forever', () => {
	const split = answer([
		{ title: 'A', prompt: 'a', after: 'B' },
		{ title: 'B', prompt: 'b', after: 'Something else' },
	]);
	expect(
		split.kind === 'tasks' && split.card.items.map((item) => [item.start, item.after])
	).toEqual([
		['now', undefined],
		['now', undefined],
	]);
});

it('tells an empty note from an answer that is not one, and keeps the limit', () => {
	expect(answer([])).toEqual({ kind: 'none' });
	expect(answer([{ title: 'No prompt' }])).toEqual({ kind: 'failed' });
	expect(noteSplitAnswer('Sorry, no.', card)).toEqual({ kind: 'failed' });
	expect(noteSplitAnswer(null, card)).toEqual({ kind: 'failed' });
	const many = answer(Array.from({ length: 20 }, (_, n) => ({ title: `T${n}`, prompt: 'p' })));
	expect(many.kind === 'tasks' && many.card.items.length).toBe(noteSplitLimit);
});

it('gives the agent the note as data', () => {
	expect(noteSplitPrompt({ project: 'Shop', text: '- [ ] Fix login' })).toContain(
		'<note>\n- [ ] Fix login\n</note>'
	);
});
