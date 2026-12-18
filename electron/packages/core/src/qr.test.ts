import { describe, expect, it } from 'vitest';
import { qrMatrix } from './qr';
import { phonePairingUrl } from './remote-access';

/*
 * spec/remote-access-and-mobile#phone-pairing-qr: the pairing QR is ISO/IEC 18004, byte mode, level M. The checks below read the
 * matrix back with tables taken from the standard (not from the encoder): function patterns, format and version information,
 * the codeword placement, Reed–Solomon syndromes and the byte-mode segment.
 */

type Grid = boolean[][];
const sizeOf = (version: number) => 17 + 4 * version;
const versionOf = (grid: Grid) => (grid.length - 17) / 4;
const at = (grid: Grid, x: number, y: number) => grid[y]![x]!;

/** Level M blocks by version, ISO 18004 table 9: [count, total codewords, data codewords] and EC codewords per block. */
const blocksM: Record<number, { groups: [number, number, number][]; ecc: number }> = {
	1: { groups: [[1, 26, 16]], ecc: 10 },
	2: { groups: [[1, 44, 28]], ecc: 16 },
	3: { groups: [[1, 70, 44]], ecc: 26 },
	5: { groups: [[2, 67, 43]], ecc: 24 },
	7: { groups: [[4, 49, 31]], ecc: 18 },
	10: {
		groups: [
			[4, 69, 43],
			[1, 70, 44],
		],
		ecc: 26,
	},
	40: {
		groups: [
			[18, 75, 47],
			[31, 76, 48],
		],
		ecc: 28,
	},
};
/** Alignment pattern centres, ISO 18004 annex E. */
const alignment: Record<number, number[]> = {
	1: [],
	2: [6, 18],
	3: [6, 22],
	5: [6, 30],
	7: [6, 22, 38],
	10: [6, 28, 50],
	40: [6, 30, 58, 86, 114, 142, 170],
};
/** Version information, ISO 18004 annex D. */
const versionInfo: Record<number, number> = { 7: 0x07c94, 10: 0x0a4d3, 40: 0x28c69 };
/** The 15-bit format information for level M with masks 0–7, after the 0x5412 XOR (ISO 18004 annex C). */
const formatM = [0x5412, 0x5125, 0x5e7c, 0x5b4b, 0x45f9, 0x40ce, 0x4f97, 0x4aa0];
/** Mask conditions with i the row and j the column, ISO 18004 table 10. */
const maskRule: ((i: number, j: number) => boolean)[] = [
	(i, j) => (i + j) % 2 === 0,
	(i) => i % 2 === 0,
	(_i, j) => j % 3 === 0,
	(i, j) => (i + j) % 3 === 0,
	(i, j) => (Math.floor(i / 2) + Math.floor(j / 3)) % 2 === 0,
	(i, j) => ((i * j) % 2) + ((i * j) % 3) === 0,
	(i, j) => (((i * j) % 2) + ((i * j) % 3)) % 2 === 0,
	(i, j) => (((i + j) % 2) + ((i * j) % 3)) % 2 === 0,
];

function isFunction(version: number, x: number, y: number): boolean {
	const size = sizeOf(version);
	if (x < 9 && y < 9) return true;
	if (x >= size - 8 && y < 9) return true;
	if (x < 9 && y >= size - 8) return true;
	if (x === 6 || y === 6) return true;
	const centres = alignment[version]!,
		last = centres.length - 1;
	for (let a = 0; a < centres.length; a++)
		for (let b = 0; b < centres.length; b++) {
			if ((a === 0 && b === 0) || (a === 0 && b === last) || (a === last && b === 0)) continue;
			if (Math.abs(x - centres[b]!) <= 2 && Math.abs(y - centres[a]!) <= 2) return true;
		}
	if (version >= 7) {
		if (x >= size - 11 && x < size - 8 && y < 6) return true;
		if (y >= size - 11 && y < size - 8 && x < 6) return true;
	}
	return false;
}
/** Both copies of the format information, bit i at the positions ISO 18004 figure 25 gives. */
function formatCopies(grid: Grid): [number, number] {
	const size = grid.length,
		first: [number, number][] = [],
		second: [number, number][] = [];
	for (let i = 0; i <= 5; i++) first.push([8, i]);
	first.push([8, 7], [8, 8], [7, 8]);
	for (let i = 9; i < 15; i++) first.push([14 - i, 8]);
	for (let i = 0; i < 8; i++) second.push([size - 1 - i, 8]);
	for (let i = 8; i < 15; i++) second.push([8, size - 15 + i]);
	const read = (cells: [number, number][]) =>
		cells.reduce((value, [x, y], i) => value | ((at(grid, x, y) ? 1 : 0) << i), 0);
	return [read(first), read(second)];
}
function versionCopies(grid: Grid): [number, number] {
	const size = grid.length;
	let a = 0,
		b = 0;
	for (let i = 0; i < 18; i++) {
		const u = size - 11 + (i % 3),
			v = Math.floor(i / 3);
		if (at(grid, u, v)) a |= 1 << i;
		if (at(grid, v, u)) b |= 1 << i;
	}
	return [a, b];
}

