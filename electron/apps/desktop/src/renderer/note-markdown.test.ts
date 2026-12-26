import { describe, expect, it } from 'vitest';
import { EditorState } from '@codemirror/state';
import type { DecorationSet, EditorView } from '@codemirror/view';
import {
	continueList,
	listLine,
	noteLineLinks,
	noteMarkdown,
	radioGroup,
	renderNote,
	toggleInText,
} from './note-markdown';

/**
 * The editor's marks of `doc`, as `text → classes`. A Node run has no DOM for an EditorView: the marks plugin (the first
 * extension of `noteMarkdown()`) is built on a stand-in view whose whole document is visible.
 */
function marksOf(doc: string) {
	const state = EditorState.create({ doc }),
		whole = { from: 0, to: state.doc.length };
	const view = { state, viewport: whole, visibleRanges: [whole] } as unknown as EditorView;
	const plugin = noteMarkdown()[0] as unknown as {
		create(view: EditorView): { decorations: DecorationSet };
	};
	const found: [string, string][] = [];
	plugin.create(view).decorations.between(0, state.doc.length, (from, to, value) => {
		found.push([state.sliceDoc(from, to), String(value.spec.class)]);
	});
	return found;
}
describe('Markdown in a note (spec/notifications-slack-notes-and-schedules#note-markdown)', () => {
	it('continues a list on Enter with the next bullet, number and an unchecked mark', () => {
		expect(continueList('- one', 5)).toEqual({ insert: '\n- ' });
		expect(continueList('  * two', 7)).toEqual({ insert: '\n  * ' });
		expect(continueList('9. nine', 7)).toEqual({ insert: '\n10. ' });
		expect(continueList('- [x] done', 10)).toEqual({ insert: '\n- [ ] ' });
		expect(continueList('[x] 123', 7)).toEqual({ insert: '\n[ ] ' });
		expect(continueList('() 123', 6)).toEqual({ insert: '\n( ) ' });
		expect(continueList('- ( ) a', 7)).toEqual({ insert: '\n- ( ) ' });
	});
	it('ends the list on an empty item and leaves other lines to the editor', () => {
		expect(continueList('- ', 2)).toEqual({ replace: '' });
		expect(continueList('- [ ] ', 6)).toEqual({ replace: '' });
		expect(continueList('plain text', 10)).toBeNull();
		expect(continueList('- one', 1)).toBeNull();
	});
	it('toggles a checkbox, and a radio clears the others of its group', () => {
		expect(toggleInText(['- [ ] a'], 0)).toEqual(['- [x] a']);
		expect(toggleInText(['[] a'], 0)).toEqual(['[x] a']);
		const radios = ['- (x) one', '- ( ) two', '', '- (x) other group'];
		expect(radioGroup(radios, 1)).toEqual([0, 1]);
		expect(toggleInText(radios, 1)).toEqual(['- ( ) one', '- (x) two', '', '- (x) other group']);
		expect(toggleInText(['text'], 0)).toBeNull();
		expect(listLine('- [x] a')).toMatchObject({
			mark: 'check',
			checked: true,
			markAt: 2,
			textAt: 6,
		});
	});
	it('previews marks as controls bound to their source line, a line break as a break', () => {
		const html = renderNote('# asd\n[x] 123\n() 123\n\n- [ ] item');
		expect(html).toContain('<input type="checkbox" data-note-line="2" checked');
		expect(html).toContain('<input type="radio" data-note-line="3"');
		expect(html).toContain('<input type="checkbox" data-note-line="5"');
		expect(html).toContain('<br>');
	});
	it('draws only the images of a note; any other address stays its name', () => {
		const src = 'note-m1abcd/attachments/0b5a3c1e-1111-4222-8333-abcdefabcdef/image.png';
		expect(renderNote(`![Каса "1"](${src})`)).toContain(
			`<button type="button" data-note-image="${src}" aria-label="Каса &quot;1&quot;"><img alt=`
		);
		expect(renderNote('![Каса](https://example.com/a.png)')).toBe('<p>Каса</p>\n');
		expect(renderNote(`![Каса](https://example.com/${src})`)).toBe('<p>Каса</p>\n');
	});
	it('turns L5 and L5-7 of an answer into buttons, not inside code', () => {
		expect(noteLineLinks('<p>L5 і L6-7, але <code>L9</code></p>')).toBe(
			'<p><button type="button" data-note-lines="5-5">L5</button> і <button type="button" data-note-lines="6-7">L6-7</button>, але <code>L9</code></p>'
		);
		expect(noteLineLinks('<p>HTML5 XL5</p>')).toBe('<p>HTML5 XL5</p>');
	});
	it('marks a heading line by its level: the first three a size each, deeper ones a plain heading', () => {
		expect(marksOf('# One\n## Two\n### Three\n#### Four\n###### Six')).toEqual([
			['# One', 'cm-note-heading cm-note-h1'],
			['## Two', 'cm-note-heading cm-note-h2'],
			['### Three', 'cm-note-heading cm-note-h3'],
			['#### Four', 'cm-note-heading'],
			['###### Six', 'cm-note-heading'],
		]);
	});
	it('marks no heading without a space after the hashes, past six of them, or inside fenced code', () => {
		const marks = marksOf('#tag\n####### seven\n```\n# comment\n```\ntext');
		expect(marks.filter(([, cls]) => cls.includes('cm-note-heading'))).toEqual([]);
		expect(marks.filter(([, cls]) => cls === 'cm-note-fence')).toHaveLength(3);
	});
});
