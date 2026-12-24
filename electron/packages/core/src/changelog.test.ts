import { expect, it } from 'vitest';
import { changeVersions, whatsNewVersions, type ChangeEntry } from './changelog';
const entry = (title: string, rest: Partial<ChangeEntry> = {}): ChangeEntry => ({
	kind: 'new',
	glyph: 'star',
	en: { title, text: 'Text.' },
	uk: { title, text: 'Текст.' },
	...rest,
});
const versions = changeVersions({
	'../changelog/1.9.0/a.json': entry('old'),
	'../changelog/2.0.0/a.json': entry('fix', { kind: 'fixed' }),
	'../changelog/2.0.0/b.json': entry('second', { main: 2 }),
	'../changelog/2.0.0/c.json': entry('new'),
	'../changelog/2.0.0/d.json': entry('first', { main: 1, kind: 'improved' }),
	'../changelog/2.0.0/e.json': { kind: 'new' },
	'../changelog/1.10.0/a.json': entry('older'),
	'../changelog/next/a.json': entry('unreleased'),
});
const names = (list: typeof versions) => list.map((item) => item.version);
it('newest version first, the main changes before the rest, a broken file left out', () => {
	expect(names(versions)).toEqual(['next', '2.0.0', '1.10.0', '1.9.0']);
	expect(versions[1]!.entries.map((item) => item.en.title)).toEqual([
		'first',
		'second',
		'new',
		'fix',
	]);
});
it('after an update only the versions since the last one; the menu shows every released one', () => {
	const state = { current: '2.0.0', since: '1.9.0', updated: true, unreleased: false };
	expect(names(whatsNewVersions(versions, state, false))).toEqual(['2.0.0', '1.10.0']);
	expect(names(whatsNewVersions(versions, { ...state, since: null }, false))).toHaveLength(3);
	expect(names(whatsNewVersions(versions, { ...state, current: '1.10.0' }, true))).toEqual([
		'1.10.0',
		'1.9.0',
	]);
	expect(names(whatsNewVersions(versions, { ...state, unreleased: true }, true))[0]).toBe('next');
});
