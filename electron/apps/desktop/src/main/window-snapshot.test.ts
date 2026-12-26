import { expect, it, vi } from 'vitest';
vi.mock('electron', () => ({}));
import { frontWindow, snapshotName, WindowSnapshots, type WindowCapture } from './window-snapshot';

const item = { id: 1, pid: 7, app: 'Safari', layer: 0, alpha: 1, width: 800, height: 600 };
it('spec/composer#window-snapshot: takes the front ordinary window of another app', () => {
	expect(
		frontWindow(
			[
				{ ...item, id: 1, layer: 25 },
				{ ...item, id: 2, pid: 5 },
				{ ...item, id: 3, alpha: 0 },
				{ ...item, id: 4, height: 1 },
				{ ...item, id: 5 },
				{ ...item, id: 6 },
			],
			5
		)?.id
	).toBe(5);
	expect(frontWindow([{ ...item, pid: 5 }], 5)).toBeNull();
});
it('hands over the picture taken at the key once, then takes a new one', async () => {
	let count = 0;
	const snapshots = new WindowSnapshots(async (): Promise<WindowCapture> => ({
		name: String(++count),
		png: Buffer.alloc(0),
	}));
	await snapshots.hold();
	expect(await snapshots.take()).toMatchObject({ name: '1' });
	expect(await snapshots.take()).toMatchObject({ name: '2' });
	await snapshots.hold();
	snapshots.drop();
	expect(await snapshots.take()).toMatchObject({ name: '4' });
});
it('makes a file-safe name', () => {
	expect(snapshotName('a/b: c\n d', 'Window')).toBe('a b c d');
	expect(snapshotName(' / ', 'Window')).toBe('Window');
	expect(snapshotName('😀'.repeat(80), 'Window')).toBe('😀'.repeat(60));
});
