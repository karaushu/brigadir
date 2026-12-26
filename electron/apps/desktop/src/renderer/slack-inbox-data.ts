import { useEffect, useState } from 'react';
import { create } from 'zustand';
import {
	addDays,
	chatDayLabel,
	dayKey,
	dayStart,
	relativeAge,
	slackConversationMatches,
	slackInPeriod,
	slackSorted,
	slackTsMs,
	t,
	weekKey,
	type Locale,
	type MessageKey,
	type SlackConversationRow,
	type SlackFolder,
	type SlackInboxView,
	type SlackPeriod,
	type SlackSort,
	type SlackTypeFilter,
	type SlackWeekRow,
} from '@brigadir/core';
import type { SlackPlace } from './store';

/** spec/todo-and-slack-inbox#slack-inbox: the Slack section's view, kept in step with main by `slack-inbox:changed`; `null` while it loads. */
export function useSlackInbox(on: boolean) {
	const [view, setView] = useState<SlackInboxView | null>(null),
		[error, setError] = useState(false);
	useEffect(() => {
		if (!on) {
			setView(null);
			return;
		}
		let active = true;
		const off = window.brigadir.onSlackInbox((value) => {
			setView(value);
			setError(false);
		});
		void window.brigadir.readSlackInbox().then(
			(value) => active && setView(value),
			() => active && setError(true)
		);
		return () => {
			active = false;
			off();
		};
	}, [on]);
	return { view, error };
}

/** spec/todo-and-slack-inbox#slack-inbox-silent: `No answer · 2 d`. */
export const slackSilentText = (locale: Locale, since: string, now: number) =>
	`${t(locale, 'No answer')} · ${relativeAge(locale, new Date(slackTsMs(since)).toISOString(), now)}`;
const at = (day: string) => new Date(dayStart(day) + 12 * 3_600_000);
/** `Thursday, Nov 20` — a day in full. */
export function slackDayName(locale: Locale, day: string): string {
	return new Intl.DateTimeFormat(locale, {
		weekday: 'long',
		month: 'short',
		day: 'numeric',
	}).format(at(day));
}
/** spec/todo-and-slack-inbox#slack-inbox-entry: `Today`, `Yesterday`, then weekdays and dates. */
export function slackDayLabel(locale: Locale, day: string, now = Date.now()): string {
	const today = dayKey(now);
	if (day === today) return t(locale, 'Today');
	if (day === addDays(today, -1)) return t(locale, 'Yesterday');
	return slackDayName(locale, day);
}
/** `Nov 10–16`, `Oct 27 – Nov 2`. */
export function slackRange(locale: Locale, from: string, to: string): string {
	const format = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' });
	return format.formatRange(at(from), at(to)).replace(/\s*–\s*/, '–');
}
/** spec/todo-and-slack-inbox#slack-inbox-entry: `This week`, `Last week`, then `Nov 10–16`. */
export function slackWeekLabel(locale: Locale, week: SlackWeekRow, now = Date.now()): string {
	const current = weekKey(dayKey(now));
	if (week.week === current) return t(locale, 'This week (row)');
	if (week.week === weekKey(addDays(dayKey(now), -7))) return t(locale, 'Last week');
	return slackRange(locale, week.from, week.to);
}
export function slackMonthLabel(locale: Locale, month: string): string {
	const [year, number] = month.split('-').map(Number) as [number, number];
	return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(
		new Date(year, number - 1, 15)
	);
}
/** `14:20`. */
export function slackClock(locale: Locale, ts: string): string {
	return new Intl.DateTimeFormat(locale, {
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23',
	}).format(new Date(slackTsMs(ts)));
}
/** A row's time: today the clock, then `Yesterday`, then the date. */
export function slackRowTime(locale: Locale, ts: string, now = Date.now()): string {
	const day = dayKey(slackTsMs(ts)),
		today = dayKey(now);
	if (day === today) return slackClock(locale, ts);
	if (day === addDays(today, -1)) return t(locale, 'Yesterday');
	return new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' }).format(at(day));
}
/** `Due Friday, Dec 4` — the reader's `What they want`. */
export function slackDue(locale: Locale, due: string): string {
	return t(locale, 'Due {date}').replace('{date}', slackDayName(locale, due));
}
/** `By Fri` — a row's chip. */
export function slackDueShort(locale: Locale, due: string): string {
	return t(locale, 'By {date}').replace(
		'{date}',
		new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(at(due))
	);
}
/** `Thu, Nov 26` — a picked day's segment, a day sub-header of the list. */
export function slackDayShort(locale: Locale, day: string): string {
	return new Intl.DateTimeFormat(locale, {
		weekday: 'short',
		month: 'short',
		day: 'numeric',
	}).format(at(day));
}
/** A list's day sub-header: `Today`, `Yesterday`, then `Sat, Nov 28`. */
export const slackDayHeader = (locale: Locale, day: string, now = Date.now()) =>
	chatDayLabel(locale, day, dayKey(now));

