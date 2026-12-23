import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ReactElement, ReactNode } from 'react';
import { brigadirBot, type Bot, type BotView, type BrigadirChatMeta } from '@brigadir/core';

/**
 * A server render cannot type into the filter or click: the test sets the filter's text through `useState('')` and, to click the fold
 * button, calls the component as a function with plain hooks and reads the button's handler from the element tree.
 */
const hoisted = vi.hoisted(() => ({
	query: null as string | null,
	direct: false,
	slot: 0,
	pending: new Map<number, unknown>(),
	brigadirChatMenu: vi.fn(async (_id: string) => 'rename'),
	botAction: vi.fn(async (_action: unknown) => {}),
}));
vi.mock('react', async (load) => {
	const actual = await load<typeof import('react')>();
	const useState = ((init: unknown) => {
		const value = typeof init === 'function' ? (init as () => unknown)() : init;
		if (hoisted.direct) {
			const slot = hoisted.slot++;
			return [
				hoisted.pending.get(slot) ?? value,
				(next: unknown) => hoisted.pending.set(slot, next),
			];
		}
		if (value === '' && hoisted.query !== null) return [hoisted.query, () => {}];
		return actual.useState(init);
	}) as typeof actual.useState;
	const useRef = ((init: unknown) =>
		hoisted.direct ? { current: init } : actual.useRef(init)) as typeof actual.useRef;
	return { ...actual, default: { ...actual, useState, useRef }, useState, useRef };
});
vi.mock('./brigadir-data', () => ({ useBrigadirList: () => null }));
vi.stubGlobal('window', {
	brigadir: { botAction: hoisted.botAction, brigadirChatMenu: hoisted.brigadirChatMenu },
});
const { SidebarBots } = await import('./SidebarBots');

const chat = (n: number, title = `Chat ${n}`): BrigadirChatMeta => ({
	id: `chat-${String(n).padStart(4, '0')}`,
	title,
	createdAt: '2026-12-15T10:00:00.000Z',
	updatedAt: new Date(Date.UTC(2026, 11, 15, 10, 60 - n)).toISOString(),
	archived: false,
});
const bot = (id: string, name: string, extra: Partial<Bot> = {}): Bot => ({
	...brigadirBot(null),
	id,
	name,
	permissions: 'read',
	...extra,
});
const view = (
	b: Bot,
	chats: BrigadirChatMeta[] = [],
	archived: BrigadirChatMeta[] = []
): BotView => ({
	bot: b,
	chats,
	archived,
	activity: [],
});
const brigadir = (chats: BrigadirChatMeta[] = []) => view(brigadirBot(null), chats);
const props = (bots: BotView[] | null, extra: Record<string, unknown> = {}) => ({
	locale: 'en' as const,
	state: bots ? { bots } : null,
	bot: null,
	chat: null,
	all: false,
	list: 'bots' as const,
	groups: [],
	projects: [],
	selectedCase: null,
	onList: () => {},
	onCase: () => {},
	onOpen: () => {},
	onAllBots: () => {},
	onNewBot: () => {},
	onIcon: () => {},
	onSettings: () => {},
	...extra,
});
const render = (
	bots: BotView[] | null,
	query: string | null = null,
	extra: Record<string, unknown> = {}
) => {
	hoisted.query = query;
	return renderToStaticMarkup(<SidebarBots {...props(bots, extra)} />);
};
/** The markup of one bot's section. */
const section = (html: string, id: string) => {
	const start = html.indexOf(`data-bot-row="${id}"`);
	if (start < 0) return null;
	const end = html.indexOf('</section>', start);
	return html.slice(start, end);
};
const chatRows = (html: string) =>
	[...html.matchAll(/data-brigadir-row="([^"]+)"/g)].map((m) => m[1]);

beforeEach(() => {
	hoisted.query = null;
	hoisted.direct = false;
	hoisted.pending.clear();
	hoisted.botAction.mockClear();
});