/** GF(256) with the QR polynomial 0x11d. */
const exp: number[] = [],
	log: number[] = [];
for (let i = 0, x = 1; i < 255; i++) {
	exp[i] = x;
	log[x] = i;
	x <<= 1;
	if (x & 0x100) x ^= 0x11d;
}
const mul = (a: number, b: number) => (a && b ? exp[(log[a]! + log[b]!) % 255]! : 0);
/** c(α^j) for j < ecc: zero for every j when the block is a codeword of the generator with roots α^0…α^(ecc−1). */
function syndromes(block: readonly number[], ecc: number): number[] {
	return Array.from({ length: ecc }, (_, j) =>
		block.reduce((sum, coef) => mul(sum, exp[j % 255]!) ^ coef, 0)
	);
}

/** Reads the codewords along the zigzag, unmasks them, de-interleaves the blocks and checks their syndromes. */
function decode(grid: Grid) {
	const version = versionOf(grid),
		size = grid.length,
		[format] = formatCopies(grid),
		mask = formatM.indexOf(format);
	expect(mask).toBeGreaterThanOrEqual(0);
	const bits: number[] = [];
	// Two-module columns from the right, the first going up, each next one turning; column 6 (timing) is skipped.
	let pair = 0;
	for (let right = size - 1; right >= 1; right -= 2, pair++) {
		if (right === 6) right = 5;
		for (let step = 0; step < size; step++) {
			const y = pair % 2 === 0 ? size - 1 - step : step;
			for (const x of [right, right - 1]) {
				if (isFunction(version, x, y)) continue;
				bits.push(at(grid, x, y) !== maskRule[mask]!(y, x) ? 1 : 0);
			}
		}
	}
	const { groups, ecc } = blocksM[version]!;
	const total = groups.reduce((sum, [count, length]) => sum + count * length, 0);
	expect(bits.length).toBeGreaterThanOrEqual(total * 8);
	expect(bits.length - total * 8).toBeLessThan(8);
	const codewords = Array.from({ length: total }, (_, i) =>
		bits.slice(i * 8, i * 8 + 8).reduce((byte, b) => (byte << 1) | b, 0)
	);
	const blocks: { data: number[]; ecc: number[]; dataLength: number }[] = [];
	for (const [count, length, dataLength] of groups)
		for (let i = 0; i < count; i++) blocks.push({ data: [], ecc: [], dataLength });
	let k = 0;
	const longest = Math.max(...blocks.map((block) => block.dataLength));
	for (let i = 0; i < longest; i++)
		for (const block of blocks) if (i < block.dataLength) block.data.push(codewords[k++]!);
	for (let i = 0; i < ecc; i++) for (const block of blocks) block.ecc.push(codewords[k++]!);
	expect(k).toBe(total);
	for (const block of blocks)
		expect(syndromes([...block.data, ...block.ecc], ecc)).toEqual(new Array(ecc).fill(0));
	return { mask, data: blocks.flatMap((block) => block.data) };
}
/** The byte-mode segment, its terminator and the 0xEC/0x11 padding. */
function readSegment(data: readonly number[], version: number): Buffer {
	const bits = data.flatMap((byte) => Array.from({ length: 8 }, (_, i) => (byte >> (7 - i)) & 1));
	let p = 0;
	const take = (n: number) => {
		let value = 0;
		for (let i = 0; i < n; i++) value = (value << 1) | bits[p++]!;
		return value;
	};
	expect(take(4)).toBe(0b0100);
	const length = take(version < 10 ? 8 : 16);
	const bytes = Array.from({ length }, () => take(8));
	const left = bits.length - p;
	if (left > 0) expect(take(Math.min(4, left))).toBe(0);
	while (p % 8 !== 0) expect(take(1)).toBe(0);
	for (let pad = 0xec; p < bits.length; pad ^= 0xec ^ 0x11) expect(take(8)).toBe(pad);
	return Buffer.from(bytes);
}
function roundTrip(text: string, version: number) {
	const grid = qrMatrix(text)!;
	expect(grid).not.toBeNull();
	expect(grid.length).toBe(sizeOf(version));
	const { data } = decode(grid);
	expect(readSegment(data, version).toString('utf8')).toBe(text);
}

