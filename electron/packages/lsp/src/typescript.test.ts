import { expect, it, vi } from 'vitest';
const compiler = vi.hoisted(() => ({ loaded: false }));
vi.mock('typescript', async (original) => {
	compiler.loaded = true;
	return original();
});
it('loads the TypeScript compiler on first use, not with the package', async () => {
	await import('./index');
	const { styleReference } = await import('./style-definition'),
		{ esmImportEdits } = await import('./import-edits');
	const insert = [{ from: 0, to: 0, insert: 'import { a } from "./a";\n' }],
		plain = "import a from './a'; a.b;";
	expect(await styleReference('/p/a.ts', plain, plain.indexOf('b;'))).toBeNull();
	await esmImportEdits('/p/a.ts', insert);
	await esmImportEdits('/p/a.mjs', [{ from: 0, to: 0, insert: 'const a = 1;' }]);
	expect(compiler.loaded).toBe(false);
	const styled = "import css from './a.css'; css.row;";
	expect(await styleReference('/p/a.ts', styled, styled.indexOf('row'))).toEqual({
		path: './a.css',
		name: 'row',
	});
	expect(compiler.loaded).toBe(true);
});
