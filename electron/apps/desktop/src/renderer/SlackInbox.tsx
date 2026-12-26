import {
	useEffect,
	useMemo,
	useRef,
	useState,
	type Dispatch,
	type KeyboardEvent,
	type MouseEvent,
	type ReactNode,
	type SetStateAction,
	type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import {
	dayKey,
	formatAccelerator,
	slackInboxCount,
	slackIsAck,
	slackPlain,
	slackTextPieces,
	slackTsMs,
	t,
	weekDays,
	type Locale,
	type SlackConversationRow,
	type SlackDayRow,
	type SlackFolder,
	type SlackInboxMessage,
	type SlackInboxTarget,
	type SlackInboxView,
	type SlackRowMenu,
	type SlackRowMenuChoice,
	type SlackTodoRef,
	type SlackWeekRow,
	type WorkspaceAction,
} from '@brigadir/core';
import { Button, IconButton } from './ui/Controls';
import { Avatar } from './ui/Avatar';
import { ChatCardChip } from './ui/ChatCard';
import { DayLine } from './ui/DayLine';
import { ComposerBar, ComposerIsland, ComposerText } from './ui/ComposerIsland';
import { DayPicker } from './ui/DayPicker';
import { Glyph } from './ui/Glyph';
import { EmptyState } from './ui/EmptyState';
import { PanelEmpty } from './ui/PanelEmpty';
import { MenuItem, MenuPopover, MenuSeparator } from './ui/Popover';
import { Spinner, SkeletonText } from './ui/Loading';
import { Tag, type TagTone } from './ui/Tag';
import { notify, toastError } from './ui/Toast';
import { useWorkspace, type SlackPlace } from './store';
import { firstName, slackBadge } from './SidebarSlack';
import { rowLine, SlackList, slackWhere, targetText } from './SlackList';
import { ScreenHead } from './ui/ScreenHead';
import { StatusTile } from './ui/StatusTile';
import { ListCard, ListRow } from './ui/ListCard';
import {
	SummaryBlock,
	SummaryColumns,
	SummaryFact,
	SummaryNow,
	SummaryPage,
} from './ui/SummaryPage';
import { TitlebarTools } from './ProjectBoard';
import {
	setSlackReply,
	slackClock,
	slackDayHeader,
	slackDayLabel,
	slackDayName,
	slackDayShort,
	slackDue,
	slackFolderName,
	slackOptions,
	slackGroups,
	slackRange,
	slackSnoozeTimes,
	slackSilentText,
	slackSnoozedText,
	slackTime,
	slackWeekLabel,
	useSlackUi,
} from './slack-inbox-data';
import s from './SlackInbox.module.css';

type Row = SlackConversationRow;
const isField = (target: EventTarget | null) =>
	target instanceof HTMLElement && !!target.closest('input,textarea,select,[contenteditable=true]');
const folderTone = (folder: SlackFolder): TagTone =>
	folder === 'reply' ? 'amber' : folder === 'done' ? 'green' : 'neutral';
/** What the open conversation's reader can do — the section's keys and menu items act through it. */
type ReaderActions = {
	done(): void;
	todo(): void;
	snooze(): void;
	read(): void;
	reply(): void;
	send(): void;
};

/**
 * spec/todo-and-slack-inbox#slack-inbox-entry: the Slack section's main area — the reader (a conversation, a day's or a week's summary, a selection)
 * — and the list, drawn into the sidebar: what is open, what is selected and the keys belong to both. With no user token, how to connect.
 */
export function SlackInboxScreen({
	locale,
	view,
	error,
	place,
	open,
	onPlace,
	onOpen,
	onOpenSettings,
	onSearch,
	onMakeTask,
}: {
	locale: Locale;
	view: SlackInboxView | null;
	error: boolean;
	place: SlackPlace;
	open: SlackInboxTarget | null;
	onPlace(place: SlackPlace, open?: SlackInboxTarget | null): void;
	onOpen(open: SlackInboxTarget | null): void;
	onOpenSettings(): void;
	onSearch(): void;
	/** spec/todo-and-slack-inbox#slack-inbox-to-task: the New task page with the conversation. */ onMakeTask(
		key: string
	): void;
}) {
	const now = Date.now(),
		query = useSlackUi((state) => state.query),
		options = slackOptions(
			place,
			useSlackUi((state) => state.options)
		),
		name = (id: string) => view?.people[id] ?? id;
	const folded = useSlackUi((state) => state.folded),
		slot = useSlackUi((state) => state.slot);
	// spec/todo-and-slack-inbox#slack-inbox-files: a month of the archive is read when it opens.
	const openMonth = place.kind === 'archive' ? place.month : null,
		[month, setMonth] = useState<{ month: string; rows: Row[] } | null>(null);
	useEffect(() => {
		if (!openMonth) return;
		let live = true;
		void window.brigadir.slackInboxMonth(openMonth).then(
			(rows) => live && setMonth({ month: openMonth, rows }),
			() => live && setMonth({ month: openMonth, rows: [] })
		);
		return () => {
			live = false;
		};
	}, [openMonth]);
	const archived = place.kind === 'archive',
		monthRows = month && month.month === openMonth ? month.rows : null;
	const groups = useMemo(
		() =>
			view?.connected
				? slackGroups({ locale, view, place, month: monthRows, options, query, folded })
				: [],
		[locale, view, place.kind, monthRows, openMonth, options, query, folded]
	);
	/** What the arrows and a ⇧-range go through: the rows on screen, in order. */
	const rows = groups.flatMap((group) => (group.shut ? [] : group.rows));
	const openRow =
		open?.kind === 'conversation'
			? (view?.conversations.find((row) => row.key === open.key) ??
				monthRows?.find((row) => row.key === open.key) ??
				null)
			: null;
	const actions = useRef<ReaderActions | null>(null),
		filter = () => window.brigadir.dispatchWorkspaceAction('sidebar-filter');
	const conversation = (key: string): SlackInboxTarget => ({ kind: 'conversation', key });
	// spec/todo-and-slack-inbox#slack-inbox-entry: several rows — ⌘-click, ⇧-click, ⇧↑⇧↓; `anchor` is where a range starts, `focus` the row with the
	// focus ring. It lasts while its rows are in the list; another place clears it. An archive month has none.
	const [selection, setSelection] = useState<{
		keys: string[];
		anchor: string;
		focus: string;
	} | null>(null);
	useEffect(() => setSelection(null), [place.kind, openMonth]);
	const pickedRows = selection ? rows.filter((row) => selection.keys.includes(row.key)) : [],
		picked = pickedRows.length >= 2 ? pickedRows : null;
	useEffect(() => {
		if (selection && !picked) setSelection(null);
	}, [selection, picked]);
	const focusRow = (key: string) =>
		requestAnimationFrame(() => {
			const button = document.querySelector<HTMLElement>(`[data-slack-row="${CSS.escape(key)}"]`);
			button?.focus({ preventScroll: true });
			button?.scrollIntoView({ block: 'nearest' });
		});
	/** The rows from one to another, in the list's order. */
	const range = (from: string, to: string) => {
		const a = rows.findIndex((row) => row.key === from),
			b = rows.findIndex((row) => row.key === to);
		if (a < 0 || b < 0) return [to];
		return rows.slice(Math.min(a, b), Math.max(a, b) + 1).map((row) => row.key);
	};
	/** Two and more keys are a selection; one opens; none closes the reader. */
	const select = (keys: string[], anchor: string, focus: string) => {
		if (keys.length >= 2) setSelection({ keys, anchor, focus });
		else {
			setSelection(null);
			onOpen(keys[0] ? conversation(keys[0]) : null);
		}
		focusRow(focus);
	};
	/** A click opens the row; ⌘-click adds or removes it, ⇧-click selects from the open row to it. */
	const clickRow = (row: Row, event: MouseEvent<HTMLButtonElement>) => {
		const current = picked ? picked.map((item) => item.key) : openRow ? [openRow.key] : [];
		if (!archived && (event.metaKey || event.ctrlKey)) {
			const keys = current.includes(row.key)
				? current.filter((key) => key !== row.key)
				: [...current, row.key];
			return select(keys, row.key, keys.includes(row.key) ? row.key : (keys[0] ?? row.key));
		}
		if (!archived && event.shiftKey) {
			const anchor = selection?.anchor ?? openRow?.key ?? row.key;
			return select(range(anchor, row.key), anchor, row.key);
		}
		setSelection(null);
		onOpen(conversation(row.key));
		// The row keeps the focus, so the section's keys act on it (a click does not focus a button on every platform).
		event.currentTarget.focus({ preventScroll: true });
	};
	/** ↑↓: the previous and next row opens; the row takes the focus. A selection ends. */
	const step = (by: 1 | -1) => {
		if (!rows.length) return;
		const from = picked ? (selection?.focus ?? null) : (openRow?.key ?? null),
			index = from ? rows.findIndex((row) => row.key === from) : -1;
		const next =
			index < 0
				? rows[by > 0 ? 0 : rows.length - 1]!
				: rows[Math.min(rows.length - 1, Math.max(0, index + by))]!;
		setSelection(null);
		onOpen(conversation(next.key));
		focusRow(next.key);
	};
	/** ⇧↑⇧↓: the selection runs from its anchor (the open row) to the next row. */
	const extend = (by: 1 | -1) => {
		const from = picked ? selection!.focus : openRow?.key;
		if (archived || !from || !rows.some((row) => row.key === from)) return step(by);
		const anchor = picked ? selection!.anchor : from,
			index = rows.findIndex((row) => row.key === from),
			next = rows[Math.min(rows.length - 1, Math.max(0, index + by))]!;
		select(range(anchor, next.key), anchor, next.key);
	};
	/** Esc: the selection ends, its focused row opens. */
	const clear = () => {
		if (!picked || !selection) return;
		const focus = selection.focus;
		setSelection(null);
		onOpen(conversation(focus));
		focusRow(focus);
	};
	/** After Done or Snooze the row leaves its folder: the next one opens. */
	const leave = (key: string) => leaveMany([key]);
	const leaveMany = (keys: readonly string[]) => {
		setSelection(null);
		// The next one of the same group: with Needs reply empty there is nothing left to answer, and nothing opens.
		const group = groups.find(
				(item) => !item.shut && item.rows.some((row) => keys.includes(row.key))
			),
			rows = group?.rows ?? [];
		if (group?.id === 'done' || group?.id === 'snoozed') return;
		const last = Math.max(...keys.map((key) => rows.findIndex((row) => row.key === key))),
			next =
				rows.slice(last + 1).find((row) => !keys.includes(row.key)) ??
				rows
					.slice(0, Math.max(0, last))
					.reverse()
					.find((row) => !keys.includes(row.key)) ??
				null;
		onOpen(next ? conversation(next.key) : null);
	};
	/** The row's `Done`: as `E` on it; the next row opens when it was the open one. */
	const rowDone = async (row: Row) => {
		const done = row.folder === 'done';
		if ((await markDone(locale, [row.key], !done)) && !done && openRow?.key === row.key && !picked)
			leave(row.key);
	};
	// spec/todo-and-slack-inbox#slack-inbox-entry: the row menu's `Pick a date` opens the calendar at the row.
	const [pickFor, setPickFor] = useState<string[] | null>(null),
		pickAnchor = useRef<HTMLElement | null>(null);
	/** spec/todo-and-slack-inbox#slack-inbox-entry: a row's native menu — on a row of a selection it acts on all of them. */
	const rowMenu = async (row: Row, event: MouseEvent<HTMLElement>) => {
		event.preventDefault();
		if (!view) return;
		const target = picked?.some((item) => item.key === row.key) ? picked : [row],
			keys = target.map((item) => item.key),
			one = target.length === 1,
			canTodo = view.todo ? target.filter((item) => !item.todo) : [];
		const menu: SlackRowMenu = {
			count: target.length,
			archived,
			done: target.every((item) => item.folder === 'done'),
			snoozed: one && row.folder === 'snoozed',
			unread: target.some((item) => item.unread > 0),
			todo: canTodo.length ? 'add' : view.todo && one && row.todo ? 'open' : 'off',
			slack: one && !!row.permalink,
			person: one
				? { name: firstName(name(row.author)), vip: view.vip.includes(row.author) }
				: null,
			later: !!slackSnoozeTimes().later,
		};
		const anchor = event.currentTarget;
		const choice: SlackRowMenuChoice | null = await window.brigadir
			.slackInboxRowMenu(menu)
			.catch(() => null);
		if (!choice) return;
		const times = slackSnoozeTimes(),
			// Done and Snooze move rows out of the folder: the next one opens when the open one or the selection went.
			gone = () => {
				if (!one) leaveMany(keys);
				else if (openRow?.key === row.key && !picked) leave(row.key);
			};
		const snooze = async (until: Date) => {
			if (await snoozeTill(locale, keys, until)) gone();
		};
		switch (choice) {
			case 'done':
				if (
					await markDone(
						locale,
						target.filter((item) => item.folder !== 'done').map((item) => item.key),
						true
					)
				)
					gone();
				return;
			case 'undone':
				return void markDone(locale, keys, false);
			case 'snooze-later':
				return void (times.later && snooze(times.later));
			case 'snooze-tomorrow':
				return void snooze(times.tomorrow);
			case 'snooze-monday':
				return void snooze(times.monday);
			case 'snooze-pick':
				pickAnchor.current = anchor;
				return setPickFor(keys);
			case 'wake':
				return void snoozeTill(locale, keys, null);
			case 'read':
				return markRead(locale, keys, true);
			case 'unread':
				return markRead(locale, keys, false);
			case 'todo':
				return void addManyToTodo(locale, canTodo);
			case 'open-todo':
				return row.todo ? openTodo(row.todo) : undefined;
			case 'task':
				return onMakeTask(row.key);
			case 'open-slack':
				return void (row.permalink && window.brigadir.openWebLink(row.permalink).catch(() => {}));
			case 'vip':
			case 'unvip':
				return void window.brigadir
					.slackInboxVip(row.author, choice === 'vip')
					.catch(() => toastError(t(locale, 'Could not read Slack.')));
		}
	};
	/** One handler for the keys and their menu items (rule 11). */
	const act = (action: string) => {
		if (action === 'slack-previous') return step(-1);
		if (action === 'slack-next') return step(1);
		if (action === 'slack-extend-up') return extend(-1);
		if (action === 'slack-extend-down') return extend(1);
		if (action === 'slack-clear') return clear();
		if (action === 'slack-filter') return filter();
		const reader = actions.current;
		if (!reader) return;
		if (action === 'slack-done') reader.done();
		else if (action === 'slack-todo') reader.todo();
		else if (action === 'slack-snooze') reader.snooze();
		else if (action === 'slack-read') reader.read();
		else if (action === 'slack-reply') reader.reply();
		else if (action === 'slack-send') reader.send();
	};
	const actRef = useRef(act);
	actRef.current = act;
	useEffect(
		() =>
			window.brigadir.onWorkspaceAction((action: WorkspaceAction) => {
				if (document.querySelector('dialog[open]')) return;
				if (action.startsWith('slack-')) actRef.current(action);
			}),
		[]
	);
	const keys: Record<string, string> = {
		ArrowUp: 'slack-previous',
		ArrowDown: 'slack-next',
		e: 'slack-done',
		t: 'slack-todo',
		s: 'slack-snooze',
		r: 'slack-reply',
	};
	const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
		if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f' && !event.altKey) {
			event.preventDefault();
			return filter();
		}
		if (isField(event.target) || event.metaKey || event.ctrlKey || event.altKey) return;
		if (
			event.target instanceof HTMLElement &&
			event.target.closest('[role=menu],[role=tablist],[role=radiogroup],[role=grid],[popover]')
		)
			return;
		const action =
			event.key === 'Escape'
				? picked
					? 'slack-clear'
					: undefined
				: event.shiftKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')
					? event.key === 'ArrowUp'
						? 'slack-extend-up'
						: 'slack-extend-down'
					: keys[event.key.length === 1 ? event.key.toLowerCase() : event.key];
		if (!action) return;
		event.preventDefault();
		act(action);
	};

	const head = (
		<ScreenHead
			title={t(locale, 'Slack (section)')}
			tools={<TitlebarTools locale={locale} onSearch={onSearch} plain />}
		/>
	);
	if (!view)
		return (
			<section
				className={s.screen}
				aria-label={t(locale, 'Slack (section)')}
				data-slack-screen="loading">
				{head}
				{error && <PanelEmpty title={t(locale, 'Could not read Slack.')} />}
			</section>
		);
	if (!view.connected)
		return (
			<section
				className={s.screen}
				aria-label={t(locale, 'Slack (section)')}
				data-slack-screen="connect">
				{head}
				<ConnectSlack locale={locale} onOpenSettings={onOpenSettings} />
			</section>
		);

	let reader: ReactNode;
	if (picked)
		reader = (
			<SelectionReader
				locale={locale}
				view={view}
				rows={picked}
				actions={actions}
				onLeave={() => leaveMany(picked.map((row) => row.key))}
				onSearch={onSearch}
			/>
		);
	else if (openRow)
		reader = (
			<ConversationReader
				key={openRow.key}
				locale={locale}
				view={view}
				row={openRow}
				archived={archived && !view.conversations.some((row) => row.key === openRow.key)}
				actions={actions}
				onLeave={() => leave(openRow.key)}
				onMakeTask={() => onMakeTask(openRow.key)}
				onOpenSettings={onOpenSettings}
				onSearch={onSearch}
			/>
		);
	else if (open?.kind === 'day' || open?.kind === 'week')
		reader = (
			<SummaryReader
				locale={locale}
				view={view}
				target={open}
				onOpen={onOpen}
				onSearch={onSearch}
			/>
		);
	else {
		const empty = groups.some((group) => group.rows.length)
			? null
			: query.trim()
				? { glyph: 'search' as const, title: t(locale, 'No matches') }
				: { glyph: 'slack' as const, title: t(locale, 'Nothing here') };
		// Every ask is answered: that is said instead of asking to pick a conversation.
		const clear = place.kind === 'inbox' && !view.waiting && !query.trim();
		reader = (
			<section
				className={s.reader}
				aria-label={t(locale, 'Conversation')}
				data-slack-reader="empty">
				{head}
				{clear ? (
					<PanelEmpty glyph="tick" title={t(locale, 'Nothing to answer')} />
				) : empty && !archived ? (
					<PanelEmpty glyph={empty.glyph} title={empty.title} />
				) : (
					<PanelEmpty title={t(locale, 'Select a conversation')} />
				)}
			</section>
		);
	}
	return (
		<section
			className={s.screen}
			aria-label={t(locale, 'Slack (section)')}
			data-slack-screen={open?.kind ?? 'list'}
			data-slack-item={(!!openRow || !!picked) && !archived ? 'true' : undefined}
			data-slack-read={
				picked
					? String(picked.every((row) => row.unread === 0))
					: openRow
						? String(openRow.unread === 0)
						: undefined
			}
			data-slack-many={picked ? 'true' : undefined}
			onKeyDown={onKeyDown}>
			{slot &&
				createPortal(
					<SlackList
						locale={locale}
						view={view}
						groups={groups}
						byDay={options.group}
						period={place.kind === 'inbox' ? options.period : null}
						open={open}
						now={now}
						name={name}
						picked={picked ? picked.map((row) => row.key) : null}
						onFold={(group) => {
							if (group.month)
								return onPlace({ kind: 'archive', month: group.shut ? group.month : null }, open);
							useSlackUi.setState((state) => ({
								folded: { ...state.folded, [group.id]: !group.shut },
							}));
						}}
						onOpen={(target) => {
							setSelection(null);
							onOpen(target);
						}}
						onRow={clickRow}
						onRowMenu={(row, event) => void rowMenu(row, event)}
						onRowDone={(row) => void rowDone(row)}
					/>,
					slot
				)}
			{reader}
			<SnoozeMenu
				locale={locale}
				open={pickFor ? 'day' : null}
				onOpen={(value) => {
					if (!(typeof value === 'function' ? value('day') : value)) setPickFor(null);
				}}
				anchor={pickAnchor}
				onSnooze={(until) => {
					const keys = pickFor ?? [];
					setPickFor(null);
					void snoozeTill(locale, keys, until).then((ok) => {
						if (!ok) return;
						if (keys.length > 1) leaveMany(keys);
						else if (keys[0] && openRow?.key === keys[0] && !picked) leave(keys[0]);
					});
				}}
			/>
		</section>
	);
}

