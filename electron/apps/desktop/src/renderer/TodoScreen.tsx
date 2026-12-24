import {
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
	type DragEvent,
	type KeyboardEvent,
} from 'react';
import {
	doneTodoItems,
	externalLink,
	placeTodoItem,
	projectColors,
	snoozeTodoRemind,
	stepTodoItem,
	t,
	todoCountsLine,
	todoListName,
	todoReminderDue,
	todoReminderPresets,
	todoWhenLabel,
	type Locale,
	type Project,
	type TodoItem,
	type TodoItemMenuChoice,
	type TodoList,
	type TodoRemind,
} from '@brigadir/core';
import { Button, Choice, IconButton } from './ui/Controls';
import { Glyph } from './ui/Glyph';
import { HeadName, HeadPick, ScreenHead } from './ui/ScreenHead';
import { ListCard } from './ui/ListCard';
import { useCommandShortcut } from './ui/use-command-shortcut';
import { EmptyState } from './ui/EmptyState';
import { SkeletonRows } from './ui/Loading';
import { showToast, toastError } from './ui/Toast';
import { TitlebarTools } from './ProjectBoard';
import { ProjectIcon } from './ui/ProjectIcon';
import { MarkdownStill } from './MarkdownBlock';
import { markdown, textLinks } from './markdown';
import { patchTodoList, takeFreshTodoList, useTodoLists } from './todo-data';
import { moveTodoList, newTodoList, TodoDeleteDialog } from './SidebarTodo';
import { ReminderPopover } from './TodoReminder';
import { ReminderChip, SourceChip } from './TodoChips';
import { localTimeZone } from './todo-remind';
import s from './TodoScreen.module.css';

/** What `Make a task` hands the launch sheet: the title, the description as the prompt and the list's project. */
export type TodoTaskSeed = { title: string; prompt: string; project: string | null };
/** spec/todo-and-slack-inbox#todo-item: a done item stays in place this long, so a second click takes it back. */
const DONE_DELAY = 1000;
const isField = (target: EventTarget | null) =>
	target instanceof HTMLElement && !!target.closest('input:not([type=checkbox]),textarea');
/**
 * spec/todo-and-slack-inbox#todo-entry: the Todo screen — the open list: its name (click to rename) over its project and `3 of 8 done`, `…`;
 * `Add a to-do` on top; the open items in the person's order as one card; `Done` with its count under them, folded. `Select a list` / `No lists yet` · `New list` when none is open.
 */
export function TodoScreen({
	locale,
	projects,
	selected,
	focus,
	onSelect,
	onMakeTask,
	onSearch,
}: {
	locale: Locale;
	projects: Project[];
	selected: string | null;
	/** spec/todo-and-slack-inbox#todo-reminder: a reminder's banner or center row asks for this item (`at` tells two asks apart). */
	focus?: { item: string; at: number } | null | undefined;
	onSelect(id: string | null): void;
	onMakeTask(seed: TodoTaskSeed): void;
	onSearch(): void;
}) {
	const lists = useTodoLists();
	const list = lists?.find((item) => item.id === selected) ?? null;
	// A list deleted here or elsewhere closes.
	useEffect(() => {
		if (lists && selected && !list) onSelect(null);
	}, [lists, selected, list, onSelect]);
	return (
		<section
			className={s.screen}
			aria-label={t(locale, 'Todo')}
			data-todo-screen
			data-todo-list={list?.id}>
			{list ? (
				<TodoListView
					key={list.id}
					locale={locale}
					list={list}
					projects={projects}
					focus={focus ?? null}
					onClose={() => onSelect(null)}
					onMakeTask={onMakeTask}
					onSearch={onSearch}
				/>
			) : (
				<>
					<ScreenHead
						title={t(locale, 'Todo')}
						tools={<TitlebarTools locale={locale} onSearch={onSearch} plain />}
					/>
					{!lists ? (
						<div className={s.scroll}>
							<div className={s.column}>
								<SkeletonRows count={5} height={34} />
							</div>
						</div>
					) : !lists.length ? (
						<EmptyState glyph="todo" title={t(locale, 'No lists yet')}>
							<Button appearance="primary" onClick={() => void newTodoList(locale, onSelect)}>
								<Glyph name="plus" size={13} />
								{t(locale, 'New list')}
							</Button>
						</EmptyState>
					) : (
						<EmptyState glyph="todo" title={t(locale, 'Select a list')} />
					)}
				</>
			)}
		</section>
	);
}

