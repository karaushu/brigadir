import { type MouseEvent, type ReactNode } from 'react';
import {
	addDays,
	dayKey,
	slackInboxCount,
	slackPlain,
	slackTsMs,
	t,
	weekKey,
	type Locale,
	type SlackConversationRow,
	type SlackInboxTarget,
	type SlackInboxView,
	type SlackPeriod,
} from '@brigadir/core';
import { Avatar } from './ui/Avatar';
import { IconButton } from './ui/Controls';
import { Glyph } from './ui/Glyph';
import { SkeletonRows } from './ui/Loading';
import { ListGroup, ListRow } from './ui/SectionList';
import { StatusTile } from './ui/StatusTile';
import { toastError } from './ui/Toast';
import { firstName, slackBadge } from './SidebarSlack';
import {
	slackDayHeader,
	slackDayLabel,
	slackDueShort,
	slackRowTime,
	slackSilentText,
	slackSnoozedText,
	slackWeekLabel,
	type SlackGroup,
} from './slack-inbox-data';
import s from './SlackInbox.module.css';

type Row = SlackConversationRow;
/** spec/todo-and-slack-inbox#slack-inbox-to-todo: `b2c › Release 1.15`; a list without a project is `No project › …`. */
export const targetText = (locale: Locale, project: string | null, list: string) =>
	`${project ?? t(locale, 'No project')} › ${list}`;
/** `Direct message`, `Group: Olena, Ihor`, `#b2c thread`, `#release`. */
export function slackWhere(locale: Locale, row: Row, name: (id: string) => string): string {
	const channel = `#${(row.channelName ?? row.channel).replace(/^#/, '')}`;
	switch (row.type) {
		case 'dm':
			return t(locale, 'Direct message (mention)');
		case 'group': {
			const others = row.authors.filter((id) => id !== row.author);
			return t(locale, 'Group: {names}').replace(
				'{names}',
				(others.length ? others : row.authors).map((id) => firstName(name(id))).join(', ')
			);
		}
		case 'thread':
			return t(locale, '{channel} thread').replace('{channel}', channel);
		default:
			return channel;
	}
}
/** A row's line: what is asked, else what it is about, else its last message before the agent answers. */
export const rowLine = (row: Row) =>
	row.agent?.ask ?? row.agent?.summary ?? (slackPlain(row.text).split('\n')[0] || '');

/** The summary the card opens: a single day's, this week's for `7 days`, today's for the whole month. */
function cardTarget(period: SlackPeriod, now: number): SlackInboxTarget {
	const today = dayKey(now);
	if (period.kind === 'yesterday') return { kind: 'day', day: addDays(today, -1) };
	if (period.kind === 'day') return { kind: 'day', day: period.day };
	if (period.kind === 'week') return { kind: 'week', week: weekKey(today) };
	return { kind: 'day', day: today };
}

/**
 * spec/todo-and-slack-inbox#slack-inbox-entry: the conversations of the sidebar — in `Inbox` the summary card and the folders, in `People` a group a
 * person, in `Archive` a group a month. The Slack screen draws it into the sidebar and holds what is open and selected.
 */
export function SlackList({
	locale,
	view,
	groups,
	byDay,
	period,
	open,
	now,
	name,
	picked,
	onFold,
	onOpen,
	onRow,
	onRowMenu,
	onRowDone,
}: {
	locale: Locale;
	view: SlackInboxView;
	/** Null while an archive month is read. */ groups: SlackGroup[];
	/** `Group by day`: a day's name over its rows. */ byDay: boolean;
	/** The period of the summary card; null — no card (People, Archive). */ period: SlackPeriod | null;
	open: SlackInboxTarget | null;
	now: number;
	name(id: string): string;
	/** The rows of a selection of two and more, else null. */
	picked: readonly string[] | null;
	onFold(group: SlackGroup): void;
	onOpen(open: SlackInboxTarget | null): void;
	onRow(row: Row, event: MouseEvent<HTMLButtonElement>): void;
	onRowMenu(row: Row, event: MouseEvent<HTMLElement>): void;
	onRowDone(row: Row): void;
}) {
	const personMenu = async (user: string) => {
		const choice = await window.brigadir
			.slackInboxPersonMenu(view.vip.includes(user))
			.catch(() => null);
		if (!choice) return;
		await window.brigadir
			.slackInboxVip(user, choice === 'vip')
			.catch(() => toastError(t(locale, 'Could not read Slack.')));
	};
	return (
		<div className={s.list} data-slack-list>
			{period && (
				<SummaryCard
					locale={locale}
					view={view}
					target={cardTarget(period, now)}
					open={open}
					now={now}
					onOpen={onOpen}
				/>
			)}
			{groups.map((group) => {
				const person = group.person;
				let day = '';
				return (
					<ListGroup
						key={group.id}
						locale={locale}
						name={group.name}
						count={group.count}
						shut={group.shut}
						onFold={() => onFold(group)}
						data-slack-group={group.id}
						{...(person
							? {
									lead: (
										<Avatar
											login={person}
											name={group.name}
											size="m"
											badge={
												group.rows.some((row) => row.folder === 'reply')
													? 'waiting'
													: group.rows.some((row) => row.answered)
														? 'answered'
														: null
											}
										/>
									),
									onContextMenu: () => void personMenu(person),
								}
							: {})}
						{...(person && view.vip.includes(person)
							? {
									mark: (
										<span className={s.star} title={t(locale, 'VIP')}>
											<Glyph name="star" size={10} />
										</span>
									),
								}
							: {})}>
						{group.loading ? (
							<SkeletonRows count={3} height={56} />
						) : (
							group.rows.map((row) => {
								const own = dayKey(slackTsMs(row.ts)),
									head = byDay && own !== day;
								day = own;
								return (
									<div key={row.key}>
										{head && <div className={s.dayHead}>{slackDayHeader(locale, own, now)}</div>}
										<ConversationRow
											locale={locale}
											view={view}
											row={row}
											now={now}
											name={name}
											selected={
												picked
													? picked.includes(row.key)
													: open?.kind === 'conversation' && open.key === row.key
											}
											archived={!!group.month}
											onClick={(event) => onRow(row, event)}
											onMenu={(event) => onRowMenu(row, event)}
											onDone={() => onRowDone(row)}
										/>
									</div>
								);
							})
						)}
					</ListGroup>
				);
			})}
		</div>
	);
}