/* ——— the reader ——— */
/** spec/todo-and-slack-inbox#slack-inbox-to-todo: `Add to Todo` — the toast `Added to b2c › Release 1.15` with `Open` and `Undo`. */
async function addToTodo(locale: Locale, row: Row) {
	let ref: SlackTodoRef;
	try {
		ref = await window.brigadir.slackInboxTodo(row.key);
	} catch {
		toastError(t(locale, 'Could not add to Todo.'));
		return;
	}
	notify(
		'success',
		t(locale, 'Added to {target}').replace(
			'{target}',
			targetText(locale, ref.project, ref.listName)
		),
		{
			key: `slack-todo:${row.key}`,
			action: { label: t(locale, 'Open'), run: () => openTodo(ref) },
			secondary: {
				label: t(locale, 'Undo (Slack)'),
				run: () =>
					void window.brigadir
						.slackInboxUndoTodo(row.key)
						.catch(() => toastError(t(locale, 'Could not change the conversation.'))),
			},
		}
	);
}
/** `Open` and the `In Todo` chip: the Todo section on that list. */
function openTodo(ref: SlackTodoRef) {
	useWorkspace.getState().openTodo(ref.listId);
}
const changeFailed = (locale: Locale) =>
	toastError(t(locale, 'Could not change the conversation.'));
