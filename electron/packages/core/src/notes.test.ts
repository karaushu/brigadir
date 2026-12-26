import { describe, expect, it } from 'vitest';
import {
	filterNotes,
	noteBrief,
	isNoteId,
	isNoteMeta,
	newNoteId,
	noteGroups,
	noteImageAt,
	noteImages,
	noteImageText,
	withoutNoteImages,
	noteFileName,
	noteTaskLine,
	noteTaskLinkPattern,
	noteTitle,
	withNoteTaskLine,
	type NoteSummary,
} from './notes';
describe('notes (spec/notifications-slack-notes-and-schedules#notes)', () => {
	it('takes the title from the first heading, else the first line with text', () => {
		expect(noteTitle('\n# Checkout після релізу 57\nтекст')).toBe('Checkout після релізу 57');
		expect(noteTitle('Ідеї на **тиждень**\n## Далі')).toBe('Далі');
		expect(noteTitle('\n- [ ] Спитати бекенд\n')).toBe('Спитати бекенд');
		expect(noteTitle('')).toBe('');
		expect(noteTitle(`# ${'x'.repeat(200)}`)).toHaveLength(120);
	});
	it('keeps an image as a Markdown image with its path from the note, and draws no other address', () => {
		const id = '0b5a3c1e-1111-4222-8333-abcdefabcdef',
			text = noteImageText('note-m1abcd', { id, name: 'Pasted [1]' });
		expect(text).toBe(`![Pasted  1](note-m1abcd/attachments/${id}/image.png)`);
		expect(noteImages(`one ${text} two\n${text}\n![x](https://example.com/a.png)`)).toEqual([
			{ note: 'note-m1abcd', id, name: 'Pasted  1' },
		]);
		expect(noteImageAt(`note-m1abcd/attachments/${id}/image.png`)?.id).toBe(id);
		for (const other of [
			'https://example.com/a.png',
			`note-../attachments/${id}/image.png`,
			`note-m1abcd/attachments/${id}/image.png?x`,
			`note-m1abcd/attachments/${id}/image.png) ![](note-m1abcd/attachments/${id}/image.png`,
		])
			expect(noteImageAt(other)).toBeNull();
		expect(withoutNoteImages(`See ${text}`)).toBe('See [Pasted  1]');
		expect(noteTitle(`${text}\nКаса`)).toBe('Каса');
		expect(noteBrief(`# Каса\n${text}\nНе та сума`)).toEqual({ excerpt: 'Не та сума' });
	});
	it('makes ids the store and the IPC accept', () => {
		const id = newNoteId(Date.UTC(2026, 9, 30), () => 0.5);
		expect(isNoteId(id)).toBe(true);
		expect(isNoteId('settings')).toBe(false);
		expect(isNoteId('note-../x')).toBe(false);
	});
	it('reads only a whole meta document', () => {
		expect(isNoteMeta({ schemaVersion: 1, project: null, createdAt: 'x', tasks: [] })).toBe(true);
		expect(isNoteMeta({ schemaVersion: 1, project: 'a b', createdAt: 'x', tasks: [] })).toBe(false);
		expect(isNoteMeta({ schemaVersion: 2, project: null, createdAt: 'x', tasks: [] })).toBe(false);
	});
	it('puts the link back under the selected lines, or at the end, as plain Markdown', () => {
		const line = noteTaskLine('Phone [and] email', 'business', 'phone-checks');
		expect(line).toBe('→ [Phone  and  email](brigadir://task/business/phone-checks)');
		expect(withNoteTaskLine('a\nb\nc', line, 2)).toBe(`a\nb\n${line}\nc`);
		expect(withNoteTaskLine('a\nb\n', line, null)).toBe(`a\nb\n${line}\n`);
		const [match] = [...`x ${line}`.matchAll(noteTaskLinkPattern)];
		expect([match![2], match![3]]).toEqual(['business', 'phone-checks']);
	});
	it('names the copied file after the title, without characters a file name cannot hold', () => {
		expect(noteFileName('# Next.js migration to AppRouter\n\ntext', 'Untitled note')).toBe(
			'Next.js migration to AppRouter.md'
		);
		expect(noteFileName('# a/b: c?*\n', 'Untitled note')).toBe('a b c.md');
		expect(noteFileName('', 'Untitled note')).toBe('Untitled note.md');
		expect(noteFileName('# ...\n', 'Untitled note')).toBe('Untitled note.md');
	});
});

