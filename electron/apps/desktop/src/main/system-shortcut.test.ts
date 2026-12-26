import { expect, it, vi } from 'vitest';
import { SystemShortcut, syncSystemShortcuts } from './system-shortcut';

/** The system: one owner per key, `others` hold theirs already. */
function system(...others: string[]) {
	const held = new Map<string, () => void>(others.map((key) => [key, () => {}]));
	return {
		held,
		register: vi.fn((key: string, run: () => void) => {
			if (held.has(key)) return false;
			held.set(key, run);
			return true;
		}),
		unregister: vi.fn((key: string) => void held.delete(key)),
	};
}

it('spec/search-menus-and-commands#system-wide-shortcut: takes the key, keeps it, frees it', () => {
	const keys = system(),
		run = vi.fn(),
		item = new SystemShortcut('voice', run);
	expect(syncSystemShortcuts(keys, [item], () => 'A')).toBe(true);
	keys.held.get('A')!();
	expect(run).toHaveBeenCalledOnce();
	expect(syncSystemShortcuts(keys, [item], () => 'A')).toBe(false);
	expect(keys.register).toHaveBeenCalledOnce();
	expect(syncSystemShortcuts(keys, [item], () => null)).toBe(true);
	expect(keys.held.size).toBe(0);
	expect([item.key, item.taken]).toEqual([null, false]);
});
it('a key another app holds is taken, not an error', () => {
	const item = new SystemShortcut('voice', () => {});
	syncSystemShortcuts(system('A'), [item], () => 'A');
	expect([item.key, item.taken]).toEqual([null, true]);
});
it('two commands trade keys', () => {
	const keys = system(),
		a = new SystemShortcut('a', () => {}),
		b = new SystemShortcut('b', () => {});
	syncSystemShortcuts(keys, [a, b], (command) => (command === 'a' ? 'A' : 'B'));
	syncSystemShortcuts(keys, [a, b], (command) => (command === 'a' ? 'B' : 'A'));
	expect([a.key, a.taken, b.key, b.taken]).toEqual(['B', false, 'A', false]);
});