const many = (locale: Locale, count: number) => ` · ${new Intl.NumberFormat(locale).format(count)}`;
/**
 * spec/todo-and-slack-inbox#slack-inbox-mention: `Done` of one conversation or several — the toast `Marked done` (`3 marked done`) with `Undo` for
 * all; `Undo Done` (`on` false) has none. False when it failed.
 */
async function markDone(locale: Locale, keys: readonly string[], on: boolean): Promise<boolean> {
	if (!keys.length) return false;
	try {
		await Promise.all(keys.map((key) => window.brigadir.slackInboxDone(key, on)));
	} catch {
		changeFailed(locale);
		return false;
	}
	if (on)
		notify(
			'success',
			keys.length > 1
				? slackInboxCount(locale, 'done', keys.length).text
				: t(locale, 'Marked done'),
			{
				key: `slack-done:${keys.join(',')}`,
				action: {
					label: t(locale, 'Undo (Slack)'),
					run: () =>
						void Promise.all(keys.map((key) => window.brigadir.slackInboxDone(key, false))).catch(
							() => changeFailed(locale)
						),
				},
			}
		);
	return true;
}
/** `Snooze` till a time (the toast with `Undo` for all), or null: `Wake up`. False when it failed. */
async function snoozeTill(
	locale: Locale,
	keys: readonly string[],
	until: Date | null
): Promise<boolean> {
	try {
		await Promise.all(
			keys.map((key) => window.brigadir.slackInboxSnooze(key, until ? until.toISOString() : null))
		);
	} catch {
		changeFailed(locale);
		return false;
	}
	if (until) {
		const text = slackSnoozedText(locale, until.toISOString());
		notify('success', keys.length > 1 ? text + many(locale, keys.length) : text, {
			key: `slack-snooze:${keys.join(',')}`,
			action: {
				label: t(locale, 'Undo (Slack)'),
				run: () =>
					void Promise.all(keys.map((key) => window.brigadir.slackInboxSnooze(key, null))).catch(
						() => changeFailed(locale)
					),
			},
		});
	}
	return true;
}
/** spec/todo-and-slack-inbox#slack-inbox-folders: `Mark as read` / `Mark as unread`, no toast. */
function markRead(locale: Locale, keys: readonly string[], read: boolean) {
	void Promise.all(keys.map((key) => window.brigadir.slackInboxSeen(key, read))).catch(() =>
		changeFailed(locale)
	);
}
/** `Add to Todo` of several conversations, each to its own list: one toast `3 added to Todo` with `Undo` for all. */
async function addManyToTodo(locale: Locale, rows: readonly Row[]) {
	if (rows.length === 1) return addToTodo(locale, rows[0]!);
	const added: string[] = [];
	// One after another: they write through the one Todo store.
	for (const row of rows)
		try {
			await window.brigadir.slackInboxTodo(row.key);
			added.push(row.key);
		} catch {
			toastError(t(locale, 'Could not add to Todo.'));
			break;
		}
	if (!added.length) return;
	notify('success', slackInboxCount(locale, 'added', added.length).text, {
		key: `slack-todo:${added.join(',')}`,
		action: {
			label: t(locale, 'Undo (Slack)'),
			run: () =>
				void Promise.all(added.map((key) => window.brigadir.slackInboxUndoTodo(key))).catch(() =>
					changeFailed(locale)
				),
		},
	});
}
type SnoozeOpen = 'menu' | 'day' | null;
/**
 * spec/todo-and-slack-inbox#slack-inbox-mention: the `Snooze` menu (`Later today · 17:00` before 16:00, `Tomorrow · 9:00`, `Monday · 9:00`,
 * `Pick a date`) and its calendar, at an anchor: the reader's or the selection's `Snooze`, or a row (its menu's `Pick a date`).
 */
