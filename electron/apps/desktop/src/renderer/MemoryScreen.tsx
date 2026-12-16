import { useEffect, useMemo, useRef, useState } from 'react';
import {
	memoryActive,
	memoryLayers,
	type Bot,
	memoryCount,
	memoryGroups,
	relativeAge,
	t,
	type BrigadirChatMeta,
	type Locale,
	type MemoryEntry,
	type MemoryKind,
	type MessageKey,
	type Project,
	type AgentTask,
} from '@brigadir/core';
import { Button, Popup, Segments } from './ui/Controls';
import { EmptyState } from './ui/EmptyState';
import { FoldButton } from './ui/FoldButton';
import { Glyph } from './ui/Glyph';
import { TextInput } from './ui/Input';
import { SkeletonRows } from './ui/Loading';
import { SearchField } from './ui/PanelSearch';
import { MenuItem, MenuPopover } from './ui/Popover';
import { ProjectIcon } from './ui/ProjectIcon';
import { showToast } from './ui/Toast';
import { botName } from './bots-data';
import { useBrigadirMemory } from './brigadir-data';
import { memoryError } from './MemoryNotice';
import chat from './BrigadirChat.module.css';
import s from './MemoryScreen.module.css';

/** spec/settings-modules-and-onboarding#memory-screen: a kind's name in the edit popup. */
const kindNames: Record<MemoryKind, MessageKey> = {
	person: 'Person',
	place: 'Place',
	procedure: 'Procedure',
	preference: 'Preference',
	fact: 'Fact',
};
type Editing = {
	scope: string | null;
	id: string | null;
	text: string;
	kind: MemoryKind;
	project: string | null;
};

/**
 * spec/settings-modules-and-onboarding#memory-screen: everything Brigadir keeps, in the main area of its section — groups by kind, each fact with
 * its project, source and date; Edit and Forget on hover; Add; ↑↓ ↩ ⌫ and ⌘F. Facts not yet seen carry the accent dot until shown here.
 */
