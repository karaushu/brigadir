import {
	Fragment,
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
	listTakeable,
	stepTodoItem,
	t,
	takeableTodos,
	todoProgress,
	todoTakeable,
	todoWork,
	todoWorked,
	todoCountsLine,
	todoListName,
	todoReminderDue,
	todoReminderPresets,
	todoEventText,
	todoToday,
	todoWhenLabel,
	type AgentTask,
	type Locale,
	type Project,
	type TodoItem,
	type TodoItemMenuChoice,
	type MessageKey,
	type TodoEvent,
	type TodoList,
	type TodoRemind,
	type TodoWork,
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
import { newTodoList, TodoDeleteDialog } from './SidebarTodo';
import { ReminderPopover } from './TodoReminder';
import { ChatCardChip } from './ui/ChatCard';
import { ReminderChip, SourceChip, WhenChip } from './TodoChips';
import { TodoPRChip, TodoProgressCard, TodoWorkLine } from './TodoProgress';
import { moveTodoList, openTodoPR, takeTodo, useTodoFacts } from './todo-take';
import { localTimeZone, todoDraft } from './todo-remind';
import s from './TodoScreen.module.css';

/** What `Make a task` hands the launch sheet: the title, the description as the prompt and the list's project. */
export type TodoTaskSeed = {
	title: string;
	prompt: string;
	project: string | null;
	/** The to-do the task is for: it gets the link (spec/todo-and-slack-inbox#todo-task). */
	from?: { list: string; item: string };
};
/** What a to-do has for a reminder: a time, or an event to wait for (spec/todo-and-slack-inbox#todo-event). */
export type TodoReminderValue = { remind: TodoRemind } | { on: TodoEvent };
const reminderPatch = (value: TodoReminderValue | null) => value ?? { remind: null };
/** spec/todo-and-slack-inbox#todo-item: a done item stays in place this long, so a second click takes it back. */
const DONE_DELAY = 1000;
const isField = (target: EventTarget | null) =>
	target instanceof HTMLElement && !!target.closest('input:not([type=checkbox]),textarea');
/**
 * spec/todo-and-slack-inbox#todo-entry: the Todo screen — the open list: its name (click to rename) over its project and `3 of 8 done`, `…`;
 * `Add a to-do` on top; the open items in the person's order as one card; `Done` with its count under them, folded. With no list
 * open it is `Today` (spec/todo-and-slack-inbox#todo-today), or `No lists yet` · `New list`.
 */
export function TodoScreen({
	locale,
	projects,
	selected,
	focus,
	onSelect,
	tasks,
	pullRequests,
	onOpenTask,
	onMakeTask,
	onSearch,
}: {
	locale: Locale;
	projects: Project[];
	/** The workspace's tasks: the state of a to-do's task, the tasks a reminder may wait for. */
	tasks: readonly AgentTask[];
	/** The Pull requests module is on. */
	pullRequests: boolean;
	onOpenTask(projectId: string, id: string): void;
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
			{lists?.length && (list || !selected) ? (
				<TodoListView
					key={list?.id ?? 'today'}
					locale={locale}
					lists={lists}
					list={list}
					projects={projects}
					tasks={tasks}
					pullRequests={pullRequests}
					focus={focus ?? null}
					onSelect={onSelect}
					onOpenTask={onOpenTask}
					onMakeTask={onMakeTask}
					onSearch={onSearch}
				/>
			) : (
				<>
					<ScreenHead
						title={t(locale, 'Todo')}
						tools={<TitlebarTools locale={locale} onSearch={onSearch} plain />}
					/>
					{!lists || lists.length ? (
						<div className={s.scroll}>
							<div className={s.column}>
								<SkeletonRows count={5} height={34} />
							</div>
						</div>
					) : (
						<EmptyState glyph="todo" title={t(locale, 'No lists yet')}>
							<Button appearance="primary" onClick={() => void newTodoList(locale, onSelect)}>
								<Glyph name="plus" size={13} />
								{t(locale, 'New list')}
							</Button>
						</EmptyState>
					)}
				</>
			)}
		</section>
	);
}

type Drop = { id: string; side: 'before' | 'after' };
const todayParts = [
	['due', 'Overdue (to-dos)'],
	['today', 'Today'],
	['soon', 'Next 7 days'],
	['waiting', 'Waiting for an event'],
] as const satisfies readonly (readonly [string, MessageKey])[];

/** One list, or, with `list` null, `Today`: the to-dos of every list by when they come. The rows, their keys and actions are the same. */
function TodoListView({
	locale,
	lists,
	list,
	projects,
	tasks,
	pullRequests,
	focus,
	onSelect,
	onOpenTask,
	onMakeTask,
	onSearch,
}: {
	locale: Locale;
	lists: TodoList[];
	list: TodoList | null;
	projects: Project[];
	tasks: readonly AgentTask[];
	pullRequests: boolean;
	focus: { item: string; at: number } | null;
	onSelect(id: string | null): void;
	onOpenTask(projectId: string, id: string): void;
	onMakeTask(seed: TodoTaskSeed): void;
	onSearch(): void;
}) {
	const [selectedItem, setSelectedItem] = useState<string | null>(null),
		[editing, setEditing] = useState<string | null>(null),
		/** The items just checked, as they were: they keep their place for a second. */
		[settling, setSettling] = useState<ReadonlyMap<string, TodoItem>>(new Map()),
		/** spec/todo-and-slack-inbox#todo-entry: what agents did is in sight. */
		[doneOpen, setDoneOpen] = useState(() => !!list && todoWorked(list)),
		[renaming, setRenaming] = useState(() => !!list && takeFreshTodoList(list.id)),
		[deleting, setDeleting] = useState(false),
		[dragging, setDragging] = useState<string | null>(null),
		[drop, setDrop] = useState<Drop | null>(null),
		[draft, setDraft] = useState(''),
		/** spec/todo-and-slack-inbox#todo-when: the words of a time the person left in the text. */
		[kept, setKept] = useState<string | null>(null),
		/** spec/todo-and-slack-inbox#todo-reminder: the item whose `Custom…` is open (kept while it closes). */
		[reminder, setReminder] = useState<{ id: string; open: boolean } | null>(null),
		/** A repeating item checked: struck for a second, then it stays open with its next time. */
		[striking, setStriking] = useState<ReadonlySet<string>>(new Set());
	const listRef = useRef<HTMLDivElement>(null),
		addRef = useRef<HTMLInputElement>(null),
		chipRef = useRef<HTMLButtonElement>(null),
		timers = useRef(new Map<string, ReturnType<typeof setTimeout>>()),
		/** spec/todo-and-slack-inbox#todo-item: ⌘Z while the list is open brings back what ⌫ deleted. */
		undo = useRef<{ list: string; item: TodoItem; index: number }[]>([]),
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
		const item = focus && list?.items.find((one) => one.id === focus.item);
		if (!focus || !item) return;
		if (item.done) setDoneOpen(true);
		setSelectedItem(focus.item);
		requestAnimationFrame(() => {
			document
				.querySelector(`[data-todo-item="${focus.item}"]`)
				?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
			listRef.current?.focus({ preventScroll: true });
		});
	}, [focus?.at]);
	/** The list an item stands on, and the item as it is now. */
	const ownerOf = (id: string) =>
			list ?? lists.find((one) => one.items.some((item) => item.id === id)) ?? null,
		itemOf = (id: string | null) =>
			id === null ? null : (ownerOf(id)?.items.find((item) => item.id === id) ?? null);
	const facts = useTodoFacts(tasks),
		progress = list && todoWorked(list) ? todoProgress(list, facts) : null;
	const take = (from: TodoList, item?: TodoItem) =>
		void takeTodo(locale, from, item, chipRef.current ?? undefined);
	const project = projects.find((item) => item.id === list?.project),
		colors = useMemo(() => projectColors(projects.map((item) => item.id)), [projects]),
		shortcut = useCommandShortcut();
	const today = list
		? null
		: todoToday(
				settling.size
					? lists.map((one) => ({
							...one,
							items: one.items.map((item) => settling.get(item.id) ?? item),
						}))
					: lists,
				Date.now()
			);
	const parts = (
			today
				? todayParts.map(([id, label]) => ({
						id,
						label,
						items: today[id].flatMap((entry) => itemOf(entry.item.id) ?? []),
					}))
				: [
						{
							id: 'open',
							label: null,
							items: list!.items.filter((item) => !item.done || settling.has(item.id)),
						},
					]
		).filter((part) => part.items.length),
		open = parts.flatMap((part) => part.items),
		done = list ? doneTodoItems(list).filter((item) => !settling.has(item.id)) : [];
	const reachable = [...open, ...(doneOpen ? done : [])].map((item) => item.id);
	const current = itemOf(selectedItem);
	const focusList = () => listRef.current?.focus({ preventScroll: true });
	const fail = () => toastError(t(locale, 'Could not save the to-do.'));
	const update = (id: string, patch: Parameters<typeof window.brigadir.updateTodoItem>[2]) => {
		const owner = ownerOf(id);
		return owner
			? window.brigadir.updateTodoItem(owner.id, id, patch)
			: Promise.reject(new Error('The to-do is gone.'));
	};
	const patchItem = (id: string, patch: Partial<TodoItem>) =>
		patchTodoList(ownerOf(id)?.id ?? '', (value) => ({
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
			setSettling((value) => new Map(value).set(item.id, item));
			timers.current.set(
				item.id,
				setTimeout(() => {
					timers.current.delete(item.id);
					setSettling((value) => {
						const rest = new Map(value);
						rest.delete(item.id);
						return rest;
					});
				}, DONE_DELAY)
			);
		} else
			setSettling((value) => {
				const rest = new Map(value);
				rest.delete(item.id);
				return rest;
			});
		void update(item.id, { done: next }).catch(fail);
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
			const after = await update(item.id, { done: true });
			if (!after?.remind) return;
			showToast(
				t(locale, 'Next · {when}').replace(
					'{when}',
					todoWhenLabel(locale, Date.parse(after.remind.at), Date.now())
				),
				{
					label: t(locale, 'Undo'),
					run: () => void update(item.id, { remind: before }).catch(fail),
				}
			);
		} catch {
			fail();
		}
	};
	/** Sets (or, with null, removes) the item's reminder at once and in main. */
	const putReminder = (item: TodoItem, reminder: TodoReminderValue | null) => {
		patchTodoList(ownerOf(item.id)?.id ?? '', (value) => ({
			...value,
			items: value.items.map((one) => {
				if (one.id !== item.id) return one;
				const { remind: _old, on: _on, ...rest } = one;
				return { ...rest, ...reminder };
			}),
		}));
		return update(item.id, reminderPatch(reminder)).catch(() => {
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
		void putReminder(item, { remind });
		showToast(t(locale, 'Reminder set · {when}').replace('{when}', when(at)));
	};
	/** `Snooze` ▸: this one time moves; `Undo` brings the due reminder back. */
	const snooze = (item: TodoItem, at: number) => {
		const before = item.remind;
		if (!before) return;
		const back = { remind: before, ...(item.on ? { on: item.on } : {}) };
		void putReminder(item, { remind: snoozeTodoRemind(before, at) });
		const today = new Date(at).toDateString() === new Date().toDateString();
		showToast(
			today
				? t(locale, 'Snoozed till {time}').replace('{time}', when(at))
				: t(locale, 'Snoozed · {when}').replace('{when}', when(at)),
			{ label: t(locale, 'Undo'), run: () => void putReminder(item, back) }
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
		void update(item.id, { open: value }).catch(fail);
	};
	const remove = async (item: TodoItem, quiet = false) => {
		const index = reachable.indexOf(item.id);
		const next = reachable[index + 1] ?? reachable[index - 1] ?? null,
			owner = ownerOf(item.id);
		if (!owner) return;
		patchTodoList(owner.id, (value) => ({
			...value,
			items: value.items.filter((one) => one.id !== item.id),
		}));
		if (selectedItem === item.id) setSelectedItem(next);
		try {
			const removed = await window.brigadir.removeTodoItem(owner.id, item.id);
			if (!removed || quiet) return;
			undo.current.push({ list: owner.id, ...removed });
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
		await window.brigadir.restoreTodoItem(last.list, last.item, last.index).catch(fail);
		setSelectedItem(last.item.id);
	};
	const step = (item: TodoItem, delta: -1 | 1) => {
		// `Today` is ordered by time.
		if (!list) return;
		const items = stepTodoItem(list.items, item.id, delta);
		if (!items) return;
		patchTodoList(list.id, (value) => ({ ...value, items }));
		void window.brigadir.stepTodoItem(list.id, item.id, delta).catch(fail);
	};
	const add = async () => {
		const text = draft.trim(),
			{ title, remind } = todoDraft(draft, kept);
		if (!title) return;
		setDraft('');
		setKept(null);
		try {
			if (list) fresh.current.add(await window.brigadir.addTodoItem(list.id, title, '', remind));
			else {
				const added = await window.brigadir.addTodo(title, remind);
				fresh.current.add(added.itemId);
				// Without a time of its own it is not on Today: the toast says where it went.
				showToast(
					t(locale, 'Added to {target}').replace('{target}', () =>
						todoListName(locale, { name: added.listName })
					),
					{ label: t(locale, 'Open list'), run: () => onSelect(added.listId) }
				);
			}
		} catch {
			setDraft(text);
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
		void update(item.id, patch).catch(fail);
	};
	const moveToList = async (item: TodoItem, x: number | null, y: number | null) => {
		const owner = ownerOf(item.id);
		if (!owner) return;
		const target = await window.brigadir.todoListPickMenu(owner.id, x, y);
		if (target)
			await window.brigadir
				.moveTodoItemToList(owner.id, item.id, target)
				.catch(() => toastError(t(locale, 'Could not move the to-do.')));
	};
	const menu = async (item: TodoItem, x: number | null, y: number | null) => {
		setSelectedItem(item.id);
		const action: TodoItemMenuChoice | null = await window.brigadir.todoItemMenu(
			x,
			y,
			(!item.remind && !item.on) || item.done ? 'none' : todoReminderDue(item) ? 'due' : 'set'
		);
		const presets = todoReminderPresets();
		if (action === 'remind-hour') remindAt(item, presets.hour);
		else if (action === 'remind-later' && presets.later !== null) remindAt(item, presets.later);
		else if (action === 'remind-tomorrow') remindAt(item, presets.tomorrow);
		else if (action === 'remind-monday') remindAt(item, presets.monday);
		else if (action === 'remind-custom') openReminder(item);
		else if (action === 'remind-remove') void putReminder(item, null);
		else if (action === 'snooze-10') snooze(item, Date.now() + 10 * 60_000);
		else if (action === 'snooze-hour') snooze(item, Date.now() + 60 * 60_000);
		else if (action === 'snooze-tomorrow') snooze(item, presets.tomorrow);
		else if (action === 'edit') setEditing(item.id);
		else if (action === 'delete') void remove(item);
		else if (action === 'move') void moveToList(item, x, y);
		else if (action === 'task') {
			const owner = ownerOf(item.id);
			onMakeTask({
				title: item.title,
				prompt: item.description || item.title,
				project: owner?.project ?? null,
				...(owner ? { from: { list: owner.id, item: item.id } } : {}),
			});
		}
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
		if (!list || !id || !target || target.id === id) return;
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
	const name = list ? todoListName(locale, list) : t(locale, 'Today'),
		typed = todoDraft(draft, kept);
	const row = (item: TodoItem) => (
		<TodoRow
			key={item.id}
			locale={locale}
			item={item}
			list={list ? null : ownerOf(item.id)}
			work={todoWork(item, facts)}
			onTake={
				list && todoTakeable(item, list, todoWork(item, facts)) ? () => take(list, item) : undefined
			}
			onOpenList={onSelect}
			onOpenTask={onOpenTask}
			struck={striking.has(item.id)}
			selected={item.id === selectedItem}
			editing={item.id === editing}
			draggable={!!list && !item.done && !editing}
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
					list && (
						<HeadName
							name={list.name}
							untitled={t(locale, 'Untitled list')}
							label={t(locale, 'Name')}
							hint={t(locale, 'Rename')}
							renaming={renaming}
							onRenaming={setRenaming}
							onName={(value) =>
								void window.brigadir
									.renameTodoList(list.id, value)
									.catch(() => toastError(t(locale, 'Could not rename the list.')))
							}
						/>
					)
				}
				facts={
					list && (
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
					)
				}
				tools={<TitlebarTools locale={locale} onSearch={onSearch} plain />}>
				{list && listTakeable(list, facts) && (
					<Button
						title={t(
							locale,
							'The coordinator splits the list into tasks and shows them to you first'
						)}
						data-todo-take
						onClick={() => take(list)}>
						<Glyph name="helmet" size={14} />
						{t(locale, 'Take on')}
					</Button>
				)}
				{list && (
					<IconButton
						variant="soft"
						label={t(locale, 'List actions')}
						onClick={async () => {
							const action = await window.brigadir.todoListMenu(
								list.id,
								takeableTodos(list, facts).length > 0
							);
							if (action === 'take') take(list);
							else if (action === 'rename') setRenaming(true);
							else if (action === 'delete') setDeleting(true);
							else if (action === 'project')
								await moveTodoList(locale, list.id, chipRef.current ?? undefined);
						}}>
						<Glyph name="more" size={16} />
					</IconButton>
				)}
			</ScreenHead>
			<div className={s.scroll}>
				<div className={s.column}>
					{progress && (
						<div className={s.progress}>
							<TodoProgressCard progress={progress} locale={locale} />
						</div>
					)}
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
									setKept(null);
									focusList();
								}
								if (event.key === 'ArrowDown' && !draft) {
									event.preventDefault();
									focusList();
									moveSelection(1);
								}
							}}
						/>
						{typed.remind && (
							<WhenChip
								locale={locale}
								size="s"
								remind={typed.remind}
								onKeep={() => setKept(typed.words)}
							/>
						)}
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
						{parts.map((part) => (
							<Fragment key={part.id}>
								{part.label && (
									<h2 className={s.part} data-todo-part={part.id}>
										{t(locale, part.label)}
										<small>{new Intl.NumberFormat(locale).format(part.items.length)}</small>
									</h2>
								)}
								<ListCard>{part.items.map(row)}</ListCard>
							</Fragment>
						))}
						{today && !parts.length && (
							<EmptyState glyph="clock" title={t(locale, 'Nothing for today')}>
								{t(locale, 'To-dos with a reminder are shown here.')}
							</EmptyState>
						)}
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
			{reminder && itemOf(reminder.id) && (
				<ReminderPopover
					key={reminder.id}
					open={reminder.open}
					onClose={() => setReminder((value) => value && { ...value, open: false })}
					anchor={reminderAnchor}
					locale={locale}
					item={itemOf(reminder.id)!}
					project={ownerOf(reminder.id)?.project ?? null}
					projects={projects}
					tasks={tasks}
					pullRequests={pullRequests}
					onSave={(value) => {
						const item = itemOf(reminder.id);
						setReminder({ id: reminder.id, open: false });
						if (!item) return;
						void putReminder(item, value);
						showToast(
							t(locale, 'Reminder set · {when}').replace('{when}', () =>
								'on' in value ? todoEventText(locale, value.on) : when(Date.parse(value.remind.at))
							)
						);
					}}
					onRemove={() => {
						const item = itemOf(reminder.id);
						setReminder({ id: reminder.id, open: false });
						if (item) void putReminder(item, null);
					}}
				/>
			)}
			{list && deleting && (
				<TodoDeleteDialog
					locale={locale}
					list={list}
					close={() => setDeleting(false)}
					deleted={() => {
						setDeleting(false);
						onSelect(null);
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
	list,
	work,
	onTake,
	onOpenList,
	onOpenTask,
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
	/** On `Today`: the list the to-do stands on, a chip that opens it. */
	list: TodoList | null;
	/** What happens to it in its task. */
	work: TodoWork;
	/** spec/todo-and-slack-inbox#todo-take: gives this to-do to the coordinator; offered for one added later. */
	onTake: (() => void) | undefined;
	onOpenList(id: string): void;
	onOpenTask(projectId: string, id: string): void;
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
						{list && (
							<ChatCardChip
								size="s"
								title={t(locale, 'Open list')}
								data-todo-of={list.id}
								onClick={() => onOpenList(list.id)}>
								<Glyph name="todo" size={11} />
								<span>{todoListName(locale, list)}</span>
							</ChatCardChip>
						)}
						{chip}
					</div>
					<TodoWorkLine
						item={item}
						work={work}
						locale={locale}
						onOpen={() => onOpenTask(item.task!.projectId, item.task!.id)}
					/>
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
							<IconButton label={t(locale, 'Remind Me')} tabIndex={-1} onClick={onReminder}>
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
					{onTake && (
						<Button
							tabIndex={-1}
							title={`${t(locale, 'Take on')} · ${item.title}`}
							data-todo-take-item
							onClick={onTake}>
							{t(locale, 'Take on')}
						</Button>
					)}
					<TodoPRChip
						item={item}
						work={work}
						locale={locale}
						onOpen={() => openTodoPR(item, work, (task) => onOpenTask(task.projectId, task.id))}
					/>
					{!struck && <ReminderChip locale={locale} item={item} onOpen={onReminder} />}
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
