/**
 * spec/remote-access-and-mobile#phone-todo: the machine's to-do lists on the phone — the lists by project with their filter, one list to add to and check,
 * a to-do's text, reminder and list in sheets. The order, a task from a to-do and a reminder's sound stay on the computer.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
	dayKey,
	doneTodoItems,
	newTodoRemind,
	snoozeTodoRemind,
	t,
	todoCountsLine,
	todoLimits,
	todoListMatches,
	todoListName,
	todoReminderDue,
	todoReminderLabel,
	todoReminderPresets,
	todoWhenLabel,
	type Locale,
	type TodoItem,
	type TodoList,
	type TodoRemind,
	type TodoRepeat,
} from '@brigadir/core';
import { Button, Choice } from '../../renderer/ui/Controls';
import { Glyph } from '../../renderer/ui/Glyph';
import { ReminderChip, SourceChip } from '../../renderer/TodoChips';
import {
	clockOf,
	instantOf,
	localTimeZone,
	reminderClock,
	repeatLabels,
} from '../../renderer/todo-remind';
import { BackButton, NavBar, NavIcon } from '../ui/Nav';
import { Group, RowIcon, Sheet, SheetRow } from '../ui/Sheet';
import {
	DeleteSheet,
	Empty,
	GlyphTile,
	groupByProject,
	GroupHead,
	ProjectSheet,
	useProjects,
} from '../ui/Groups';
import { Icon } from '../ui/Icon';
import { Loading } from '../ui/Loading';
import { Toast } from '../ui/Toast';
import { back, leaveScreen, navigate, openSheet, useRouter } from '../router';
import { useMobile, useOffline } from '../store';
import { writeTodo } from '../data';
import s from './Todo.module.css';
import screen from './Screen.module.css';
import sheets from './Sheets.module.css';
import lists from '../ui/Groups.module.css';

export function TodoScreen({ locale }: { locale: Locale }) {
	const todo = useMobile((state) => state.todo),
		{ projects, colors } = useProjects(),
		offline = useOffline();
	const [query, setQuery] = useState(''),
		[error, setError] = useState(false);
	const needle = query.trim();
	const groups = useMemo(
		() =>
			groupByProject(
				(todo ?? [])
					.filter((list) => todoListMatches(list, needle))
					// A list keeps its place while its items change.
					.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)),
				projects,
				(list) => list.project
			),
		[todo, needle, projects]
	);
	const create = async (project: string | null) => {
		setError(false);
		const made = await writeTodo(() => window.brigadir.createTodoList(project, ''));
		if (!made) return setError(true);
		navigate({ screen: 'todo-list', listId: made.value.id });
		openSheet({ kind: 'todo-rename' });
	};
	return (
		<div className={screen.screen} data-screen="todo">
			<NavBar
				left={<BackButton label={t(locale, 'Projects')} locale={locale} onClick={back} />}
				title={t(locale, 'Todo')}
				right={
					<NavIcon
						icon="plus"
						label={t(locale, 'New list')}
						disabled={offline}
						onClick={() => void create(null)}
					/>
				}
			/>
			<div className={screen.scroll}>
				<label className={screen.search}>
					<Icon name="search" size={18} />
					<input
						type="search"
						value={query}
						aria-label={t(locale, 'Filter to-dos')}
						placeholder={t(locale, 'Filter to-dos')}
						onChange={(event) => setQuery(event.target.value)}
					/>
				</label>
				{error && (
					<p className={lists.error} role="alert">
						{t(locale, 'Could not create the list.')}
					</p>
				)}
				<div className={offline ? `${lists.groups} ${screen.dim}` : lists.groups}>
					{groups.map(({ id, project, items }) => {
						const name = project?.name ?? t(locale, 'No project');
						return (
							<section key={id || '-'} aria-label={name} data-todo-group={id || 'none'}>
								<GroupHead
									name={name}
									slot={project ? (colors.get(id) ?? 0) : null}
									glyph="todo"
									count={items.length}
									add={{
										label: t(locale, 'New list'),
										disabled: offline,
										run: () => void create(project?.id ?? null),
										data: { 'data-todo-new': id || 'none' },
									}}
								/>
								<Group>
									{items.map((list) => (
										<SheetRow
											key={list.id}
											icon={<GlyphTile name="todo" />}
											title={todoListName(locale, list)}
											sub={todoCountsLine(locale, list)}
											tail={
												list.items.some(todoReminderDue) ? (
													<i className={s.due} role="img" aria-label={t(locale, 'Reminder')} />
												) : undefined
											}
											data={{ 'todo-row': list.id }}
											onClick={() => navigate({ screen: 'todo-list', listId: list.id })}
										/>
									))}
								</Group>
							</section>
						);
					})}
					{todo && !groups.length && (
						<Empty glyph="todo" title={t(locale, needle ? 'No matches' : 'No lists yet')}>
							{!needle && !offline && (
								<Button size="xl" appearance="primary" onClick={() => void create(null)}>
									{t(locale, 'New list')}
								</Button>
							)}
						</Empty>
					)}
					{!todo && !offline && <Loading locale={locale} />}
				</div>
			</div>
		</div>
	);
}

/** spec/todo-and-slack-inbox#todo-item: a checked to-do stays struck in its place this long before it goes under `Done · N`. */
const doneDelay = 1000;
type Notice = { text: string; undo(): void };

