import { compareVersions } from './app-updates';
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
/** The folder of changes that are not released yet. */
export const nextVersion = 'next';
export type ChangeVersion = { version: string; entries: ChangeEntry[] };
/** Files of `changelog/` by path: newest version first; in a version the main changes in their order, then by kind. */
export function changeVersions(files: Record<string, unknown>): ChangeVersion[] {
	const versions = new Map<string, ChangeEntry[]>();
	for (const path of Object.keys(files).sort()) {
		const version = path.split('/').at(-2),
			entry = files[path];
		if (!version || !isChangeEntry(entry)) continue;
		versions.set(version, [...(versions.get(version) ?? []), entry]);
	}
	return [...versions]
		.map(([version, entries]) => ({
			version,
			entries: entries.sort(
				(a, b) =>
					(a.main ?? Infinity) - (b.main ?? Infinity) ||
					changeKinds.indexOf(a.kind) - changeKinds.indexOf(b.kind)
			),
		}))
		.sort((a, b) =>
			a.version === nextVersion
				? -1
				: b.version === nextVersion
					? 1
					: compareVersions(b.version, a.version)
		);
}
/** What this copy of the app has to say about changes since the version the person used before. */
export type WhatsNewState = {
	current: string;
	/** The last version whose changes were shown; null when none was recorded. */
	since: string | null;
	/** The app was updated: the window opens by itself when there is something to show. */
	updated: boolean;
	/** A development build also shows the changes that are not released yet. */
	unreleased: boolean;
};
/** `all` — the menu item: every version up to this one; otherwise only what came after `since`. */
export function whatsNewVersions(versions: ChangeVersion[], state: WhatsNewState, all: boolean) {
	return versions.filter(({ version }) =>
		version === nextVersion
			? state.unreleased && all
			: compareVersions(version, state.current) <= 0 &&
				(all || state.since === null || compareVersions(version, state.since) > 0)
	);
}