export function MemoryScreen({
	bot,
	locale,
	lit,
	projects,
	chats,
	tasks,
	onOpenChat,
	onOpenTask,
	inPanel = false,
}: {
	locale: Locale;
	/** spec/bots#memory: the bot panel's Memory tab — the layers and Add above the filter, no title strip. */
	inPanel?: boolean;
	bot?: Bot;
	/** The entry `Open memory` came for: lit for 1.5 s. */
	lit: string | null;
	projects: readonly Project[];
	chats: readonly BrigadirChatMeta[];
	tasks: readonly AgentTask[];
	onOpenChat(id: string): void;
	onOpenTask(task: { projectId: string; id: string }): void;
}) {
	const shared = useBrigadirMemory(),
		own = useBrigadirMemory(!!bot, bot?.id),
		[scope, setScope] = useState<string | null>(null),
		doc = scope ? own : shared,
		conflicts = useMemo(
			() => memoryLayers(shared?.entries ?? [], bot ? (own?.entries ?? []) : []).conflicts,
			[shared, own, bot]
		),
		[query, setQuery] = useState(''),
		[folded, setFolded] = useState<MemoryKind[]>([]),
		[cursor, setCursor] = useState<string | null>(lit),
		[editing, setEditing] = useState<Editing | null>(null),
		[glow, setGlow] = useState<string | null>(lit),
		filter = useRef<HTMLInputElement>(null),
		list = useRef<HTMLDivElement>(null);
	const facts = useMemo(() => (doc?.entries ?? []).filter(memoryActive), [doc]);
	const projectOf = (id: string | undefined) =>
		id ? projects.findIndex((project) => project.id === id) : -1;
	const needle = query.trim().toLowerCase();
	const shown = facts.filter((entry) => {
		if (!needle) return true;
		const project = projects[projectOf(entry.project)]?.name ?? '';
		return `${entry.text} ${entry.person?.name ?? ''} ${project}`.toLowerCase().includes(needle);
	});
	const groups = memoryGroups
		.map((group) => ({
			...group,
			rows: shown
				.filter((entry) => entry.kind === group.kind)
				.sort((a, b) => b.updated.localeCompare(a.updated)),
		}))
		.filter(
			(group) => group.rows.length > 0 || (editing?.id === null && group.kind === editing.kind)
		);
	const order = groups.flatMap((group) =>
		folded.includes(group.kind) && !needle ? [] : group.rows.map((entry) => entry.id)
	);
	// `Open memory`: the lit fact in view, its group open, the glow gone after 1.5 s.
	useEffect(() => {
		if (!lit) return;
		setGlow(lit);
		setCursor(lit);
		const privateEntry = own?.entries.find((e) => e.id === lit);
		const entry = privateEntry ?? shared?.entries.find((e) => e.id === lit);
		if (bot) setScope(privateEntry ? bot.id : null);
		setQuery('');
		if (entry) setFolded((list) => list.filter((kind) => kind !== entry.kind));
		const timer = setTimeout(() => setGlow(null), 1500);
		requestAnimationFrame(() =>
			list.current?.querySelector(`[data-memory-row="${lit}"]`)?.scrollIntoView({ block: 'center' })
		);
		return () => clearTimeout(timer);
	}, [lit, shared !== null, own !== null]);
	// The screen has shown them: the dot goes after a moment, so the person sees which were new.
	const visible = new Set(order);
	const unseen = shown
		.filter((entry) => !entry.seen && visible.has(entry.id))
		.map((entry) => entry.id);
	useEffect(() => {
		if (!unseen.length) return;
		const timers = new Map<Element, ReturnType<typeof setTimeout>>();
		const ready = new Set<string>();
		let flush: ReturnType<typeof setTimeout> | undefined;
		const mark = (id: string) => {
			ready.add(id);
			flush ??= setTimeout(() => {
				void window.brigadir
					.memoryAction({ kind: 'seen', bot: scope, ids: [...ready] })
					.catch(() => {});
				ready.clear();
				flush = undefined;
			}, 20);
		};
		const observer = new IntersectionObserver((changes) => {
			for (const change of changes) {
				const el = change.target;
				clearTimeout(timers.get(el));
				const id = el.getAttribute('data-memory-row');
				if (change.isIntersecting && id)
					timers.set(
						el,
						setTimeout(() => {
							mark(id);
						}, 2500)
					);
			}
		});
		for (const el of list.current?.querySelectorAll('[data-new][data-memory-row]') ?? [])
			observer.observe(el);
		return () => {
			observer.disconnect();
			clearTimeout(flush);
			for (const timer of timers.values()) clearTimeout(timer);
		};
	}, [scope, unseen.join(','), editing?.id]);
	const act = (action: Parameters<typeof window.brigadir.memoryAction>[0]) =>
		window.brigadir.memoryAction({ bot: scope, ...action }).catch((error: unknown) => {
			memoryError(locale, error);
			throw error;
		});
	const forget = (entry: MemoryEntry, layer = scope) => {
		const next = order[order.indexOf(entry.id) + 1] ?? order[order.indexOf(entry.id) - 1] ?? null;
		void act({ kind: 'forget', bot: layer, id: entry.id }).then(
			() => {
				setCursor(next);
				showToast(`${t(locale, 'Forgot:')} ${entry.text}`, {
					label: t(locale, 'Undo (memory)'),
					run: () => void act({ kind: 'restore', bot: layer, entry }).catch(() => {}),
				});
			},
			() => {}
		);
	};
	const save = () => {
		if (!editing) return;
		const text = editing.text.trim();
		if (!text) return;
		const done = editing.id
			? act({
					kind: 'edit',
					moveTo: editing.scope,
					id: editing.id,
					text,
					fact: editing.kind,
					project: editing.project,
				})
			: act({
					kind: 'add',
					bot: editing.scope,
					text,
					fact: editing.kind,
					project: editing.project,
				});
		void done.then(
			() => {
				setScope(editing.scope);
				setEditing(null);
			},
			() => {}
		);
	};
	const source = (entry: MemoryEntry) => {
		const from = entry.source;
		if (from.kind === 'slack')
			return {
				text: `Slack${from.channel ? ` · #${from.channel.replace(/^#/, '')}` : ''}`,
				open: from.permalink ? () => void window.brigadir.openWebLink(from.permalink!) : null,
			};
		if (from.kind === 'chat') {
			const meta = chats.find((item) => item.id === from.chat);
			return {
				text: `${t(locale, 'Chat')}${meta?.title ? ` · ${meta.title}` : ''}`,
				open: meta ? () => onOpenChat(meta.id) : null,
			};
		}
		if (from.kind === 'task' && from.task) {
			const task = tasks.find(
				(item) => item.projectId === from.task!.projectId && item.id === from.task!.id
			);
			return {
				text: `${t(locale, 'Task')}${task ? ` · ${task.title}` : ''}`,
				open: task ? () => onOpenTask(from.task!) : null,
			};
		}
		return { text: t(locale, 'Added by you'), open: null };
	};
	const keys = (event: React.KeyboardEvent<HTMLDivElement>) => {
		if (
			editing ||
			event.target instanceof HTMLInputElement ||
			event.target instanceof HTMLButtonElement
		)
			return;
		const at = cursor ? order.indexOf(cursor) : -1;
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault();
			const next =
				order[
					event.key === 'ArrowDown'
						? Math.min(order.length - 1, at + 1)
						: Math.max(0, at < 0 ? 0 : at - 1)
				] ?? null;
			setCursor(next);
			list.current
				?.querySelector(`[data-memory-row="${next}"]`)
				?.scrollIntoView({ block: 'nearest' });
			return;
		}
		const entry = facts.find((item) => item.id === cursor);
		if (!entry) return;
		if (event.key === 'Enter') {
			event.preventDefault();
			setEditing({
				scope,
				id: entry.id,
				text: entry.text,
				kind: entry.kind,
				project: entry.project ?? null,
			});
		} else if (event.key === 'Backspace' || event.key === 'Delete') {
			event.preventDefault();
			forget(entry);
		}
	};
	const add = () => {
		setQuery('');
		setFolded((list) => list.filter((kind) => kind !== 'fact'));
		setEditing({ scope, id: null, text: '', kind: 'fact', project: null });
	};
	return (
		<section
			className={chat.screen}
			aria-label={t(locale, 'Memory')}
			data-memory-screen
			data-in-panel={inPanel || undefined}
			onKeyDown={(event) => {
				if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f') {
					event.preventDefault();
					filter.current?.focus();
				}
			}}>
			{bot && (
				<div className={s.layers} data-size="m">
					<Segments
						fitLabels
						label={t(locale, 'Memory')}
						value={scope ? 'own' : 'shared'}
						options={[
							{
								value: 'shared',
								label: t(locale, 'Shared'),
								tail:
									'· ' + (shared?.entries.filter(memoryActive).length ?? 0).toLocaleString(locale),
							},
							{
								value: 'own',
								label: botName(bot, locale),
								tail: '· ' + (own?.entries.filter(memoryActive).length ?? 0).toLocaleString(locale),
							},
						]}
						onChange={(value) => {
							setEditing(null);
							setCursor(null);
							setScope(value === 'own' ? bot.id : null);
						}}
					/>
					{inPanel && (
						<Button onClick={add}>
							<Glyph name="plus" size={13} />
							{t(locale, 'Add')}
						</Button>
					)}
				</div>
			)}
			<header className={inPanel ? s.panelHead : `${chat.head} ${s.head}`} data-size="m">
				{!inPanel && (
					<>
						<Glyph name="brain" size={16} />
						<span className={chat.titles}>
							<strong>{t(locale, 'Memory')}</strong>
							<small data-memory-count>{memoryCount(locale, facts.length)}</small>
						</span>
						<span className={s.gap} />
					</>
				)}
				<SearchField
					className={s.filter}
					locale={locale}
					label={t(locale, 'Filter memory')}
					value={query}
					inputRef={filter}
					onChange={setQuery}
					onKeyDown={(event) => {
						if (event.key === 'Escape' && query) {
							event.preventDefault();
							setQuery('');
						} else if (event.key === 'ArrowDown' && order[0]) {
							event.preventDefault();
							setCursor(order[0]);
							list.current?.focus();
						}
					}}
				/>
				{(!inPanel || !bot) && (
					<Button variant="ghost" onClick={add}>
						<Glyph name="plus" size={13} />
						{t(locale, 'Add')}
					</Button>
				)}
			</header>
			{doc?.error ? (
				<EmptyState glyph="brain" title={t(locale, 'Could not load memory.')} />
			) : !doc ? (
				<div className={s.scroll}>
					<div className={s.column}>
						<SkeletonRows count={6} height={44} />
					</div>
				</div>
			) : !facts.length && !editing ? (
				<EmptyState glyph="brain" title={t(locale, 'No memories yet')}>
					{!inPanel && (
						<Button onClick={add}>
							<Glyph name="plus" size={13} />
							{t(locale, 'Add')}
						</Button>
					)}
				</EmptyState>
			) : (
				<div className={s.scroll}>
					<div
						className={s.column}
						ref={list}
						role="listbox"
						tabIndex={0}
						aria-label={t(locale, 'Memory')}
						aria-activedescendant={cursor ? `memory-${cursor}` : undefined}
						onKeyDown={keys}>
						{groups.map((group) => {
							const shut = folded.includes(group.kind) && !needle;
							const adding = editing?.id === null && editing.kind === group.kind;
							return (
								<section key={group.kind} className={s.group} data-memory-group={group.kind}>
									<FoldButton
										className={s.fold}
										open={!shut}
										onClick={() =>
											setFolded((list) =>
												shut ? list.filter((kind) => kind !== group.kind) : [...list, group.kind]
											)
										}>
										{`${t(locale, group.name)} · ${new Intl.NumberFormat(locale).format(group.rows.length)}`}
									</FoldButton>
									{!shut && adding && (
										<Editor
											locale={locale}
											editing={editing}
											bot={bot}
											projects={projects}
											onChange={setEditing}
											onSave={save}
											onCancel={() => setEditing(null)}
										/>
									)}
									{!shut &&
										group.rows.map((entry) =>
											editing?.id === entry.id ? (
												<Editor
													key={entry.id}
													locale={locale}
													editing={editing}
													bot={bot}
													projects={projects}
													onChange={setEditing}
													onSave={save}
													onCancel={() => {
														setEditing(null);
														list.current?.focus();
													}}
												/>
											) : (
												<Row
													key={entry.id}
													entry={entry}
													locale={locale}
													project={projectOf(entry.project)}
													projects={projects}
													source={source(entry)}
													current={cursor === entry.id}
													lit={glow === entry.id}
													onSelect={() => setCursor(entry.id)}
													onEdit={() =>
														setEditing({
															scope,
															id: entry.id,
															text: entry.text,
															kind: entry.kind,
															project: entry.project ?? null,
														})
													}
													onForget={() => forget(entry)}
													conflict={conflicts.get(entry.id)}
													onKeep={() => {
														const other = conflicts.get(entry.id);
														if (other && bot) forget(other, scope ? null : bot.id);
													}}
													otherLabel={scope ? t(locale, 'Shared') : bot ? botName(bot, locale) : ''}
													onShare={
														scope
															? () =>
																	void act({
																		kind: 'edit',
																		id: entry.id,
																		text: entry.text,
																		moveTo: null,
																	}).then(
																		() => setScope(null),
																		() => {}
																	)
															: undefined
													}
												/>
											)
										)}
								</section>
							);
						})}
						{needle && !shown.length && <p className={s.none}>{t(locale, 'No matches')}</p>}
					</div>
				</div>
			)}
		</section>
	);
}
function Row({
	conflict,
	onKeep,
	onShare,
	otherLabel,
	entry,
	locale,
	project,
	projects,
	source,
	current,
	lit,
	onSelect,
	onEdit,
	onForget,
}: {
	entry: MemoryEntry;
	locale: Locale;
	project: number;
	projects: readonly Project[];
	source: { text: string; open: (() => void) | null };
	current: boolean;
	lit: boolean;
	onSelect(): void;
	onEdit(): void;
	onForget(): void;
	conflict: MemoryEntry | undefined;
	onKeep(): void;
	onShare: (() => void) | undefined;
	otherLabel: string;
}) {
	const own = project >= 0 ? projects[project]! : null;
	return (
		<div
			id={`memory-${entry.id}`}
			role="option"
			aria-selected={current}
			className={s.row}
			data-memory-row={entry.id}
			data-new={!entry.seen || undefined}
			data-lit={lit || undefined}
			onClick={onSelect}
			onDoubleClick={onEdit}>
			<span className={s.fact}>
				<span>{entry.text}</span>
				{!entry.seen && <i className={s.dot} aria-label={t(locale, 'New')} />}
			</span>
			{conflict && (
				<div className={s.conflict}>
					<strong>{t(locale, 'Conflicts with a shared fact')}</strong>
					<span>
						{otherLabel} · {conflict.text}
					</span>
					<div data-size="s">
						<Button variant="ghost" onClick={onKeep}>
							{t(locale, 'Keep this fact')}
						</Button>
						<Button variant="ghost" onClick={onForget}>
							{t(locale, 'Keep the other fact')}
						</Button>
					</div>
				</div>
			)}
			<span className={s.line} data-size="s">
				{own && (
					<>
						<span className={s.project}>
							<ProjectIcon project={own} slot={project} size={14} />
							{own.name}
						</span>
						<i>·</i>
					</>
				)}
				{source.open ? (
					<button
						type="button"
						className={s.source}
						onClick={(event) => {
							event.stopPropagation();
							source.open!();
						}}>
						{source.text}
					</button>
				) : (
					<span className={s.source}>{source.text}</span>
				)}
				<span className={s.gap} />
				<time className={s.date} dateTime={entry.updated}>
					{relativeAge(locale, entry.updated)}
				</time>
				<span className={s.actions}>
					<Button
						variant="ghost"
						onClick={(event) => {
							event.stopPropagation();
							onEdit();
						}}>
						{t(locale, 'Edit (memory)')}
					</Button>
					<Button
						variant="ghost"
						onClick={(event) => {
							event.stopPropagation();
							onForget();
						}}>
						{t(locale, 'Forget')}
					</Button>
				</span>
			</span>
			{onShare && !conflict && (
				<div data-size="s" className={s.share}>
					<Button variant="ghost" onClick={onShare}>
						{t(locale, 'Share with all bots')}
					</Button>
				</div>
			)}
		</div>
	);
}
/** Edit and Add: the fact as a field in place (`↩` saves, `Esc` cancels), its kind and project as popups beside it. */
function Editor({
	bot,
	locale,
	editing,
	projects,
	onChange,
	onSave,
	onCancel,
}: {
	locale: Locale;
	editing: Editing;
	bot: Bot | undefined;
	projects: readonly Project[];
	onChange(next: Editing): void;
	onSave(): void;
	onCancel(): void;
}) {
	const [menu, setMenu] = useState<'kind' | 'project' | null>(null),
		kindButton = useRef<HTMLButtonElement>(null),
		projectButton = useRef<HTMLButtonElement>(null);
	const project = projects.find((item) => item.id === editing.project);
	return (
		<div className={s.editor} data-size="s" data-memory-editor={editing.id ?? 'new'}>
			<TextInput
				className={s.input}
				autoFocus
				value={editing.text}
				maxLength={500}
				aria-label={t(locale, 'A fact in one line')}
				placeholder={t(locale, 'A fact in one line')}
				onChange={(event) => onChange({ ...editing, text: event.target.value })}
				onKeyDown={(event) => {
					if (event.key === 'Enter') {
						event.preventDefault();
						onSave();
					} else if (event.key === 'Escape') {
						event.preventDefault();
						event.stopPropagation();
						onCancel();
					}
				}}
			/>
			<Button
				ref={kindButton}
				disclosure
				aria-expanded={menu === 'kind'}
				aria-label={t(locale, 'Fact kind')}
				onClick={() => setMenu(menu === 'kind' ? null : 'kind')}>
				{t(locale, kindNames[editing.kind])}
				<Glyph name="chevron-down" size={9} />
			</Button>
			<Button
				ref={projectButton}
				disclosure
				aria-expanded={menu === 'project'}
				onClick={() => setMenu(menu === 'project' ? null : 'project')}>
				{project?.name ?? t(locale, 'No project')}
				<Glyph name="chevron-down" size={9} />
			</Button>
			{bot && (
				<Popup
					fit
					header={{ title: t(locale, 'Memory'), locale }}
					label={t(locale, 'Memory')}
					value={editing.scope ? 'own' : 'shared'}
					options={[
						{ value: 'shared', label: t(locale, 'Shared with all bots') },
						{ value: 'own', label: t(locale, '{bot} only').replace('{bot}', botName(bot, locale)) },
					]}
					onChange={(value) => onChange({ ...editing, scope: value === 'own' ? bot.id : null })}
				/>
			)}
			<Button onClick={onSave} disabled={!editing.text.trim()}>
				{t(locale, 'Save')}
			</Button>
			<Button variant="ghost" onClick={onCancel}>
				{t(locale, 'Cancel')}
			</Button>
			<MenuPopover
				open={menu === 'kind'}
				onClose={() => setMenu(null)}
				anchor={kindButton}
				label={t(locale, 'Fact kind')}
				locale={locale}
				focus="checked">
				{memoryGroups.map((group) => (
					<MenuItem
						key={group.kind}
						kind="radio"
						checked={editing.kind === group.kind}
						onSelect={() => onChange({ ...editing, kind: group.kind })}>
						{t(locale, kindNames[group.kind])}
					</MenuItem>
				))}
			</MenuPopover>
			<MenuPopover
				open={menu === 'project'}
				onClose={() => setMenu(null)}
				anchor={projectButton}
				label={t(locale, 'Project')}
				locale={locale}
				focus="checked">
				<MenuItem
					kind="radio"
					checked={!editing.project}
					onSelect={() => onChange({ ...editing, project: null })}>
					{t(locale, 'No project')}
				</MenuItem>
				{projects.map((item, slot) => (
					<MenuItem
						key={item.id}
						kind="radio"
						checked={editing.project === item.id}
						icon={<ProjectIcon project={item} slot={slot} size={14} />}
						onSelect={() => onChange({ ...editing, project: item.id })}>
						{item.name}
					</MenuItem>
				))}
			</MenuPopover>
		</div>
	);
}