function SnoozeMenu({
	locale,
	open,
	onOpen,
	anchor,
	onSnooze,
}: {
	locale: Locale;
	open: SnoozeOpen;
	onOpen: Dispatch<SetStateAction<SnoozeOpen>>;
	anchor: RefObject<HTMLElement | null>;
	onSnooze(until: Date): void;
}) {
	const times = slackSnoozeTimes(),
		today = dayKey(Date.now());
	return (
		<>
			<MenuPopover
				open={open === 'menu'}
				onClose={() => onOpen((value) => (value === 'menu' ? null : value))}
				anchor={anchor}
				locale={locale}
				label={t(locale, 'Snooze')}
				size="s"
				data-slack-snooze-menu>
				{times.later && (
					<MenuItem
						icon={<Glyph name="clock" size={14} />}
						tail={slackTime(locale, times.later)}
						onSelect={() => onSnooze(times.later!)}>
						{t(locale, 'Later today')}
					</MenuItem>
				)}
				<MenuItem
					icon={<Glyph name="clock" size={14} />}
					tail={slackTime(locale, times.tomorrow)}
					onSelect={() => onSnooze(times.tomorrow)}>
					{t(locale, 'Tomorrow')}
				</MenuItem>
				<MenuItem
					icon={<Glyph name="clock" size={14} />}
					tail={slackTime(locale, times.monday)}
					onSelect={() => onSnooze(times.monday)}>
					{t(locale, 'Monday (snooze)')}
				</MenuItem>
				<MenuSeparator />
				<MenuItem
					icon={<Glyph name="calendar" size={14} />}
					hands
					onSelect={() => requestAnimationFrame(() => onOpen('day'))}>
					{t(locale, 'Pick a date')}
				</MenuItem>
			</MenuPopover>
			<DayPicker
				open={open === 'day'}
				onClose={() => onOpen(null)}
				anchor={anchor}
				locale={locale}
				label={t(locale, 'Pick a date')}
				value={null}
				today={today}
				disabled={(value) => value <= today}
				onPick={(value) => onSnooze(times.day(value))}
			/>
		</>
	);
}
/** Sets the section's actions while this reader is on screen; another reader that took them over keeps them. */
function useReaderActions(actions: RefObject<ReaderActions | null>, mine: ReaderActions) {
	const own = useRef(mine);
	own.current = mine;
	actions.current = mine;
	useEffect(
		() => () => {
			if (actions.current === own.current) actions.current = null;
		},
		[]
	);
}

/**
 * spec/todo-and-slack-inbox#slack-inbox-entry: the reader with two or more rows selected — `3 conversations selected` with `Done` (`Undo Done` when
 * all are done), `Snooze`, `Mark as read` (`Mark as unread` when all are read) and `Add to Todo` (for those not in Todo yet) in one row.
 */
function SelectionReader({
	locale,
	view,
	rows,
	actions,
	onLeave,
	onSearch,
}: {
	locale: Locale;
	view: SlackInboxView;
	rows: readonly Row[];
	actions: RefObject<ReaderActions | null>;
	onLeave(): void;
	onSearch(): void;
}) {
	const [snooze, setSnooze] = useState<SnoozeOpen>(null),
		snoozeButton = useRef<HTMLButtonElement>(null);
	const keys = rows.map((row) => row.key),
		done = rows.every((row) => row.folder === 'done'),
		read = rows.every((row) => row.unread === 0),
		todo = view.todo ? rows.filter((row) => !row.todo) : [];
	const finish = async () => {
		const ok = done
			? await markDone(locale, keys, false)
			: await markDone(
					locale,
					rows.filter((row) => row.folder !== 'done').map((row) => row.key),
					true
				);
		if (ok && !done) onLeave();
	};
	const snoozeTo = async (until: Date) => {
		setSnooze(null);
		if (await snoozeTill(locale, keys, until)) onLeave();
	};
	useReaderActions(actions, {
		done: () => void finish(),
		todo: () => {
			if (todo.length) void addManyToTodo(locale, todo);
		},
		snooze: () => setSnooze('menu'),
		read: () => markRead(locale, keys, !read),
		reply: () => {},
		send: () => {},
	});
	return (
		<section
			className={s.reader}
			aria-label={t(locale, 'Conversations')}
			data-slack-reader="selection">
			<ScreenHead
				title={t(locale, 'Slack (section)')}
				tools={<TitlebarTools locale={locale} onSearch={onSearch} plain />}
			/>
			<EmptyState
				tile
				glyph="select-all"
				title={slackInboxCount(locale, 'selected', rows.length).text}>
				<Button onClick={() => void finish()} data-slack-many-done>
					<Glyph name={done ? 'undo' : 'tick'} size={13} />
					{t(locale, done ? 'Undo Done' : 'Done')}
				</Button>
				<Button
					ref={snoozeButton}
					opensPopover
					aria-haspopup="menu"
					aria-expanded={snooze !== null}
					onClick={() => setSnooze(snooze ? null : 'menu')}
					data-slack-many-snooze>
					<Glyph name="clock" size={13} />
					{t(locale, 'Snooze')}
				</Button>
				<Button onClick={() => markRead(locale, keys, !read)} data-slack-many-read>
					<Glyph name={read ? 'bubble' : 'sidebar-eye'} size={13} />
					{t(locale, read ? 'Mark as unread' : 'Mark as read')}
				</Button>
				{todo.length > 0 && (
					<Button onClick={() => void addManyToTodo(locale, todo)} data-slack-many-todo>
						<Glyph name="todo" size={12} />
						{t(locale, 'Add to Todo')}
					</Button>
				)}
			</EmptyState>
			<SnoozeMenu
				locale={locale}
				open={snooze}
				onOpen={setSnooze}
				anchor={snoozeButton}
				onSnooze={(until) => void snoozeTo(until)}
			/>
		</section>
	);
}
/** `Add to Todo`, or where it went: `In Todo · b2c › Inbox`. */
function TodoAction({
	locale,
	row,
	todo,
	primary = false,
}: {
	locale: Locale;
	row: Row;
	todo: boolean;
	primary?: boolean;
}) {
	if (!todo) return null;
	if (row.todo)
		return (
			<ChatCardChip onClick={() => openTodo(row.todo!)} data-slack-in-todo>
				<Glyph name="todo" size={12} />
				{t(locale, 'In Todo · {target}').replace(
					'{target}',
					targetText(locale, row.todo.project, row.todo.listName)
				)}
			</ChatCardChip>
		);
	return (
		<Button
			appearance={primary ? 'primary' : 'neutral'}
			onClick={() => void addToTodo(locale, row)}
			data-slack-add-todo>
			<Glyph name="todo" size={12} />
			{t(locale, 'Add to Todo')}
		</Button>
	);
}

