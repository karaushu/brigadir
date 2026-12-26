import { createHash } from 'node:crypto';
import { mkdir, open, readdir, rm, stat, writeFile, type FileHandle } from 'node:fs/promises';
import { join } from 'node:path';
import { nativeImage, type NativeImage } from 'electron';
import {
	isRecord,
	smokeCounts,
	type EventRecord,
	type SmokeVideo,
	type SmokeVideoMode,
	type TaskKey,
} from '@brigadir/core';
import { jsonText, readDocument, safePath, SessionStore } from '@brigadir/persistence';

export type SmokeSource = 'browser' | 'simulator';
type Picture = NativeImage | { device: string; png: Buffer };
/** How often a picture is taken; a screen that did not change adds nothing to the file. */
const paceMs = { browser: 350, simulator: 500 },
	/** Past `softBytes` a long run of a moving screen goes on with a picture every two seconds. */
	slowPaceMs = 2000,
	softBytes = 60 * 1024 * 1024,
	/** The longer side of a picture. */
	maxSide = 1280,
	quality = 70,
	maxTaps = 2000,
	/** Longer than any limit: a run that never said how it ended. */
	maxMs = 90 * 60_000,
	/** A `smoke.started` read back from the journal is not a run that starts now. */
	freshMs = 30_000,
	keepMs = 14 * 24 * 60 * 60_000;
const framesFile = 'frames.bin',
	indexFile = 'video.json';
type Index = Omit<SmokeVideo, 'frames'> & {
	frames: [at: number, offset: number, length: number][];
};
type Recording = {
	key: TaskKey;
	id: string;
	startedAt: number;
	dir: string;
	source: SmokeSource;
	device: string | null;
	file: FileHandle | null;
	size: number;
	last: string;
	index: Index;
	timer: ReturnType<typeof setTimeout> | null;
	/** The picture being taken now: the end of the run waits for it. */
	taking: Promise<void>;
	ended: boolean;
};
const whole = (value: unknown): value is number =>
	Number.isSafeInteger(value) && Number(value) >= 0;
const share = (value: unknown): value is number =>
	typeof value === 'number' && value >= 0 && value <= 1;
function isIndex(value: unknown): value is Index {
	return (
		isRecord(value) &&
		whole(value.durationMs) &&
		whole(value.width) &&
		whole(value.height) &&
		Array.isArray(value.frames) &&
		value.frames.length > 0 &&
		value.frames.every((item) => Array.isArray(item) && item.length === 3 && item.every(whole)) &&
		Array.isArray(value.taps) &&
		value.taps.every((item) => isRecord(item) && whole(item.at) && share(item.x) && share(item.y))
	);
}
/**
 * spec/smoke-run#video: records a task's smoke run while its host runs it — JPEG frames of the page or the device the agent used last, appended to
 * one file — and keeps or deletes them by the setting when the report comes.
 */
