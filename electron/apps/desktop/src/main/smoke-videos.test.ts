import { mkdtemp, mkdir, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import type { NativeImage } from 'electron';
import type { EventRecord, SessionEvent, SmokeVideoMode } from '@brigadir/core';
import { SessionStore } from '@brigadir/persistence';
import { SmokeVideos, type SmokeSource } from './smoke-videos';

/** A picture whose JPEG is its text. */
const picture = (text: string, width = 2560, height = 1600) => {
	const image = {
		getSize: () => ({ width, height }),
		resize: (size: { width: number; height: number }) => picture(text, size.width, size.height),
		toJPEG: () => Buffer.from(text),
	};
	return image as unknown as NativeImage;
};
vi.mock('electron', () => ({
	nativeImage: { createFromBuffer: (png: Buffer) => picture(png.toString(), 1000, 2000) },
}));
const cleanup: (() => unknown)[] = [];
afterEach(async () => {
	for (const fn of cleanup.splice(0).reverse()) await fn();
});
async function recorder(mode: SmokeVideoMode = 'failed') {
	const root = await mkdtemp(join(tmpdir(), 'brigadir-smoke-video-')),
		store = await SessionStore.at(root),
		repo = join(root, 'repo');
	await mkdir(repo);
	const project = await store.addProject(repo),
		task = await store.createTask(project.id, 'Pay', 'claude'),
		key = { projectId: task.projectId, id: task.id };
	const state = { page: 'one', mode, asked: [] as SmokeSource[] };
	let seq = 0;
	const videos = new SmokeVideos({
		dataDir: root,
		mode: () => state.mode,
		picture: async (_key, source) => {
			state.asked.push(source);
			return source === 'browser'
				? picture(state.page)
				: { device: 'iPhone', png: Buffer.from(state.page) };
		},
	});
	cleanup.push(
		() => rm(root, { recursive: true, force: true }),
		() => videos.close()
	);
	const say = (event: SessionEvent, at = Date.now()) =>
		videos.observe(key, {
			schemaVersion: 1,
			seq: ++seq,
			at: new Date(at).toISOString(),
			event,
		} satisfies EventRecord);
	const report = (result: 'passed' | 'failed', id = 's1') =>
		say({
			kind: 'smoke.reported',
			id,
			steps: [{ step: 'Pay', result, ...(result === 'failed' ? { note: 'No CVC' } : {}) }],
			summary: 'x',
			elapsedMs: 5000,
		});
	const dir = join(await store.taskDir(key), 'smoke');
	return { videos, key, state, say, report, dir, left: () => readdir(dir).catch(() => []) };
}
const started = (id = 's1'): SessionEvent => ({
	kind: 'smoke.started',
	id,
	steps: ['Pay'],
	limitMs: 600_000,
});
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

it('keeps the video of a failed run: each change of the screen, the device the agent went to, its touches', async () => {
	const { videos, key, state, say, report } = await recorder();
	say(started());
	await wait(500);
	state.page = 'two';
	videos.used(key, 'simulator');
	await wait(500);
	videos.tap('iPhone', { x: 0.25, y: 0.5 });
	videos.tap('Pixel', { x: 0.1, y: 0.1 });
	report('failed');
	// Asked at once: the answer waits for the file.
	const video = (await videos.read(key, 's1'))!;
	expect(video).toMatchObject({ durationMs: 5000, width: 1280, height: 1280 });
	expect(video.taps).toMatchObject([{ x: 0.25, y: 0.5 }]);
	expect(video.frames).toHaveLength(2);
	expect(state.asked.length).toBeGreaterThan(2);
	expect(Buffer.from(await videos.frame(key, 's1', 0)).toString()).toBe('one');
	expect(Buffer.from(await videos.frame(key, 's1', 1)).toString()).toBe('two');
	await expect(videos.frame(key, 's1', 2)).rejects.toThrow('No such frame');
});
it('keeps nothing of a run that passed, was dropped or is not recorded; `Always` keeps a passed one', async () => {
	const { videos, key, state, say, report, left } = await recorder();
	say(started());
	await wait(100);
	expect(await left()).toEqual(['s1']);
	report('passed');
	expect(await videos.read(key, 's1')).toBeNull();
	expect(await left()).toEqual([]);
	state.mode = 'always';
	say(started('s2'));
	await wait(100);
	say({ kind: 'smoke.dropped', id: 's2', reason: 'cancelled', elapsedMs: 100 });
	expect(await videos.read(key, 's2')).toBeNull();
	say(started('s3'));
	await wait(100);
	report('passed', 's3');
	expect(await videos.read(key, 's3')).not.toBeNull();
	const before = state.asked.length;
	state.mode = 'never';
	say(started('s4'));
	// Read back from the journal after a restart: not a run that starts now.
	state.mode = 'always';
	say(started('s5'), Date.now() - 120_000);
	await wait(100);
	expect(state.asked.length).toBe(before);
	expect(await left()).toEqual(['s3']);
});
it('deletes at start what a closed app left and videos past two weeks', async () => {
	const { videos, say, report, key, dir, left } = await recorder();
	say(started());
	await wait(100);
	report('failed');
	await videos.read(key, 's1');
	await mkdir(join(dir, 'cut'));
	await writeFile(join(dir, 'cut', 'frames.bin'), 'x');
	await videos.prune();
	expect(await left()).toEqual(['s1']);
	const old = new Date(Date.now() - 15 * 24 * 60 * 60_000);
	await utimes(join(dir, 's1', 'video.json'), old, old);
	await videos.prune();
	expect(await left()).toEqual([]);
});