/** One item of the thread: a message, or a fold of two or more short acknowledgements. */
type Piece =
	| { kind: 'day'; day: string }
	| { kind: 'message'; message: SlackInboxMessage }
	| { kind: 'acks'; id: string; messages: SlackInboxMessage[] };
/** spec/todo-and-slack-inbox#slack-inbox-mention: day separators when a thread spans days; runs of ≥ 2 short replies fold. */
export function threadPieces(messages: readonly SlackInboxMessage[]): Piece[] {
	const pieces: Piece[] = [],
		days = new Set(messages.map((message) => dayKey(slackTsMs(message.ts))));
	let day = '';
	for (let index = 0; index < messages.length; index++) {
		const message = messages[index]!,
			own = dayKey(slackTsMs(message.ts));
		if (days.size > 1 && own !== day) pieces.push({ kind: 'day', day: own });
		day = own;
		let end = index;
		while (
			end + 1 < messages.length &&
			slackIsAck(messages[end + 1]!.text) &&
			dayKey(slackTsMs(messages[end + 1]!.ts)) === own
		)
			end++;
		if (slackIsAck(message.text) && end > index) {
			pieces.push({ kind: 'acks', id: message.ts, messages: messages.slice(index, end + 1) });
			index = end;
		} else pieces.push({ kind: 'message', message });
	}
	return pieces;
}
/** The message that asks: the newest of others that names the person or asks a question, else their newest. */
function askingMessage(messages: readonly SlackInboxMessage[], me: string | null): string | null {
	const others = messages.filter((message) => message.user !== me);
	const asks = others.filter(
		(message) => (me && message.text.includes(`<@${me}`)) || /\?\s*$/.test(slackPlain(message.text))
	);
	return (asks[asks.length - 1] ?? others[others.length - 1])?.ts ?? null;
}

