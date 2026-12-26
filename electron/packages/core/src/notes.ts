import { isId, isRecord } from './workspace';
import type { PromptAttachment } from './attachments';
/**
 * spec/notifications-slack-notes-and-schedules#notes: a note is a plain Markdown file in `~/.brigadir/notes/<id>.md`; beside it `<id>.json` keeps what the file does
 * not — its project (or none), the tasks made from it and the agent session of its chat. The id never changes: the title
 * is the note's first heading and may change with every edit.
 */
export type NoteTaskLink = { taskId: string; projectId: string };
export type NoteMeta = {
	schemaVersion: 1;
	project: string | null;
	createdAt: string;
	tasks: NoteTaskLink[];
};
/** One row of the notes list. `title` is empty when the note has no text yet — the UI shows `Untitled note`. */
export type NoteChecks = { done: number; total: number };
export type NoteSummary = {
	id: string;
	title: string;
	project: string | null;
	updatedAt: string;
	tasks: number;
	/** The tasks made from the note, `<projectId>/<taskId>`: a task shows «From the note» by them (spec/notifications-slack-notes-and-schedules#notes). */
	taskKeys: string[];
	/** The note's checkboxes, when it has any (spec/notifications-slack-notes-and-schedules#notes-entry). */
	checks?: NoteChecks;
	/** One line of the note under its title in the list: the first open checkbox, else the first text. */
	excerpt?: string;
	/** Over `noteMaxBytes`, written outside the app: listed, titled from its start, not opened (spec/notifications-slack-notes-and-schedules#note-file). */
	tooLarge?: true;
};
export type NoteDocument = NoteSummary & { text: string; createdAt: string };
/** What changed, so a window re-reads the list or the one note it shows. `id` null — the list as a whole. */
export type NotesChange = { id: string | null; kind: 'created' | 'written' | 'deleted' | 'meta' };
/** Notes stay small: the agent gets the whole text with each message (spec/notifications-slack-notes-and-schedules#notes). */
export const noteMaxBytes = 512 * 1024;
export const isNoteId = (value: unknown): value is string =>
	isId(value) && String(value).startsWith('note-');
export function newNoteId(now = Date.now(), random = Math.random) {
	return `note-${now.toString(36)}${Math.floor(random() * 36 ** 4)
		.toString(36)
		.padStart(4, '0')}`;
}
/**
 * spec/notifications-slack-notes-and-schedules#note-images: an image pasted into a note is an attachment of that note, and the text holds a plain
 * Markdown image with its path from the note's file: `![Pasted image](<note>/attachments/<id>/image.png)`.
 */
export type NoteImage = { note: string; id: string; name: string };
export const noteImagePattern =
	/!\[([^\]\n]*)\]\((note-[\w-]{1,123})\/attachments\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/image\.png\)/g;
