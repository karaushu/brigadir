import { create } from 'zustand';
import {
	attachmentToken,
	isRecord,
	sessionStateOnly,
	type AgentTask,
	type AttachmentInput,
	type BrowserNotePin,
	type TaskKey,
} from '@brigadir/core';
/** spec/browser-and-simulator#page-notes: one element the person picked and what they wrote about it. `node` is main's description, sent to the agent as it is. */
export type PageNote = {
	token: string;
	name: string;
	url: string;
	selector: string;
	node: string;
	text: string;
};
type TabNotes = { notes: PageNote[]; active: string | null; open: boolean };
const none: TabNotes = { notes: [], active: null, open: false };
/** The notes of each browser tab of each task, in memory: they stay while the person looks at another tab or task. */
const useStore = create<{ tabs: Record<string, TabNotes> }>(() => ({ tabs: {} }));
const place = (task: TaskKey, tab: string) => `${task.projectId}/${task.id}/${tab}`;
export const usePageNotes = (task: TaskKey, tab: string) =>
	useStore((state) => state.tabs[place(task, tab)] ?? none);
export const pageNotes = (task: TaskKey, tab: string) =>
	useStore.getState().tabs[place(task, tab)] ?? none;
export function setPageNotes(
	task: TaskKey,
	tab: string,
	change: (state: TabNotes) => Partial<TabNotes>
) {
	useStore.setState((state) => {
		const key = place(task, tab),
			now = state.tabs[key] ?? none;
		return { tabs: { ...state.tabs, [key]: { ...now, ...change(now) } } };
	});
}
/** A pick as main describes it; null for anything else. */
export function pickedNote(node: string, token: string): PageNote | null {
	let value: unknown;
	try {
		value = JSON.parse(node);
	} catch {
		return null;
	}
	if (!isRecord(value) || typeof value.url !== 'string' || typeof value.selector !== 'string')
		return null;
	return {
		token,
		name: typeof value.name === 'string' && value.name ? value.name : value.selector,
		url: value.url,
		selector: value.selector,
		node,
		text: '',
	};
}
export const notePins = ({ notes, active, open }: TabNotes): BrowserNotePin[] =>
	open
		? notes.map((note) => ({
				token: note.token,
				url: note.url,
				selector: note.selector,
				active: note.token === active,
			}))
		: [];
/** The elements for the agent (English, rule 12); the numbers are those of the message and of the frames on the screenshot. */
export function notesContext(notes: readonly PageNote[], screenshot: boolean): string {
	return [
		`Elements the person picked on the page in the task's browser. Each number is the number of the person's note in the message${screenshot ? ' and of the frame on the page screenshot' : ''}.`,
		...notes.map((note, index) => `${index + 1}. Selected browser node: ${note.node}`),
	].join('\n\n');
}
/** The message: a numbered list in the person's own words, each line after the element it is about. */
export function notesText(notes: readonly PageNote[], attachments: readonly string[]): string {
	const lines = notes.map((note, index) => {
		const text = note.text.trim().replace(/\n/g, '\n   ');
		return `${index + 1}. ${note.name.replace(/([\\`*_[\]<>])/g, '\\$1')}${text ? `: ${text}` : ''}`;
	});
	return `${attachments.map(attachmentToken).join(' ')}\n\n${lines.join('\n')}`;
}
/**
 * Sends the notes as one message. The agent starts first when it is not running. False: it cannot take a message now (its start waits
 * in the queue), so nothing was sent.
 */
export async function sendNotes(
	task: AgentTask,
	notes: readonly PageNote[],
	inputs: readonly AttachmentInput[]
): Promise<boolean> {
	let session = await window.brigadir.readSession(task, sessionStateOnly);
	if (!session.connected) session = await window.brigadir.startSession(task);
	if (!session.connected || session.queued) return false;
	const ids: string[] = [];
	for (const input of inputs) ids.push((await window.brigadir.createAttachment(task, input)).id);
	await window.brigadir.sendCommand(task, {
		kind: 'prompt',
		text: notesText(notes, ids),
		attachmentIds: ids,
		steer: true,
	});
	return true;
}
