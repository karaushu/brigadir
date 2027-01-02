/**
 * spec/remote-access-and-mobile#phone-todo: the machine's to-do lists on the phone — the lists by project with their filter, one list to add to and check,
 * a to-do's text, reminder and list in sheets; `Today` over them, the to-dos of every list by when they come. The order, a task from a to-do and a reminder's sound stay on the computer.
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
	listTakeable,
	takeableTodos,
	todoChip,
	todoPR,
	todoProgress,
	todoTakeable,
	todoWork,
	todoWorked,
	todoCount,
	todoEventKinds,
	todoReminderPresets,
	todoToday,
	todoWhenLabel,
	type AgentTask,
	type Locale,
	type TodoEventKind,
	type TodoItem,
	type TodoList,
	type TodoRemind,
	type TodoRepeat,
	type TodoWork,
} from '@brigadir/core';
import { Button, Choice, Segments } from '../../renderer/ui/Controls';
import { Glyph } from '../../renderer/ui/Glyph';
import { StatusTile } from '../../renderer/ui/StatusTile';
import { SourceChip, WhenChip } from '../../renderer/TodoChips';
import { TodoPRChip, TodoProgressCard, TodoWorkLine } from '../../renderer/TodoProgress';
import { eventLabels, targetValue, useTodoTargets } from '../../renderer/todo-event';
import type { TodoReminderValue } from '../../renderer/TodoScreen';
import {
	clockOf,
	instantOf,
	localTimeZone,
	reminderClock,
	repeatLabels,
	todoDraft,
} from '../../renderer/todo-remind';
import { statusLabels } from '../../renderer/task-line';
import { BackButton, NavBar, NavIcon, TitleBar } from '../ui/Nav';
import { Group, RowIcon, Sheet, SheetRow } from '../ui/Sheet';
import {
	DeleteSheet,
	Empty,
	groupByProject,
	GroupHead,
	ProjectSheet,
	useProjects,
} from '../ui/Groups';
import { Icon } from '../ui/Icon';
import { Loading } from '../ui/Loading';
import { LineField } from '../ui/LineField';
import { Toast } from '../ui/Toast';
import { back, leaveScreen, navigate, openSheet, useRouter } from '../router';
import { useMobile, useOffline } from '../store';
import { writeTodo } from '../data';
import { openTodoPR, takeTodo, useCoordinatorTasks } from '../tools/coordinator';
import s from './Todo.module.css';
import screen from './Screen.module.css';
import sheets from './Sheets.module.css';
import lists from '../ui/Groups.module.css';

/** Amber — a reminder went off, blue — something to do, grey — nothing left. */
const listTone = (list: TodoList) =>
	list.items.some(todoReminderDue)
		? 'amber'
		: list.items.some((item) => !item.done)
			? 'accent'
			: 'neutral';