type Drop = { id: string; side: 'before' | 'after' };

function TodoListView({
	locale,
	list,
	projects,
	focus,
	onClose,
	onMakeTask,
	onSearch,
}: {
	locale: Locale;
	list: TodoList;
	projects: Project[];
	focus: { item: string; at: number } | null;
	onClose(): void;
	onMakeTask(seed: TodoTaskSeed): void;
	onSearch(): void;
}) {
	const [selectedItem, setSelectedItem] = useState<string | null>(null),
		[editing, setEditing] = useState<string | null>(null),
		[settling, setSettling] = useState<ReadonlySet<string>>(new Set()),
		[doneOpen, setDoneOpen] = useState(false),
		[renaming, setRenaming] = useState(() => takeFreshTodoList(list.id)),
		[deleting, setDeleting] = useState(false),
		[dragging, setDragging] = useState<string | null>(null),
		[drop, setDrop] = useState<Drop | null>(null),
		[draft, setDraft] = useState(''),
		/** spec/todo-and-slack-inbox#todo-reminder: the item whose `Custom…` is open (kept while it closes). */
		[reminder, setReminder] = useState<{ id: string; open: boolean } | null>(null),
		/** A repeating item checked: struck for a second, then it stays open with its next time. */
		[striking, setStriking] = useState<ReadonlySet<string>>(new Set());
	const listRef = useRef<HTMLDivElement>(null),
		addRef = useRef<HTMLInputElement>(null),
		chipRef = useRef<HTMLButtonElement>(null),
		timers = useRef(new Map<string, ReturnType<typeof setTimeout>>()),
		/** spec/todo-and-slack-inbox#todo-item: ⌘Z while the list is open brings back what ⌫ deleted. */
		undo = useRef<{ item: TodoItem; index: number }[]>([]),
		/** Items added on this screen: an empty title deletes such an item. */
		fresh = useRef(new Set<string>()),
		reminderAnchor = useRef<HTMLElement | null>(null);
	useEffect(() => {
		const pending = timers.current;
		return () => {
			for (const timer of pending.values()) clearTimeout(timer);
		};
	}, []);
	// spec/todo-and-slack-inbox#todo-reminder: a reminder's banner or center row selects its item.
	useEffect(() => {
		if (!focus || !list.items.some((item) => item.id === focus.item)) return;
		const item = list.items.find((one) => one.id === focus.item)!;
		if (item.done) setDoneOpen(true);
		setSelectedItem(focus.item);
		requestAnimationFrame(() => {
			document
				.querySelector(`[data-todo-item="${focus.item}"]`)
				?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
			listRef.current?.focus({ preventScroll: true });
		});
	}, [focus?.at]);
	const project = projects.find((item) => item.id === list.project),
		colors = useMemo(() => projectColors(projects.map((item) => item.id)), [projects]),
		shortcut = useCommandShortcut();
	const open = list.items.filter((item) => !item.done || settling.has(item.id)),
		done = doneTodoItems(list).filter((item) => !settling.has(item.id));
	const reachable = [...open, ...(doneOpen ? done : [])].map((item) => item.id);
	const current = list.items.find((item) => item.id === selectedItem) ?? null;
	const focusList = () => listRef.current?.focus({ preventScroll: true });
	const fail = () => toastError(t(locale, 'Could not save the to-do.'));
	const patchItem = (id: string, patch: Partial<TodoItem>) =>
		patchTodoList(list.id, (value) => ({
			...value,
			items: value.items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
		}));
	const toggle = (item: TodoItem) => {
		const next = !item.done;
		// spec/todo-and-slack-inbox#todo-reminder: a repeating item is struck for a second, stays open and moves to its next time.
		if (next && item.remind?.repeat) return void doneRepeating(item, item.remind);
		patchItem(item.id, { done: next, doneAt: next ? new Date().toISOString() : null });
		const timer = timers.current.get(item.id);
		if (timer) clearTimeout(timer);
		timers.current.delete(item.id);
		if (next) {
			setSettling((value) => new Set(value).add(item.id));
			timers.current.set(
				item.id,
				setTimeout(() => {
					timers.current.delete(item.id);
					setSettling((value) => {
						const rest = new Set(value);
						rest.delete(item.id);
						return rest;
					});
				}, DONE_DELAY)
			);
		} else
			setSettling((value) => {
				const rest = new Set(value);
				rest.delete(item.id);
				return rest;
			});
		void window.brigadir.updateTodoItem(list.id, item.id, { done: next }).catch(fail);
	};
	const doneRepeating = async (item: TodoItem, before: TodoRemind) => {
		setStriking((value) => new Set(value).add(item.id));
		setTimeout(
			() =>
				setStriking((value) => {
					const rest = new Set(value);
					rest.delete(item.id);
					return rest;
				}),
			DONE_DELAY
		);
		try {
			const after = await window.brigadir.updateTodoItem(list.id, item.id, { done: true });
			if (!after?.remind) return;
			showToast(
				t(locale, 'Next · {when}').replace(
					'{when}',
					todoWhenLabel(locale, Date.parse(after.remind.at), Date.now())
				),
				{
					label: t(locale, 'Undo'),
					run: () =>
						void window.brigadir.updateTodoItem(list.id, item.id, { remind: before }).catch(fail),
				}
			);
		} catch {
			fail();
		}
	};
	/** Sets (or, with null, removes) the item's reminder at once and in main. */
	const putRemind = (item: TodoItem, remind: TodoRemind | null) => {
		patchTodoList(list.id, (value) => ({
			...value,
			items: value.items.map((one) => {
				if (one.id !== item.id) return one;
				const { remind: _old, ...rest } = one;
				return remind ? { ...rest, remind } : rest;
			}),
		}));
		return window.brigadir.updateTodoItem(list.id, item.id, { remind }).catch(() => {
			fail();
			return null;
		});
	};
	const when = (ms: number) => todoWhenLabel(locale, ms, Date.now());
	/** `Remind Me` ▸ a preset: a reminder at that time, keeping a sound the item had. */
	const remindAt = (item: TodoItem, at: number) => {
		const remind: TodoRemind = {
			at: new Date(at).toISOString(),
			timeZone: localTimeZone(),
			repeat: null,
			...(item.remind?.sound !== undefined ? { sound: item.remind.sound } : {}),
			firedAt: null,
		};
		void putRemind(item, remind);
		showToast(t(locale, 'Reminder set · {when}').replace('{when}', when(at)));
	};
	/** `Snooze` ▸: this one time moves; `Undo` brings the due reminder back. */
	const snooze = (item: TodoItem, at: number) => {
		const before = item.remind;
		if (!before) return;
		void putRemind(item, snoozeTodoRemind(before, at));
		const today = new Date(at).toDateString() === new Date().toDateString();
		showToast(
			today
				? t(locale, 'Snoozed till {time}').replace('{time}', when(at))
				: t(locale, 'Snoozed · {when}').replace('{when}', when(at)),
			{ label: t(locale, 'Undo'), run: () => void putRemind(item, before) }
		);
	};
	const openReminder = (item: TodoItem) => {
		setSelectedItem(item.id);
		reminderAnchor.current =
			document.querySelector<HTMLElement>(`[data-todo-item="${item.id}"] [data-todo-title]`) ??
			document.querySelector<HTMLElement>(`[data-todo-item="${item.id}"]`);
		setReminder({ id: item.id, open: true });
	};
	const fold = (item: TodoItem, value: boolean) => {
		if (!item.description || item.open === value) return;
		patchItem(item.id, { open: value });
		void window.brigadir.updateTodoItem(list.id, item.id, { open: value }).catch(fail);
	};
	const remove = async (item: TodoItem, quiet = false) => {
		const index = reachable.indexOf(item.id);
		const next = reachable[index + 1] ?? reachable[index - 1] ?? null;
		patchTodoList(list.id, (value) => ({
			...value,
			items: value.items.filter((one) => one.id !== item.id),
		}));
		if (selectedItem === item.id) setSelectedItem(next);
		try {
			const removed = await window.brigadir.removeTodoItem(list.id, item.id);
			if (!removed || quiet) return;
			undo.current.push(removed);
			showToast(t(locale, 'To-do deleted'), {
				label: t(locale, 'Undo'),
				run: () => void restore(),
			});
		} catch {
			fail();
		}
	};
	const restore = async () => {
		const last = undo.current.pop();
		if (!last) return;
		await window.brigadir.restoreTodoItem(list.id, last.item, last.index).catch(fail);
		setSelectedItem(last.item.id);
	};
	const step = (item: TodoItem, delta: -1 | 1) => {
		const items = stepTodoItem(list.items, item.id, delta);
		if (!items) return;
		patchTodoList(list.id, (value) => ({ ...value, items }));
		void window.brigadir.stepTodoItem(list.id, item.id, delta).catch(fail);
	};
	const add = async () => {
		const title = draft.trim();
		if (!title) return;
		setDraft('');
		try {
			fresh.current.add(await window.brigadir.addTodoItem(list.id, title, ''));
		} catch {
			setDraft(title);
			fail();
		}
	};
	const save = (item: TodoItem, title: string, description: string) => {
		setEditing(null);
		focusList();
		if (!title.trim()) {
			if (fresh.current.has(item.id)) void remove(item, true);
			return;
		}
		if (title.trim() === item.title && description.trim() === item.description) return;
		const patch = {
			title: title.trim(),
			description: description.trim(),
			// A description written now starts unfolded.
			...(!item.description && description.trim() ? { open: true } : {}),
		};
		patchItem(item.id, patch);
		void window.brigadir.updateTodoItem(list.id, item.id, patch).catch(fail);
	};
	const moveToList = async (item: TodoItem, x: number | null, y: number | null) => {
		const target = await window.brigadir.todoListPickMenu(list.id, x, y);
		if (target)
			await window.brigadir
				.moveTodoItemToList(list.id, item.id, target)
				.catch(() => toastError(t(locale, 'Could not move the to-do.')));
	};
	const menu = async (item: TodoItem, x: number | null, y: number | null) => {
		setSelectedItem(item.id);
		const action: TodoItemMenuChoice | null = await window.brigadir.todoItemMenu(
			x,
			y,
			!item.remind || item.done ? 'none' : todoReminderDue(item) ? 'due' : 'set'
		);
		const presets = todoReminderPresets();
		if (action === 'remind-hour') remindAt(item, presets.hour);
		else if (action === 'remind-later' && presets.later !== null) remindAt(item, presets.later);
		else if (action === 'remind-tomorrow') remindAt(item, presets.tomorrow);
		else if (action === 'remind-monday') remindAt(item, presets.monday);
		else if (action === 'remind-custom') openReminder(item);
		else if (action === 'remind-remove') void putRemind(item, null);
		else if (action === 'snooze-10') snooze(item, Date.now() + 10 * 60_000);
		else if (action === 'snooze-hour') snooze(item, Date.now() + 60 * 60_000);
		else if (action === 'snooze-tomorrow') snooze(item, presets.tomorrow);
		else if (action === 'edit') setEditing(item.id);
		else if (action === 'delete') void remove(item);
		else if (action === 'move') void moveToList(item, x, y);
		else if (action === 'task')
			onMakeTask({
				title: item.title,
				prompt: item.description || item.title,
				project: list.project,
			});
	};
	const moveSelection = (delta: -1 | 1) => {
		if (!reachable.length) return;
		const index = selectedItem ? reachable.indexOf(selectedItem) : -1;
		const next =
			index < 0
				? reachable[delta > 0 ? 0 : reachable.length - 1]!
				: reachable[Math.min(reachable.length - 1, Math.max(0, index + delta))]!;
		setSelectedItem(next);
		document
			.querySelector(`[data-todo-item="${next}"]`)
			?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
	};
	/** One handler for the keys and their menu items (rule 11): the menu dispatches the same action. */
	const act = (action: string) => {
		if (action === 'todo-add') return addRef.current?.focus();
		if (action === 'todo-next') return moveSelection(1);
		if (action === 'todo-previous') return moveSelection(-1);
		if (action === 'todo-undo') return void restore();
		if (!current) return;
		if (action === 'todo-toggle') toggle(current);
		else if (action === 'todo-unfold') fold(current, true);
		else if (action === 'todo-fold') fold(current, false);
		else if (action === 'todo-edit') setEditing(current.id);
		else if (action === 'todo-delete') void remove(current);
		else if (action === 'todo-move-up') step(current, -1);
		else if (action === 'todo-move-down') step(current, 1);
		else if (action === 'todo-remind' && !current.done) openReminder(current);
	};
	const actRef = useRef(act);
	actRef.current = act;
	useEffect(
		() =>
			window.brigadir.onWorkspaceAction((action) => {
				if (document.querySelector('dialog[open]')) return;
				if (action.startsWith('todo-')) actRef.current(action);
			}),
		[]
	);
	const keys: Record<string, string> = {
		ArrowDown: 'todo-next',
		ArrowUp: 'todo-previous',
		' ': 'todo-toggle',
		ArrowRight: 'todo-unfold',
		ArrowLeft: 'todo-fold',
		Enter: 'todo-edit',
		Backspace: 'todo-delete',
		Delete: 'todo-delete',
	};
	const onKeyDown = (event: KeyboardEvent) => {
		if (editing || isField(event.target)) return;
		if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
		// spec/todo-and-slack-inbox#todo-reminder: `R` by the key's place, so another layout's letter works too.
		const action = event.code === 'KeyR' ? 'todo-remind' : keys[event.key];
		if (!action) return;
		event.preventDefault();
		act(action);
	};
	const onDragOver = (event: DragEvent, item: TodoItem) => {
		if (!dragging || item.done) return;
		event.preventDefault();
		event.dataTransfer.dropEffect = 'move';
		const box = event.currentTarget.getBoundingClientRect();
		const side = event.clientY < box.top + box.height / 2 ? 'before' : 'after';
		if (drop?.id !== item.id || drop.side !== side) setDrop({ id: item.id, side });
	};
	const onDrop = (event: DragEvent) => {
		event.preventDefault();
		const id = dragging,
			target = drop;
		setDragging(null);
		setDrop(null);
		if (!id || !target || target.id === id) return;
		const openIds = list.items
			.filter((item) => !item.done && item.id !== id)
			.map((item) => item.id);
		const before =
			target.side === 'before' ? target.id : (openIds[openIds.indexOf(target.id) + 1] ?? null);
		const items = placeTodoItem(list.items, id, before);
		if (!items) return;
		patchTodoList(list.id, (value) => ({ ...value, items }));
		void window.brigadir.placeTodoItem(list.id, id, before).catch(fail);
	};
	const name = todoListName(locale, list);
	const row = (item: TodoItem) => (
		<TodoRow
			key={item.id}
			locale={locale}
			item={item}
			struck={striking.has(item.id)}
			selected={item.id === selectedItem}
			editing={item.id === editing}
			draggable={!item.done && !editing}
			drop={drop?.id === item.id ? drop.side : null}
			onSelect={() => setSelectedItem(item.id)}
			onToggle={() => toggle(item)}
			onFold={(value) => fold(item, value)}
			onEdit={() => {
				setSelectedItem(item.id);
				setEditing(item.id);
			}}
			onSave={(title, description) => save(item, title, description)}
			onMenu={(x, y) => void menu(item, x, y)}
			onReminder={() => openReminder(item)}
			onDragStart={(event) => {
				event.dataTransfer.effectAllowed = 'move';
				event.dataTransfer.setData('text/plain', item.title);
				setDragging(item.id);
				setSelectedItem(item.id);
			}}
			onDragOver={(event) => onDragOver(event, item)}
			onDrop={onDrop}
			onDragEnd={() => {
				setDragging(null);
				setDrop(null);
			}}
			onFocusList={focusList}
		/>
	);
	return (
		<>
			<ScreenHead
				title={name}
				heading={
					<HeadName
						name={list.name}
						untitled={t(locale, 'Untitled list')}
						label={t(locale, 'Name')}
						hint={t(locale, 'Rename…')}
						renaming={renaming}
						onRenaming={setRenaming}
						onName={(value) =>
							void window.brigadir
								.renameTodoList(list.id, value)
								.catch(() => toastError(t(locale, 'Could not rename the list.')))
						}
					/>
				}
				facts={
					<>
						<HeadPick
							ref={chipRef}
							title={t(locale, 'List project')}
							icon={
								project && (
									<ProjectIcon project={project} slot={colors.get(project.id) ?? 0} size={16} />
								)
							}
							onClick={(event) => void moveTodoList(locale, list.id, event.currentTarget)}>
							{project?.name ?? t(locale, 'No project')}
						</HeadPick>
						<span>{todoCountsLine(locale, list)}</span>
					</>
				}
				tools={<TitlebarTools locale={locale} onSearch={onSearch} plain />}>
				<IconButton
					variant="soft"
					label={t(locale, 'List actions')}
					onClick={async () => {
						const action = await window.brigadir.todoListMenu(list.id);
						if (action === 'rename') setRenaming(true);
						else if (action === 'delete') setDeleting(true);
						else if (action === 'project')
							await moveTodoList(locale, list.id, chipRef.current ?? undefined);
					}}>
					<Glyph name="more" size={16} />
				</IconButton>
			</ScreenHead>
			<div className={s.scroll}>
				<div className={s.column}>
					<form
						className={s.add}
						onSubmit={(event) => {
							event.preventDefault();
							void add();
						}}>
						<Glyph name="plus" size={16} />
						<input
							ref={addRef}
							className={s.addInput}
							value={draft}
							maxLength={500}
							placeholder={t(locale, 'Add a to-do')}
							aria-label={t(locale, 'Add a to-do')}
							onChange={(event) => setDraft(event.target.value)}
							onKeyDown={(event) => {
								if (event.key === 'Escape') {
									event.preventDefault();
									setDraft('');
									focusList();
								}
								if (event.key === 'ArrowDown' && !draft) {
									event.preventDefault();
									focusList();
									moveSelection(1);
								}
							}}
						/>
						<kbd className={s.key} data-when="rest" aria-hidden="true">
							{shortcut('todo-add')}
						</kbd>
						<kbd className={s.key} data-when="typing" aria-hidden="true">
							↩
						</kbd>
					</form>
					<div
						ref={listRef}
						className={s.items}
						role="list"
						tabIndex={0}
						aria-label={name}
						aria-activedescendant={selectedItem ? `todo-${selectedItem}` : undefined}
						data-todo-selected={!!current}
						onKeyDown={onKeyDown}
						onDragLeave={(event) => {
							if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDrop(null);
						}}>
						{open.length > 0 && <ListCard>{open.map(row)}</ListCard>}
						{done.length > 0 && (
							<>
								<button
									type="button"
									className={s.doneHead}
									aria-expanded={doneOpen}
									tabIndex={-1}
									onClick={() => {
										setDoneOpen((value) => !value);
										focusList();
									}}>
									{t(locale, 'Done (to-do)')}
									<small>{new Intl.NumberFormat(locale).format(done.length)}</small>
									<span className={s.chevron} data-open={doneOpen}>
										<Glyph name="sidebar-chevron" size={12} />
									</span>
								</button>
								<div className={s.disclosure} data-card data-open={doneOpen} inert={!doneOpen}>
									<div>
										<ListCard>{done.map(row)}</ListCard>
									</div>
								</div>
							</>
						)}
					</div>
				</div>
			</div>
			{reminder && list.items.some((item) => item.id === reminder.id) && (
				<ReminderPopover
					key={reminder.id}
					open={reminder.open}
					onClose={() => setReminder((value) => value && { ...value, open: false })}
					anchor={reminderAnchor}
					locale={locale}
					item={list.items.find((item) => item.id === reminder.id)!}
					onSave={(remind) => {
						const item = list.items.find((one) => one.id === reminder.id)!;
						setReminder({ id: reminder.id, open: false });
						void putRemind(item, remind);
						showToast(
							t(locale, 'Reminder set · {when}').replace('{when}', when(Date.parse(remind.at)))
						);
					}}
					onRemove={() => {
						const item = list.items.find((one) => one.id === reminder.id)!;
						setReminder({ id: reminder.id, open: false });
						void putRemind(item, null);
					}}
				/>
			)}
			{deleting && (
				<TodoDeleteDialog
					locale={locale}
					list={list}
					close={() => setDeleting(false)}
					deleted={() => {
						setDeleting(false);
						onClose();
					}}
				/>
			)}
		</>
	);
}

