import { useMemo, useRef, useState, type RefObject } from 'react';
import {
	addDays,
	dayKey,
	slackTsMs,
	t,
	type Locale,
	type SlackConversationRow,
	type SlackInboxView,
	type SlackPeriod,
	type SlackSort,
	type SlackTypeFilter,
} from '@brigadir/core';
import { SearchField } from './ui/PanelSearch';
import { IconButton, Segments, SwitchMark } from './ui/Controls';
import { ChatCardChip } from './ui/ChatCard';
import { DayPicker, type DayMark } from './ui/DayPicker';
import { Glyph } from './ui/Glyph';
import { SkeletonRows } from './ui/Loading';
import { MenuItem, MenuPopover, MenuSection, MenuSeparator } from './ui/Popover';
import { toastError } from './ui/Toast';
import type { SlackPlace } from './store';
import {
	setSlackOptions,
	slackDayShort,
	slackDefaultOptions,
	slackOptions,
	useSlackUi,
} from './slack-inbox-data';
import styles from './App.module.css';
import s from './SlackInbox.module.css';

/** spec/todo-and-slack-inbox#slack-inbox-entry: a conversation's badge — amber dot Needs reply, green tick answered, none the rest. */
export const slackBadge = (row: Pick<SlackConversationRow, 'folder' | 'answered'>) =>
	row.folder === 'reply' ? 'waiting' : row.answered ? 'answered' : null;
/** The first word of a name: `Olena Kovalenko` → `Olena`. */
export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/**
 * spec/todo-and-slack-inbox#slack-inbox-entry: the Slack section's sidebar — `Filter conversations`, the filter menu and `Refresh`; `Inbox`,
 * `People`, `Archive`; under them the conversations, which the section's screen draws into this list, because its reader and keys act on
 * the same rows. Without the person's token the controls stand dimmed over an empty list.
 */
export function SidebarSlack({
	locale,
	view,
	place,
	filterRef,
	onPlace,
}: {
	locale: Locale;
	view: SlackInboxView | null;
	place: SlackPlace;
	filterRef?: RefObject<HTMLInputElement | null>;
	onPlace(place: SlackPlace): void;
}) {
	const query = useSlackUi((state) => state.query),
		[refreshing, setRefreshing] = useState(false),
		connected = !!view?.connected;
	const refresh = async () => {
		setRefreshing(true);
		try {
			await window.brigadir.refreshSlackInbox(null);
		} catch {
			toastError(t(locale, 'Could not read Slack.'));
		} finally {
			setRefreshing(false);
		}
	};
	return (
		<>
			<div className={styles.taskFilter} data-size="m" data-slack-off={!connected || undefined}>
				<SearchField
					className={styles.taskFilterField}
					locale={locale}
					label={t(locale, 'Filter conversations')}
					value={query}
					{...(filterRef ? { inputRef: filterRef } : {})}
					data-slack-filter
					onChange={(value) => useSlackUi.setState({ query: value })}
					onKeyDown={(event) => {
						if (event.key === 'Escape' && query) {
							event.preventDefault();
							useSlackUi.setState({ query: '' });
						}
					}}
				/>
				<FilterMenu locale={locale} view={view} place={place} onPlace={onPlace} />
				<IconButton
					label={t(locale, 'Refresh')}
					disabled={!connected || refreshing}
					onClick={() => void refresh()}
					data-slack-refresh>
					<Glyph name="refresh" size={14} />
				</IconButton>
			</div>
			<div className={s.places} data-size="m" data-slack-off={!connected || undefined}>
				<Segments
					label={t(locale, 'Conversations')}
					stretch
					options={[
						{ value: 'inbox', label: t(locale, 'Inbox') },
						{ value: 'people', label: t(locale, 'People (Slack)') },
						{ value: 'archive', label: t(locale, 'Archive (Slack)') },
					]}
					value={place.kind}
					optionAttribute="slack-place"
					onChange={(kind) =>
						onPlace(
							kind === 'archive'
								? { kind: 'archive', month: null }
								: { kind: kind as 'inbox' | 'people' }
						)
					}
				/>
			</div>
			{connected && <ActiveFilter locale={locale} place={place} />}
			<div
				data-sidebar-list
				data-sidebar-slack
				className={`${styles.projectList} ${s.slot}`}
				ref={setSlot}>
				{!view && <SkeletonRows count={4} height={56} />}
			</div>
		</>
	);
}
const setSlot = (slot: HTMLElement | null) => useSlackUi.setState({ slot });

const periodText = (locale: Locale, period: SlackPeriod) =>
	period.kind === 'day'
		? slackDayShort(locale, period.day)
		: t(
				locale,
				({ today: 'Today', yesterday: 'Yesterday', week: '7 days', month: '30 days' } as const)[
					period.kind
				]
			);
const typeNames = {
	all: 'All',
	dm: 'DMs',
	mention: 'Mentions',
	thread: 'Threads',
	group: 'Groups',
} as const satisfies Record<SlackTypeFilter, string>;
const sortNames = {
	waiting: 'Longest waiting',
	newest: 'Newest',
	person: 'Person (sort)',
	channel: 'Channel (sort)',
} as const satisfies Record<SlackSort, string>;