function ConversationReader({
	locale,
	view,
	row,
	archived,
	actions,
	onLeave,
	onMakeTask,
	onOpenSettings,
	onSearch,
}: {
	locale: Locale;
	view: SlackInboxView;
	row: Row;
	archived: boolean;
	actions: RefObject<ReaderActions | null>;
	onLeave(): void;
	onMakeTask(): void;
	onOpenSettings(): void;
	onSearch(): void;
}) {
	const name = (id: string) => view.people[id] ?? id,
		[messages, setMessages] = useState<SlackInboxMessage[] | null>(null),
		[unfolded, setUnfolded] = useState<string[]>([]),
		[snooze, setSnooze] = useState<SnoozeOpen>(null),
		snoozeButton = useRef<HTMLButtonElement>(null),
		field = useRef<HTMLTextAreaElement>(null),
		reply = useReply(locale, view, row, {
			sent: (message) => setMessages((list) => (list ? [...list, message] : list)),
			unsent: (ts) => setMessages((list) => (list ? list.filter((item) => item.ts !== ts) : list)),
		});
	// spec/todo-and-slack-inbox#slack-inbox-conversation: its messages are read from Slack when it opens; opening marks them read.
	useEffect(() => {
		let live = true;
		void window.brigadir.slackInboxMessages(row.key).then(
			(list) => live && setMessages(list),
			() => live && setMessages((value) => value ?? [])
		);
		return () => {
			live = false;
		};
	}, [row.key, row.ts]);
	useEffect(() => {
		if (!archived && row.unread > 0)
			void window.brigadir.slackInboxSeen(row.key, true).catch(() => {});
	}, [row.key, row.ts]);
	const fail = () => changeFailed(locale);
	const finish = async () => {
		if (archived || row.folder === 'done') return;
		if (await markDone(locale, [row.key], true)) onLeave();
	};
	const snoozeTo = async (until: Date) => {
		setSnooze(null);
		if (await snoozeTill(locale, [row.key], until)) onLeave();
	};
	const canTodo = view.todo && !row.todo;
	useReaderActions(actions, {
		done: () => void finish(),
		todo: () => {
			if (canTodo) void addToTodo(locale, row);
		},
		snooze: () => {
			if (!archived) setSnooze('menu');
		},
		read: () => {
			if (!archived) markRead(locale, [row.key], row.unread > 0);
		},
		reply: () => field.current?.focus(),
		send: () => void reply.submit(),
	});
	const agent = row.agent,
		waits = !archived && row.folder === 'reply',
		want = agent
			? (agent.ask ?? t(locale, 'Nothing — for your information'))
			: row.agentState === 'pending'
				? null
				: rowLine(row);
	const suggestion =
		!archived && view.todo && agent?.todo && row.suggestion === 'open' && !row.todo
			? agent.todo
			: null;
	const count = messages?.length ?? row.count,
		day = dayKey(slackTsMs(row.ts)),
		size =
			row.type === 'dm' || row.type === 'group'
				? day === dayKey(Date.now())
					? t(locale, '{count} today').replace(
							'{count}',
							slackInboxCount(locale, 'message', count).text
						)
					: `${slackDayShort(locale, day)} · ${slackInboxCount(locale, 'message', count).text}`
				: slackInboxCount(locale, 'reply', Math.max(0, count - 1)).text;
	const lit = agent?.ask && messages ? askingMessage(messages, view.me) : null,
		draft = waits && view.canReply ? row.draft : null,
		rewriting = view.building.includes(row.key);
	return (
		<section
			className={s.reader}
			aria-label={t(locale, 'Conversation')}
			data-slack-reader="conversation"
			data-slack-conversation={row.key}>
			<ScreenHead
				title={agent?.summary || name(row.author)}
				facts={
					<>
						<Avatar login={row.author} name={name(row.author)} size="m" />
						{archived ? (
							<Tag tone="quiet">{t(locale, 'Archived · read-only')}</Tag>
						) : (
							<Tag tone={folderTone(row.folder)}>
								{row.silent
									? slackSilentText(locale, row.silent, Date.now())
									: slackFolderName(locale, row.folder)}
							</Tag>
						)}
						<span>
							{[
								...(agent?.summary ? [name(row.author)] : []),
								slackWhere(locale, row, name),
								size,
							].join(' · ')}
						</span>
					</>
				}
				tools={<TitlebarTools locale={locale} onSearch={onSearch} plain />}>
				{!archived && (
					<>
						<Button
							ref={snoozeButton}
							variant="soft"
							opensPopover
							aria-haspopup="menu"
							aria-expanded={snooze !== null}
							aria-label={t(locale, 'Snooze')}
							title={t(locale, 'Snooze')}
							onClick={() => setSnooze(snooze ? null : 'menu')}
							data-slack-snooze>
							<Glyph name="clock" size={14} />
							<span data-head-label>{t(locale, 'Snooze')}</span>
						</Button>
						<Button
							variant="soft"
							disabled={row.folder === 'done'}
							aria-label={t(locale, 'Done')}
							title={t(locale, 'Done')}
							onClick={() => void finish()}
							data-slack-done>
							<Glyph name="tick" size={14} />
							<span data-head-label>{t(locale, 'Done')}</span>
						</Button>
					</>
				)}
				{row.permalink && (
					<IconButton
						variant="soft"
						label={t(locale, 'Open in Slack')}
						onClick={() => void window.brigadir.openWebLink(row.permalink!).catch(() => {})}
						data-slack-open>
						<Glyph name="external" size={14} />
					</IconButton>
				)}
			</ScreenHead>
			<SnoozeMenu
				locale={locale}
				open={snooze}
				onOpen={setSnooze}
				anchor={snoozeButton}
				onSnooze={(until) => void snoozeTo(until)}
			/>
			<SummaryPage>
				<SummaryColumns
					side={
						<>
							{(!waits || agent?.due) && (
								<section data-slack-want>
									<h2>{t(locale, 'What they want')}</h2>
									{!waits && (
										<SummaryFact
											wrap
											mark={<Glyph name="review-info" size={14} />}
											title={want ?? <SkeletonText lines={1} />}
										/>
									)}
									{agent?.due && (
										<SummaryFact
											mark={<Glyph name="clock" size={14} />}
											title={slackDue(locale, agent.due)}
										/>
									)}
								</section>
							)}
							<section data-slack-suggestion={suggestion ? true : undefined}>
								<h2>{t(locale, suggestion ? 'Suggested to-do' : view.todo ? 'Todo' : 'Task')}</h2>
								{suggestion && (
									<SummaryFact
										wrap
										mark={<Glyph name="todo" size={14} />}
										title={suggestion.title}
										note={
											row.target && `→ ${targetText(locale, row.target.project, row.target.list)}`
										}
									/>
								)}
								<div className={s.todoActions} data-size="s">
									<TodoAction locale={locale} row={row} todo={view.todo} />
									<Button onClick={onMakeTask} data-slack-make-task>
										<Glyph name="task-new" size={12} />
										{t(locale, 'Make a task')}
									</Button>
									{suggestion && (
										<Button
											variant="ghost"
											onClick={() => void window.brigadir.slackInboxDismiss(row.key).catch(fail)}
											data-slack-dismiss>
											{t(locale, 'Dismiss')}
										</Button>
									)}
								</div>
							</section>
						</>
					}>
					{waits && (
						<SummaryNow
							glyph="slack"
							waiting
							wrap
							title={t(
								locale,
								row.silent ? 'No answer from {name}' : '{name} is waiting for your answer'
							).replace('{name}', firstName(name(row.author)))}
							note={
								row.silent
									? t(locale, draft ? 'A reminder is ready below' : 'Nobody has written since then')
									: (want ?? <SkeletonText lines={1} />)
							}
							data-slack-want>
							{view.canReply && (
								<Button
									size="l"
									appearance="primary"
									onClick={() => field.current?.focus()}
									data-slack-answer>
									{t(locale, 'Reply')}
								</Button>
							)}
						</SummaryNow>
					)}
					<section>
						<h2>{t(locale, 'Conversation')}</h2>
						<div className={s.messages} data-slack-messages>
							{!messages ? (
								<SkeletonText lines={4} />
							) : (
								threadPieces(messages).map((piece) =>
									piece.kind === 'day' ? (
										<DayLine key={`day:${piece.day}`} day={piece.day} locale={locale} />
									) : piece.kind === 'acks' && !unfolded.includes(piece.id) ? (
										<button
											key={`acks:${piece.id}`}
											type="button"
											className={s.acks}
											aria-expanded={false}
											onClick={() => setUnfolded((list) => [...list, piece.id])}
											data-slack-acks>
											<Glyph name="tree-right" size={10} />
											<span>{slackInboxCount(locale, 'ack', piece.messages.length).text}</span>
											<span className={s.acksWords}>
												·{' '}
												{piece.messages
													.map((message) => slackPlain(message.text).trim())
													.join(', ')}
											</span>
										</button>
									) : (
										(piece.kind === 'acks' ? piece.messages : [piece.message]).map((message) => (
											<Message
												key={message.ts}
												locale={locale}
												view={view}
												message={message}
												lit={message.ts === lit}
											/>
										))
									)
								)
							)}
						</div>
					</section>
					{draft && (
						<section data-slack-draft>
							<h2>
								{t(locale, row.silent ? 'Draft reminder' : 'Draft reply')}{' '}
								<small>{t(locale, 'by Brigadir, not sent yet')}</small>
							</h2>
							<div className={s.draft}>
								<p>{draft}</p>
								<div className={s.draftActions} data-size="m">
									<Button
										appearance="primary"
										disabled={reply.sending || rewriting}
										aria-busy={reply.sending || undefined}
										onClick={() => void reply.submit(draft)}
										data-slack-send-draft>
										{t(locale, 'Send')}
									</Button>
									<Button
										disabled={reply.sending}
										onClick={() => {
											setSlackReply(row.key, draft);
											field.current?.focus();
										}}
										data-slack-use-draft>
										<Glyph name="edit" size={13} />
										{t(locale, 'Edit (draft)')}
									</Button>
									<Button
										variant="ghost"
										disabled={rewriting || reply.sending}
										aria-busy={rewriting || undefined}
										onClick={() =>
											void window.brigadir
												.slackInboxDraft(row.key)
												.catch(() => toastError(t(locale, 'Could not write a draft.')))
										}
										data-slack-rewrite>
										{rewriting ? <Spinner size={12} /> : <Glyph name="refresh" size={13} />}
										{t(locale, 'Rewrite')}
									</Button>
								</div>
							</div>
						</section>
					)}
				</SummaryColumns>
			</SummaryPage>
			{!archived && (
				<div className={s.composeZone}>
					<div className={s.composeColumn}>
						{view.canReply ? (
							<ReplyBox locale={locale} view={view} row={row} field={field} reply={reply} />
						) : (
							<p className={s.note} data-size="s" data-slack-no-reply>
								<Glyph name="toast-warning" size={13} />
								{t(locale, 'Replying needs the chat:write permission.')}
								<Button onClick={onOpenSettings}>{t(locale, 'Reinstall Slack app')}</Button>
							</p>
						)}
					</div>
				</div>
			)}
		</section>
	);
}

/** A message: the person's own in the accent bubble, the one that asks lit. */
function Message({
	locale,
	view,
	message,
	lit,
}: {
	locale: Locale;
	view: SlackInboxView;
	message: SlackInboxMessage;
	lit: boolean;
}) {
	const name = (id: string) => view.people[id] ?? id;
	return (
		<div
			className={s.message}
			data-lit={lit || undefined}
			data-mine={(view.me && message.user === view.me) || undefined}>
			<Avatar login={message.user} name={name(message.user)} size="xxl" />
			<div className={s.messageBody}>
				<b>{firstName(name(message.user))}</b>
				<small>{slackClock(locale, message.ts)}</small>
				<div className={s.text}>
					{slackTextPieces(message.text, view.people, view.me).map((piece, index) =>
						piece.kind === 'me' || piece.kind === 'mention' ? (
							<span key={index} className={s.at} data-me={piece.kind === 'me' || undefined}>
								{piece.text}
							</span>
						) : piece.kind === 'link' ? (
							<a
								key={index}
								href={piece.url}
								onClick={(event) => {
									event.preventDefault();
									void window.brigadir.openWebLink(piece.url!).catch(() => {});
								}}>
								{piece.text}
							</a>
						) : (
							<span key={index}>{piece.text}</span>
						)
					)}
				</div>
			</div>
		</div>
	);
}

