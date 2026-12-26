import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { formatFileSize, isDiffImagePath, type ChangedFile } from '@brigadir/core';
import { comparesImages, ImageDiff } from './ImageDiff';
const file = (before: string | null, after: string | null) =>
	({ id: 'f', path: 'cart.png', oldPath: 'cart.png', before, after }) as ChangedFile;
const task = { projectId: 'p', id: 't' };
it('spec/diff-and-review#image-diff: only two different pictures are compared', () => {
	expect(comparesImages(file('a', 'b'))).toBe(true);
	expect(comparesImages(file(null, 'b'))).toBe(false);
	expect(comparesImages(file('a', null))).toBe(false);
	expect(comparesImages(file('a', 'a'))).toBe(false);
	const figures = (value: ChangedFile) =>
		renderToStaticMarkup(<ImageDiff task={task} file={value} view="sides" locale="en" />).split(
			'<figure'
		).length - 1;
	expect(figures(file('a', 'b'))).toBe(2);
	expect(figures(file(null, 'b'))).toBe(1);
});
it('takes pictures by name, an SVG stays text', () => {
	expect(['a.png', 'b/C.JPEG', 'i.ico'].every(isDiffImagePath)).toBe(true);
	expect(['a.svg', 'png', 'a.png.ts'].some(isDiffImagePath)).toBe(false);
});
it('writes the weight in both languages', () => {
	expect(formatFileSize('en', 42_000)).toBe('41 KB');
	expect(formatFileSize('uk', 42_000)).toBe('41 КБ');
	expect(formatFileSize('en', 1_500_000)).toBe('1.4 MB');
	expect(formatFileSize('uk', 1_500_000)).toBe('1,4 МБ');
	expect(formatFileSize('en', 10)).toBe('1 KB');
});
