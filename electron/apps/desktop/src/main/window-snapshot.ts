import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import {
	BrowserWindow,
	desktopCapturer,
	nativeImage,
	screen,
	shell,
	systemPreferences,
} from 'electron';
import type { WindowSnapshotAccess } from '@brigadir/core';
import { fittedPng } from './paste-attachment';

const run = promisify(execFile);
/** One window of another app as a picture; `name` — the app's (macOS) or the window's. */
export type WindowPicture = { name: string; png: Buffer };
export type WindowCapture = WindowPicture | 'denied' | 'empty';

/** spec/composer#window-snapshot: macOS asks for Screen Recording; the other systems have no such permission. */
export function snapshotAccess(): WindowSnapshotAccess {
	if (process.platform !== 'darwin') return 'notNeeded';
	return systemPreferences.getMediaAccessStatus('screen') === 'granted' ? 'granted' : 'denied';
}
/** Asks macOS for the permission: the first request shows its dialog and puts Brigadir in the list of System Settings. */
export async function requestSnapshotAccess() {
	if (snapshotAccess() !== 'denied') return;
	await desktopCapturer
		.getSources({ types: ['window'], thumbnailSize: { width: 1, height: 1 } })
		.catch(() => []);
}
export const openSnapshotAccess = () =>
	shell.openExternal(
		'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture'
	);

type ListedWindow = {
	id: number;
	pid: number;
	app: string;
	layer: number;
	alpha: number;
	width: number;
	height: number;
};
/** The windows on screen, front to back, as CoreGraphics lists them. */
const windowList = `ObjC.import('CoreGraphics');
const list = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo(17, 0))) || [];
JSON.stringify(list.map((w) => ({ id: w.kCGWindowNumber, pid: w.kCGWindowOwnerPID, app: w.kCGWindowOwnerName || '', layer: w.kCGWindowLayer, alpha: w.kCGWindowAlpha, width: w.kCGWindowBounds.Width, height: w.kCGWindowBounds.Height })));`;
/** The front ordinary window of another app: no menu bar, Dock, panels above the windows or invisible helper windows. */
export function frontWindow(windows: readonly ListedWindow[], own: number) {
	return (
		windows.find(
			(item) =>
				item.layer === 0 &&
				item.pid !== own &&
				item.alpha > 0 &&
				item.width >= 60 &&
				item.height >= 60
		) ?? null
	);
}
async function macWindow(): Promise<WindowCapture> {
	if (snapshotAccess() === 'denied') return 'denied';
	const { stdout } = await run('/usr/bin/osascript', ['-l', 'JavaScript', '-e', windowList], {
			timeout: 5000,
			maxBuffer: 4 * 1024 * 1024,
		}),
		front = frontWindow(JSON.parse(stdout) as ListedWindow[], process.pid);
	if (!front) return 'empty';
	const dir = await mkdtemp(join(tmpdir(), 'brigadir-window-'));
	try {
		const file = join(dir, 'window.png');
		// No sound and no shadow around the window.
		await run('/usr/sbin/screencapture', ['-x', '-o', '-l', String(front.id), file], {
			timeout: 5000,
		});
		const image = nativeImage.createFromBuffer(await readFile(file));
		return image.isEmpty() ? 'empty' : { name: front.app, png: fittedPng(image) };
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}
/** Windows and Linux list the windows front to back; Brigadir's own are left out. */
async function listedWindow(): Promise<WindowCapture> {
	const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()),
		sources = await desktopCapturer.getSources({
			types: ['window'],
			thumbnailSize: {
				width: Math.round(display.size.width * display.scaleFactor),
				height: Math.round(display.size.height * display.scaleFactor),
			},
		}),
		own = new Set(BrowserWindow.getAllWindows().map((item) => item.getMediaSourceId())),
		front = sources.find(
			(item) => !own.has(item.id) && !item.id.endsWith(':1') && !item.thumbnail.isEmpty()
		);
	return front ? { name: front.name, png: fittedPng(front.thumbnail) } : 'empty';
}
export const captureWindow = () => (process.platform === 'darwin' ? macWindow() : listedWindow());

/**
 * spec/composer#window-snapshot: the system-wide key takes the picture before Brigadir comes to the front, so the window is still where the person sees it;
 * the composer then asks for the picture held here. From the menu nothing is held and the picture is taken when asked.
 */
const heldFor = 30_000;
export class WindowSnapshots {
	private held: Promise<WindowCapture> | null = null;
	private heldAt = 0;
	constructor(private readonly capture: () => Promise<WindowCapture> = captureWindow) {}
	hold() {
		const held = this.capture();
		this.held = held;
		this.heldAt = Date.now();
		return held.then(
			() => {},
			() => {}
		);
	}
	take() {
		// One nobody asked for is not handed over later as a new picture.
		const held = this.held && Date.now() - this.heldAt < heldFor ? this.held : this.capture();
		this.held = null;
		return held;
	}
	drop() {
		this.held = null;
	}
}
/** An attachment's name from an app's or a window's: one line, no path separators. */
export const snapshotName = (name: string, fallback: string) =>
	[
		...name
			.replace(/[\p{Cc}/\\:]+/gu, ' ')
			.replace(/\s+/g, ' ')
			.trim(),
	]
		.slice(0, 60)
		.join('')
		.trim() || fallback;
