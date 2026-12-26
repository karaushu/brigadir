import { expect, it } from 'vitest';
import type { EventRecord } from '@brigadir/core';
import { answerDrawing } from './answer-drawing';
import { displayRows, type MarkdownRow } from './conversation-rows';
import { markdown } from './markdown';

const drawing = (text: string) => answerDrawing(markdown.parse(text, {}), 'en');
const flow = '```plan-flow Payment path\nCart: CartSummary.tsx\n! Bank: no answer\n```';

it('draws a finished block of an answer with its title (spec/chat#answer-drawings)', () => {
	const card = drawing(flow)!;
	expect(card.title).toBe('Payment path');
	expect(card.source).toBe('Cart: CartSummary.tsx\n! Bank: no answer\n');
	expect(card.html('a')).toContain('data-mark="weak"');
	expect(card.html('a')).not.toMatch(/ style=/);
	expect(drawing(flow.replace(' Payment path', ''))!.title).toBe('Flow');
});
it('leaves text, other code, a block that does not parse and one still being written as they are', () => {
	expect(drawing('Text')).toBeNull();
	expect(drawing('```ts\nconst a = 1;\n```')).toBeNull();
	expect(drawing('```plan-flow\nOnly one\n```')).toBeNull();
	for (let end = 1; end < flow.length - 1; end++)
		expect(drawing(flow.slice(0, end)), flow.slice(0, end)).toBeNull();
});
it('colours the words of a risk column only (spec/chat#answer-tables)', () => {
	const text =
		'| Way | **Ризик** | Quality |\n| --- | --- | --- |\n| A | Низький | high |\n| B | **Високий** | low |\n| C | not known | medium |';
	const record = {
		seq: 1,
		at: '2026-01-01T00:00:00.000Z',
		event: {
			kind: 'message.delta',
			messageId: 'm',
			role: 'assistant',
			content: { kind: 'text', text },
		},
	} as unknown as EventRecord;
	const html = (displayRows([record])[0] as MarkdownRow).html;
	expect([...html.matchAll(/data-level="(\w+)"/g)].map((match) => match[1])).toEqual([
		'low',
		'high',
	]);
});
