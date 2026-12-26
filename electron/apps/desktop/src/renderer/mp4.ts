/** A picture of an MP4 track: its H.264 data (length-prefixed), whether playback can start at it, and how long it stays. */
export type Mp4Sample = { data: Uint8Array; key: boolean; durationMs: number };

const u8 = (...values: number[]) => new Uint8Array(values);
const u16 = (value: number) => u8((value >>> 8) & 255, value & 255);
const u32 = (...values: number[]) => {
	const out = new Uint8Array(values.length * 4),
		view = new DataView(out.buffer);
	values.forEach((value, index) => view.setUint32(index * 4, value));
	return out;
};
const text = (value: string) => Uint8Array.from(value, (char) => char.charCodeAt(0));
function join(parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
	const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
	let at = 0;
	for (const part of parts) {
		out.set(part, at);
		at += part.length;
	}
	return out;
}
function box(type: string, ...parts: Uint8Array[]) {
	const body = join(parts);
	return join([u32(body.length + 8), text(type), body]);
}
/** A box with a version (0) and flags. */
const full = (type: string, flags: number, ...parts: Uint8Array[]) =>
	box(type, u32(flags), ...parts);
const matrix = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);

/** One H.264 track without sound in an MP4 file, a millisecond a tick; `description` is the encoder's `avcC` record. */
export function muxMp4({
	width,
	height,
	description,
	samples,
}: {
	width: number;
	height: number;
	description: Uint8Array;
	samples: readonly Mp4Sample[];
}): Uint8Array<ArrayBuffer> {
	const duration = samples.reduce((sum, sample) => sum + sample.durationMs, 0),
		keys = samples.flatMap((sample, index) => (sample.key ? [index + 1] : []));
	const ftyp = box('ftyp', text('isom'), u32(0x200), text('isomiso2avc1mp41'));
	const avc1 = box(
		'avc1',
		new Uint8Array(6),
		u16(1),
		new Uint8Array(16),
		u16(width),
		u16(height),
		u32(0x480000, 0x480000, 0),
		u16(1),
		new Uint8Array(32),
		u16(24),
		u16(0xffff),
		box('avcC', description)
	);
	const moov = (offset: number) =>
		box(
			'moov',
			full(
				'mvhd',
				0,
				u32(0, 0, 1000, duration, 0x10000),
				u16(0x100),
				new Uint8Array(10),
				matrix,
				new Uint8Array(24),
				u32(2)
			),
			box(
				'trak',
				full(
					'tkhd',
					3,
					u32(0, 0, 1, 0, duration),
					new Uint8Array(16),
					matrix,
					u32(width * 0x10000, height * 0x10000)
				),
				box(
					'mdia',
					full('mdhd', 0, u32(0, 0, 1000, duration), u16(0x55c4), u16(0)),
					full('hdlr', 0, u32(0), text('vide'), new Uint8Array(12), text('Video\0')),
					box(
						'minf',
						full('vmhd', 1, new Uint8Array(8)),
						box('dinf', full('dref', 0, u32(1), full('url ', 1))),
						box(
							'stbl',
							full('stsd', 0, u32(1), avc1),
							full(
								'stts',
								0,
								u32(samples.length, ...samples.flatMap((sample) => [1, sample.durationMs]))
							),
							full('stss', 0, u32(keys.length, ...keys)),
							full('stsc', 0, u32(1, 1, samples.length, 1)),
							full(
								'stsz',
								0,
								u32(0, samples.length, ...samples.map((sample) => sample.data.length))
							),
							full('stco', 0, u32(1, offset))
						)
					)
				)
			)
		);
	// The table that says where the pictures start is as long whatever the number in it.
	const head = moov(ftyp.length + moov(0).length + 8);
	return join([
		ftyp,
		head,
		u32(samples.reduce((sum, sample) => sum + sample.data.length, 8)),
		text('mdat'),
		...samples.map((sample) => sample.data),
	]);
}
