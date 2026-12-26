import { muxMp4, type Mp4Sample } from './mp4';
import type { SmokeVideo } from '@brigadir/core';

/** spec/smoke-run#video: how long a touch on the device stays on the picture. */
export const tapMs = 700;
/** The last frame taken at `at` or before; the first one before it. */
export function frameAt(frames: readonly number[], at: number): number {
	let low = 0,
		high = frames.length - 1;
	while (low < high) {
		const middle = Math.ceil((low + high) / 2);
		if (frames[middle]! <= at) low = middle;
		else high = middle - 1;
	}
	return low;
}
/** One picture of the video at `at`: the frame in the middle of the canvas and the ring of a touch that has just happened. */
export function drawFrame(
	context: Pick<
		CanvasRenderingContext2D,
		| 'canvas'
		| 'fillStyle'
		| 'strokeStyle'
		| 'lineWidth'
		| 'globalAlpha'
		| 'fillRect'
		| 'clearRect'
		| 'drawImage'
		| 'beginPath'
		| 'arc'
		| 'stroke'
	>,
	image: ImageBitmap,
	taps: SmokeVideo['taps'],
	at: number,
	colors: { ring: string; stage?: string }
) {
	const { width, height } = context.canvas,
		scale = Math.min(width / image.width, height / image.height),
		w = image.width * scale,
		h = image.height * scale,
		x = (width - w) / 2,
		y = (height - h) / 2;
	context.globalAlpha = 1;
	if (colors.stage) {
		context.fillStyle = colors.stage;
		context.fillRect(0, 0, width, height);
	} else context.clearRect(0, 0, width, height);
	context.drawImage(image, x, y, w, h);
	for (const tap of taps) {
		const age = at - tap.at;
		if (age < 0 || age >= tapMs) continue;
		const size = Math.max(w, h) / 40;
		context.globalAlpha = 1 - age / tapMs;
		context.strokeStyle = colors.ring;
		context.lineWidth = Math.max(2, size / 5);
		context.beginPath();
		context.arc(x + tap.x * w, y + tap.y * h, size * (0.6 + (0.6 * age) / tapMs), 0, Math.PI * 2);
		context.stroke();
	}
	context.globalAlpha = 1;
}
/** When the saved file shows a new picture: each frame, and the steps of each touch's ring. */
export function videoMoments(video: SmokeVideo): number[] {
	const moments = new Set<number>([0, ...video.frames]);
	for (const { at } of video.taps)
		for (let age = 0; age <= tapMs; age += 100) moments.add(at + age);
	return [...moments].filter((at) => at < video.durationMs || at === 0).sort((a, b) => a - b);
}
const even = (value: number) => Math.max(2, Math.ceil(value / 2) * 2);
/** H.264 levels 4.0 in the profiles the system encoders take, the most compatible first. */
const codecs = ['avc1.42E028', 'avc1.4D0028', 'avc1.640028'];
/** spec/smoke-run#video: the whole video as an MP4 (H.264) that any player opens. */
export async function encodeSmokeVideo(
	video: SmokeVideo,
	frame: (index: number) => Promise<ImageBitmap>,
	colors: { ring: string; stage: string }
): Promise<Blob> {
	const width = even(video.width),
		height = even(video.height),
		moments = videoMoments(video),
		base = { width, height, bitrate: 3_000_000, avc: { format: 'avc' } } as const;
	let config: VideoEncoderConfig | null = null;
	for (const codec of codecs)
		if ((await VideoEncoder.isConfigSupported({ ...base, codec })).supported) {
			config = { ...base, codec };
			break;
		}
	if (!config) throw new Error('No H.264 encoder');
	const canvas = new OffscreenCanvas(width, height),
		context = canvas.getContext('2d')!,
		samples: Mp4Sample[] = [];
	let description: Uint8Array | null = null,
		failure: unknown = null;
	const encoder = new VideoEncoder({
		output(chunk, meta) {
			const from = meta?.decoderConfig?.description;
			if (from && !description)
				description = ArrayBuffer.isView(from)
					? new Uint8Array(from.buffer, from.byteOffset, from.byteLength).slice()
					: new Uint8Array(from as ArrayBuffer).slice();
			const data = new Uint8Array(chunk.byteLength);
			chunk.copyTo(data);
			samples.push({ data, key: chunk.type === 'key', durationMs: 0 });
		},
		error(error) {
			failure = error;
		},
	});
	try {
		encoder.configure(config);
		for (const [index, at] of moments.entries()) {
			if (failure) throw failure;
			drawFrame(
				context as unknown as CanvasRenderingContext2D,
				await frame(frameAt(video.frames, at)),
				video.taps,
				at,
				colors
			);
			const picture = new VideoFrame(canvas, { timestamp: at * 1000 });
			encoder.encode(picture, { keyFrame: index % 30 === 0 });
			picture.close();
			while (encoder.encodeQueueSize > 8 && !failure)
				await new Promise((resolve) => setTimeout(resolve, 5));
		}
		await encoder.flush();
	} finally {
		if (encoder.state !== 'closed') encoder.close();
	}
	if (failure) throw failure;
	if (!description || samples.length !== moments.length)
		throw new Error('The encoder gave no video');
	samples.forEach((sample, index) => {
		sample.durationMs = Math.max(1, (moments[index + 1] ?? video.durationMs) - moments[index]!);
	});
	return new Blob([muxMp4({ width, height, description, samples })], { type: 'video/mp4' });
}
