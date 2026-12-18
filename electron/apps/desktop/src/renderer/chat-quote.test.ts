import { describe, expect, it } from 'vitest';
import { quoteDraft } from './chat-quote';

/** The draft after the quote is added, with `|` at the caret. */
const apply = (selection: string, draft: string) => {
	const quoted = quoteDraft(selection, draft);
	if (!quoted) return null;
	const text = draft + quoted.insert;
	return `${text.slice(0, quoted.caret)}|${text.slice(quoted.caret)}`;
};

describe('spec/chat#context-menu Reply with quote', () => {
	it('puts `> ` before every line and `>` on an empty one inside the selection', () => {
		expect(quoteDraft('one\ntwo', '')?.insert).toBe('> one\n> two\n\n');
		expect(quoteDraft('one\n\ntwo', '')?.insert).toBe('> one\n>\n> two\n\n');
		expect(quoteDraft('one\n   \ntwo', '')?.insert).toBe('> one\n>\n> two\n\n');
	});
	it('drops blank lines around the selection and keeps every line’s indentation', () => {
		expect(quoteDraft('\n  \n  a()\n  b()\n\n \n', '')?.insert).toBe('>   a()\n>   b()\n\n');
		expect(quoteDraft('text   ', '')?.insert).toBe('> text\n\n');
	});
	it('reads Windows and old Mac line breaks as line breaks', () => {
		expect(quoteDraft('one\r\ntwo\rthree\r\n\r\nfour', '')?.insert).toBe(
			'> one\n> two\n> three\n>\n> four\n\n'
		);
	});
	it('quotes nothing for a selection of blank lines only', () => {
		expect(quoteDraft('', 'draft')).toBeNull();
		expect(quoteDraft(' \n\t\r\n  ', 'draft')).toBeNull();
	});
	it('sets the quote a blank line apart from the draft and leaves the caret on the line under it', () => {
		expect(apply('quoted', '')).toBe('> quoted\n\n|');
		expect(apply('quoted', 'Look at this')).toBe('Look at this\n\n> quoted\n\n|');
		expect(apply('quoted', 'Look at this\n')).toBe('Look at this\n\n> quoted\n\n|');
		expect(apply('quoted', 'Look at this\n\n')).toBe('Look at this\n\n> quoted\n\n|');
		expect(quoteDraft('quoted', 'Look at this')).toEqual({
			insert: '\n\n> quoted\n\n',
			caret: 'Look at this'.length + '\n\n> quoted\n\n'.length,
		});
	});
	it('quotes a second selection under the first', () => {
		const first = 'Why?' + quoteDraft('one', 'Why?')!.insert;
		expect(apply('two', first)).toBe('Why?\n\n> one\n\n> two\n\n|');
	});
});