export function noteImageText(note: string, image: Pick<PromptAttachment, 'id' | 'name'>) {
	const name = image.name.replace(/[[\]\n\r]/g, ' ').trim();
	return `![${name}](${note}/attachments/${image.id}/image.png)`;
}
/** The note's image behind a Markdown image's address; null for any other address, which is never loaded. */
export function noteImageAt(src: string, name = ''): NoteImage | null {
	const [match] = `![](${src})`.matchAll(noteImagePattern);
	return match?.[0].length === src.length + 5 ? { note: match[2]!, id: match[3]!, name } : null;
}
/** The images of a text, each once, in its order. */
export function noteImages(text: string): NoteImage[] {
	const images = new Map<string, NoteImage>();
	for (const [, name = '', note = '', id = ''] of text.matchAll(noteImagePattern))
		if (!images.has(id)) images.set(id, { note, id, name });
	return [...images.values()];
}
/** The text for a task, where the images go along as attachments: each one's name in place of its address. */
export const withoutNoteImages = (text: string) => text.replace(noteImagePattern, '[$1]');
/** The first Markdown heading, else the first line with text; without Markdown marks, at most 120 characters. */
export function noteTitle(text: string): string {
	const lines = text
		.replace(noteImagePattern, '')
		.split('\n')
		.map((line) => line.trim());
	const line = lines.find((l) => /^#{1,6}\s+\S/.test(l)) ?? lines.find((l) => l.length > 0) ?? '';
	const plain = line
		.replace(/^#{1,6}\s+/, '')
		.replace(/^[-*+]\s+(\[[ xX]\]\s+)?/, '')
		.replace(/[*_`]/g, '')
		.trim();
	return plain.length > 120 ? `${plain.slice(0, 119)}…` : plain;
}
const plainLine = (line: string) =>
	line
		.replace(/^\s*(?:#{1,6}|>|[-*+]|\d{1,9}[.)])\s+/, '')
		.replace(/^\([ xX]?\)\s+/, '')
		.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
		.replace(/[*_`]/g, '')
		.trim();
/**
 * spec/notifications-slack-notes-and-schedules#notes-entry: what the list says of a note — its checkboxes done and in all, and one line: the
 * first open checkbox, else the first text that is not the title, a heading or code.
 */
export function noteBrief(text: string): { checks?: NoteChecks; excerpt?: string } {
	const title = noteTitle(text);
	let done = 0,
		total = 0,
		fenced = false,
		open = '',
		first = '';
	for (const line of text.replace(noteImagePattern, '').split('\n')) {
		if (/^\s*(```|~~~)/.test(line)) {
			fenced = !fenced;
			continue;
		}
		if (fenced) continue;
		const check = /^\s*(?:(?:[-*+]|\d{1,9}[.)])\s+)?\[([ xX]?)\](?:\s+(.*))?$/.exec(line);
		if (check) {
			total++;
			if (/x/i.test(check[1]!)) done++;
			else open ||= plainLine(check[2] ?? '');
		} else if (!first && !/^\s*#{1,6}\s/.test(line) && !/^\s*(\||-{3,}\s*$)/.test(line)) {
			const plain = plainLine(line);
			if (plain && plain !== title) first = plain;
		}
	}
	const excerpt = (open || first).slice(0, 160);
	return { ...(total && { checks: { done, total } }), ...(excerpt && { excerpt }) };
}
/** `Copy as file` (spec/notifications-slack-notes-and-schedules#note-file): the note's title as a file name that every system can hold. */
export function noteFileName(text: string, untitled: string): string {
	const name = noteTitle(text)
		.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
		.replace(/\s+/g, ' ')
		.replace(/^[\s.]+|[\s.]+$/g, '')
		.slice(0, 100)
		.trim();
	return `${name || untitled}.md`;
}
export function isNoteTaskLink(value: unknown): value is NoteTaskLink {
	return isRecord(value) && isId(value.taskId) && isId(value.projectId);
}
export function isNoteMeta(value: unknown): value is NoteMeta {
	return (
		isRecord(value) &&
		value.schemaVersion === 1 &&
		(value.project === null || isId(value.project)) &&
		typeof value.createdAt === 'string' &&
		Array.isArray(value.tasks) &&
		value.tasks.every(isNoteTaskLink)
	);
}
/** Characters, not bytes: core has no encoder, and the store checks bytes on write. */
export const isNoteText = (value: unknown): value is string =>
	typeof value === 'string' && value.length <= noteMaxBytes;
/**
 * spec/notifications-slack-notes-and-schedules#notes: the link back is plain Markdown in the note — `→ [<task title>](brigadir://task/<project>/<task>)` on its
 * own line; the editor and the preview draw it as a chip with the task's live state.
 */
export function noteTaskLine(title: string, projectId: string, taskId: string) {
	const text = title.replace(/[[\]\n\r]/g, ' ').trim() || taskId;
	return `→ [${text}](brigadir://task/${projectId}/${taskId})`;
}
export const noteTaskLinkPattern =
	/→ \[([^\]\n]*)\]\(brigadir:\/\/task\/([a-zA-Z0-9][\w-]{0,127})\/([a-zA-Z0-9][\w-]{0,127})\)/g;
/** The text with the link put under line `after` (1-based; past the end or null — at the end). */
export function withNoteTaskLine(text: string, line: string, after: number | null) {
	const lines = text.split('\n');
	const at = after === null ? lines.length : Math.min(Math.max(after, 0), lines.length);
	if (after === null && lines.at(-1) === '') lines.splice(lines.length - 1, 0, line);
	else lines.splice(at, 0, line);
	return lines.join('\n');
}
/**
 * spec/notifications-slack-notes-and-schedules#notes-entry, spec/remote-access-and-mobile#phone-notes: the notes a filter shows — a title matches at once, and `found`
 * (main's search of the texts for that same needle) adds the notes whose text matches.
 */
export function filterNotes(
	notes: readonly NoteSummary[],
	needle: string,
	found: { query: string; ids: ReadonlySet<string> } | null
): NoteSummary[] {
	const query = needle.trim().toLowerCase();
	if (!query) return [...notes];
	return notes.filter(
		(note) =>
			note.title.toLowerCase().includes(query) || (found?.query === query && found.ids.has(note.id))
	);
}
/**
 * The notes grouped as the sidebar draws them: `No project` first (`project` null — also a note whose project is not in the
 * workspace), then each project with notes in the workspace's order. Empty groups are left out.
 */
export function noteGroups<P extends { id: string }>(
	notes: readonly NoteSummary[],
	projects: readonly P[]
): { id: string; project: P | null; notes: NoteSummary[] }[] {
	const known = new Set(projects.map((project) => project.id));
	const group = (note: NoteSummary) =>
		note.project && known.has(note.project) ? note.project : '';
	return [
		{ id: '', project: null as P | null },
		...projects.map((project) => ({ id: project.id, project })),
	]
		.map((item) => ({ ...item, notes: notes.filter((note) => group(note) === item.id) }))
		.filter((item) => item.notes.length > 0);
}