/**
 * spec/todo-and-slack-inbox#todo-item: one to-do — the checkbox, the title with its chevron right after it when there is a description (the title folds
 * and unfolds it; the chevron turns with the disclosure motion), the Slack source chip, the Markdown description under them; at the row's
 * end the reminder and, on hover, the edit, reminder and menu buttons before it. The whole row hovers and is selected (rule 15).
 */
function TodoRow({
	locale,
	item,
	struck,
	selected,
	editing,
	draggable,
	drop,
	onSelect,
	onToggle,
	onFold,
	onEdit,
	onSave,
	onMenu,
	onReminder,
	onDragStart,
	onDragOver,
	onDrop,
	onDragEnd,
	onFocusList,
}: {
	locale: Locale;
	item: TodoItem;
	/** A repeating item just checked: struck for a second while it moves to its next time. */
	struck: boolean;
	selected: boolean;
	editing: boolean;
	draggable: boolean;
	drop: 'before' | 'after' | null;
	onSelect(): void;
	onToggle(): void;
	onFold(open: boolean): void;
	onEdit(): void;
	onSave(title: string, description: string): void;
	onMenu(x: number | null, y: number | null): void;
	onReminder(): void;
	onDragStart(event: DragEvent): void;
	onDragOver(event: DragEvent): void;
	onDrop(event: DragEvent): void;
	onDragEnd(): void;
	onFocusList(): void;
}) {
	const hasDescription = !!item.description;
	const html = useMemo(
		() => (hasDescription ? markdown.render(item.description) : ''),
		[hasDescription, item.description]
	);
	const titleParts = useMemo(() => textLinks(item.title), [item.title]);
	const source = item.source;
	const chip = source && (
		<SourceChip
			locale={locale}
			source={source}
			size="s"
			onOpen={() => void window.brigadir.openWebLink(source.permalink)}
		/>
	);
	return (
		<div
			id={`todo-${item.id}`}
			role="listitem"
			className={s.item}
			data-todo-item={item.id}
			data-selected={selected || undefined}
			data-done={item.done || struck || undefined}
			data-due={todoReminderDue(item) || undefined}
			data-editing={editing || undefined}
			data-drop={drop ?? undefined}
			draggable={draggable}
			onDragStart={onDragStart}
			onDragOver={onDragOver}
			onDrop={onDrop}
			onDragEnd={onDragEnd}
			onMouseDown={(event) => {
				if (!isField(event.target)) onSelect();
			}}
			onClick={(event) => {
				if (!editing && !isField(event.target)) onFocusList();
			}}
			onContextMenu={(event) => {
				event.preventDefault();
				onMenu(event.clientX, event.clientY);
			}}>
			{draggable && (
				<span className={s.handle} title={t(locale, 'Drag to reorder')} aria-hidden="true">
					<Glyph name="list" size={10} />
				</span>
			)}
			<Choice
				type="checkbox"
				label={`${t(locale, 'Done (to-do)')} · ${item.title}`}
				checked={item.done || struck}
				tabIndex={-1}
				onChange={onToggle}
			/>
			{editing ? (
				<TodoEditor locale={locale} item={item} onSave={onSave} />
			) : (
				<div className={s.body}>
					<div className={s.titleLine}>
						<button
							type="button"
							className={s.titleButton}
							data-todo-title
							tabIndex={-1}
							aria-expanded={hasDescription ? item.open : undefined}
							onClickCapture={(event) => {
								// A web address in the title opens in the browser and neither folds nor edits the item.
								const link = (event.target as HTMLElement).closest('a');
								if (!link) return;
								event.preventDefault();
								event.stopPropagation();
								const href = externalLink(link.getAttribute('href'));
								if (href) void window.brigadir.openWebLink(href);
							}}
							onClick={() => (hasDescription ? onFold(!item.open) : onEdit())}>
							<span className={s.itemTitle}>
								{titleParts.map((part, index) =>
									'href' in part ? (
										<a
											key={index}
											href={part.href}
											title={part.href}
											tabIndex={-1}
											draggable={false}>
											{part.text}
										</a>
									) : (
										part.text
									)
								)}
							</span>
							{hasDescription && (
								<span className={s.chevron} data-open={item.open}>
									<Glyph name="sidebar-chevron" size={10} />
								</span>
							)}
						</button>
						{chip}
					</div>
					{hasDescription && (
						<div className={s.disclosure} data-open={item.open} inert={!item.open}>
							<div>
								<div
									className={s.description}
									onClickCapture={(event) => {
										const link = (event.target as HTMLElement).closest('a');
										if (link) {
											event.preventDefault();
											event.stopPropagation();
											const href = externalLink(link.getAttribute('href'));
											if (href) void window.brigadir.openWebLink(href);
											return;
										}
										onEdit();
									}}>
									<MarkdownStill html={html} />
								</div>
							</div>
						</div>
					)}
				</div>
			)}
			{!editing && (
				<div className={s.end} data-size="s">
					<span className={s.actions}>
						<IconButton label={t(locale, 'Edit to-do')} tabIndex={-1} onClick={onEdit}>
							<Glyph name="edit" size={14} />
						</IconButton>
						{!item.done && (
							<IconButton label={t(locale, 'Remind Me…')} tabIndex={-1} onClick={onReminder}>
								<Glyph name="clock" size={14} />
							</IconButton>
						)}
						<IconButton
							label={t(locale, 'To-do actions')}
							tabIndex={-1}
							onClick={(event) => {
								const box = event.currentTarget.getBoundingClientRect();
								onMenu(box.left, box.bottom + 4);
							}}>
							<Glyph name="more" size={14} />
						</IconButton>
					</span>
					{item.remind && !item.done && !struck && (
						<ReminderChip
							locale={locale}
							item={item as TodoItem & { remind: TodoRemind }}
							onOpen={onReminder}
						/>
					)}
				</div>
			)}
		</div>
	);
}

