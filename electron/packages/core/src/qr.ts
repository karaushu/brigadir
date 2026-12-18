/**
 * spec/remote-access-and-mobile#phone-pairing-qr: a QR code (ISO/IEC 18004) of a short text — byte mode, error correction M, versions 1–40, the mask
 * with the lowest penalty. Only what the pairing QR needs; the matrix is drawn by `renderer/ui/QrCode`.
 */

/** Error correction codewords per block for level M, by version (index 0 unused). */
const eccPerBlock = [
	-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28,
	28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28,
];
/** Error correction blocks for level M, by version. */
const eccBlocks = [
	-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25,
	26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49,
];
/** Level M in the format information. */
const formatLevel = 0;

function rawModules(version: number): number {
	let result = (16 * version + 128) * version + 64;
	if (version >= 2) {
		const align = Math.floor(version / 7) + 2;
		result -= (25 * align - 10) * align - 55;
		if (version >= 7) result -= 36;
	}
	return result;
}
const dataCodewords = (version: number) =>
	Math.floor(rawModules(version) / 8) - eccPerBlock[version]! * eccBlocks[version]!;

function gfMultiply(x: number, y: number): number {
	let z = 0;
	for (let i = 7; i >= 0; i--) {
		z = (z << 1) ^ ((z >>> 7) * 0x11d);
		z ^= ((y >>> i) & 1) * x;
	}
	return z & 0xff;
}
function rsDivisor(degree: number): number[] {
	const result = new Array<number>(degree).fill(0);
	result[degree - 1] = 1;
	let root = 1;
	for (let i = 0; i < degree; i++) {
		for (let j = 0; j < result.length; j++) {
			result[j] = gfMultiply(result[j]!, root);
			if (j + 1 < result.length) result[j]! ^= result[j + 1]!;
		}
		root = gfMultiply(root, 0x02);
	}
	return result;
}
function rsRemainder(data: readonly number[], divisor: readonly number[]): number[] {
	const result = new Array<number>(divisor.length).fill(0);
	for (const byte of data) {
		const factor = byte ^ result.shift()!;
		result.push(0);
		divisor.forEach((coef, i) => (result[i]! ^= gfMultiply(coef, factor)));
	}
	return result;
}
/** The data codewords split into blocks, each with its error correction, interleaved. */
function withEcc(data: readonly number[], version: number): number[] {
	const blocks = eccBlocks[version]!,
		eccLength = eccPerBlock[version]!,
		raw = Math.floor(rawModules(version) / 8),
		short = blocks - (raw % blocks),
		shortLength = Math.floor(raw / blocks),
		divisor = rsDivisor(eccLength);
	const all: number[][] = [];
	for (let i = 0, k = 0; i < blocks; i++) {
		const block = data.slice(k, k + shortLength - eccLength + (i < short ? 0 : 1));
		k += block.length;
		const ecc = rsRemainder(block, divisor);
		if (i < short) block.push(0);
		all.push([...block, ...ecc]);
	}
	const result: number[] = [];
	for (let i = 0; i < all[0]!.length; i++)
		all.forEach((block, j) => {
			if (i !== shortLength - eccLength || j >= short) result.push(block[i]!);
		});
	return result;
}