/** The reply of a conversation: what the field holds and sending it (`Send` of the field, ⌘↩, `Send` of the draft). */
function useReply(
	locale: Locale,
	view: SlackInboxView,
	row: Row,
	{ sent, unsent }: { sent(message: SlackInboxMessage): void; unsent(ts: string): void }
) {
	const text = useSlackUi((state) => state.replies[row.key] ?? ''),
		[sending, setSending] = useState(false),
		busy = useRef(false);
	/** Sends the draft it is given as it is, else what the field holds. */
	const submit = async (draft?: string) => {
		const body = (draft ?? text).trim();
		// ⌘↩ reaches both the field and its menu item: one send.
		if (!body || busy.current) return;
		busy.current = true;
		setSending(true);
		let ts: string;
		try {
			({ ts } = await window.brigadir.slackInboxReply(row.key, body));
		} catch {
			busy.current = false;
			setSending(false);
			toastError(t(locale, 'Could not send to Slack.'));
			return;
		}
		// A draft sent as it is leaves what is typed in the field.
		if (draft === undefined) setSlackReply(row.key, '');
		busy.current = false;
		setSending(false);
		sent({ ts, user: view.me ?? '', text: body });
		// The toast names the folder the conversation is in now.
		const fresh = await window.brigadir.readSlackInbox().catch(() => null),
			folder = fresh?.conversations.find((item) => item.key === row.key)?.folder ?? row.folder;
		notify(
			'success',
			t(locale, 'Sent · moved to {folder}').replace('{folder}', slackFolderName(locale, folder)),
			{
				key: `slack-sent:${row.key}`,
				action: {
					label: t(locale, 'Undo (Slack)'),
					run: () =>
						void window.brigadir.slackInboxUnsend(row.key, ts).then(
							() => unsent(ts),
							() => toastError(t(locale, 'Could not change the conversation.'))
						),
				},
			}
		);
	};
	return { text, sending, submit };
}
/**
 * spec/todo-and-slack-inbox#slack-inbox-reply: the reply field in the composer island (rule 17) — `Reply to Olena…` / `Reply in thread`, `Send ⌘↩`.
 * Sending: the field and Send disabled with a spinner; sent: the toast names the folder the conversation moved to, `Undo` deletes the
 * message; a failure keeps the text.
 */
function ReplyBox({
	locale,
	view,
	row,
	field,
	reply,
}: {
	locale: Locale;
	view: SlackInboxView;
	row: Row;
	field: RefObject<HTMLTextAreaElement | null>;
	reply: ReturnType<typeof useReply>;
}) {
	const name = (id: string) => view.people[id] ?? id,
		thread = row.type === 'thread' || row.type === 'mention';
	return (
		<ComposerIsland
			onSubmit={(event) => {
				event.preventDefault();
				void reply.submit();
			}}>
			<ComposerText>
				<textarea
					ref={field}
					className={s.field}
					rows={2}
					value={reply.text}
					disabled={reply.sending}
					aria-label={t(locale, 'Reply (field)')}
					placeholder={
						thread
							? t(locale, 'Reply in thread')
							: t(locale, 'Reply to {name}').replace('{name}', firstName(name(row.author)))
					}
					data-slack-reply-field
					onChange={(event) => setSlackReply(row.key, event.target.value)}
					onKeyDown={(event) => {
						if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
							event.preventDefault();
							void reply.submit();
						} else if (event.key === 'Escape') {
							event.preventDefault();
							event.currentTarget.blur();
						}
					}}
				/>
			</ComposerText>
			<ComposerBar attach={null}>
				<Button
					type="submit"
					appearance="primary"
					disabled={!reply.text.trim() || reply.sending}
					aria-busy={reply.sending || undefined}
					data-slack-send>
					{reply.sending ? (
						<>
							<Spinner size={12} />
							{t(locale, 'Sending')}
						</>
					) : (
						<>
							{t(locale, 'Send')}
							<kbd className={s.kbd}>{formatAccelerator('CmdOrCtrl+Enter')}</kbd>
						</>
					)}
				</Button>
			</ComposerBar>
		</ComposerIsland>
	);
}

/* ——— summaries ——— */
const madeAt = (locale: Locale, at: string) =>
	t(locale, 'Made at {time}').replace(
		'{time}',
		new Intl.DateTimeFormat(locale, {
			hour: '2-digit',
			minute: '2-digit',
			hourCycle: 'h23',
		}).format(new Date(at))
	);

function SummaryReader({
	locale,
	view,
	target,
	onOpen,
	onSearch,
}: {
	locale: Locale;
	view: SlackInboxView;
	target: Extract<SlackInboxTarget, { kind: 'day' } | { kind: 'week' }>;
	onOpen(open: SlackInboxTarget | null): void;
	onSearch(): void;
}) {
	const now = Date.now(),
		[refreshing, setRefreshing] = useState(false);
	const refresh = async () => {
		setRefreshing(true);
		try {
			await window.brigadir.refreshSlackInbox(target);
		} catch {
			toastError(t(locale, 'Could not read Slack.'));
		} finally {
			setRefreshing(false);
		}
	};
	let label: string, sub: string[], body: ReactNode;
	if (target.kind === 'week') {
		const week: SlackWeekRow = view.weeks.find((item) => item.week === target.week) ?? {
			week: target.week,
			...weekDays(target.week),
			conversations: 0,
			waiting: 0,
			file: null,
		};
		label = slackWeekLabel(locale, week, now);
		sub = [
			slackRange(locale, week.from, week.to),
			...(week.file?.madeAt ? [madeAt(locale, week.file.madeAt)] : []),
		];
		body = (
			<WeekBody
				locale={locale}
				view={view}
				week={week}
				building={view.building.includes(week.week)}
				onOpen={onOpen}
				onRetry={() => void refresh()}
			/>
		);
	} else {
		const day: SlackDayRow = view.days.find((item) => item.day === target.day) ?? {
			day: target.day,
			conversations: 0,
			waiting: 0,
			answered: 0,
			wrote: 0,
			file: null,
		};
		label = slackDayLabel(locale, day.day, now);
		sub = [
			slackDayName(locale, day.day),
			...(day.file?.madeAt ? [madeAt(locale, day.file.madeAt)] : []),
		];
		body = (
			<DayBody
				locale={locale}
				view={view}
				day={day}
				building={view.building.includes(day.day)}
				onOpen={onOpen}
				onRetry={() => void refresh()}
			/>
		);
	}
	return (
		<section
			className={s.reader}
			aria-label={label}
			data-slack-reader={target.kind}
			data-slack-summary-of={target.kind === 'day' ? target.day : target.week}>
			<ScreenHead
				title={label}
				facts={<span>{sub.join(' · ')}</span>}
				tools={<TitlebarTools locale={locale} onSearch={onSearch} plain />}>
				<Button
					variant="soft"
					disabled={refreshing}
					onClick={() => void refresh()}
					data-slack-refresh-screen>
					<Glyph name="refresh" size={14} />
					<span data-head-label>{t(locale, 'Refresh')}</span>
				</Button>
			</ScreenHead>
			<SummaryPage>{body}</SummaryPage>
		</section>
	);
}

/** The state of a summary in place of its lines: making, out of quota, failed, not made yet. */
function SummaryState({
	locale,
	building,
	state,
	made,
	onRetry,
}: {
	locale: Locale;
	building: boolean;
	state: 'none' | 'ready' | 'quota' | 'failed';
	made: boolean;
	onRetry(): void;
}) {
	if (building)
		return (
			<p className={s.note} data-slack-summary="making">
				<Spinner size={12} />
				{t(locale, 'Making the summary')}
			</p>
		);
	if (state === 'quota' || state === 'failed')
		return (
			<p className={s.note} data-slack-summary={state} data-size="s">
				<Glyph name="toast-warning" size={13} />
				{t(
					locale,
					state === 'quota'
						? 'Summary not made: the agent is out of quota.'
						: 'Could not make the summary.'
				)}
				<Button onClick={onRetry}>{t(locale, 'Retry')}</Button>
			</p>
		);
	if (!made)
		return (
			<p className={s.note} data-slack-summary="none">
				{t(locale, 'No summary yet')}
			</p>
		);
	return null;
}

