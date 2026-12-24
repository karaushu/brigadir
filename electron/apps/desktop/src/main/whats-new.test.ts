import { afterEach, expect, it } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WhatsNew } from './whats-new';
const roots: string[] = [];
afterEach(async () => {
	for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});
async function data() {
	const root = await mkdtemp(join(tmpdir(), 'brigadir-whats-new-'));
	roots.push(root);
	return root;
}
const app = (
	root: string,
	current: string,
	options: { packaged?: boolean; first?: boolean } = {}
) =>
	new WhatsNew(root, {
		current,
		packaged: options.packaged ?? true,
		firstRun: async () => options.first ?? false,
	});
const shown = async (root: string) =>
	JSON.parse(await readFile(join(root, 'whats-new.json'), 'utf8')).shown;

it('an update shows its changes until they are marked, once', async () => {
	const root = await data();
	// Used before the app recorded versions.
	expect(await app(root, '2.0.0').read()).toMatchObject({ since: null, updated: true });
	await app(root, '2.0.0').mark();
	expect(await app(root, '2.0.0').read()).toMatchObject({ since: '2.0.0', updated: false });
	expect(await app(root, '2.1.0').read()).toMatchObject({ since: '2.0.0', updated: true });
});
it('a new installation starts from its own version', async () => {
	const root = await data();
	expect(await app(root, '2.0.0', { first: true }).read()).toMatchObject({ updated: false });
	expect(await shown(root)).toBe('2.0.0');
	// The setup is finished now; nothing was updated.
	expect(await app(root, '2.0.0').read()).toMatchObject({ updated: false });
});
it('an older copy keeps the newer mark', async () => {
	const root = await data();
	await app(root, '2.1.0').mark();
	await app(root, '2.0.0').mark();
	expect(await app(root, '2.0.0').read()).toMatchObject({ updated: false });
	expect(await shown(root)).toBe('2.1.0');
});
it('a development build never opens by itself and records nothing', async () => {
	const root = await data(),
		dev = app(root, '2.0.0', { packaged: false });
	await dev.mark();
	expect(await dev.read()).toMatchObject({ since: null, updated: false, unreleased: true });
});
