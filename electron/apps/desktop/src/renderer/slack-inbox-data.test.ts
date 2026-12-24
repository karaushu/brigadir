import { describe, expect, it } from 'vitest';
import type { SlackConversationRow, SlackInboxView } from '@brigadir/core';
import type { SlackPlace } from './store';
import {
	slackDefaultOptions,
	slackGroups,
	slackSnoozedText,
	slackSnoozeTimes,
} from './slack-inbox-data';
import { threadPieces } from './SlackInbox';

const now = new Date(2026, 10, 30, 12).getTime();
const row = (
	key: string,
	folder: SlackConversationRow['folder'],
	authors: string[],
	daysAgo = 0,
	value: Partial<SlackConversationRow> = {}
) =>
	({
		key,
		folder,
		author: authors[0]!,
		authors,
		ts: String(now / 1000 - daysAgo * 86_400),
		waitingSince: null,
		type: 'dm',
		channel: 'D1',
		channelName: null,
		text: key,
		agent: null,
		...value,
	}) as SlackConversationRow;
const local = (y: number, m: number, d: number, h: number, min = 0) =>
	new Date(y, m - 1, d, h, min).getTime();

describe('the Slack section list (spec/todo-and-slack-inbox#slack-inbox-entry)', () => {
	const conversations = [
		row('fresh', 'reply', ['U1']),
		row('old', 'reply', ['U2'], 3),
		row('snoozed', 'snoozed', ['U1']),
		row('done', 'done', ['U3', 'U2']),
	];
	const view = {
		conversations,
		people: { U1: 'Olena', U2: 'Ihor', U3: 'Bohdan', U4: 'Daryna' },
		vip: ['U4', 'U2'],
		archive: [{ month: '2026-09', conversations: 7 }],
	} as unknown as SlackInboxView;
	const groups = (
		place: SlackPlace,
		extra: {
			query?: string;
			folded?: Record<string, boolean>;
			month?: SlackConversationRow[];
		} = {},
		options = slackDefaultOptions()
	) =>
		slackGroups({
			locale: 'en',
			view,
			place,
			month: extra.month ?? null,
			options,
			query: extra.query ?? '',
			folded: extra.folded ?? {},
			now,
		}).map((group) => ({
			id: group.id,
			shut: group.shut,
			rows: group.rows.map((item) => item.key),
		}));

	it('groups the inbox by folder: the longest waiting first, what needs nothing folded, no empty folders', () => {
		expect(groups({ kind: 'inbox' })).toEqual([
			{ id: 'reply', shut: false, rows: ['old', 'fresh'] },
			{ id: 'snoozed', shut: true, rows: ['snoozed'] },
			{ id: 'done', shut: true, rows: ['done'] },
		]);
	});
	it('keeps a fold made by hand, and opens every group with a match while the filter has text', () => {
		const folded = { reply: true, done: false };
		expect(groups({ kind: 'inbox' }, { folded }).map(({ id, shut }) => [id, shut])).toEqual([
			['reply', true],
			['snoozed', true],
			['done', false],
		]);
		expect(groups({ kind: 'inbox' }, { folded, query: 'olena' })).toEqual([
			{ id: 'reply', shut: false, rows: ['fresh'] },
			{ id: 'snoozed', shut: false, rows: ['snoozed'] },
		]);
	});
	it('hides what is out of the period', () => {
		const today = { ...slackDefaultOptions(), period: { kind: 'today' } as const };
		expect(groups({ kind: 'inbox' }, {}, today)[0]!.rows).toEqual(['fresh']);
	});
	it('puts VIPs first and every conversation once: with its newest author, else with a VIP in it', () => {
		expect(groups({ kind: 'people' })).toEqual([
			{ id: 'person:U4', shut: true, rows: [] },
			{ id: 'person:U2', shut: false, rows: ['old', 'done'] },
			{ id: 'person:U1', shut: false, rows: ['fresh'] },
		]);
	});
	it('lists the archive by month, with the rows of the open one', () => {
		expect(groups({ kind: 'archive', month: null })).toEqual([
			{ id: 'month:2026-09', shut: true, rows: [] },
		]);
		expect(
			groups({ kind: 'archive', month: '2026-09' }, { month: [row('a', 'done', ['U1'], 80)] })
		).toEqual([{ id: 'month:2026-09', shut: false, rows: ['a'] }]);
	});
});

describe('Snooze (spec/todo-and-slack-inbox#slack-inbox-mention)', () => {
	it('offers Later today only before 16:00, then tomorrow and the next Monday at 9:00', () => {
		// Monday, Nov 30 2026.
		const morning = slackSnoozeTimes(local(2026, 11, 30, 10));
		expect(morning.later?.getHours()).toBe(17);
		expect(morning.tomorrow.getTime()).toBe(local(2026, 12, 1, 9));
		expect(morning.monday.getTime()).toBe(local(2026, 12, 7, 9));
		expect(slackSnoozeTimes(local(2026, 11, 30, 16, 30)).later).toBeNull();
		// Sunday: Monday is tomorrow.
		expect(slackSnoozeTimes(local(2026, 12, 6, 10)).monday.getTime()).toBe(local(2026, 12, 7, 9));
	});
	it('says till when', () => {
		const now = local(2026, 11, 30, 10);
		expect(slackSnoozedText('en', new Date(local(2026, 11, 30, 17)).toISOString(), now)).toBe(
			'Snoozed till 17:00'
		);
		expect(slackSnoozedText('en', new Date(local(2026, 12, 1, 9)).toISOString(), now)).toBe(
			'Snoozed till tomorrow 9:00'
		);
		expect(slackSnoozedText('en', new Date(local(2026, 12, 7, 9)).toISOString(), now)).toBe(
			'Snoozed till Monday 9:00'
		);
	});
});

describe('a conversation’s messages (spec/todo-and-slack-inbox#slack-inbox-mention)', () => {
	const ts = (h: number, m: number, d = 30) => `${local(2026, 11, d, h, m) / 1000}.000100`;
	it('folds two or more short replies in a row and parts the days of a thread', () => {
		const pieces = threadPieces([
			{ ts: ts(9, 0, 29), user: 'U1', text: 'Хто вирішує про ліміти API?' },
			{ ts: ts(9, 52), user: 'U1', text: 'Глянула 1.15 на стейджі' },
			{ ts: ts(9, 56), user: 'U1', text: 'ок' },
			{ ts: ts(9, 57), user: 'U2', text: 'дякую' },
			{ ts: ts(9, 58), user: 'U1', text: ':+1:' },
			{ ts: ts(10, 20), user: 'U1', text: 'ок' },
			{ ts: ts(10, 21), user: 'U1', text: 'тексти в Notion' },
		]);
		expect(pieces.map((piece) => piece.kind)).toEqual([
			'day',
			'message',
			'day',
			'message',
			'acks',
			'message',
		]);
		const acks = pieces.find((piece) => piece.kind === 'acks');
		expect(acks?.kind === 'acks' && acks.messages.length).toBe(4);
	});
});
