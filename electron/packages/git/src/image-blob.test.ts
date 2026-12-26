import { afterEach, expect, it } from 'vitest';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Scope } from '@brigadir/core';
import { git, gitText, imageByteLimit, readImageBlob } from './index';
const roots: string[] = [];
afterEach(async () => {
	for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});
const png = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
	'base64'
);
async function repo() {
	const path = await mkdtemp(join(tmpdir(), 'brigadir-image-'));
	roots.push(path);
	await git(path, ['init', '-q']);
	const scope: Scope = {
		id: 's',
		path,
		name: 'repo',
		kind: 'root',
		branch: null,
		selected: true,
	} as Scope;
	const blob = async (bytes: Buffer) => {
		await writeFile(join(path, 'blob'), bytes);
		return (await gitText(path, ['hash-object', '-w', 'blob'])).trim();
	};
	return { scope, blob };
}
it('spec/diff-and-review#image-diff: reads a picture as a data URL by its bytes', async () => {
	const { scope, blob } = await repo();
	expect(await readImageBlob(scope, await blob(png))).toEqual({
		state: 'image',
		url: `data:image/png;base64,${png.toString('base64')}`,
		bytes: png.length,
	});
});
it('refuses bytes that are not a picture, a too large one and a wrong id', async () => {
	const { scope, blob } = await repo();
	expect(await readImageBlob(scope, await blob(Buffer.from('<svg/>\0')))).toEqual({
		state: 'unreadable',
	});
	expect(
		await readImageBlob(scope, await blob(Buffer.concat([png, Buffer.alloc(imageByteLimit)])))
	).toEqual({ state: 'too-large' });
	await expect(readImageBlob(scope, '--help')).rejects.toThrow('Invalid blob');
});