describe('the Bots list (spec/bots#sidebar)', () => {
	it('shows loading rows until the bots arrive', () => {
		const html = render(null);
		expect(html).not.toContain('data-bot-row');
		expect(html).not.toContain('data-bots-all');
	});
	it('shows `All bots` only with more than one bot', () => {
		expect(render([brigadir()])).not.toContain('data-bots-all');
		const html = render([brigadir(), view(bot('scout', 'Scout'))]);
		expect(html).toContain('data-bots-all');
		expect(html).toContain('All bots');
	});
	it('has the filter and the New bot button', () => {
		const html = render([brigadir()]);
		expect(html).toContain('Filter bots and chats');
		expect(html).toContain('aria-label="New bot…"');
	});
	it('names each bot, Brigadir first, with the latest chat title or `No chats yet`', () => {
		const html = render([
			brigadir([chat(1, 'Release plan'), chat(2)]),
			view(bot('scout', 'Scout')),
		]);
		expect(html.indexOf('data-bot-row="brigadir"')).toBeLessThan(
			html.indexOf('data-bot-row="scout"')
		);
		const first = section(html, 'brigadir')!;
		expect(first).toContain('>Brigadir</span>');
		expect(first).toMatch(/<small[^>]*>Release plan<\/small>/);
		const scout = section(html, 'scout')!;
		expect(scout).toContain('>Scout</span>');
		expect(scout).toMatch(/<small[^>]*>No chats yet<\/small>/);
	});
	it('shows a Paused tag alongside the second line', () => {
		const html = render([brigadir(), view(bot('scout', 'Scout', { paused: true }))]);
		expect(section(html, 'scout')).toContain('>Paused</span>');
		expect(section(html, 'scout')).toContain('>No chats yet</small>');
		expect(section(html, 'scout')).toContain('data-paused="true"');
	});
	it('lists at most five chats under an open bot, then `Show more`', () => {
		const chats = [1, 2, 3, 4, 5, 6, 7].map((n) => chat(n));
		const html = render([brigadir(chats)]);
		expect(chatRows(html)).toEqual(chats.slice(0, 5).map((item) => item.id));
		expect(html).toContain('data-bot-more="brigadir"');
		expect(html).toContain('Show more');
		const five = render([brigadir(chats.slice(0, 5))]);
		expect(chatRows(five)).toHaveLength(5);
		expect(five).not.toContain('data-bot-more');
	});
	it('keeps a selected chat older than the five visible', () => {
		const chats = [1, 2, 3, 4, 5, 6, 7].map((n) => chat(n));
		const html = render([brigadir(chats)], null, { bot: 'brigadir', chat: chats[6]!.id });
		expect(chatRows(html)).toEqual([...chats.slice(0, 5), chats[6]!].map((item) => item.id));
	});
	it('counts the archive, folded', () => {
		const html = render([view(brigadirBot(null), [chat(1)], [chat(8, 'Old'), chat(9, 'Older')])]);
		expect(html).toContain('In the archive');
		expect(html).toMatch(/data-bot-archive="brigadir"[^>]*aria-expanded="false"/);
		expect(chatRows(html)).toEqual([chat(1).id]);
	});
	it('folds a collapsed bot (spec/bots#fold)', () => {
		const html = render([
			brigadir([chat(1)]),
			view(bot('scout', 'Scout', { collapsed: true }), [chat(2)]),
		]);
		expect(section(html, 'brigadir')).toMatch(
			/aria-label="Collapse bot · Brigadir"[^>]*aria-expanded="true"/
		);
		expect(section(html, 'scout')).toMatch(
			/aria-label="Expand bot · Scout"[^>]*aria-expanded="false"/
		);
		expect(section(html, 'scout')).toMatch(/^data-bot-row="scout"/);
		expect(html).toMatch(/data-open="false" data-bot-row="scout"/);
	});
});

describe('the Bots filter (spec/bots#sidebar)', () => {
	const bots = () => [
		brigadir([chat(1, 'Release plan'), chat(2, 'Login test')]),
		view(bot('scout', 'Scout', { collapsed: true }), [chat(3, 'CI flakes')]),
		view(bot('herald', 'Herald'), [chat(4, 'Weekly notes')], [chat(5, 'Old release')]),
	];
	it('matches chat titles and shows the matching chats only, without `All bots`', () => {
		const html = render(bots(), 'release');
		expect(html).not.toContain('data-bots-all');
		expect(section(html, 'brigadir')).not.toBeNull();
		expect(section(html, 'scout')).toBeNull();
		expect(section(html, 'herald')).not.toBeNull();
		// Archived matches show while the filter holds.
		expect(chatRows(html)).toEqual([chat(1).id, chat(5).id]);
	});
	it('matches bot names, case aside, and unfolds a folded match', () => {
		const html = render(bots(), 'SCO');
		expect(section(html, 'brigadir')).toBeNull();
		expect(section(html, 'herald')).toBeNull();
		expect(section(html, 'scout')).not.toBeNull();
		expect(html).toMatch(/data-open="true" data-bot-row="scout"/);
	});
	it('unfolds a folded bot for a chat match', () => {
		const html = render(bots(), 'flakes');
		expect(html).toMatch(/data-open="true" data-bot-row="scout"/);
		expect(chatRows(html)).toEqual([chat(3).id]);
	});
	it('says `No matches` when nothing matches', () => {
		const html = render(bots(), 'zzz');
		expect(html).toContain('No matches');
		expect(html).not.toContain('data-bot-row');
		expect(render(bots(), '')).not.toContain('No matches');
	});
	it('shows every matching chat, past five, without `Show more`', () => {
		const chats = [1, 2, 3, 4, 5, 6, 7].map((n) => chat(n, `Deploy ${n}`));
		const html = render([brigadir(chats)], 'deploy');
		expect(chatRows(html)).toHaveLength(7);
		expect(html).not.toContain('data-bot-more');
	});
});

