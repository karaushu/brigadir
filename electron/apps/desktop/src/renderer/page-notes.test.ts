import { expect, it } from 'vitest';
import { isBrowserCommand, pageNoteLimit, sendNoteCount } from '@brigadir/core';
import { notePins, notesContext, notesText, pickedNote } from './page-notes';

const picked = '00000000-0000-4000-8000-000000000001',
	node = JSON.stringify({ url: 'http://localhost/cart', name: 'Total', selector: '#total' }),
	note = { ...pickedNote(node, picked)!, text: 'First row\nin bold' };

it('spec/browser-and-simulator#page-notes: one message, the numbers of the list and of the elements match', () => {
	const notes = [note, { ...note, token: 'b', name: 'Pay_now', text: ' ' }];
	expect(notesText(notes, [picked])).toBe(
		`@[att:${picked}]\n\n1. Total: First row\n   in bold\n2. Pay\\_now`
	);
	expect(notesContext(notes, false)).toContain(`2. Selected browser node: ${node}`);
	expect(notesContext(notes, false)).not.toContain('screenshot');
});
it('takes only a node main described', () => {
	expect(pickedNote('{', picked)).toBeNull();
	expect(pickedNote('{"url":"http://a"}', picked)).toBeNull();
	expect(pickedNote('{"url":"http://a","selector":"p"}', picked)?.name).toBe('p');
});
it('frames the elements only while the notes are open', () => {
	const pins = notePins({ notes: [note], active: picked, open: true });
	expect(pins).toEqual([
		{ token: picked, url: 'http://localhost/cart', selector: '#total', active: true },
	]);
	expect(notePins({ notes: [note], active: picked, open: false })).toEqual([]);
	expect(isBrowserCommand({ kind: 'notes', notes: pins, tab: 'b1' })).toBe(true);
	expect(isBrowserCommand({ kind: 'notes', notes: Array(pageNoteLimit + 1).fill(pins[0]) })).toBe(
		false
	);
});
it('counts notes in Ukrainian with every form', () => {
	expect([1, 3, 5, 21].map((count) => sendNoteCount('uk', count))).toEqual([
		'Надіслати 1 нотатку',
		'Надіслати 3 нотатки',
		'Надіслати 5 нотаток',
		'Надіслати 21 нотатку',
	]);
});
