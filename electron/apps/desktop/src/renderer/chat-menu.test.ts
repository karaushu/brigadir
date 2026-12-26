import type { MouseEvent } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { chatLogLinkClick, openChatMenu } from './chat-menu';

const opened: string[] = [],
	copied: string[] = [];
let action: string | null = null;
let shown: unknown = null;
/** Runs while the native menu is open, before its action comes back. */
let whileOpen: (() => void) | null = null;
vi.stubGlobal('window', {
	brigadir: {
		openWebLink: async (url: string) => void opened.push(url),
		copyText: async (text: string) => void copied.push(text),
		chatMenu: async (state: unknown) => {
			shown = state;
			whileOpen?.();
			return action;
		},
	},
});
const noSelection = () => null;
vi.stubGlobal('getSelection', noSelection);

/** A node inside a `role="log"` that is (or sits in) an anchor with `href`, or no anchor at all. */
const node = (href: string | null) => {
	const anchor = href === null ? null : { getAttribute: () => href };
	return {
		closest: (selector: string) =>
			selector === 'a' ? anchor : selector === '[role="log"]' ? {} : null,
	};
};
const event = (target: unknown, prevented = false) => {
	const fake = {
		target,
		defaultPrevented: prevented,
		nativeEvent: { defaultPrevented: prevented },
		preventDefault: () => {
			fake.defaultPrevented = true;
		},
	};
	return fake;
};

afterEach(() => {
	opened.length = 0;
	copied.length = 0;
	action = shown = null;
	whileOpen = null;
	vi.stubGlobal('getSelection', noSelection);
});

describe('spec/chat#web-links a log without a task', () => {
	it('opens an http(s) link in the system browser and never lets the window navigate', () => {
		const click = event(node('https://api.slack.com/apps'));
		chatLogLinkClick(click as unknown as MouseEvent);
		expect(click.defaultPrevented).toBe(true);
		expect(opened).toEqual(['https://api.slack.com/apps']);
	});
	it('blocks a link the system may not open without opening it', () => {
		const click = event(node('javascript:alert(1)'));
		chatLogLinkClick(click as unknown as MouseEvent);
		expect(click.defaultPrevented).toBe(true);
		expect(opened).toEqual([]);
	});
	it('leaves a click a link already handled (WebLink) and a click off a link alone', () => {
		chatLogLinkClick(event(node('https://a.example'), true) as unknown as MouseEvent);
		const plain = event(node(null));
		chatLogLinkClick(plain as unknown as MouseEvent);
		expect(plain.defaultPrevented).toBe(false);
		expect(opened).toEqual([]);
	});
});

describe('spec/chat#context-menu a log without a task', () => {
	const menu = async (href: string, chosen: string) => {
		action = chosen;
		await openChatMenu(
			event(node(href)) as unknown as MouseEvent,
			null,
			() => null,
			() => {}
		);
	};
	it('shows a web link, even for a GitHub PR address, and copies it', async () => {
		await menu('https://github.com/o/r/pull/1', 'copy-link');
		expect(shown).toMatchObject({ link: 'web', image: false });
		expect(copied).toEqual(['https://github.com/o/r/pull/1']);
	});
	it('opens the link in the system browser', async () => {
		await menu('https://docs.slack.dev/', 'open-link');
		expect(opened).toEqual(['https://docs.slack.dev/']);
	});
});

describe('spec/chat#context-menu Reply with quote', () => {
	/** A live selection the menu's focus can clear, as the system does. */
	const select = (text: string) => {
		const selection = {
			text,
			get isCollapsed() {
				return !selection.text;
			},
			toString: () => selection.text,
			removeAllRanges: () => {
				selection.text = '';
			},
		};
		vi.stubGlobal('getSelection', () => selection);
		return selection;
	};
	const menu = async (chosen: string, quote?: (text: string) => void) => {
		action = chosen;
		await openChatMenu(
			event(node(null)) as unknown as MouseEvent,
			null,
			() => null,
			() => {},
			quote
		);
	};
	it('quotes the selection as it was when the menu opened, even if the menu cleared it', async () => {
		const selection = select('first line\n\n  second line  ');
		whileOpen = () => selection.removeAllRanges();
		const quoted: string[] = [];
		await menu('quote', (text) => void quoted.push(text));
		expect(shown).toMatchObject({ selection: true, quote: true });
		expect(quoted).toEqual(['first line\n\n  second line  ']);
	});
	it('offers no Reply with quote in a log without a composer', async () => {
		select('some text');
		await menu('copy');
		expect(shown).toMatchObject({ selection: true, quote: false });
	});
	it('quotes nothing without a selection, or with only blank space selected', async () => {
		const quoted: string[] = [];
		await menu('quote', (text) => void quoted.push(text));
		expect(shown).toMatchObject({ selection: false, quote: true });
		select('  \n ');
		await menu('quote', (text) => void quoted.push(text));
		expect(shown).toMatchObject({ selection: false, quote: true });
		expect(quoted).toEqual([]);
	});
	it('hands the selection to a quick question, not to the quote', async () => {
		select('refund limit');
		action = 'quick';
		const asked: string[] = [],
			quoted: string[] = [];
		await openChatMenu(
			event(node(null)) as unknown as MouseEvent,
			null,
			() => null,
			() => {},
			(text) => void quoted.push(text),
			(text) => void asked.push(text)
		);
		expect(shown).toMatchObject({ selection: true, quick: true });
		expect(asked).toEqual(['refund limit']);
		expect(quoted).toEqual([]);
	});
	// spec/chat-turns-plans-and-questions#rewind
	it('offers going back only over a message that can be gone back to', async () => {
		const gone: string[] = [],
			open = (id: string) => {
				const over = {
					dataset: { chatMessage: id },
					closest: (selector: string) =>
						selector === '[data-chat-message]' ? over : selector === '[role="log"]' ? {} : null,
				};
				return openChatMenu(
					event(over) as unknown as MouseEvent,
					null,
					() => 'text',
					() => {},
					undefined,
					undefined,
					{ can: (item) => item === 'user-4', go: (item) => void gone.push(item) }
				);
			};
		action = 'back';
		await open('user-4');
		expect(shown).toMatchObject({ message: true, back: true });
		expect(gone).toEqual(['user-4']);
		action = null;
		await open('user-9');
		expect(shown).toMatchObject({ message: true, back: false });
	});
	it('runs only the chosen action: Copy message does not quote', async () => {
		select('picked');
		const quoted: string[] = [];
		await menu('copy-message', (text) => void quoted.push(text));
		expect(quoted).toEqual([]);
	});
});