const note = (id: string, title: string, project: string | null = null): NoteSummary => ({
	id,
	title,
	project,
	updatedAt: '2026-12-18T10:00:00.000Z',
	tasks: 0,
	taskKeys: [],
});
const ids = (notes: readonly NoteSummary[]) => notes.map((item) => item.id);
describe('what the list says of a note (spec/notifications-slack-notes-and-schedules#notes-entry)', () => {
	it('counts the checkboxes and names the first open one', () => {
		expect(
			noteBrief(
				'# План\n\nВступ\n\n- [x] Кошик\n- [ ] **Сторінка** [повернень](https://x.dev)\n[] Safari'
			)
		).toEqual({ checks: { done: 1, total: 3 }, excerpt: 'Сторінка повернень' });
	});
	it('takes the first text that is not the title, a heading, a table or code', () => {
		expect(noteBrief('# План\n## Далі\n```\n- [ ] код\n```\n| a |\n---\n1. Перше')).toEqual({
			excerpt: 'Перше',
		});
		expect(noteBrief('Ідеї\n\n(x) одне')).toEqual({ excerpt: 'одне' });
	});
	it('falls back to the text when every checkbox is done', () => {
		expect(noteBrief('# План\nВступ\n- [X] a')).toEqual({
			checks: { done: 1, total: 1 },
			excerpt: 'Вступ',
		});
	});
	it('says nothing of an empty note', () => expect(noteBrief('# Лише назва\n')).toEqual({}));
});
describe('the notes a filter shows (spec/remote-access-and-mobile#phone-notes)', () => {
	const notes = [
		note('note-a', 'Checkout після релізу'),
		note('note-b', 'Ідеї на тиждень', 'p1'),
		note('note-c', ''),
		note('note-d', 'CHECKLIST', 'p2'),
	];
	it('keeps the whole list, in order, for an empty or blank needle', () => {
		for (const needle of ['', '   ', '\t'])
			expect(ids(filterNotes(notes, needle, null))).toEqual([
				'note-a',
				'note-b',
				'note-c',
				'note-d',
			]);
		const all = filterNotes(notes, '', null);
		expect(all).not.toBe(notes);
	});
	it('matches titles at once, whatever the case and the spaces around the needle', () => {
		expect(ids(filterNotes(notes, 'check', null))).toEqual(['note-a', 'note-d']);
		expect(ids(filterNotes(notes, '  ChEcK ', null))).toEqual(['note-a', 'note-d']);
		expect(ids(filterNotes(notes, 'ІДЕЇ', null))).toEqual(['note-b']);
		expect(ids(filterNotes(notes, 'релізу', null))).toEqual(['note-a']);
		expect(ids(filterNotes(notes, 'nothing', null))).toEqual([]);
	});
	it("adds the notes main's text search found for the same needle, keeping the list's order", () => {
		const found = { query: 'check', ids: new Set(['note-c', 'note-b']) };
		expect(ids(filterNotes(notes, 'check', found))).toEqual([
			'note-a',
			'note-b',
			'note-c',
			'note-d',
		]);
		expect(ids(filterNotes(notes, ' CHECK ', found))).toEqual([
			'note-a',
			'note-b',
			'note-c',
			'note-d',
		]);
		// Text matches for a needle without title matches.
		expect(
			ids(filterNotes(notes, 'бекенд', { query: 'бекенд', ids: new Set(['note-c']) }))
		).toEqual(['note-c']);
	});
	it('ignores a search that answered another needle, and ids that are not in the list', () => {
		const stale = { query: 'chec', ids: new Set(['note-b', 'note-c']) };
		expect(ids(filterNotes(notes, 'check', stale))).toEqual(['note-a', 'note-d']);
		expect(ids(filterNotes(notes, 'check', { query: 'check', ids: new Set(['note-zz']) }))).toEqual(
			['note-a', 'note-d']
		);
		// An empty needle shows everything, whatever a search found before.
		expect(ids(filterNotes(notes, '', { query: '', ids: new Set() }))).toHaveLength(4);
	});
});
describe('notes grouped as the sidebar draws them (spec/remote-access-and-mobile#phone-notes)', () => {
	const projects = [
		{ id: 'p1', name: 'One' },
		{ id: 'p2', name: 'Two' },
		{ id: 'p3', name: 'Three' },
	];
	it('puts No project first, then the projects in the given order, dropping empty groups', () => {
		const notes = [
			note('note-1', 'a', 'p2'),
			note('note-2', 'b'),
			note('note-3', 'c', 'p1'),
			note('note-4', 'd', 'p2'),
			note('note-5', 'e'),
		];
		const groups = noteGroups(notes, projects);
		expect(groups.map((group) => group.id)).toEqual(['', 'p1', 'p2']);
		expect(groups[0]!.project).toBeNull();
		expect(groups[1]!.project).toBe(projects[0]);
		expect(groups[2]!.project).toBe(projects[1]);
		expect(groups.map((group) => ids(group.notes))).toEqual([
			['note-2', 'note-5'],
			['note-3'],
			['note-1', 'note-4'],
		]);
	});
	it('counts a note whose project is not in the workspace as one without a project', () => {
		const groups = noteGroups(
			[note('note-1', 'a', 'gone'), note('note-2', 'b', 'p3'), note('note-3', 'c')],
			projects
		);
		expect(groups.map((group) => [group.id, ids(group.notes)])).toEqual([
			['', ['note-1', 'note-3']],
			['p3', ['note-2']],
		]);
	});
	it('leaves out the No project group when every note has a known project, and gives nothing for no notes', () => {
		const groups = noteGroups([note('note-1', 'a', 'p3'), note('note-2', 'b', 'p1')], projects);
		expect(groups.map((group) => group.id)).toEqual(['p1', 'p3']);
		expect(noteGroups([], projects)).toEqual([]);
		expect(noteGroups([note('note-1', 'a', 'p1')], [])).toEqual([
			{ id: '', project: null, notes: [note('note-1', 'a', 'p1')] },
		]);
	});
	it('places every note exactly once', () => {
		const notes = [
			note('note-1', 'a', 'p1'),
			note('note-2', 'b', 'x'),
			note('note-3', 'c'),
			note('note-4', 'd', 'p3'),
		];
		const placed = noteGroups(notes, projects).flatMap((group) => ids(group.notes));
		expect(placed.sort()).toEqual(ids(notes).sort());
	});
});
