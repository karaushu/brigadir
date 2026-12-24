import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { isChangeEntry } from '@brigadir/core';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Glyph, type GlyphName } from './ui/Glyph';
/** spec/architecture-and-platform#changelog: every entry a pull request adds can be shown by the app. */
const root = resolve(__dirname, '../../../../changelog');
const versions = readdirSync(root, { withFileTypes: true }).filter((item) => item.isDirectory());
describe.each(versions.map((item) => item.name))('changelog %s', (version) => {
	it('is `next` or a version', () => {
		expect(version).toMatch(/^(next|\d+\.\d+\.\d+)$/);
	});
	it.each(readdirSync(join(root, version)))('%s', (file) => {
		expect(file).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*\.json$/);
		const entry: unknown = JSON.parse(readFileSync(join(root, version, file), 'utf8'));
		if (!isChangeEntry(entry)) throw new Error('Not an entry of changelog/README.md');
		// An unknown name draws an empty picture or throws.
		expect(renderToStaticMarkup(<Glyph name={entry.glyph as GlyphName} size={16} />)).toMatch(
			/<(path|rect|circle|g|line|polyline)\b/
		);
	});
});