class Matrix {
	readonly modules: boolean[][];
	readonly fixed: boolean[][];
	constructor(readonly size: number) {
		this.modules = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
		this.fixed = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
	}
	set(x: number, y: number, dark: boolean) {
		this.modules[y]![x] = dark;
		this.fixed[y]![x] = true;
	}
}
const bit = (value: number, index: number) => ((value >>> index) & 1) !== 0;
function alignmentPositions(version: number): number[] {
	if (version === 1) return [];
	const count = Math.floor(version / 7) + 2,
		step = Math.floor((version * 8 + count * 3 + 5) / (count * 4 - 4)) * 2,
		result = [6];
	for (let position = version * 4 + 10; result.length < count; position -= step)
		result.splice(1, 0, position);
	return result;
}
function drawFormat(matrix: Matrix, mask: number) {
	const data = (formatLevel << 3) | mask;
	let rem = data;
	for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
	const bits = ((data << 10) | rem) ^ 0x5412,
		size = matrix.size;
	for (let i = 0; i <= 5; i++) matrix.set(8, i, bit(bits, i));
	matrix.set(8, 7, bit(bits, 6));
	matrix.set(8, 8, bit(bits, 7));
	matrix.set(7, 8, bit(bits, 8));
	for (let i = 9; i < 15; i++) matrix.set(14 - i, 8, bit(bits, i));
	for (let i = 0; i < 8; i++) matrix.set(size - 1 - i, 8, bit(bits, i));
	for (let i = 8; i < 15; i++) matrix.set(8, size - 15 + i, bit(bits, i));
	matrix.set(8, size - 8, true);
}
function drawFunctionPatterns(matrix: Matrix, version: number) {
	const size = matrix.size;
	for (let i = 0; i < size; i++) {
		matrix.set(6, i, i % 2 === 0);
		matrix.set(i, 6, i % 2 === 0);
	}
	for (const [cx, cy] of [
		[3, 3],
		[size - 4, 3],
		[3, size - 4],
	] as const)
		for (let dy = -4; dy <= 4; dy++)
			for (let dx = -4; dx <= 4; dx++) {
				const distance = Math.max(Math.abs(dx), Math.abs(dy)),
					x = cx + dx,
					y = cy + dy;
				if (x >= 0 && x < size && y >= 0 && y < size)
					matrix.set(x, y, distance !== 2 && distance !== 4);
			}
	const positions = alignmentPositions(version),
		last = positions.length - 1;
	positions.forEach((py, i) =>
		positions.forEach((px, j) => {
			if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
			for (let dy = -2; dy <= 2; dy++)
				for (let dx = -2; dx <= 2; dx++)
					matrix.set(px + dx, py + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
		})
	);
	drawFormat(matrix, 0);
	if (version >= 7) {
		let rem = version;
		for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
		const bits = (version << 12) | rem;
		for (let i = 0; i < 18; i++) {
			const a = size - 11 + (i % 3),
				b = Math.floor(i / 3);
			matrix.set(a, b, bit(bits, i));
			matrix.set(b, a, bit(bits, i));
		}
	}
}
function drawCodewords(matrix: Matrix, data: readonly number[]) {
	const size = matrix.size;
	let i = 0;
	for (let right = size - 1; right >= 1; right -= 2) {
		if (right === 6) right = 5;
		for (let vertical = 0; vertical < size; vertical++)
			for (let j = 0; j < 2; j++) {
				const x = right - j,
					upward = ((right + 1) & 2) === 0,
					y = upward ? size - 1 - vertical : vertical;
				if (!matrix.fixed[y]![x] && i < data.length * 8) {
					matrix.modules[y]![x] = bit(data[i >>> 3]!, 7 - (i & 7));
					i++;
				}
			}
	}
}
const masks: ((x: number, y: number) => boolean)[] = [
	(x, y) => (x + y) % 2 === 0,
	(_x, y) => y % 2 === 0,
	(x) => x % 3 === 0,
	(x, y) => (x + y) % 3 === 0,
	(x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
	(x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
	(x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
	(x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];
function applyMask(matrix: Matrix, mask: number) {
	const invert = masks[mask]!;
	for (let y = 0; y < matrix.size; y++)
		for (let x = 0; x < matrix.size; x++)
			if (!matrix.fixed[y]![x] && invert(x, y)) matrix.modules[y]![x] = !matrix.modules[y]![x];
}
/** The standard penalty (N1 runs, N2 blocks, N3 finder-like patterns, N4 balance); the lowest picks the mask. */
function penalty(modules: readonly (readonly boolean[])[]): number {
	const size = modules.length,
		at = (x: number, y: number, rows: boolean) => (rows ? modules[y]![x]! : modules[x]![y]!);
	let score = 0;
	for (const rows of [true, false])
		for (let y = 0; y < size; y++) {
			let run = 1;
			for (let x = 1; x <= size; x++) {
				if (x < size && at(x, y, rows) === at(x - 1, y, rows)) run++;
				else {
					if (run >= 5) score += 3 + run - 5;
					run = 1;
				}
			}
			for (let x = 0; x + 10 < size; x++) {
				const line = Array.from({ length: 11 }, (_, k) => (at(x + k, y, rows) ? 1 : 0)).join('');
				if (line === '10111010000' || line === '00001011101') score += 40;
			}
		}
	let dark = 0;
	for (let y = 0; y < size; y++)
		for (let x = 0; x < size; x++) {
			if (modules[y]![x]) dark++;
			if (
				x + 1 < size &&
				y + 1 < size &&
				modules[y]![x] === modules[y]![x + 1] &&
				modules[y]![x] === modules[y + 1]![x] &&
				modules[y]![x] === modules[y + 1]![x + 1]
			)
				score += 3;
		}
	const total = size * size;
	score += (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
	return score;
}

/** UTF-8 by hand: core has no `TextEncoder`. A lone surrogate becomes U+FFFD, as the encoder would make it. */
function utf8(text: string): number[] {
	const bytes: number[] = [];
	for (const char of text) {
		let code = char.codePointAt(0)!;
		if (code >= 0xd800 && code <= 0xdfff) code = 0xfffd;
		if (code < 0x80) bytes.push(code);
		else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 63));
		else if (code < 0x10000)
			bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
		else
			bytes.push(
				0xf0 | (code >> 18),
				0x80 | ((code >> 12) & 63),
				0x80 | ((code >> 6) & 63),
				0x80 | (code & 63)
			);
	}
	return bytes;
}
/** The modules of a QR code for `text` (UTF-8), rows first, `true` dark; null when it does not fit version 40. */
export function qrMatrix(text: string): boolean[][] | null {
	const bytes = utf8(text);
	let version = 1;
	const bitsFor = (v: number) => 4 + (v < 10 ? 8 : 16) + bytes.length * 8;
	while (version <= 40 && bitsFor(version) > dataCodewords(version) * 8) version++;
	if (version > 40) return null;
	const capacity = dataCodewords(version) * 8,
		bits: number[] = [];
	const push = (value: number, length: number) => {
		for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
	};
	push(0b0100, 4);
	push(bytes.length, version < 10 ? 8 : 16);
	for (const byte of bytes) push(byte, 8);
	push(0, Math.min(4, capacity - bits.length));
	push(0, (8 - (bits.length % 8)) % 8);
	const data: number[] = [];
	for (let i = 0; i < bits.length; i += 8)
		data.push(bits.slice(i, i + 8).reduce((byte, b) => (byte << 1) | b, 0));
	for (let pad = 0xec; data.length < capacity / 8; pad ^= 0xec ^ 0x11) data.push(pad);
	const matrix = new Matrix(version * 4 + 17);
	drawFunctionPatterns(matrix, version);
	drawCodewords(matrix, withEcc(data, version));
	let best = 0,
		lowest = Infinity;
	for (let mask = 0; mask < 8; mask++) {
		applyMask(matrix, mask);
		drawFormat(matrix, mask);
		const score = penalty(matrix.modules);
		if (score < lowest) {
			lowest = score;
			best = mask;
		}
		applyMask(matrix, mask);
	}
	applyMask(matrix, best);
	drawFormat(matrix, best);
	return matrix.modules;
}
