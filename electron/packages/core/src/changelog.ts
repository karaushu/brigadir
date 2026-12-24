import { isRecord } from './workspace';
/** spec/architecture-and-platform#changelog: one change of a version, as a file of `electron/changelog/` holds it. */
export type ChangeKind = 'new' | 'improved' | 'fixed';
export type ChangeText = { title: string; text: string };
export type ChangeEntry = {
	kind: ChangeKind;
	/** The place, from 1, among the few changes that define the version. */
	main?: number;
	/** A `GlyphName` of the renderer. */
	glyph: string;
	en: ChangeText;
	uk: ChangeText;
};
export const changeKinds: readonly ChangeKind[] = ['new', 'improved', 'fixed'];
export const changeTitleMax = 50;
export const changeTextMax = 160;
const isText = (value: unknown): value is ChangeText =>
	isRecord(value) &&
	Object.keys(value).every((key) => key === 'title' || key === 'text') &&
	typeof value.title === 'string' &&
	value.title.length > 0 &&
	value.title.length <= changeTitleMax &&
	!value.title.endsWith('.') &&
	typeof value.text === 'string' &&
	value.text.length <= changeTextMax &&
	value.text.endsWith('.');
export function isChangeEntry(value: unknown): value is ChangeEntry {
	return (
		isRecord(value) &&
		Object.keys(value).every((key) => ['kind', 'main', 'glyph', 'en', 'uk'].includes(key)) &&
		changeKinds.includes(value.kind as ChangeKind) &&
		(value.main === undefined || (Number.isSafeInteger(value.main) && Number(value.main) >= 1)) &&
		typeof value.glyph === 'string' &&
		isText(value.en) &&
		isText(value.uk)
	);
}