/* ——— the section's list: its place, folders and options ——— */
/** spec/todo-and-slack-inbox#slack-inbox-folders: a folder's name and glyph. */
export const slackFolders: readonly {
	folder: SlackFolder;
	name: MessageKey;
	glyph: 'bubble' | 'agent-hourglass' | 'review-info' | 'clock' | 'tick';
}[] = [
	{ folder: 'reply', name: 'Needs reply', glyph: 'bubble' },
	{ folder: 'waiting', name: 'Waiting on them', glyph: 'agent-hourglass' },
	{ folder: 'fyi', name: 'FYI', glyph: 'review-info' },
	{ folder: 'snoozed', name: 'Snoozed', glyph: 'clock' },
	{ folder: 'done', name: 'Done (folder)', glyph: 'tick' },
];
export const slackFolderName = (locale: Locale, folder: SlackFolder) =>
	t(locale, slackFolders.find((item) => item.folder === folder)!.name);
export type SlackListOptions = {
	period: SlackPeriod;
	type: SlackTypeFilter;
	sort: SlackSort;
	group: boolean;
};
/** spec/todo-and-slack-inbox#slack-inbox-entry: everything of the last 30 days, `Longest waiting` first in `Needs reply`. */
export const slackDefaultOptions = (): SlackListOptions => ({
	period: { kind: 'month' },
	type: 'all',
	sort: 'waiting',
	group: false,
});
/**
 * The section's own state for the window, not the disk: the filter's text, the period, type, sort and grouping of `Inbox`, `People` and
 * `Archive`, the groups folded or unfolded by hand, the reply typed into each conversation, and the sidebar's list the screen draws into.
 */
export const useSlackUi = create<{
	query: string;
	options: Partial<Record<SlackPlace['kind'], SlackListOptions>>;
	folded: Record<string, boolean>;
	replies: Record<string, string>;
	slot: HTMLElement | null;
}>(() => ({ query: '', options: {}, folded: {}, replies: {}, slot: null }));
export function slackOptions(
	place: SlackPlace,
	all: Partial<Record<SlackPlace['kind'], SlackListOptions>>
) {
	return all[place.kind] ?? slackDefaultOptions();
}
export function setSlackOptions(place: SlackPlace, patch: Partial<SlackListOptions>) {
	useSlackUi.setState((state) => ({
		options: {
			...state.options,
			[place.kind]: { ...slackOptions(place, state.options), ...patch },
		},
	}));
}

/* ——— the list's groups ——— */
export type SlackGroup = {
	id: string;
	name: string;
	count: number;
	shut: boolean;
	rows: SlackConversationRow[];
	/** `People`: the group is this person's. */ person?: string;
	/** `Archive`: the group is this month's (read-only). */ month?: string;
	/** The month is being read. */ loading?: boolean;
};
/** `Longest waiting` orders what waits for the person; the rest of the group follows, the newest first. */
function sorted(
	rows: readonly SlackConversationRow[],
	options: SlackListOptions,
	view: SlackInboxView,
	name: (id: string) => string
) {
	if (options.sort !== 'waiting') return slackSorted(rows, options.sort, name, view.vip);
	const waits = (row: SlackConversationRow) => row.folder === 'reply';
	return [
		...slackSorted(rows.filter(waits), 'waiting', name),
		...slackSorted(
			rows.filter((row) => !waits(row)),
			'newest',
			name
		),
	];
}
/**
 * spec/todo-and-slack-inbox#slack-inbox-entry: the list as groups — `Inbox`: the folders that have conversations, `FYI`, `Snoozed` and `Done`
 * folded at first; `People`: who has a conversation in `Needs reply` or `Waiting on them` and every VIP, VIPs first, a VIP with nothing
 * open folded; `Archive`: the months, the open one with its rows. While something is typed into the filter the groups with matches stand open.
 */