export function TodoListScreen({ listId, locale }: { listId: string; locale: Locale }) {
	const todo = useMobile((state) => state.todo),
		patchTodo = useMobile((state) => state.patchTodo),
		{ projects } = useProjects(),
		offline = useOffline(),
		{ sheet } = useRouter();
	// Deleted here, the list still shows until the screen has left; deleted elsewhere, the screen says so.
	const leaving = useRef<TodoList | null>(null);
	const list = todo?.find((item) => item.id === listId) ?? leaving.current;
	const [failed, setFailed] = useState(false),
		[doneOpen, setDoneOpen] = useState(false),
		[held, setHeld] = useState<ReadonlySet<string>>(new Set()),
		[notice, setNotice] = useState<Notice | null>(null);
	const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
	useEffect(() => {
		const running = timers.current;
		return () => running.forEach(clearTimeout);
	}, []);
	useEffect(() => {
		if (!notice) return;
		const timer = setTimeout(() => setNotice(null), 6000);
		return () => clearTimeout(timer);
	}, [notice]);
	const write = async <T,>(send: () => Promise<T>, change?: (list: TodoList) => TodoList) => {
		const result = await writeTodo(send, change && (() => patchTodo(listId, change)));
		setFailed(!result);
		return result;
	};
	const patchItem = (id: string, patch: Partial<TodoItem>) => (list: TodoList) => ({
		...list,
		items: list.items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
	});
	const release = (id: string) => {
		clearTimeout(timers.current.get(id));
		timers.current.delete(id);
		setHeld((value) => new Set([...value].filter((one) => one !== id)));
	};
	const hold = (id: string) => {
		clearTimeout(timers.current.get(id));
		setHeld((value) => new Set(value).add(id));
		timers.current.set(
			id,
			setTimeout(() => release(id), doneDelay)
		);
	};
	const toggle = async (item: TodoItem) => {
		const done = !item.done,
			before = item.remind;
		if (done && before?.repeat) {
			if (held.has(item.id)) return;
			// It stays open and moves to its next time: struck for the second, as on the computer.
			hold(item.id);
			const after = await write(() =>
				window.brigadir.updateTodoItem(listId, item.id, { done: true })
			);
			const next = after?.value?.remind;
			if (next)
				setNotice({
					text: t(locale, 'Next · {when}').replace(
						'{when}',
						todoWhenLabel(locale, Date.parse(next.at), Date.now())
					),
					undo: () =>
						void write(() => window.brigadir.updateTodoItem(listId, item.id, { remind: before })),
				});
			return;
		}
		if (done) hold(item.id);
		else release(item.id);
		await write(
			() => window.brigadir.updateTodoItem(listId, item.id, { done }),
			patchItem(item.id, { done, doneAt: done ? new Date().toISOString() : null })
		);
	};
	const save = (item: TodoItem, title: string, description: string) => {
		const patch = { title: title.trim() || item.title, description: description.trim() };
		if (patch.title === item.title && patch.description === item.description) return;
		void write(
			() => window.brigadir.updateTodoItem(listId, item.id, patch),
			patchItem(item.id, patch)
		);
	};
	const remind = (item: TodoItem, value: TodoRemind | null) => {
		back();
		void write(
			() => window.brigadir.updateTodoItem(listId, item.id, { remind: value }),
			(list) => ({
				...list,
				items: list.items.map((one) => {
					if (one.id !== item.id) return one;
					const { remind: _old, ...rest } = one;
					return value ? { ...rest, remind: value } : rest;
				}),
			})
		);
	};
	const remove = async (item: TodoItem) => {
		back();
		const removed = await write(
			() => window.brigadir.removeTodoItem(listId, item.id),
			(list) => ({ ...list, items: list.items.filter((one) => one.id !== item.id) })
		);
		const last = removed?.value;
		if (last)
			setNotice({
				text: t(locale, 'To-do deleted'),
				undo: () =>
					void write(() => window.brigadir.restoreTodoItem(listId, last.item, last.index)),
			});
	};
	if (!list)
		return (
			<div className={screen.screen} data-screen="todo-list">
				<NavBar
					left={<BackButton label={t(locale, 'Todo')} locale={locale} onClick={back} />}
					title={t(locale, 'Todo')}
				/>
				{todo ? (
					<Empty glyph="todo" title={t(locale, 'The list was deleted')} />
				) : (
					!offline && <Loading locale={locale} />
				)}
			</div>
		);
	const name = todoListName(locale, list),
		project = projects.find((item) => item.id === list.project),
		open = list.items.filter((item) => !item.done || held.has(item.id)),
		done = doneTodoItems(list).filter((item) => !held.has(item.id));
	const current =
		sheet && 'itemId' in sheet ? list.items.find((item) => item.id === sheet.itemId) : undefined;
	const row = (item: TodoItem) => (
		<TodoRow
			key={item.id}
			item={item}
			struck={item.done || held.has(item.id)}
			locale={locale}
			toggle={() => void toggle(item)}
		/>
	);
	return (
		<div className={screen.screen} data-screen="todo-list" data-todo-list={list.id}>
			<NavBar
				left={<BackButton label={t(locale, 'Todo')} locale={locale} onClick={back} />}
				title={name}
				sub={project?.name ?? t(locale, 'No project')}
				right={
					offline ? undefined : (
						<NavIcon
							icon="more"
							quiet
							label={t(locale, 'List actions')}
							onClick={() => openSheet({ kind: 'todo-actions' })}
						/>
					)
				}
			/>
			{!offline && (
				<AddField
					locale={locale}
					add={async (title) =>
						(await write(() => window.brigadir.addTodoItem(listId, title, ''))) !== null
					}
				/>
			)}
			{failed && (
				<p className={lists.error} role="alert">
					{t(locale, 'Could not save the to-do.')}
				</p>
			)}
			<div className={screen.scroll}>
				<div className={offline ? `${s.items} ${screen.dim}` : s.items} inert={offline}>
					{open.length > 0 && <div role="list">{open.map(row)}</div>}
					{done.length > 0 && (
						<>
							<button
								type="button"
								className={s.doneHead}
								aria-expanded={doneOpen}
								data-todo-done
								onClick={() => setDoneOpen((value) => !value)}>
								<Icon name="chevr" size={16} />
								{t(locale, 'Done · {n}').replace(
									'{n}',
									new Intl.NumberFormat(locale).format(done.length)
								)}
							</button>
							{doneOpen && <div role="list">{done.map(row)}</div>}
						</>
					)}
				</div>
			</div>
			{notice && (
				<Toast
					data={{ 'data-todo-notice': '' }}
					action={{
						label: t(locale, 'Undo (toast)'),
						run: () => {
							setNotice(null);
							notice.undo();
						},
					}}>
					{notice.text}
				</Toast>
			)}
			{sheet?.kind === 'todo-actions' && (
				<Sheet label={t(locale, 'List actions')} title={name} locale={locale} close={back}>
					<Group>
						<SheetRow
							icon={
								<RowIcon>
									<Glyph name="edit" size={18} />
								</RowIcon>
							}
							title={t(locale, 'Rename…')}
							data={{ 'todo-rename': '' }}
							onClick={() => openSheet({ kind: 'todo-rename' })}
						/>
						<SheetRow
							icon={
								<RowIcon>
									<Icon name="folder" size={18} />
								</RowIcon>
							}
							title={t(locale, 'Project')}
							sub={project?.name ?? t(locale, 'No project')}
							chevron
							data={{ 'todo-project': '' }}
							onClick={() => openSheet({ kind: 'todo-project' })}
						/>
					</Group>
					<Group>
						<SheetRow
							icon={
								<RowIcon danger>
									<Glyph name="trash" size={18} />
								</RowIcon>
							}
							title={t(locale, 'Delete…')}
							danger
							data={{ 'todo-delete': '' }}
							onClick={() => openSheet({ kind: 'todo-delete' })}
						/>
					</Group>
				</Sheet>
			)}
			{sheet?.kind === 'todo-rename' && (
				<RenameSheet
					initial={list.name}
					locale={locale}
					save={(value) => {
						if (value !== list.name)
							void write(
								() => window.brigadir.renameTodoList(listId, value),
								(before) => ({ ...before, name: value })
							);
					}}
				/>
			)}
			{sheet?.kind === 'todo-project' && (
				<ProjectSheet
					label={t(locale, 'List project')}
					locale={locale}
					glyph="todo"
					value={list.project}
					choose={(value) =>
						void write(
							() => window.brigadir.setTodoListProject(listId, value),
							(before) => ({ ...before, project: value })
						)
					}
					data={(id) => ({ 'todo-project-choice': id })}
				/>
			)}
			{sheet?.kind === 'todo-delete' && (
				<DeleteSheet
					title={t(locale, 'Delete the list?')}
					text={t(locale, 'The list and its items are deleted.')}
					error={t(locale, 'Could not delete the list.')}
					locale={locale}
					run={async () => {
						leaving.current = list;
						try {
							await window.brigadir.deleteTodoList(listId);
						} catch (reason) {
							leaving.current = null;
							throw reason;
						}
						leaveScreen();
					}}
					data={{
						sheet: { 'data-todo-delete-sheet': '' },
						confirm: { 'data-todo-delete-confirm': '' },
					}}
				/>
			)}
			{current && sheet?.kind === 'todo-item' && (
				<ItemSheet
					key={current.id}
					item={current}
					movable={(todo?.length ?? 0) > 1}
					locale={locale}
					save={(title, description) => save(current, title, description)}
					remove={() => void remove(current)}
				/>
			)}
			{current && sheet?.kind === 'todo-remind' && (
				<ReminderSheet
					key={current.id}
					item={current}
					locale={locale}
					put={(value) => remind(current, value)}
				/>
			)}
			{current && sheet?.kind === 'todo-move' && (
				<Sheet
					label={t(locale, 'Move to list…')}
					title={t(locale, 'Move to list…')}
					locale={locale}
					close={back}>
					<Group>
						{(todo ?? [])
							.filter((item) => item.id !== listId)
							.map((item) => (
								<SheetRow
									key={item.id}
									icon={<GlyphTile name="todo" />}
									title={todoListName(locale, item)}
									sub={
										projects.find((one) => one.id === item.project)?.name ?? t(locale, 'No project')
									}
									data={{ 'todo-move-to': item.id }}
									onClick={() => {
										back();
										void write(
											() => window.brigadir.moveTodoItemToList(listId, current.id, item.id),
											(before) => ({
												...before,
												items: before.items.filter((one) => one.id !== current.id),
											})
										);
									}}
								/>
							))}
					</Group>
				</Sheet>
			)}
		</div>
	);
}

