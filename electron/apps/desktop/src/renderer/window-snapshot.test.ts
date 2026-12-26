import { expect, it, vi } from 'vitest';
import { snapshotPage, snapshotToNextPage, snapshotToPage } from './window-snapshot';

it('spec/composer#window-snapshot: the open New task page takes the snapshot, a page opened for one takes it at once', () => {
	const first = vi.fn(),
		second = vi.fn();
	expect(snapshotToPage()).toBe(false);
	const leave = snapshotPage(first);
	expect(snapshotToPage()).toBe(true);
	expect(first).toHaveBeenCalledOnce();
	leave();
	expect(snapshotToPage()).toBe(false);
	snapshotToNextPage();
	snapshotPage(second)();
	expect(second).toHaveBeenCalledOnce();
	snapshotPage(first)();
	expect(first).toHaveBeenCalledOnce();
});