export class SmokeVideos {
	private recordings = new Map<string, Recording>();
	/** What the end of each run still writes: a card that asks at once waits for it. */
	private endings = new Map<string, Promise<void>>();
	private indexes = new Map<string, Index>();
	private pruner: ReturnType<typeof setInterval> | null = null;
	constructor(
		private deps: {
			dataDir: string | undefined;
			mode(): SmokeVideoMode;
			picture(key: TaskKey, source: SmokeSource): Promise<Picture | null>;
			now?(): number;
		}
	) {}
	private now() {
		return this.deps.now?.() ?? Date.now();
	}
	private async dir(key: TaskKey, id: string) {
		const store = await SessionStore.at(this.deps.dataDir);
		return safePath(await store.taskDir(key), 'smoke', id);
	}
	/** The journal of every task the app follows. */
	observe(key: TaskKey, record: EventRecord) {
		const event = record.event,
			name = `${key.projectId}/${key.id}`,
			current = this.recordings.get(name);
		if (event.kind === 'smoke.started') {
			const startedAt = Date.parse(record.at);
			if (current?.id === event.id || !(Math.abs(this.now() - startedAt) < freshMs)) return;
			if (current) this.end(name, current, null);
			if (this.deps.mode() !== 'never') this.start(name, key, event.id, startedAt);
			return;
		}
		if (!current || !('id' in event) || event.id !== current.id) return;
		// From the limit to the report the agent sees nothing new.
		if (event.kind === 'smoke.stopped') this.pause(current);
		else if (event.kind === 'smoke.dropped') this.end(name, current, null);
		else if (event.kind === 'smoke.reported') {
			const mode = this.deps.mode(),
				keep = mode === 'always' || (mode === 'failed' && smokeCounts(event.steps).failed > 0);
			this.end(name, current, keep ? event.elapsedMs : null);
		}
	}
	/** The agent used a browser or a simulator tool. */
	used(key: TaskKey, source: SmokeSource) {
		const recording = this.recordings.get(`${key.projectId}/${key.id}`);
		if (recording) recording.source = source;
	}
	/** The agent's touch on a device, `x` and `y` as shares of the upright screen. */
	tap(device: string, point: { x: number; y: number }) {
		for (const { ended, device: shown, index, startedAt } of this.recordings.values())
			if (
				!ended &&
				shown === device &&
				index.taps.length < maxTaps &&
				share(point.x) &&
				share(point.y)
			)
				index.taps.push({ at: Math.max(0, this.now() - startedAt), x: point.x, y: point.y });
	}
	private start(name: string, key: TaskKey, id: string, startedAt: number) {
		const recording: Recording = {
			key,
			id,
			startedAt,
			dir: '',
			source: 'browser',
			device: null,
			file: null,
			size: 0,
			last: '',
			index: { durationMs: 0, width: 0, height: 0, frames: [], taps: [] },
			timer: null,
			taking: Promise.resolve(),
			ended: false,
		};
		this.recordings.set(name, recording);
		this.next(name, recording, 0);
	}
	private next(name: string, recording: Recording, ms: number) {
		recording.timer = setTimeout(() => {
			recording.timer = null;
			if (this.now() - recording.startedAt > maxMs) return this.end(name, recording, null);
			// A picture that fails (the page closed, the device busy) is one picture less.
			recording.taking = this.take(recording)
				.catch(() => {})
				.then(() => {
					if (!recording.ended)
						this.next(
							name,
							recording,
							recording.size > softBytes ? slowPaceMs : paceMs[recording.source]
						);
				});
		}, ms);
		recording.timer.unref?.();
	}
	private async take(recording: Recording) {
		const at = Math.max(0, this.now() - recording.startedAt),
			picture = await this.deps.picture(recording.key, recording.source);
		if (!picture) return;
		const image = 'png' in picture ? nativeImage.createFromBuffer(picture.png) : picture;
		recording.device = 'png' in picture ? picture.device : null;
		const size = image.getSize();
		if (!size.width || !size.height) return;
		const share = Math.min(1, maxSide / Math.max(size.width, size.height)),
			small = image.resize({
				width: Math.max(1, Math.round(size.width * share)),
				height: Math.max(1, Math.round(size.height * share)),
			}),
			data = small.toJPEG(quality),
			hash = createHash('sha1').update(data).digest('hex');
		if (hash === recording.last) return;
		recording.last = hash;
		if (!recording.file) {
			recording.dir = await this.dir(recording.key, recording.id);
			await mkdir(recording.dir, { recursive: true, mode: 0o700 });
			recording.file = await open(join(recording.dir, framesFile), 'w', 0o600);
		}
		await recording.file.write(data, 0, data.length, recording.size);
		const { index } = recording,
			drawn = small.getSize();
		index.frames.push([at, recording.size, data.length]);
		index.width = Math.max(index.width, drawn.width);
		index.height = Math.max(index.height, drawn.height);
		recording.size += data.length;
	}
	private pause(recording: Recording) {
		recording.ended = true;
		if (recording.timer) clearTimeout(recording.timer);
		recording.timer = null;
	}
	/** `durationMs`: the run's time when its video stays; null deletes what was recorded. */
	private end(name: string, recording: Recording, durationMs: number | null) {
		this.pause(recording);
		if (this.recordings.get(name) === recording) this.recordings.delete(name);
		const work = (async () => {
			await recording.taking;
			await recording.file?.close();
			if (!recording.dir) return;
			if (durationMs === null) return rm(recording.dir, { recursive: true, force: true });
			const { index } = recording;
			index.durationMs = Math.max(Math.round(durationMs), index.frames.at(-1)?.[0] ?? 0);
			await writeFile(join(recording.dir, indexFile), jsonText({ schemaVersion: 1, ...index }), {
				mode: 0o600,
			});
		})().catch(() => {});
		this.endings.set(recording.id, work);
		void work.then(() => this.endings.delete(recording.id));
	}
	private async index(key: TaskKey, id: string): Promise<Index | null> {
		await this.endings.get(id);
		const known = this.indexes.get(id);
		if (known) return known;
		const doc = await readDocument(join(await this.dir(key, id), indexFile)).catch(() => null);
		if (!isIndex(doc)) return null;
		this.indexes.set(id, doc);
		while (this.indexes.size > 20) this.indexes.delete(this.indexes.keys().next().value!);
		return doc;
	}
	async read(key: TaskKey, id: string): Promise<SmokeVideo | null> {
		const index = await this.index(key, id);
		return (
			index && {
				durationMs: index.durationMs,
				width: index.width,
				height: index.height,
				frames: index.frames.map(([at]) => at),
				taps: index.taps.map(({ at, x, y }) => ({ at, x, y })),
			}
		);
	}
	async frame(key: TaskKey, id: string, frame: number): Promise<Uint8Array> {
		const found = (await this.index(key, id))?.frames[frame];
		if (!found) throw new Error('No such frame');
		const [, offset, length] = found,
			data = Buffer.alloc(length),
			file = await open(join(await this.dir(key, id), framesFile), 'r');
		try {
			const { bytesRead } = await file.read(data, 0, length, offset);
			if (bytesRead !== length) throw new Error('The video is cut short');
		} finally {
			await file.close();
		}
		return new Uint8Array(data);
	}
	/** After the app started and once a day: videos past two weeks, and what a run left when the app closed under it. */
	begin() {
		void this.prune().catch(() => {});
		this.pruner = setInterval(() => void this.prune().catch(() => {}), 24 * 60 * 60_000);
		this.pruner.unref?.();
	}
	async prune() {
		const root = (await SessionStore.at(this.deps.dataDir)).root,
			list = (path: string) => readdir(path).catch(() => [] as string[]),
			live = new Set([...this.recordings.values()].map((item) => item.id));
		for (const project of await list(join(root, 'projects')))
			for (const task of await list(join(root, 'projects', project, 'tasks'))) {
				const videos = join(root, 'projects', project, 'tasks', task, 'smoke');
				for (const id of await list(videos)) {
					if (live.has(id) || this.endings.has(id)) continue;
					const info = await stat(join(videos, id, indexFile)).catch(() => null);
					if (info && this.now() - info.mtimeMs < keepMs) continue;
					await rm(join(videos, id), { recursive: true, force: true });
					this.indexes.delete(id);
				}
			}
	}
	close() {
		if (this.pruner) clearInterval(this.pruner);
		for (const recording of this.recordings.values()) this.pause(recording);
	}
}