/** The title and description typed in place: Esc, ⌘↩ or a click elsewhere saves; ↩ in the title saves too. */
function TodoEditor({
	locale,
	item,
	onSave,
}: {
	locale: Locale;
	item: TodoItem;
	onSave(title: string, description: string): void;
}) {
	const [title, setTitle] = useState(item.title),
		[description, setDescription] = useState(item.description),
		box = useRef<HTMLDivElement>(null),
		titleRef = useRef<HTMLInputElement>(null),
		textRef = useRef<HTMLTextAreaElement>(null),
		saved = useRef(false);
	const save = useCallback(() => {
		if (saved.current) return;
		saved.current = true;
		onSave(title, description);
	}, [onSave, title, description]);
	useEffect(() => {
		titleRef.current?.focus();
		const end = titleRef.current?.value.length ?? 0;
		titleRef.current?.setSelectionRange(end, end);
	}, []);
	// The description grows with its text.
	useEffect(() => {
		const area = textRef.current;
		if (!area) return;
		area.style.height = 'auto';
		area.style.height = `${area.scrollHeight}px`;
	}, [description]);
	const keys = (event: KeyboardEvent, field: 'title' | 'description') => {
		if (
			event.key === 'Escape' ||
			(event.key === 'Enter' && (event.metaKey || event.ctrlKey || field === 'title'))
		) {
			event.preventDefault();
			event.stopPropagation();
			save();
		}
	};
	return (
		<div
			ref={box}
			className={s.editor}
			onBlur={(event) => {
				if (!box.current?.contains(event.relatedTarget as Node | null)) save();
			}}>
			<input
				ref={titleRef}
				className={s.editTitle}
				value={title}
				maxLength={500}
				aria-label={t(locale, 'Title')}
				onChange={(event) => setTitle(event.target.value)}
				onKeyDown={(event) => keys(event, 'title')}
			/>
			<textarea
				ref={textRef}
				className={s.editDescription}
				value={description}
				rows={1}
				maxLength={20000}
				placeholder={t(locale, 'Description')}
				aria-label={t(locale, 'Description')}
				onChange={(event) => setDescription(event.target.value)}
				onKeyDown={(event) => keys(event, 'description')}
			/>
		</div>
	);
}