/** The checkbox in its own 44 pt target, the rest of the row opens the to-do. */
function TodoRow({
	item,
	struck,
	locale,
	toggle,
}: {
	item: TodoItem;
	struck: boolean;
	locale: Locale;
	toggle(): void;
}) {
	return (
		<div
			role="listitem"
			className={s.item}
			data-todo-item={item.id}
			data-done={struck || undefined}>
			<label className={s.check} data-size="xl">
				<Choice
					type="checkbox"
					label={`${t(locale, 'Done (to-do)')} · ${item.title}`}
					checked={struck}
					onChange={toggle}
				/>
			</label>
			<button
				type="button"
				className={s.open}
				onClick={() => openSheet({ kind: 'todo-item', itemId: item.id })}>
				<span className={s.title}>{item.title}</span>
				{item.description && <span className={s.description}>{item.description}</span>}
				{(item.source || (item.remind && !struck)) && (
					<span className={s.chips}>
						{item.remind && !struck && (
							<ReminderChip locale={locale} item={item as TodoItem & { remind: TodoRemind }} />
						)}
						{item.source && <SourceChip locale={locale} source={item.source} />}
					</span>
				)}
			</button>
		</div>
	);
}
/** Return adds the to-do and keeps the field and the keyboard for the next one. */
function AddField({ locale, add }: { locale: Locale; add(title: string): Promise<boolean> }) {
	const [draft, setDraft] = useState('');
	return (
		<form
			className={screen.search}
			onSubmit={(event) => {
				event.preventDefault();
				const title = draft.trim();
				if (!title) return;
				setDraft('');
				void add(title).then((ok) => {
					// The words come back when they were not saved and nothing newer was typed.
					if (!ok) setDraft((value) => value || title);
				});
			}}>
			<Icon name="plus" size={18} />
			<input
				value={draft}
				maxLength={todoLimits.title}
				enterKeyHint="done"
				autoCapitalize="sentences"
				aria-label={t(locale, 'Add a to-do')}
				placeholder={t(locale, 'Add a to-do')}
				data-todo-add
				onChange={(event) => setDraft(event.target.value)}
			/>
		</form>
	);
}
function RenameSheet({
	initial,
	locale,
	save,
}: {
	initial: string;
	locale: Locale;
	save(name: string): void;
}) {
	const [name, setName] = useState(initial),
		field = useRef<HTMLInputElement>(null);
	// The sheet takes the focus as it opens; the field takes it after.
	useEffect(() => {
		const frame = requestAnimationFrame(() => field.current?.focus({ preventScroll: true }));
		return () => cancelAnimationFrame(frame);
	}, []);
	return (
		<Sheet
			label={t(locale, 'Rename the list')}
			title={t(locale, 'Rename the list')}
			locale={locale}
			close={back}>
			<form
				className={sheets.form}
				onSubmit={(event) => {
					event.preventDefault();
					back();
					save(name.trim());
				}}>
				<input
					ref={field}
					className={sheets.line}
					value={name}
					maxLength={todoLimits.name}
					aria-label={t(locale, 'Name')}
					placeholder={t(locale, 'Untitled list')}
					autoCapitalize="sentences"
					enterKeyHint="done"
					data-todo-name
					onChange={(event) => setName(event.target.value)}
				/>
				<Button type="submit" size="xl" appearance="primary" className={sheets.wide}>
					{t(locale, 'Save')}
				</Button>
			</form>
		</Sheet>
	);
}
/** Title and description, saved as the sheet goes — by ×, a swipe, «back» or a row that opens another sheet. */
function ItemSheet({
	item,
	movable,
	locale,
	save,
	remove,
}: {
	item: TodoItem;
	movable: boolean;
	locale: Locale;
	save(title: string, description: string): void;
	remove(): void;
}) {
	const [title, setTitle] = useState(item.title),
		[description, setDescription] = useState(item.description);
	const leave = useRef<() => void>(() => {}),
		gone = useRef(false);
	leave.current = () => {
		if (!gone.current) save(title, description);
	};
	useEffect(() => {
		// Locking the phone may end the page: the text goes at once.
		const hide = () => {
			if (document.visibilityState === 'hidden') leave.current();
		};
		document.addEventListener('visibilitychange', hide);
		return () => {
			document.removeEventListener('visibilitychange', hide);
			leave.current();
		};
	}, []);
	const source = item.source;
	return (
		<Sheet label={t(locale, 'To-do actions')} title={item.title} locale={locale} close={back}>
			<div className={sheets.form} data-todo-sheet>
				<label className={sheets.field}>
					<span className={sheets.fieldLabel}>{t(locale, 'Title')}</span>
					<input
						className={sheets.line}
						value={title}
						maxLength={todoLimits.title}
						autoCapitalize="sentences"
						data-todo-title
						onChange={(event) => setTitle(event.target.value)}
					/>
				</label>
				<label className={sheets.field}>
					<span className={sheets.fieldLabel}>{t(locale, 'Description')}</span>
					<textarea
						className={sheets.text}
						value={description}
						maxLength={todoLimits.description}
						data-todo-description
						onChange={(event) => setDescription(event.target.value)}
					/>
				</label>
				<Group className={sheets.flush}>
					{source && (
						<SheetRow
							icon={<GlyphTile name="slack" />}
							title={t(locale, 'Open in Slack')}
							sub={`${source.channel} · ${source.author}`}
							onClick={() => window.open(source.permalink, '_blank', 'noopener,noreferrer')}
						/>
					)}
					{!item.done && (
						<SheetRow
							icon={<GlyphTile name="clock" />}
							title={t(locale, 'Remind Me')}
							{...(item.remind
								? {
										sub: todoReminderLabel(
											locale,
											item as TodoItem & { remind: TodoRemind },
											Date.now()
										),
									}
								: {})}
							chevron
							data={{ 'todo-remind': '' }}
							onClick={() => openSheet({ kind: 'todo-remind', itemId: item.id })}
						/>
					)}
					{movable && (
						<SheetRow
							icon={<GlyphTile name="todo" />}
							title={t(locale, 'Move to list…')}
							chevron
							data={{ 'todo-move': '' }}
							onClick={() => openSheet({ kind: 'todo-move', itemId: item.id })}
						/>
					)}
				</Group>
				<Group className={sheets.flush}>
					<SheetRow
						icon={
							<RowIcon danger>
								<Glyph name="trash" size={18} />
							</RowIcon>
						}
						title={t(locale, 'Delete')}
						danger
						data={{ 'todo-item-delete': '' }}
						onClick={() => {
							gone.current = true;
							remove();
						}}
					/>
				</Group>
			</div>
		</Sheet>
	);
}
/** Presets for a to-do without a reminder, `Snooze` while it is due, then a date, a time and the repeat in the system's pickers. */
function ReminderSheet({
	item,
	locale,
	put,
}: {
	item: TodoItem;
	locale: Locale;
	put(value: TodoRemind | null): void;
}) {
	const before = item.remind,
		presets = useMemo(() => todoReminderPresets(), []);
	const [at, setAt] = useState(() => {
			// A due reminder's own time has passed: the form offers the next morning.
			const own = before ? Date.parse(before.at) : 0,
				ms = own > Date.now() ? own : presets.tomorrow;
			return `${dayKey(ms)}T${clockOf(ms)}`;
		}),
		[repeat, setRepeat] = useState<'never' | TodoRepeat>(before?.repeat ?? 'never'),
		[now, setNow] = useState(() => Date.now());
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), 15_000);
		return () => clearInterval(timer);
	}, []);
	const [day = '', time = ''] = at.split('T'),
		instant = instantOf(day, time),
		past = instant !== null && instant <= now;
	/** The sound chosen on the computer stays. */
	const make = (ms: number, rule: TodoRepeat | null) =>
		newTodoRemind(
			{
				at: new Date(ms).toISOString(),
				repeat: rule,
				...(before?.sound !== undefined ? { sound: before.sound } : {}),
			},
			localTimeZone()
		);
	const at9 = `${t(locale, 'Tomorrow')} · ${reminderClock(presets.tomorrow)}`;
	const quick: { id: string; label: string; ms: number }[] = !before
		? [
				{ id: 'hour', label: t(locale, 'In 1 hour'), ms: presets.hour },
				...(presets.later === null
					? []
					: [
							{
								id: 'later',
								label: `${t(locale, 'Later today')} · ${reminderClock(presets.later)}`,
								ms: presets.later,
							},
						]),
				{ id: 'tomorrow', label: at9, ms: presets.tomorrow },
				{
					id: 'monday',
					label: `${t(locale, 'Monday (snooze)')} · ${reminderClock(presets.monday)}`,
					ms: presets.monday,
				},
			]
		: todoReminderDue(item)
			? [
					{ id: 'ten', label: t(locale, '10 minutes'), ms: now + 10 * 60_000 },
					{ id: 'hour', label: t(locale, '1 hour (snooze)'), ms: now + 60 * 60_000 },
					{ id: 'tomorrow', label: at9, ms: presets.tomorrow },
				]
			: [];
	return (
		<Sheet
			label={t(locale, 'Reminder')}
			title={t(locale, before && quick.length ? 'Snooze' : 'Reminder')}
			sub={item.title}
			locale={locale}
			close={back}>
			<div className={sheets.form} data-todo-reminder-sheet>
				{quick.length > 0 && (
					<Group className={sheets.flush}>
						{quick.map((preset) => (
							<SheetRow
								key={preset.id}
								title={preset.label}
								data={{ 'todo-preset': preset.id }}
								onClick={() =>
									put(
										before
											? snoozeTodoRemind(
													before,
													preset.id === 'ten'
														? Date.now() + 10 * 60_000
														: preset.id === 'hour'
															? Date.now() + 60 * 60_000
															: preset.ms
												)
											: make(preset.ms, null)
									)
								}
							/>
						))}
					</Group>
				)}
				<Group className={sheets.flush}>
					<label className={s.when}>
						<span className={sheets.selectLabel}>{t(locale, 'Time')}</span>
						<input
							type="datetime-local"
							value={at}
							aria-invalid={past || undefined}
							data-todo-at
							onChange={(event) => setAt(event.target.value)}
						/>
					</label>
					<label className={sheets.select}>
						<span className={sheets.selectLabel}>{t(locale, 'Repeat (field)')}</span>
						<span>{t(locale, repeatLabels[repeat])}</span>
						<Icon name="chev" size={16} className={sheets.selectChevron} />
						<select
							aria-label={t(locale, 'Repeat (field)')}
							value={repeat}
							data-todo-repeat
							onChange={(event) => setRepeat(event.target.value as typeof repeat)}>
							{(Object.keys(repeatLabels) as (keyof typeof repeatLabels)[]).map((value) => (
								<option key={value} value={value}>
									{t(locale, repeatLabels[value])}
								</option>
							))}
						</select>
					</label>
				</Group>
				{past && (
					<p className={sheets.error} role="alert">
						{t(locale, 'Pick a time in the future.')}
					</p>
				)}
				<div className={s.actions} data-size="xl">
					<Button
						appearance="primary"
						className={sheets.wide}
						disabled={instant === null || past}
						data-todo-remind-save
						onClick={() =>
							instant !== null && put(make(instant, repeat === 'never' ? null : repeat))
						}>
						{t(locale, 'Save')}
					</Button>
					{before && (
						<Button className={sheets.wide} data-todo-remind-remove onClick={() => put(null)}>
							{t(locale, 'Remove Reminder')}
						</Button>
					)}
				</div>
			</div>
		</Sheet>
	);
}