/** `Today · 4 waiting` with the first `Worth knowing` line: opens the summary in the reader, lit while it is there. */
function SummaryCard({
	locale,
	view,
	target,
	open,
	now,
	onOpen,
}: {
	locale: Locale;
	view: SlackInboxView;
	target: SlackInboxTarget;
	open: SlackInboxTarget | null;
	now: number;
	onOpen(open: SlackInboxTarget): void;
}) {
	const day = target.kind === 'day' ? view.days.find((item) => item.day === target.day) : undefined,
		week =
			target.kind === 'week' ? view.weeks.find((item) => item.week === target.week) : undefined,
		counts = day ?? week,
		label =
			target.kind === 'day'
				? slackDayLabel(locale, target.day, now)
				: week
					? slackWeekLabel(locale, week, now)
					: t(locale, 'This week (row)'),
		waiting = counts?.waiting ?? 0;
	return (
		<button
			type="button"
			className={s.dayCard}
			aria-pressed={JSON.stringify(open) === JSON.stringify(target)}
			onClick={() => onOpen(target)}
			data-slack-day-card={target.kind}>
			<StatusTile size="m" glyph="slack" />
			<span>
				<b>
					{label}
					{' · '}
					{waiting
						? slackInboxCount(locale, 'waiting', waiting).text
						: counts?.conversations
							? t(locale, 'all answered')
							: slackInboxCount(locale, 'conversation', 0).text}
				</b>
				<small>
					{day?.file?.summary?.worth[0] ??
						week?.file?.lines[0] ??
						(counts?.conversations
							? slackInboxCount(locale, 'conversation', counts.conversations).text
							: t(locale, 'No summary yet'))}
				</small>
			</span>
			<Glyph name="tree-right" size={10} />
		</button>
	);
}

/**
 * spec/todo-and-slack-inbox#slack-inbox-entry: a row — the newest author's avatar and badge, the first name and the place; what is asked, the new
 * messages before it; the time and what the row waits on. On hover or keyboard focus `Done` (`Undo Done` in Done) stands at the end of its
 * first line; an archive month's row has none.
 */
function ConversationRow({
	locale,
	view,
	row,
	now,
	name,
	selected,
	archived,
	onClick,
	onMenu,
	onDone,
}: {
	locale: Locale;
	view: SlackInboxView;
	row: Row;
	now: number;
	name(id: string): string;
	selected: boolean;
	archived: boolean;
	onClick(event: MouseEvent<HTMLButtonElement>): void;
	onMenu(event: MouseEvent<HTMLElement>): void;
	onDone(): void;
}) {
	const snoozed = row.folder === 'snoozed' && !!row.snoozed,
		done = row.folder === 'done';
	const notes: ReactNode[] = [slackRowTime(locale, row.ts, now)];
	if (row.agent?.due)
		notes.push(
			<b key="due" data-tone="amber">
				{slackDueShort(locale, row.agent.due)}
			</b>
		);
	if (snoozed) notes.push(slackSnoozedText(locale, row.snoozed!, now));
	if (row.silent)
		notes.push(
			<b key="silent" data-tone="amber">
				{slackSilentText(locale, row.silent, now)}
			</b>
		);
	if (row.agent?.promised && row.folder === 'waiting') notes.push(t(locale, 'You promised'));
	if (view.todo && row.todo)
		notes.push(
			t(locale, 'In Todo · {target}').replace(
				'{target}',
				targetText(locale, row.todo.project, row.todo.listName)
			)
		);
	return (
		<ListRow
			lead={<Avatar login={row.author} name={name(row.author)} size="l" badge={slackBadge(row)} />}
			title={firstName(name(row.author))}
			aside={slackWhere(locale, row, name)}
			state={row.unread > 0 ? slackInboxCount(locale, 'new', row.unread).text : undefined}
			stateTone="accent"
			text={rowLine(row)}
			note={notes.map((note, index) => (
				<span key={index}>
					{index > 0 && ' · '}
					{note}
				</span>
			))}
			dim={snoozed}
			selected={selected}
			{...(archived
				? {}
				: {
						actions: (
							<IconButton
								label={t(locale, done ? 'Undo Done' : 'Done')}
								onClick={onDone}
								data-slack-row-done={done ? 'undo' : 'done'}>
								<Glyph name={done ? 'undo' : 'tick'} size={13} />
							</IconButton>
						),
					})}
			data-slack-row={row.key}
			onClick={onClick}
			onContextMenu={onMenu}
		/>
	);
}
