import { useLayoutEffect, type RefObject } from 'react';
import { noteImageAt, type NoteImage } from '@brigadir/core';
/** The last pictures read: the preview is rendered anew on each edit and takes them from here, so nothing blinks. */
const kept = new Map<string, Promise<string | null> | string>();
const KEPT = 40;
/** spec/notifications-slack-notes-and-schedules#note-images: the picture as an address for `<img>`; null when its file is gone or changed. */
export function loadNoteImage(image: Pick<NoteImage, 'note' | 'id'>) {
	const key = `${image.note}/${image.id}`,
		known = kept.get(key);
	if (known !== undefined) return known;
	const read = window.brigadir
		.readAttachment({ chat: 'note', id: image.note }, image.id)
		.then((input) => {
			if (input.kind !== 'image') throw new Error('Not an image');
			const src = `data:${input.mimeType};base64,${input.data}`;
			kept.set(key, src);
			return src;
		});
	const result = read.catch(() => {
		// Tried again the next time it is drawn: the machine may have been away.
		kept.delete(key);
		return null;
	});
	kept.set(key, result);
	if (kept.size > KEPT) kept.delete(kept.keys().next().value!);
	return result;
}
/** Fills one drawn picture; `data-failed` shows its name in place of it. */
export function fillNoteImage(img: HTMLImageElement, image: Pick<NoteImage, 'note' | 'id'>) {
	const source = loadNoteImage(image);
	if (typeof source === 'string') {
		img.src = source;
		return;
	}
	void source.then((src) => {
		if (src) img.src = src;
		else img.parentElement?.setAttribute('data-failed', '');
	});
}
/** The images of a rendered note (`renderNote`), filled after each render of its HTML. */
export function useNoteImages(root: RefObject<HTMLElement | null>, html: string) {
	useLayoutEffect(() => {
		for (const img of root.current?.querySelectorAll<HTMLImageElement>('[data-note-image] > img') ??
			[]) {
			const image = drawnNoteImage(img);
			if (image && !img.src) fillNoteImage(img, image);
		}
	}, [root, html]);
}
/** The note image an element of the preview or the editor belongs to. */
export function drawnNoteImage(target: Element): NoteImage | null {
	const box = target.closest<HTMLElement>('[data-note-image]');
	return box ? noteImageAt(box.dataset.noteImage!, box.querySelector('img')?.alt ?? '') : null;
}