export function TodoScreen({ locale }: { locale: Locale }) {
	const todo = useMobile((state) => state.todo),
		{ projects } = useProjects(),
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
			<TitleBar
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
					{!!todo?.length && !needle && <TodayGroup lists={todo} locale={locale} />}
					{groups.map(({ id, project, items }) => {
						const name = project?.name ?? t(locale, 'No project');
						return (
							<section key={id || '-'} aria-label={name} data-todo-group={id || 'none'}>
								<GroupHead
									name={name}
									count={items.length}
									add={{
										label: t(locale, 'New list'),
										disabled: offline,
										run: () => void create(project?.id ?? null),
										data: { 'data-todo-new': id || 'none' },
									}}
								/>
								<Group flat>
									{items.map((list) => (
										<SheetRow
											key={list.id}
											icon={<StatusTile glyph="todo" tone={listTone(list)} />}
											title={todoListName(locale, list)}
											sub={
												<>
													{list.items.some(todoReminderDue) && (
														<>
															<b className={s.due}>{t(locale, 'Reminder')}</b>
															{' · '}
														</>
													)}
													{todoCountsLine(locale, list)}
												</>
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

/** spec/todo-and-slack-inbox#todo-today: `Today` over the lists, with how many to-dos are due or come today. */
function TodayGroup({ lists, locale }: { lists: readonly TodoList[]; locale: Locale }) {
	const { due, today } = todoToday(lists, Date.now()),
		count = due.length + today.length;
	return (
		<Group flat>
			<SheetRow
				icon={
					<StatusTile glyph="clock" tone={due.length ? 'amber' : count ? 'accent' : 'neutral'} />
				}
				title={t(locale, 'Today')}
				sub={
					<>
						{due.length > 0 && (
							<>
								<b className={s.due}>{t(locale, 'Reminder')}</b>
								{' · '}
							</>
						)}
						{count ? todoCount(locale, count) : t(locale, 'Nothing for today')}
					</>
				}
				chevron
				data={{ 'todo-today': '' }}
				onClick={() => navigate({ screen: 'todo-today' })}
			/>
		</Group>
	);
}
const todayParts = [
	['due', 'Overdue (to-dos)'],
	['today', 'Today'],
	['soon', 'Next 7 days'],
	['waiting', 'Waiting for an event'],
] as const;
/** spec/todo-and-slack-inbox#todo-item: a checked to-do stays struck in its place this long before it goes under `Done · N`. */
const doneDelay = 1000;
type Notice = { text: string; label: 'Undo (toast)' | 'Open list' | 'Retry (link)'; run(): void };
const noTasks: AgentTask[] = [];
const taskOf = (tasks: readonly AgentTask[], { task }: TodoItem) =>
	task && tasks.find((one) => one.projectId === task.projectId && one.id === task.id);

/** One list, or, with `listId` null, `Today`: the to-dos of every list by when they come (spec/todo-and-slack-inbox#todo-today). */
export function TodoListScreen({
	listId,
	itemId,
	locale,
}: {
	listId: string | null;
	itemId?: string | undefined;
	locale: Locale;
}) {
	const todo = useMobile((state) => state.todo),
		patchTodo = useMobile((state) => state.patchTodo),
		{ projects } = useProjects(),
		offline = useOffline(),
		{ sheet } = useRouter();
	// Deleted here, the list still shows until the screen has left; deleted elsewhere, the screen says so.
	const leaving = useRef<TodoList | null>(null);
	const list = todo?.find((item) => item.id === listId) ?? leaving.current;
	const tasks = useMobile((state) => state.workspace?.tasks ?? noTasks);
	const ownerOf = (id: string) =>
			listId === null
				? (todo?.find((one) => one.items.some((item) => item.id === id)) ?? null)
				: list,
		itemOf = (id: string) => ownerOf(id)?.items.find((item) => item.id === id);
	const [failed, setFailed] = useState(false),
		/** spec/todo-and-slack-inbox#todo-entry: what agents did is in sight, until the person folds it. */
		[foldedDone, setDoneOpen] = useState<boolean | null>(null),
		/** The to-dos just checked, as they were: they keep their place for a second. */
		[held, setHeld] = useState<ReadonlyMap<string, TodoItem>>(new Map()),
		/** spec/todo-and-slack-inbox#todo-when: the words of a time the person left in the text. */
		[kept, setKept] = useState<string | null>(null),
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
	const { todo: facts } = useCoordinatorTasks(list?.project ?? null),
		doneOpen = foldedDone ?? (!!list && todoWorked(list)),
		progress = list && todoWorked(list) ? todoProgress(list, facts) : null,
		/** What waits for the project to be chosen: the list, or one to-do of it. */
		taking = useRef<{ item?: TodoItem } | null>(null);
	const take = async (item?: TodoItem, chosen?: string) => {
		if (!list) return;
		const into = chosen ?? projects.find((one) => one.id === list.project)?.id;
		if (!into) {
			taking.current = item ? { item } : {};
			return openSheet({ kind: 'todo-project' });
		}
		await takeTodo(locale, into, list, item).catch(() =>
			setNotice({
				text: t(locale, 'Could not open the coordinator.'),
				label: 'Retry (link)',
				run: () => void take(item, into),
			})
		);
	};
	const target = itemId && itemOf(itemId) ? itemId : null;
	useEffect(() => {
		// spec/remote-access-and-mobile#phone-todo: the address of a to-do opens its sheet once; «back» closes it and stays in the list.
		if (target) openSheet({ kind: 'todo-item', itemId: target });
	}, [target]);
	/** `of` — the list the change is about: the screen's own, or on `Today` the item's. */
	const write = async <T,>(
		send: (list: string) => Promise<T>,
		change?: (list: TodoList) => TodoList,
		of = listId
	) => {
		if (of === null) return null;
		const result = await writeTodo(() => send(of), change && (() => patchTodo(of, change)));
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
		setHeld((value) => new Map([...value].filter(([one]) => one !== id)));
	};
	const hold = (item: TodoItem) => {
		clearTimeout(timers.current.get(item.id));
		setHeld((value) => new Map(value).set(item.id, item));
		timers.current.set(
			item.id,
			setTimeout(() => release(item.id), doneDelay)
		);
	};
	const toggle = async (item: TodoItem) => {
		const done = !item.done,
			before = item.remind,
			of = ownerOf(item.id)?.id ?? null;
		if (done && before?.repeat) {
			if (held.has(item.id)) return;
			// It stays open and moves to its next time: struck for the second, as on the computer.
			hold(item);
			const after = await write(
				(list) => window.brigadir.updateTodoItem(list, item.id, { done: true }),
				undefined,
				of
			);
			const next = after?.value?.remind;
			if (next)
				setNotice({
					text: t(locale, 'Next · {when}').replace(
						'{when}',
						todoWhenLabel(locale, Date.parse(next.at), Date.now())
					),
					label: 'Undo (toast)',
					run: () =>
						void write(
							(list) => window.brigadir.updateTodoItem(list, item.id, { remind: before }),
							undefined,
							of
						),
				});
			return;
		}
		if (done) hold(item);
		else release(item.id);
		await write(
			(list) => window.brigadir.updateTodoItem(list, item.id, { done }),
			patchItem(item.id, { done, doneAt: done ? new Date().toISOString() : null }),
			of
		);
	};
	const save = (item: TodoItem, title: string, description: string) => {
		const patch = { title: title.trim() || item.title, description: description.trim() };
		if (patch.title === item.title && patch.description === item.description) return;
		void write(
			(list) => window.brigadir.updateTodoItem(list, item.id, patch),
			patchItem(item.id, patch),
			ownerOf(item.id)?.id
		);
	};
	const remind = (item: TodoItem, value: TodoReminderValue | null) => {
		back();
		void write(
			(list) => window.brigadir.updateTodoItem(list, item.id, value ?? { remind: null }),
			(list) => ({
				...list,
				items: list.items.map((one) => {
					if (one.id !== item.id) return one;
					const { remind: _old, on: _on, ...rest } = one;
					return { ...rest, ...value };
				}),
			}),
			ownerOf(item.id)?.id
		);
	};
	const remove = async (item: TodoItem) => {
		back();
		const of = ownerOf(item.id)?.id ?? null;
		const removed = await write(
			(list) => window.brigadir.removeTodoItem(list, item.id),
			(list) => ({ ...list, items: list.items.filter((one) => one.id !== item.id) }),
			of
		);
		const last = removed?.value;
		if (last)
			setNotice({
				text: t(locale, 'To-do deleted'),
				label: 'Undo (toast)',
				run: () =>
					void write(
						(list) => window.brigadir.restoreTodoItem(list, last.item, last.index),
						undefined,
						of
					),
			});
	};
	if (!list && (listId !== null || !todo))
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
	const name = list ? todoListName(locale, list) : t(locale, 'Today'),
		project = projects.find((item) => item.id === list?.project),
		done = list ? doneTodoItems(list).filter((item) => !held.has(item.id)) : [];
	const today =
			!list &&
			todoToday(
				(todo ?? []).map((one) => ({
					...one,
					items: one.items.map((item) => held.get(item.id) ?? item),
				})),
				Date.now()
			),
		parts = (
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
							items: list!.items.filter((item) => !item.done || held.has(item.id)),
						},
					]
		).filter((part) => part.items.length);
	const current = sheet && 'itemId' in sheet ? itemOf(sheet.itemId) : undefined,
		currentList = current ? ownerOf(current.id) : null;
	const row = (item: TodoItem) => (
		<TodoRow
			key={item.id}
			item={item}
			struck={item.done || held.has(item.id)}
			of={list ? null : ownerOf(item.id)}
			work={todoWork(item, facts)}
			take={
				list && !offline && todoTakeable(item, list, todoWork(item, facts))
					? () => void take(item)
					: undefined
			}
			locale={locale}
			toggle={() => void toggle(item)}
		/>
	);
	return (
		<div
			className={screen.screen}
			data-screen={list ? 'todo-list' : 'todo-today'}
			data-todo-list={list?.id}>
			<NavBar
				left={<BackButton label={t(locale, 'Todo')} locale={locale} onClick={back} />}
				title={name}
				{...(list
					? { sub: `${project?.name ?? t(locale, 'No project')} · ${todoCountsLine(locale, list)}` }
					: {})}
				right={
					offline || !list ? undefined : (
						<NavIcon
							icon="more"
							label={t(locale, 'List actions')}
							onClick={() => openSheet({ kind: 'todo-actions' })}
						/>
					)
				}
			/>
			{failed && (
				<p className={lists.error} role="alert">
					{t(locale, 'Could not save the to-do.')}
				</p>
			)}
			<div className={screen.scroll}>
				<div className={offline ? `${s.items} ${screen.dim}` : s.items} inert={offline}>
					{progress && (
						<div className={s.progress}>
							<TodoProgressCard progress={progress} locale={locale} size="l" />
						</div>
					)}
					{parts.map((part) => (
						<section key={part.id} data-todo-part={part.id}>
							{part.label && <GroupHead name={t(locale, part.label)} count={part.items.length} />}
							<div role="list">{part.items.map(row)}</div>
						</section>
					))}
					{today && !parts.length && (
						<Empty glyph="clock" title={t(locale, 'Nothing for today')}>
							{t(locale, 'To-dos with a reminder are shown here.')}
						</Empty>
					)}
					{done.length > 0 && (
						<>
							<button
								type="button"
								className={s.doneHead}
								aria-expanded={doneOpen}
								data-todo-done
								onClick={() => setDoneOpen(!doneOpen)}>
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
			{!offline && (
				<LineField
					label={t(locale, 'Add a to-do')}
					max={todoLimits.title}
					locale={locale}
					data={{ 'data-todo-add': '' }}
					over={(text) => {
						const { words, remind } = todoDraft(text, kept);
						if (!text && list && listTakeable(list, facts))
							return (
								<div className={s.take} data-size="xl">
									<Button data-todo-take onClick={() => void take()}>
										<Glyph name="helmet" size={18} />
										{t(locale, 'Take the list on')}
									</Button>
								</div>
							);
						return (
							remind && (
								<div className={s.when}>
									<WhenChip locale={locale} remind={remind} onKeep={() => setKept(words)} />
								</div>
							)
						);
					}}
					add={async (text) => {
						const { title, remind } = todoDraft(text, kept);
						if (!title) return false;
						setKept(null);
						if (listId !== null)
							return (
								(await write((list) => window.brigadir.addTodoItem(list, title, '', remind))) !==
								null
							);
						const added = await writeTodo(() => window.brigadir.addTodo(title, remind));
						setFailed(!added);
						if (added)
							setNotice({
								text: t(locale, 'Added to {target}').replace('{target}', () =>
									todoListName(locale, { name: added.value.listName })
								),
								label: 'Open list',
								run: () => navigate({ screen: 'todo-list', listId: added.value.listId }),
							});
						return !!added;
					}}
				/>
			)}
			{notice && (
				<Toast
					data={{ 'data-todo-notice': '' }}
					action={{
						label: t(locale, notice.label),
						run: () => {
							setNotice(null);
							notice.run();
						},
					}}>
					{notice.text}
				</Toast>
			)}
			{list && sheet?.kind === 'todo-actions' && (
				<Sheet label={t(locale, 'List actions')} title={name} locale={locale} close={back}>
					{takeableTodos(list, facts).length > 0 && (
						<Group>
							<SheetRow
								icon={
									<RowIcon>
										<Glyph name="helmet" size={18} />
									</RowIcon>
								}
								title={t(locale, 'Take the list on')}
								sub={t(
									locale,
									'The coordinator splits the list into tasks and shows them to you first'
								)}
								data={{ 'todo-take-list': '' }}
								onClick={() => {
									back();
									void take();
								}}
							/>
						</Group>
					)}
					<Group>
						<SheetRow
							icon={
								<RowIcon>
									<Glyph name="edit" size={18} />
								</RowIcon>
							}
							title={t(locale, 'Rename')}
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
							onClick={() => {
								taking.current = null;
								openSheet({ kind: 'todo-project' });
							}}
						/>
					</Group>
					<Group>
						<SheetRow
							icon={
								<RowIcon danger>
									<Glyph name="trash" size={18} />
								</RowIcon>
							}
							title={t(locale, 'Delete')}
							danger
							data={{ 'todo-delete': '' }}
							onClick={() => openSheet({ kind: 'todo-delete' })}
						/>
					</Group>
				</Sheet>
			)}
			{list && sheet?.kind === 'todo-rename' && (
				<RenameSheet
					initial={list.name}
					locale={locale}
					save={(value) => {
						if (value !== list.name)
							void write(
								(id) => window.brigadir.renameTodoList(id, value),
								(before) => ({ ...before, name: value })
							);
					}}
				/>
			)}
			{list && sheet?.kind === 'todo-project' && (
				<ProjectSheet
					label={t(locale, 'List project')}
					locale={locale}
					glyph="todo"
					value={list.project}
					choose={(value) => {
						const then = taking.current;
						taking.current = null;
						void write(
							(id) => window.brigadir.setTodoListProject(id, value),
							(before) => ({ ...before, project: value })
						).then((saved) => {
							if (saved && then && value) void take(then.item, value);
						});
					}}
					data={(id) => ({ 'todo-project-choice': id })}
				/>
			)}
			{list && sheet?.kind === 'todo-delete' && (
				<DeleteSheet
					title={t(locale, 'Delete the list?')}
					text={t(locale, 'The list and its items are deleted.')}
					error={t(locale, 'Could not delete the list.')}
					locale={locale}
					run={async () => {
						leaving.current = list;
						try {
							await window.brigadir.deleteTodoList(list.id);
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
					task={taskOf(tasks, current)}
					of={list ? null : currentList}
					movable={(todo?.length ?? 0) > 1}
					locale={locale}
					save={(title, description) => save(current, title, description)}
					remove={() => void remove(current)}
					answer={
						offline
							? undefined
							: (what) => {
									if (what === 'snooze')
										return void (
											current.remind &&
											remind(current, {
												remind: snoozeTodoRemind(current.remind, Date.now() + 600_000),
											})
										);
									back();
									void toggle(current);
								}
					}
				/>
			)}
			{current && sheet?.kind === 'todo-remind' && (
				<ReminderSheet
					key={current.id}
					item={current}
					project={currentList?.project ?? null}
					locale={locale}
					put={(value) => remind(current, value)}
				/>
			)}
			{current && sheet?.kind === 'todo-move' && (
				<Sheet
					label={t(locale, 'Move to list')}
					title={t(locale, 'Move to list')}
					locale={locale}
					close={back}>
					<Group>
						{(todo ?? [])
							.filter((item) => item.id !== currentList?.id)
							.map((item) => (
								<SheetRow
									key={item.id}
									icon={<StatusTile glyph="todo" tone="neutral" />}
									title={todoListName(locale, item)}
									sub={
										projects.find((one) => one.id === item.project)?.name ?? t(locale, 'No project')
									}
									data={{ 'todo-move-to': item.id }}
									onClick={() => {
										back();
										void write(
											(from) => window.brigadir.moveTodoItemToList(from, current.id, item.id),
											(before) => ({
												...before,
												items: before.items.filter((one) => one.id !== current.id),
											}),
											currentList?.id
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
	of,
	work,
	take,
	locale,
	toggle,
}: {
	item: TodoItem;
	struck: boolean;
	/** On `Today`: the list the to-do stands on. */ of: TodoList | null;
	work: TodoWork;
	/** spec/todo-and-slack-inbox#todo-take: offered on a to-do added later. */ take:
		(() => void) | undefined;
	locale: Locale;
	toggle(): void;
}) {
	const chip = struck ? null : todoChip(locale, item, Date.now());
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
				{of && <span className={s.description}>{todoListName(locale, of)}</span>}
				<TodoWorkLine item={item} work={work} locale={locale} size="l" />
				{item.source && (
					<span className={s.chips}>
						<SourceChip locale={locale} source={item.source} />
					</span>
				)}
			</button>
			{take && (
				<span className={s.tail} data-size="l">
					<Button data-todo-take-item onClick={take}>
						{t(locale, 'Take on')}
					</Button>
				</span>
			)}
			{todoPR(item, work) && (
				<span className={s.tail}>
					<TodoPRChip
						item={item}
						work={work}
						locale={locale}
						onOpen={() => openTodoPR(item, work)}
					/>
				</span>
			)}
			{chip && (
				<span
					className={s.remind}
					data-todo-reminder={chip.due ? 'due' : 'set'}
					data-event={item.on ? '' : undefined}
					aria-hidden="true">
					{chip.text}
				</span>
			)}
		</div>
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
	task,
	of,
	movable,
	locale,
	save,
	remove,
	answer,
}: {
	item: TodoItem;
	task: AgentTask | undefined;
	/** On `Today`: its list, a row that opens it. */ of: TodoList | null;
	movable: boolean;
	locale: Locale;
	save(title: string, description: string): void;
	remove(): void;
	/** Left out while the machine cannot be reached. */ answer?:
		((what: 'done' | 'snooze') => void) | undefined;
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
	const source = item.source,
		chip = todoChip(locale, item, Date.now());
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
				{/* A due to-do is answered at once: what a reminder's push opens (spec/remote-access-and-mobile#phone-push). */}
				{answer && todoReminderDue(item) && (
					<div className={s.answers} data-size="xl">
						<Button appearance="primary" data-todo-answer="done" onClick={() => answer('done')}>
							{t(locale, 'Done (to-do)')}
						</Button>
						<Button data-todo-answer="snooze" onClick={() => answer('snooze')}>
							{t(locale, 'Snooze · 10 min')}
						</Button>
					</div>
				)}
				<Group className={sheets.flush}>
					{of && (
						<SheetRow
							icon={<StatusTile glyph="todo" tone="neutral" />}
							title={t(locale, 'Open list')}
							sub={todoListName(locale, of)}
							data={{ 'todo-open-list': '' }}
							onClick={() => navigate({ screen: 'todo-list', listId: of.id })}
						/>
					)}
					{task && (
						<SheetRow
							icon={<StatusTile glyph="task-new" tone="neutral" />}
							title={t(locale, 'Open task')}
							sub={`${task.title} · ${t(locale, statusLabels[task.status])}`}
							data={{ 'todo-open-task': '' }}
							onClick={() =>
								navigate({ screen: 'task', projectId: task.projectId, taskId: task.id })
							}
						/>
					)}
					{source && (
						<SheetRow
							icon={<StatusTile glyph="slack" tone="neutral" />}
							title={t(locale, 'Open in Slack')}
							sub={`${source.channel} · ${source.author}`}
							onClick={() => window.open(source.permalink, '_blank', 'noopener,noreferrer')}
						/>
					)}
					{!item.done && (
						<SheetRow
							icon={<StatusTile glyph="clock" tone="neutral" />}
							title={t(locale, 'Remind Me')}
							{...(chip ? { sub: chip.text } : {})}
							chevron
							data={{ 'todo-remind': '' }}
							onClick={() => openSheet({ kind: 'todo-remind', itemId: item.id })}
						/>
					)}
					{movable && (
						<SheetRow
							icon={<StatusTile glyph="todo" tone="neutral" />}
							title={t(locale, 'Move to list')}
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
	project,
	locale,
	put,
}: {
	item: TodoItem;
	/** The list's project; null — a task of any project fits the event. */ project: string | null;
	locale: Locale;
	put(value: TodoReminderValue | null): void;
}) {
	const tasks = useMobile((state) => state.workspace?.tasks ?? noTasks),
		prs = useMobile((state) => state.modules.prs),
		{ projects } = useProjects(),
		ids = useMemo(() => projects.map((one) => one.id), [projects]);
	const wait = item.on && !item.on.outcome ? item.on : undefined;
	const [by, setBy] = useState(wait ? 'event' : 'time'),
		[picked, setPicked] = useState<TodoEventKind>(wait?.event ?? 'pr-merged'),
		[chosen, setChosen] = useState(wait ? targetValue(wait.target) : '');
	const kinds: readonly TodoEventKind[] = prs ? todoEventKinds : ['task-completed'],
		event = kinds.includes(picked) ? picked : 'task-completed',
		targets = useTodoTargets({
			open: by === 'event',
			event,
			project,
			projects: ids,
			tasks,
			prs,
			chosen: item.on,
		}),
		target = targets.find((one) => one.value === chosen);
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
									put({
										remind: before
											? snoozeTodoRemind(
													before,
													preset.id === 'ten'
														? Date.now() + 10 * 60_000
														: preset.id === 'hour'
															? Date.now() + 60 * 60_000
															: preset.ms
												)
											: make(preset.ms, null),
									})
								}
							/>
						))}
					</Group>
				)}
				<div data-size="xl">
					<Segments
						label={t(locale, 'Reminder')}
						stretch
						options={[
							{ value: 'time', label: t(locale, 'At a time') },
							{ value: 'event', label: t(locale, 'On an event') },
						]}
						value={by}
						onChange={setBy}
					/>
				</div>
				{by === 'event' ? (
					<Group className={sheets.flush}>
						<Pick
							label={t(locale, 'Event')}
							value={event}
							options={kinds.map((value) => ({ value, label: t(locale, eventLabels[value]) }))}
							data={{ 'data-todo-event': '' }}
							onChange={(value) => setPicked(value as TodoEventKind)}
						/>
						<Pick
							label={t(locale, event === 'task-completed' ? 'Task' : 'Task or PR')}
							value={target ? chosen : ''}
							placeholder={t(
								locale,
								targets.length
									? 'Choose (reminder)'
									: event === 'task-completed'
										? 'No open tasks'
										: 'No open tasks or PRs'
							)}
							options={targets}
							data={{ 'data-todo-target': '' }}
							onChange={setChosen}
						/>
					</Group>
				) : (
					<Group className={sheets.flush}>
						<label className={s.at}>
							<span className={sheets.selectLabel}>{t(locale, 'Time')}</span>
							<input
								type="datetime-local"
								value={at}
								aria-invalid={past || undefined}
								data-todo-at
								onChange={(event) => setAt(event.target.value)}
							/>
						</label>
						<Pick
							label={t(locale, 'Repeat (field)')}
							value={repeat}
							options={(Object.keys(repeatLabels) as (keyof typeof repeatLabels)[]).map(
								(value) => ({
									value,
									label: t(locale, repeatLabels[value]),
								})
							)}
							data={{ 'data-todo-repeat': '' }}
							onChange={(value) => setRepeat(value as typeof repeat)}
						/>
					</Group>
				)}
				{by === 'time' && past && (
					<p className={sheets.error} role="alert">
						{t(locale, 'Pick a time in the future.')}
					</p>
				)}
				<div className={s.actions} data-size="xl">
					<Button
						appearance="primary"
						className={sheets.wide}
						disabled={by === 'event' ? !target : instant === null || past}
						data-todo-remind-save
						onClick={() => {
							const sound = item.remind?.sound ?? wait?.sound;
							if (by === 'time')
								return (
									instant !== null &&
									put({ remind: make(instant, repeat === 'never' ? null : repeat) })
								);
							if (target)
								put({
									on: {
										event,
										project: target.project,
										target: target.target,
										...(sound !== undefined ? { sound } : {}),
									},
								});
						}}>
						{t(locale, 'Save')}
					</Button>
					{(before || item.on) && (
						<Button className={sheets.wide} data-todo-remind-remove onClick={() => put(null)}>
							{t(locale, 'Remove Reminder')}
						</Button>
					)}
				</div>
			</div>
		</Sheet>
	);
}
/** A row with a value the system's own picker changes. */
function Pick({
	label,
	value,
	options,
	placeholder,
	data,
	onChange,
}: {
	label: string;
	value: string;
	options: readonly { value: string; label: string }[];
	/** Shown, and offered as nothing chosen, until there is a value. */ placeholder?: string;
	data: Record<`data-${string}`, string>;
	onChange(value: string): void;
}) {
	return (
		<label className={sheets.select}>
			<span className={sheets.selectLabel}>{label}</span>
			<span className="ell">
				{options.find((option) => option.value === value)?.label ?? placeholder}
			</span>
			<Icon name="chev" size={16} className={sheets.selectChevron} />
			<select
				aria-label={label}
				value={value}
				disabled={!options.length}
				{...data}
				onChange={(event) => onChange(event.target.value)}>
				{placeholder !== undefined && !value && <option value="">{placeholder}</option>}
				{options.map((option) => (
					<option key={option.value} value={option.value}>
						{option.label}
					</option>
				))}
			</select>
		</label>
	);
}
