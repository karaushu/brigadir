import { expect, it, vi } from 'vitest';
import type { BrigadirChatMeta, DecisionCard, EventRecord, SessionEvent } from '@brigadir/core';
import { Coordinators } from './coordinator';

const at = '2026-12-24T10:00:00.000Z';
const chat = { id: 'coordinator-p1', project: 'p1' } as BrigadirChatMeta;
const question = {
	id: 'q1',
	header: '',
	question: 'Where?',
	options: [{ label: 'Here', description: '' }],
	allowsMultiple: false,
	allowsFreeText: false,
};
function setup() {
	const cards = new Map<string, DecisionCard>(),
		posted: DecisionCard[] = [],
		journals = new Map<string, EventRecord[]>();
	let pending: { task: { projectId: string; id: string }; title: string; request: string }[] = [];
	const coordinators = new Coordinators(
		{
			chats: {
				coordinator: async () => chat,
				coordinators: async () => [chat],
				decisions: async () => [...cards.values()],
				postDecision: async (_id, card) => {
					posted.push(card);
					cards.set(card.id, card);
				},
			},
			pending: () => pending,
			records: async (task) => journals.get(task.id) ?? null,
		},
		1
	);
	const say = (id: string, event: SessionEvent) => {
		const records = journals.get(id) ?? [];
		journals.set(id, [...records, { schemaVersion: 1, seq: records.length + 1, at, event }]);
	};
	return {
		coordinators,
		cards,
		posted,
		journals,
		say,
		wait: (...next: typeof pending) => {
			pending = next;
		},
	};
}
const ask = (id: string, projectId = 'p1') => ({
	task: { projectId, id },
	title: id,
	request: 'q1',
});

it('posts one card per request of its own project and settles it (spec/coordinator#coordinator-decisions)', async () => {
	const test = setup();
	test.say('t1', { kind: 'question.requested', question });
	test.say('other', { kind: 'question.requested', question });
	test.wait(ask('t1'), ask('other', 'p2'));
	await test.coordinators.sync(chat);
	await test.coordinators.sync(chat);
	expect(test.posted.map((card) => [card.id, card.state])).toEqual([['t1:1', 'waiting']]);
	test.wait();
	test.say('t1', { kind: 'question.resolved', id: 'q1', answer: { labels: ['Here'], text: '' } });
	await test.coordinators.sync(chat);
	expect(test.posted.at(-1)).toMatchObject({ id: 't1:1', state: 'answered', reply: 'Here' });
	expect(test.posted).toHaveLength(2);
});
it('keeps a card waiting while only the live list forgot it, and withdraws it when the task is gone', async () => {
	const test = setup();
	test.say('t1', { kind: 'question.requested', question });
	test.wait(ask('t1'));
	await test.coordinators.sync(chat);
	// After a restart the live requests are not known yet.
	test.wait();
	await test.coordinators.sync(chat);
	expect(test.posted).toHaveLength(1);
	test.journals.delete('t1');
	await test.coordinators.sync(chat);
	expect(test.posted.at(-1)).toMatchObject({ state: 'withdrawn' });
});
it('joins changes and never posts a request twice when passes overlap', async () => {
	const test = setup();
	test.say('t1', { kind: 'question.requested', question });
	test.wait(ask('t1'));
	test.coordinators.changed();
	test.coordinators.changed();
	await Promise.all([test.coordinators.sync(chat), test.coordinators.sync(chat)]);
	await vi.waitFor(() => expect(test.posted).toHaveLength(1));
	await new Promise((resolve) => setTimeout(resolve, 20));
	expect(test.posted).toHaveLength(1);
});