export function slackGroups({
	locale,
	view,
	place,
	month,
	options,
	query,
	folded,
	now = Date.now(),
}: {
	locale: Locale;
	view: SlackInboxView;
	place: SlackPlace;
	/** The rows of the open archive month; null while they are read. */ month:
		SlackConversationRow[] | null;
	options: SlackListOptions;
	query: string;
	folded: Record<string, boolean>;
	now?: number;
}): SlackGroup[] {
	const name = (id: string) => view.people[id] ?? id,
		typed = !!query.trim();
	const pick = (rows: readonly SlackConversationRow[]) =>
		sorted(
			rows.filter(
				(row) =>
					(options.type === 'all' || row.type === options.type) &&
					slackConversationMatches(row, name, query)
			),
			options,
			view,
			name
		);
	if (place.kind === 'archive')
		return view.archive.map((item) => {
			const open = place.month === item.month,
				rows = open && month ? pick(month) : [];
			return {
				id: `month:${item.month}`,
				name: slackMonthLabel(locale, item.month),
				count: open && month ? rows.length : item.conversations,
				shut: !open,
				rows,
				month: item.month,
				loading: open && !month,
			};
		});
	const shown = pick(view.conversations.filter((row) => slackInPeriod(row, options.period, now))),
		group = (
			id: string,
			title: string,
			rows: SlackConversationRow[],
			shut: boolean,
			person?: string
		): SlackGroup => ({
			id,
			name: title,
			count: rows.length,
			shut: typed ? false : (folded[id] ?? shut),
			rows,
			...(person ? { person } : {}),
		});
	if (place.kind === 'inbox')
		return slackFolders
			.map(({ folder }) =>
				group(
					folder,
					slackFolderName(locale, folder),
					shown.filter((row) => row.folder === folder),
					folder !== 'reply' && folder !== 'waiting'
				)
			)
			.filter((item) => item.rows.length);
	const active = (row: SlackConversationRow) => row.folder === 'reply' || row.folder === 'waiting',
		people = new Set([...view.vip, ...view.conversations.filter(active).map((row) => row.author)]);
	// A conversation stands once: with its newest author, else with a VIP who wrote in it.
	const owner = (row: SlackConversationRow) =>
		people.has(row.author) ? row.author : row.authors.find((id) => view.vip.includes(id));
	return [...people]
		.sort(
			(a, b) =>
				Number(view.vip.includes(b)) - Number(view.vip.includes(a)) ||
				name(a).localeCompare(name(b))
		)
		.map((user) => {
			const rows = shown.filter((row) => row.folder !== 'snoozed' && owner(row) === user);
			return group(`person:${user}`, name(user), rows, !rows.some(active), user);
		})
		.filter((item) => item.rows.length || !typed);
}
export function setSlackReply(key: string, text: string) {
	useSlackUi.setState((state) => ({ replies: { ...state.replies, [key]: text } }));
}

/* ——— Snooze ——— */
/** spec/todo-and-slack-inbox#slack-inbox-mention: `Later today · 17:00` (before 16:00), `Tomorrow · 9:00`, `Monday · 9:00`, a picked day at 9:00. */
export function slackSnoozeTimes(now = Date.now()) {
	const at = (day: string, hour: number) => new Date(dayStart(day) + hour * 3_600_000),
		today = dayKey(now),
		weekday = new Date(now).getDay(),
		monday = addDays(today, (8 - weekday) % 7 || 7);
	return {
		later: new Date(now).getHours() < 16 ? at(today, 17) : null,
		tomorrow: at(addDays(today, 1), 9),
		monday: at(monday, 9),
		day: (day: string) => at(day, 9),
	};
}
/** `Snoozed till 9:00` (today), `… tomorrow 9:00`, `… Monday 9:00`, `… Thu, Dec 3 9:00`. */
export function slackSnoozedText(locale: Locale, until: string, now = Date.now()): string {
	const date = new Date(until),
		day = dayKey(date.getTime()),
		today = dayKey(now),
		time = slackTime(locale, date);
	if (day === today) return t(locale, 'Snoozed till {time}').replace('{time}', time);
	if (day === addDays(today, 1))
		return t(locale, 'Snoozed till tomorrow {time}').replace('{time}', time);
	if (date.getDay() === 1 && day <= addDays(today, 7))
		return t(locale, 'Snoozed till Monday {time}').replace('{time}', time);
	return t(locale, 'Snoozed till {date} {time}')
		.replace('{date}', slackDayShort(locale, day))
		.replace('{time}', time);
}
/** `9:00`, `17:00` — a snooze's time, the hour without its leading zero. */
export function slackTime(_locale: Locale, date: Date): string {
	return `${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`;
}
