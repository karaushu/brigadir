import { expect, it, vi } from 'vitest';
import { jointMessageTokens } from '@brigadir/core';
import { userMarkdown } from './markdown';
import { PillWidget } from './mention-editor';

const mock = vi.hoisted(() => ({ render: vi.fn(), unmount: vi.fn() }));
vi.mock('react-dom/client', () => ({ createRoot: () => mock }));
vi.mock('./store', () => ({ useWorkspace: vi.fn() }));
vi.mock('./ui/MentionMenu', () => ({ MentionMenu: vi.fn() }));

it('unmounts the rendered tile when CodeMirror destroys an equal replacement widget', async () => {
	vi.stubGlobal('document', { createElement: () => ({ dataset: {}, style: {}, append: vi.fn() }) });
	try {
		const display = {
			kind: 'pill' as const,
			type: 'bot',
			glyph: '',
			label: 'Scout',
			tile: 'first',
		};
		const widget = new PillWidget(display);
		const dom = widget.toDOM();
		const replacement = new PillWidget({ ...display });
		expect(widget.eq(replacement)).toBe(true);
		expect(widget.eq(new PillWidget({ ...display, tile: 'second' }))).toBe(false);
		expect(mock.render).toHaveBeenCalledWith('first');
		replacement.destroy(dom);
		await Promise.resolve();
		expect(mock.unmount).toHaveBeenCalledOnce();
	} finally {
		vi.unstubAllGlobals();
	}
});
it('renders inline bot addresses as pill slots and leaves example code intact', () => {
	const text = jointMessageTokens('Thanks, **@Scout**. Try `@Scout`.', [
		{ id: 's', name: 'Scout' },
	]);
	const html = userMarkdown.render(text);
	expect(html).toContain('data-prompt-token="@[bot:s]"');
	expect(html).toContain('<code>@Scout</code>');
});