describe('the pairing QR (spec/remote-access-and-mobile#phone-pairing-qr)', () => {
	it('picks the smallest version that holds the bytes at level M', () => {
		// Byte-mode capacities at level M: v1 14, v2 26, v4 62, v5 84, v9 180, v10 213, v40 2331.
		const cases: [number, number][] = [
			[1, 1],
			[14, 1],
			[15, 2],
			[26, 2],
			[27, 3],
			[62, 4],
			[63, 5],
			[180, 9],
			[181, 10],
			[213, 10],
			[214, 11],
			[2331, 40],
		];
		for (const [length, version] of cases)
			expect([length, qrMatrix('a'.repeat(length))?.length]).toEqual([length, sizeOf(version)]);
	});
	it('is a square of booleans', () => {
		for (const text of ['', 'x', 'https://mac.tail1234.ts.net/#pair=ABCD2345', 'y'.repeat(500)]) {
			const grid = qrMatrix(text)!;
			for (const row of grid) {
				expect(row).toHaveLength(grid.length);
				for (const cell of row) expect(typeof cell).toBe('boolean');
			}
		}
	});
	it('gives null for text over the version-40 capacity, counted in UTF-8 bytes', () => {
		expect(qrMatrix('a'.repeat(2332))).toBeNull();
		expect(qrMatrix('a'.repeat(5000))).toBeNull();
		// 1166 two-byte letters are 2332 bytes; 1165 are 2330.
		expect(qrMatrix('ї'.repeat(1166))).toBeNull();
		expect(qrMatrix('ї'.repeat(1165))?.length).toBe(sizeOf(40));
	});
	it('is the same matrix for the same text', () => {
		const text = phonePairingUrl('mac.tail1234.ts.net', 'ABCD2345');
		expect(qrMatrix(text)).toEqual(qrMatrix(text));
		expect(qrMatrix(text)).not.toEqual(
			qrMatrix(phonePairingUrl('mac.tail1234.ts.net', 'ABCD2346'))
		);
	});
	it('draws the finder patterns with light separators at three corners', () => {
		for (const text of ['x', 'y'.repeat(100), 'z'.repeat(400)]) {
			const grid = qrMatrix(text)!,
				size = grid.length;
			for (const [cx, cy] of [
				[3, 3],
				[size - 4, 3],
				[3, size - 4],
			] as const)
				for (let dy = -4; dy <= 4; dy++)
					for (let dx = -4; dx <= 4; dx++) {
						const x = cx + dx,
							y = cy + dy;
						if (x < 0 || y < 0 || x >= size || y >= size) continue;
						const ring = Math.max(Math.abs(dx), Math.abs(dy));
						expect([x, y, at(grid, x, y)]).toEqual([x, y, ring !== 2 && ring !== 4]);
					}
		}
	});
	it('alternates the timing patterns on row 6 and column 6, and keeps the dark module', () => {
		for (const text of ['x', 'y'.repeat(100), 'z'.repeat(400)]) {
			const grid = qrMatrix(text)!,
				size = grid.length,
				version = versionOf(grid);
			for (let i = 8; i < size - 8; i++) {
				expect([i, at(grid, i, 6)]).toEqual([i, i % 2 === 0]);
				expect([i, at(grid, 6, i)]).toEqual([i, i % 2 === 0]);
			}
			expect(at(grid, 8, 4 * version + 9)).toBe(true);
		}
	});
	it('writes level M format information, the same in both copies, for the mask it used', () => {
		const masks = new Set<number>();
		for (const text of [
			'x',
			'hello',
			'y'.repeat(100),
			'z'.repeat(400),
			'Привіт, світе! 👋',
			'0123456789'.repeat(9),
		]) {
			const grid = qrMatrix(text)!;
			const [first, second] = formatCopies(grid);
			expect(first).toBe(second);
			expect(formatM).toContain(first);
			// ECC level bits after the mask XOR: 00 for M.
			expect(((first ^ 0x5412) >> 13) & 0b11).toBe(0);
			// A BCH(15,5) codeword: the remainder by the generator 0x537 is zero.
			let rem = first ^ 0x5412;
			for (let i = 14; i >= 10; i--) if ((rem >> i) & 1) rem ^= 0x537 << (i - 10);
			expect(rem).toBe(0);
			masks.add(formatM.indexOf(first));
		}
		expect(masks.size).toBeGreaterThan(0);
	});
	it('writes the version information from version 7 on', () => {
		for (const [length, version] of [
			[110, 7],
			[200, 10],
			[2331, 40],
		] as const) {
			const grid = qrMatrix('v'.repeat(length))!;
			expect(versionOf(grid)).toBe(version);
			expect(versionCopies(grid)).toEqual([versionInfo[version], versionInfo[version]]);
		}
	});
	it('reads back as the text: placement, masks, Reed–Solomon blocks and the byte segment', () => {
		roundTrip('A', 1);
		roundTrip('hello world!!!', 1);
		roundTrip('hello world!!!?', 2);
		// 42 bytes: the most version 3 holds.
		roundTrip(phonePairingUrl('mac.tail1234.ts.net', 'ABCD2345'), 3);
		roundTrip('p'.repeat(70), 5);
		roundTrip('q'.repeat(110), 7);
		roundTrip('r'.repeat(200), 10);
		roundTrip('s'.repeat(2331), 40);
	});
	it('encodes Cyrillic and emoji as UTF-8', () => {
		roundTrip('Нотатка', 1);
		roundTrip('👋🏽', 1);
		// 7 three-byte letters plus an emoji (4 bytes): 25 bytes, version 2.
		roundTrip('ꙮꙮꙮꙮꙮꙮꙮ👋', 2);
		expect(qrMatrix('Ї')).not.toEqual(qrMatrix('I'));
	});
	it('turns a lone surrogate into U+FFFD, as an encoder would', () => {
		const grid = qrMatrix('a\ud800b')!;
		expect(readSegment(decode(grid).data, 1).toString('utf8')).toBe('a\ufffdb');
	});
});
