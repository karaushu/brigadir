import type { PanelTab as WindowTab } from '@brigadir/core';

/** spec/task-window-workspace#layout-switch: the panel (Status · Files · Changes, and a pull request's page) — its tabs stand in its own header, its switch is the third of Layout. */
export type PanelTab = 'status' | WindowTab;
/** ⇧⌘E / ⇧⌘D / ⇧⌘P: open the panel on that tab; the same key again while it shows that tab hides the panel. */
export function panelShortcut(
	current: { panel: PanelTab; shown: boolean },
	value: PanelTab
): { panel: PanelTab; panelShown: boolean } {
	return { panel: value, panelShown: !(current.shown && current.panel === value) };
}
/**
 * spec/task-window#panel-status: a task in review or completed (`opensOnStatus`) opens the panel on Status, once while the app is open. The
 * panel stays hidden for a person who hid it on Status, and on PR when something led to a pull request.
 */
export function opensStatus(current: {
	panel: PanelTab;
	panelShown: boolean;
	statusOpened: boolean;
}): boolean {
	return (
		!current.statusOpened &&
		(current.panelShown ? current.panel !== 'prs' : current.panel !== 'status')
	);
}
/** spec/task-window-workspace#layout-switch: anything that puts a document on screen (a new tab, another active tab, a diff or a file chosen as the surface)
 *  shows the work area first; a patch that sets the switch itself decides. */
export function opensEditor(
	patch: {
		workShown?: boolean;
		documents?: readonly unknown[];
		activeDocument?: string | null;
		surface?: 'chat' | 'diff' | 'editor';
	},
	documentCount: number
): boolean {
	if ('workShown' in patch) return false;
	return (
		(patch.documents !== undefined && patch.documents.length > documentCount) ||
		typeof patch.activeDocument === 'string' ||
		patch.surface === 'diff' ||
		patch.surface === 'editor'
	);
}
