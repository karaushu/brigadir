import { expect, it } from 'vitest';
import { muxMp4 } from './mp4';
import { frameAt, videoMoments } from './smoke-video-file';

it('finds the frame shown at a moment and the moments of the saved file (spec/smoke-run#video)', () => {
	const frames = [100, 400, 900];
	expect([0, 100, 399, 400, 899, 5000].map((at) => frameAt(frames, at))).toEqual([
		0, 0, 0, 1, 1, 2,
	]);
	const moments = videoMoments({
		durationMs: 1000,
		width: 2,
		height: 2,
		frames,
		taps: [{ at: 650, x: 0.5, y: 0.5 }],
	});
	expect(moments).toEqual([0, 100, 400, 650, 750, 850, 900, 950]);
});
it('writes an MP4 whose table points at the pictures', () => {
	const file = muxMp4({
			width: 640,
			height: 480,
			description: new Uint8Array([1, 66, 0, 40]),
			samples: [
				{ data: new Uint8Array([1, 2, 3]), key: true, durationMs: 300 },
				{ data: new Uint8Array([4, 5]), key: false, durationMs: 700 },
			],
		}),
		view = new DataView(file.buffer),
		ascii = String.fromCharCode(...file),
		boxes: [string, number, number][] = [];
	for (let at = 0; at < file.length; at += view.getUint32(at))
		boxes.push([ascii.slice(at + 4, at + 8), at, view.getUint32(at)]);
	expect(boxes.map(([type]) => type)).toEqual(['ftyp', 'moov', 'mdat']);
	const offset = view.getUint32(ascii.indexOf('stco') + 12);
	expect(offset).toBe(boxes[2]![1] + 8);
	expect([...file.slice(offset)]).toEqual([1, 2, 3, 4, 5]);
	expect(view.getUint32(ascii.indexOf('mvhd') + 20)).toBe(1000);
});
