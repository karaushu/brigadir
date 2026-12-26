import type { globalShortcut } from 'electron';
/**
 * spec/search-menus-and-commands#system-wide-shortcut: a menu command's key as the system holds it for Brigadir while its module is on — `taken` when another
 * app holds it; the menu item then keeps the key for the app's own window.
 */
export class SystemShortcut {
	key: string | null = null;
	taken = false;
	private wanted: string | null = null;
	constructor(
		readonly command: string,
		private readonly run: () => void
	) {}
	/** Frees the key held unless it is still the wanted one. */
	release(shortcuts: Pick<typeof globalShortcut, 'unregister'>, wanted: string | null) {
		this.wanted = wanted;
		if (this.key && this.key !== wanted) {
			shortcuts.unregister(this.key);
			this.key = null;
		}
		this.taken = false;
	}
	take(shortcuts: Pick<typeof globalShortcut, 'register'>) {
		if (!this.wanted || this.key) return;
		try {
			if (shortcuts.register(this.wanted, this.run)) this.key = this.wanted;
		} catch {
			// An accelerator the system cannot register reads as taken.
		}
		this.taken = !this.key;
	}
}
/** Every key is freed before one is taken, so two commands can trade keys. True when something changed for the menu. */
export function syncSystemShortcuts(
	shortcuts: Pick<typeof globalShortcut, 'register' | 'unregister'>,
	items: readonly SystemShortcut[],
	wanted: (command: string) => string | null
) {
	const state = () => JSON.stringify(items.map(({ key, taken }) => [key, taken])),
		before = state();
	for (const item of items) item.release(shortcuts, wanted(item.command));
	for (const item of items) item.take(shortcuts);
	return state() !== before;
}
