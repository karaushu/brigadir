import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { CommentText, commentLine } from './PRThreads';

// spec/pull-requests-and-ci#review-modal: a draft's one-line row shows the first line as plain text, without the marks.
describe('commentLine', () => {
	it('takes only the first line', () => {
		expect(commentLine('First line\nSecond line\nThird')).toBe('First line');
	});

	it('keeps plain text as is', () => {
		expect(commentLine('This value is never read')).toBe('This value is never read');
	});

	it('drops inline code backticks', () => {
		expect(commentLine('Rename `foo` to `bar`')).toBe('Rename foo to bar');
	});

	it('drops bold and emphasis marks', () => {
		expect(commentLine('This is **very** _risky_')).toBe('This is very risky');
	});

	it('keeps the text of a link', () => {
		expect(commentLine('See [the docs](https://example.com/docs) first')).toBe(
			'See the docs first'
		);
	});

	it.each([
		['## Heading here', 'Heading here'],
		['> quoted text', 'quoted text'],
		['- list item', 'list item'],
		['1. numbered item', 'numbered item'],
	])('drops the leading mark of %j', (text, line) => {
		expect(commentLine(text)).toBe(line);
	});
});

// spec/pull-requests-and-ci#review-modal: suggestion cards and «What GitHub gets» render comment text as Markdown (GFM without raw HTML, no network images).
describe('CommentText', () => {
	const render = (text: string) => renderToStaticMarkup(<CommentText text={text} />);

	it('renders inline code as <code>', () => {
		expect(render('Call `run()` here')).toContain('<code>run()</code>');
	});

	it('renders **bold** as <strong>', () => {
		expect(render('This is **important**')).toContain('<strong>important</strong>');
	});

	it('renders a dash list as <ul> with <li>', () => {
		const html = render('- one\n- two');
		expect(html).toContain('<ul>');
		expect(html).toContain('<li>one</li>');
		expect(html).toContain('<li>two</li>');
	});

	it('escapes raw HTML instead of rendering it', () => {
		const html = render('Text with <b>x</b> inside');
		expect(html).not.toContain('<b>x</b>');
		expect(html).toContain('&lt;b&gt;x&lt;/b&gt;');
	});

	it('does not render a network image as <img>', () => {
		const html = render('![alt](https://x/y.png)');
		expect(html).not.toContain('<img');
		expect(html).not.toContain('https://x/y.png');
	});
});