/** One ask with its author's avatar and badge, the line, the place and time, and `Add to Todo`; the row opens the conversation. */
function AskRow({
	locale,
	view,
	row,
	line,
	sub,
	onOpen,
}: {
	locale: Locale;
	view: SlackInboxView;
	row: Row;
	line: string;
	sub: string;
	onOpen(): void;
}) {
	return (
		<ListRow
			tall
			lead={
				<Avatar
					login={row.author}
					name={view.people[row.author] ?? row.author}
					size="xl"
					badge={slackBadge(row)}
				/>
			}
			title={line}
			detail={sub}
			open={{ label: line, run: onOpen }}
			control={<TodoAction locale={locale} row={row} todo={view.todo} />}
			line={{ 'data-slack-ask': row.key }}
		/>
	);
}
/** A heading over short lines: `You did`, `Worth knowing`, the week's lines. */
function Lines({ title, lines }: { title: string; lines: readonly string[] }) {
	return (
		<section>
			<h2>{title}</h2>
			<ul className={s.bullets}>
				{lines.map((line, index) => (
					<li key={index}>{line}</li>
				))}
			</ul>
		</section>
	);
}
function Stats({
	locale,
	items,
}: {
	locale: Locale;
	items: [Parameters<typeof slackInboxCount>[1], number][];
}) {
	return (
		<div className={s.stats}>
			{items.map(([kind, count]) => {
				const value = slackInboxCount(locale, kind, count);
				return (
					<span key={kind}>
						<b data-amber={(kind === 'waiting' && count > 0) || undefined}>{value.number}</b>
						{value.word}
					</span>
				);
			})}
		</div>
	);
}

/** spec/todo-and-slack-inbox#slack-inbox-day: the day — counts, People, Asked of you, You did, Worth knowing. */
function DayBody({
	locale,
	view,
	day,
	building,
	onOpen,
	onRetry,
}: {
	locale: Locale;
	view: SlackInboxView;
	day: SlackDayRow;
	building: boolean;
	onOpen(open: SlackInboxTarget): void;
	onRetry(): void;
}) {
	const name = (id: string) => view.people[id] ?? id,
		rows = view.conversations.filter((row) => dayKey(slackTsMs(row.ts)) === day.day),
		summary = day.file?.summary ?? null;
	// Asked of you: the summary's asks (conversation keys; an old mention id resolves when it is a thread's root), else what needs a reply.
	const asks: { row: Row; line: string }[] = summary?.asks.length
		? summary.asks.flatMap((ask) => {
				const row = view.conversations.find(
					(item) => item.key === ask.id || item.mention === ask.id
				);
				return row ? [{ row, line: ask.line }] : [];
			})
		: rows.filter((row) => row.folder === 'reply').map((row) => ({ row, line: rowLine(row) }));
	// People: green — answered, amber — one still waits; the count of their conversations on hover.
	const people = new Map<string, Row[]>();
	for (const row of [...rows].reverse())
		people.set(row.author, [...(people.get(row.author) ?? []), row]);
	return (
		<div data-slack-day={day.day}>
			<SummaryColumns
				side={
					people.size > 0 && (
						<section>
							<h2>{t(locale, 'People (Slack)')}</h2>
							{[...people].map(([id, own]) => {
								const waits = own.some((row) => row.folder === 'reply');
								return (
									<SummaryFact
										key={id}
										mark={
											<Avatar
												login={id}
												name={name(id)}
												size="xl"
												badge={
													waits ? 'waiting' : own.some((row) => row.answered) ? 'answered' : null
												}
											/>
										}
										title={name(id)}
										note={slackInboxCount(locale, 'conversation', own.length).text}
									/>
								);
							})}
							<p className={s.legend}>{t(locale, 'green — answered, amber — waiting')}</p>
						</section>
					)
				}>
				<Stats
					locale={locale}
					items={[
						['conversation', day.conversations],
						['waiting', day.waiting],
						['answered', day.answered],
						['wrote', day.wrote],
					]}
				/>
				{asks.length > 0 && (
					<SummaryBlock title={t(locale, 'Asked of you')}>
						{asks.map(({ row, line }) => (
							<AskRow
								key={row.key}
								locale={locale}
								view={view}
								row={row}
								line={line}
								sub={`${slackWhere(locale, row, name)} · ${slackClock(locale, row.ts)}`}
								onOpen={() => onOpen({ kind: 'conversation', key: row.key })}
							/>
						))}
					</SummaryBlock>
				)}
				{!!summary?.did.length && <Lines title={t(locale, 'You did')} lines={summary.did} />}
				{!!summary?.worth.length && (
					<Lines title={t(locale, 'Worth knowing')} lines={summary.worth} />
				)}
				{(day.conversations > 0 || day.wrote > 0 || building) && (
					<SummaryState
						locale={locale}
						building={building}
						state={day.file?.state ?? 'none'}
						made={!!summary}
						onRetry={onRetry}
					/>
				)}
				{!day.conversations && !day.wrote && !building && (
					<PanelEmpty glyph="slack" title={t(locale, 'Nothing here')} />
				)}
			</SummaryColumns>
		</div>
	);
}

/** spec/todo-and-slack-inbox#slack-inbox-day: the week — the counts, its lines and the asks still open. */
function WeekBody({
	locale,
	view,
	week,
	building,
	onOpen,
	onRetry,
}: {
	locale: Locale;
	view: SlackInboxView;
	week: SlackWeekRow;
	building: boolean;
	onOpen(open: SlackInboxTarget): void;
	onRetry(): void;
}) {
	const name = (id: string) => view.people[id] ?? id,
		days = view.days.filter((day) => day.day >= week.from && day.day <= week.to),
		waiting = view.conversations.filter((row) => {
			const day = dayKey(slackTsMs(row.ts));
			return row.folder === 'reply' && day >= week.from && day <= week.to;
		});
	return (
		<div data-slack-week={week.week}>
			<SummaryColumns>
				<Stats
					locale={locale}
					items={[
						['conversation', week.conversations],
						['waiting', week.waiting],
						['answered', days.reduce((sum, day) => sum + day.answered, 0)],
						['wrote', days.reduce((sum, day) => sum + day.wrote, 0)],
					]}
				/>
				{!!week.file?.lines.length && (
					<Lines title={slackWeekLabel(locale, week)} lines={week.file.lines} />
				)}
				<SummaryState
					locale={locale}
					building={building}
					state={week.file?.state ?? 'none'}
					made={!!week.file?.lines.length}
					onRetry={onRetry}
				/>
				{waiting.length > 0 && (
					<SummaryBlock title={t(locale, 'Still waiting')}>
						{waiting.map((row) => (
							<AskRow
								key={row.key}
								locale={locale}
								view={view}
								row={row}
								line={rowLine(row)}
								sub={`${firstName(name(row.author))} · ${slackWhere(locale, row, name)} · ${slackDayHeader(locale, dayKey(slackTsMs(row.ts)))}`}
								onOpen={() => onOpen({ kind: 'conversation', key: row.key })}
							/>
						))}
					</SummaryBlock>
				)}
			</SummaryColumns>
		</div>
	);
}

/** spec/todo-and-slack-inbox#slack-inbox-entry: no user token — what the section does, in three facts, and two ways to connect. */
function ConnectSlack({ locale, onOpenSettings }: { locale: Locale; onOpenSettings(): void }) {
	return (
		<div className={s.connect}>
			<StatusTile glyph="slack" />
			<h2>{t(locale, 'Slack with only what is yours')}</h2>
			<p>
				{t(
					locale,
					'Brigadir finds who waits for you and drafts the replies. Nothing is sent without your click.'
				)}
			</p>
			<ListCard>
				{(
					[
						'Reads your direct messages, mentions and threads',
						'Keeps the messages only on this computer',
						'Prepares replies, you send them',
					] as const
				).map((line) => (
					<ListRow
						key={line}
						lead={
							<span className={s.connectMark}>
								<Glyph name="tick" size={14} />
							</span>
						}
						title={t(locale, line)}
					/>
				))}
			</ListCard>
			<div className={s.connectActions} data-size="l">
				<Button
					appearance="primary"
					onClick={() =>
						useWorkspace
							.getState()
							.openBrigadir(null, t(locale, 'Connect my Slack account for mentions'))
					}
					data-slack-brigadir>
					<Glyph name="helmet-chat" size={14} />
					{t(locale, 'Set up with Brigadir')}
				</Button>
				<Button onClick={onOpenSettings} data-slack-settings>
					{t(locale, 'Open Slack settings')}
				</Button>
			</div>
		</div>
	);
}