/** A period or a type that hides conversations is said over the list; a click shows them all again. */
function ActiveFilter({ locale, place }: { locale: Locale; place: SlackPlace }) {
	const options = slackOptions(
			place,
			useSlackUi((state) => state.options)
		),
		base = slackDefaultOptions(),
		parts = [
			...(place.kind !== 'archive' && options.period.kind !== base.period.kind
				? [periodText(locale, options.period)]
				: []),
			...(options.type !== base.type ? [t(locale, typeNames[options.type])] : []),
		];
	if (!parts.length) return null;
	return (
		<div className={s.active}>
			<ChatCardChip
				title={t(locale, 'Show all')}
				onClick={() => setSlackOptions(place, { period: base.period, type: base.type })}
				data-slack-active-filter>
				<Glyph name="filter" size={11} />
				<span>{parts.join(' · ')}</span>
				<Glyph name="close" size={10} />
			</ChatCardChip>
		</div>
	);
}

/** spec/todo-and-slack-inbox#slack-inbox-entry: the filter menu — the period with `Pick a day…`, the type, the sort and `Group by day`. */
function FilterMenu({
	locale,
	view,
	place,
	onPlace,
}: {
	locale: Locale;
	view: SlackInboxView | null;
	place: SlackPlace;
	onPlace(place: SlackPlace): void;
}) {
	const button = useRef<HTMLButtonElement>(null),
		[open, setOpen] = useState<'menu' | 'calendar' | null>(null),
		options = slackOptions(
			place,
			useSlackUi((state) => state.options)
		),
		archived = place.kind === 'archive',
		today = dayKey(Date.now()),
		oldest = addDays(today, -30);
	// Days with conversations have a dot; days older than 30 days lead to the archive.
	const busy = useMemo(
		() => new Set((view?.conversations ?? []).map((row) => dayKey(slackTsMs(row.ts)))),
		[view?.conversations]
	);
	const marks = (day: string): DayMark =>
		day > today ? null : day < oldest ? 'archive' : busy.has(day) ? 'dot' : null;
	const pickDay = (day: string) => {
		setOpen(null);
		if (day < oldest) return onPlace({ kind: 'archive', month: day.slice(0, 7) });
		setSlackOptions(place, {
			period:
				day === today
					? { kind: 'today' }
					: day === addDays(today, -1)
						? { kind: 'yesterday' }
						: { kind: 'day', day },
		});
	};
	return (
		<>
			<IconButton
				ref={button}
				label={t(locale, 'Filter and sort')}
				disabled={!view?.connected}
				opensPopover
				aria-haspopup="menu"
				aria-expanded={open !== null}
				onClick={() => setOpen(open ? null : 'menu')}
				data-slack-filter-menu>
				<Glyph name="filter" size={14} />
			</IconButton>
			<MenuPopover
				open={open === 'menu'}
				onClose={() => setOpen((value) => (value === 'menu' ? null : value))}
				anchor={button}
				locale={locale}
				label={t(locale, 'Filter and sort')}
				size="s">
				{!archived && (
					<>
						<MenuSection>{t(locale, 'Period')}</MenuSection>
						{(['today', 'yesterday', 'week', 'month'] as const).map((kind) => (
							<MenuItem
								key={kind}
								kind="radio"
								keepOpen
								checked={options.period.kind === kind}
								onSelect={() => setSlackOptions(place, { period: { kind } })}
								data-slack-period={kind}>
								{periodText(locale, { kind })}
							</MenuItem>
						))}
						<MenuItem
							kind="radio"
							hands
							checked={options.period.kind === 'day'}
							tail={options.period.kind === 'day' ? periodText(locale, options.period) : undefined}
							onSelect={() => requestAnimationFrame(() => setOpen('calendar'))}
							data-slack-calendar>
							{t(locale, 'Pick a day')}
						</MenuItem>
					</>
				)}
				<MenuSection>{t(locale, 'Conversation types')}</MenuSection>
				{(Object.keys(typeNames) as SlackTypeFilter[]).map((type) => (
					<MenuItem
						key={type}
						kind="radio"
						keepOpen
						checked={options.type === type}
						onSelect={() => setSlackOptions(place, { type })}
						data-slack-type={type}>
						{t(locale, typeNames[type])}
					</MenuItem>
				))}
				<MenuSection>{t(locale, 'Sort')}</MenuSection>
				{(Object.keys(sortNames) as SlackSort[]).map((sort) => (
					<MenuItem
						key={sort}
						kind="radio"
						keepOpen
						checked={options.sort === sort}
						onSelect={() => setSlackOptions(place, { sort })}
						data-slack-sort-item={sort}>
						{t(locale, sortNames[sort])}
					</MenuItem>
				))}
				<MenuSeparator />
				<MenuItem
					keepOpen
					tail={<SwitchMark checked={options.group} label={t(locale, 'Group by day')} />}
					onSelect={() => setSlackOptions(place, { group: !options.group })}
					data-slack-group-by-day>
					{t(locale, 'Group by day')}
				</MenuItem>
			</MenuPopover>
			<DayPicker
				open={open === 'calendar'}
				onClose={() => setOpen(null)}
				anchor={button}
				locale={locale}
				label={t(locale, 'Pick a day')}
				value={
					options.period.kind === 'today'
						? today
						: options.period.kind === 'yesterday'
							? addDays(today, -1)
							: options.period.kind === 'day'
								? options.period.day
								: null
				}
				today={today}
				marks={marks}
				disabled={(day) => day > today}
				quick={[
					{ label: t(locale, 'Today'), day: today },
					{ label: t(locale, 'Yesterday'), day: addDays(today, -1) },
				]}
				onPick={pickDay}
			/>
		</>
	);
}