describe('the fold button (spec/bots#fold)', () => {
	type Node = ReactElement<Record<string, unknown> & { children?: ReactNode }>;
	function find(node: ReactNode, match: (element: Node) => boolean): Node | null {
		if (Array.isArray(node)) {
			for (const child of node) {
				const hit = find(child, match);
				if (hit) return hit;
			}
			return null;
		}
		if (!node || typeof node !== 'object' || !('props' in node)) return null;
		const element = node as Node;
		if (match(element)) return element;
		return find(element.props.children, match);
	}
	it.each(['rename', 'archive', 'delete'])(
		'warns that %s applies to every participant',
		async (action) => {
			const shared = chat(1);
			shared.joint = {
				members: [
					{ id: 'brigadir', name: 'Brigadir' },
					{ id: 'scout', name: 'Scout' },
				],
				state: 'done',
				projects: [],
				start: 1,
				count: 3,
			};
			const tree = () => {
				hoisted.slot = 0;
				return SidebarBots(props([view(bot('scout', 'Scout'), [shared])]));
			};
			hoisted.direct = true;
			hoisted.brigadirChatMenu.mockResolvedValueOnce(action);
			try {
				const row = find(tree(), (element) => element.props['data-brigadir-row'] === shared.id)!;
				(row.props.onContextMenu as (event: { preventDefault(): void }) => void)({
					preventDefault: () => {},
				});
				await vi.waitFor(() => expect(hoisted.pending.size).toBe(1));
				const dialog = find(
					tree(),
					(element) =>
						typeof element.props.cancel === 'function' || typeof element.props.save === 'function'
				)!;
				expect(String(dialog.props.note ?? dialog.props.children)).toContain(
					'Applies to the joint chat for all its bots.'
				);
			} finally {
				hoisted.direct = false;
			}
		}
	);
	const foldButton = (bots: BotView[], name: string) => {
		hoisted.direct = true;
		try {
			const tree = (SidebarBots as (p: ReturnType<typeof props>) => ReactNode)(props(bots));
			return find(tree, (element) =>
				String(element.props['aria-label'] ?? '').endsWith(`bot · ${name}`)
			);
		} finally {
			hoisted.direct = false;
		}
	};
	const two = () => [brigadir(), view(bot('scout', 'Scout', { collapsed: true }))];
	it('folds that bot on a click', () => {
		const button = foldButton(two(), 'Brigadir')!;
		(button.props.onClick as (event: { altKey: boolean }) => void)({ altKey: false });
		expect(hoisted.botAction).toHaveBeenCalledWith({
			kind: 'collapse',
			id: 'brigadir',
			collapsed: true,
		});
	});
	it('unfolds a folded bot on a click', () => {
		const button = foldButton(two(), 'Scout')!;
		(button.props.onClick as (event: { altKey: boolean }) => void)({ altKey: false });
		expect(hoisted.botAction).toHaveBeenCalledWith({
			kind: 'collapse',
			id: 'scout',
			collapsed: false,
		});
	});
	it('folds or unfolds every bot on ⌥-click', () => {
		const button = foldButton(two(), 'Brigadir')!;
		(button.props.onClick as (event: { altKey: boolean }) => void)({ altKey: true });
		expect(hoisted.botAction).toHaveBeenCalledWith({ kind: 'collapse', id: null, collapsed: true });
		const folded = foldButton(two(), 'Scout')!;
		(folded.props.onClick as (event: { altKey: boolean }) => void)({ altKey: true });
		expect(hoisted.botAction).toHaveBeenLastCalledWith({
			kind: 'collapse',
			id: null,
			collapsed: false,
		});
	});
});
it('keeps the newest reason and a distinct count on a folded row', () => {
	const request = {
		kind: 'question' as const,
		id: 'q',
		chat: 'chat-0001',
		at: '2026-01-01',
		title: 'Which project?',
	};
	const scout = {
		...view(bot('scout', 'Scout', { collapsed: true })),
		requests: [
			request,
			request,
			{ ...request, id: 'next', at: '2026-01-02', title: 'Which branch?' },
		],
	};
	const html = render([brigadir(), scout]);
	expect(section(html, 'scout')).toContain('Question · Which branch?');
	expect(section(html, 'scout')).toContain('Needs you · 2');
});

it('projects one chat under both participants and selects only the row used to open it', async () => {
	const { shareChats } = await import('@brigadir/core');
	const shared = chat(1);
	shared.joint = {
		members: [
			{ id: 'brigadir', name: 'Brigadir' },
			{ id: 'scout', name: 'Scout' },
		],
		projects: [{ id: 'p', name: 'choice' }],
		state: 'running',
		start: 1,
		count: 4,
	};
	const views = shareChats([brigadir([shared]), view(bot('scout', 'Scout'))]);
	expect(views[1]!.chats[0]).toBe(shared);
	const html = render(views, null, { bot: 'scout', chat: shared.id });
	expect(chatRows(html)).toEqual([shared.id, shared.id]);
	expect(html.match(/Brigadir \+ Scout · choice/g)).toHaveLength(2);
	expect(section(html, 'scout')).toMatch(/data-brigadir-row="chat-0001" aria-pressed="true"/);
	expect(section(html, 'brigadir')).toMatch(/data-brigadir-row="chat-0001" aria-pressed="false"/);
});
