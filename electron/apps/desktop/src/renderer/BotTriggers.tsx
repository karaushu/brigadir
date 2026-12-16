import {
	createContext,
	useContext,
	useState,
	useRef,
	useEffect,
	type ReactNode,
	type ComponentProps,
} from 'react';
import {
	brigadirBotId,
	brigadirEvents,
	defaultTriggerTiming,
	editableTrigger,
	isTrigger,
	isTriggerRun,
	triggerOverlap,
	triggerWhen,
	t,
	type Trigger,
	type TriggerView,
	type BotView,
	type TriggerAction,
	type Locale,
	type MessageKey,
	type Project,
	type TaskKey,
	type BrigadirCard,
	type TaskLaunch,
	type TriggerCommand,
	type BrigadirEvent,
} from '@brigadir/core';
import { Button, IconButton, Tag, Popup, Switch } from './ui/Controls';
import { SearchField } from './ui/PanelSearch';
import { TextInput, TextArea } from './ui/Input';
import { Glyph, type GlyphName } from './ui/Glyph';
import { ChatCard } from './ui/ChatCard';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { EmptyState } from './ui/EmptyState';
import { FormRow } from './ui/FormRow';
import { MenuItem, MenuPopover } from './ui/Popover';
import { ScheduleEditor } from './ui/ScheduleEditor';
import { RunLine } from './ui/RunRow';
import { showToast, toastError } from './ui/Toast';
import { useWorkspace } from './store';
import { botName } from './bots-data';
import s from './BotTriggers.module.css';

type Props = {
	locale: Locale;
	bots: readonly BotView[];
	view: BotView;
	projects: readonly Project[];
	chat: string | null;
	settings(): void;
	startup(): void;
	panel(): void;
	onOpenTask(task: TaskKey): void;
	onOpenChat(id: string): void;
};
type State = Props & {
	draft: Trigger | null;
	selected: string | null;
	open(id: string | null): void;
	edit(v: Trigger | null): void;
	pending: boolean;
	save(value: Trigger, anyway?: boolean): Promise<void>;
	invalid: boolean;
	setInvalid(v: boolean): void;
	error: boolean;
	declined: string | null;
};
const Context = createContext<State | null>(null);
const useTriggers = () => useContext(Context)!;
const glyphs: Record<Trigger['listensTo'], GlyphName> = {
	github: 'github',
	notion: 'note',
	slack: 'slack',
	schedule: 'schedule',
	brigadir: 'bots',
};
const sources: [Trigger['listensTo'], MessageKey, MessageKey][] = [
	['schedule', 'Schedule', 'At set times'],
	['github', 'GitHub', 'PRs and CI'],
	['notion', 'Notion', 'A database'],
	['slack', 'Slack', 'Messages, reactions'],
	['brigadir', 'Brigadir (section)', 'Tasks, reviews, notes'],
];
const actionName = (l: Locale, a: TriggerAction) =>
	t(l, a.kind === 'task' ? 'Start a task' : 'Reply in chat');
const date = (l: Locale, at?: string) =>
	at
		? new Intl.DateTimeFormat(l, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(at))
		: '—';
const localKey = (bot: string, id: string) => 'trigger/' + bot + '/' + id;
const overlapConditions: Record<BrigadirEvent, MessageKey> = {
	'Task finished': 'a task finishes',
	'Task needs you': 'a task needs you',
	'Task failed or hit a limit': 'a task fails or hits a limit',
	'Review passed': 'a review passes',
	'Review returned fixes': 'a review returns fixes',
	'New to-do': 'a to-do is added',
	'New note with tag': 'a note gets this tag',
};
function overlapWarning(locale: Locale, bot: string, event: Trigger['event']) {
	if (event === 'Once' || event === 'Repeat' || event === 'Template') return '';
	return t(locale, '{bot} already starts a task when {when}.')
		.replace('{bot}', bot)
		.replace('{when}', t(locale, overlapConditions[event]));
}
function conflict({ bots, view }: Props, v: Trigger) {
	for (const other of bots)
		if (other.bot.id !== view.bot.id && !other.bot.paused) {
			const rule = other.triggers?.find((b) => !b.completed && triggerOverlap(v, b));
			if (rule) return { bot: other.bot, rule };
		}
}
function valid(p: Props, v: Trigger) {
	const target = v.action.kind === 'task' ? v.action.project : null;
	const allowed = (id: string) =>
		p.projects.some((project) => project.id === id) &&
		(p.view.bot.id === brigadirBotId || p.view.bot.projects.includes(id));
	return (
		isTrigger(v) &&
		(!target || allowed(target)) &&
		(!v.filters.project || allowed(v.filters.project)) &&
		!(v.timing?.rule.kind === 'once' && Date.parse(v.timing.rule.at) <= Date.now()) &&
		!(v.action.kind === 'task' && p.view.bot.permissions === 'read')
	);
}
export function TriggerProvider({
	children,
	lit,
	...p
}: Props & { children: ReactNode; lit: string | null }) {
	const { view, locale } = p,
		id = view.bot.id;
	const [draft, setDraft] = useState<Trigger | null>(null),
		[selected, select] = useState<string | null>(null),
		[pending, setPending] = useState(false),
		[invalid, setInvalid] = useState(false),
		[declined, setDeclined] = useState<string | null>(null),
		[error, setError] = useState(false);
	const lock = useRef(false);
	useEffect(() => {
		if (lit) {
			select(lit);
			setDraft(null);
		}
	}, [lit]);
	const current = view.triggers?.find((v) => v.id === draft?.id);
	useEffect(() => {
		if (current && (current.baseline?.declined || (!current.draft && draft?.draft))) {
			setDraft(null);
			select(current.draft ? null : current.id);
		}
	}, [current, draft]);
	function open(key: string | null) {
		setDraft(null);
		select(key);
		setInvalid(false);
		setError(false);
		p.panel();
	}
	function edit(value: Trigger | null) {
		if (value?.id !== draft?.id) {
			setInvalid(false);
			if (value) p.panel();
		}
		setError(false);
		setDraft(value ? editableTrigger(value) : null);
	}
	async function save(value: Trigger, anyway = false) {
		if (lock.current || !valid(p, value)) return;
		lock.current = true;
		setPending(true);
		setError(false);
		const before = view.triggers?.find((v) => v.id === value.id);
		try {
			const command: TriggerCommand = {
				kind: 'trigger',
				id,
				op: value.draft ? 'create' : 'save',
				value: editableTrigger(value),
				anyway,
			};
			await window.brigadir.botAction(command);
			localStorage.removeItem(localKey(id, value.id));
			if (value.draft) localStorage.removeItem(localKey(id, 'unfinished'));
			if (draft?.id === value.id) {
				setDraft(null);
				select(value.id);
			}
			if (before && !before.draft)
				showToast(t(locale, 'Trigger saved'), {
					label: t(locale, 'Undo'),
					run: () =>
						void window.brigadir
							.botAction({ ...command, op: 'save', value: editableTrigger(before) })
							.catch(() => toastError(t(locale, 'Could not save the trigger.'))),
				});
		} catch (reason) {
			if (value.draft && String(reason).includes('Trigger declined')) {
				setDeclined(value.id);
				if (draft?.id === value.id) setDraft(null);
				toastError(t(locale, 'Trigger not created'));
				return;
			}
			setError(true);
			toastError(t(locale, 'Could not save the trigger.'));
		} finally {
			setPending(false);
			lock.current = false;
		}
	}
	return (
		<Context.Provider
			value={{
				...p,
				draft,
				selected,
				open,
				edit,
				pending,
				save,
				error,
				declined,
				invalid,
				setInvalid,
			}}>
			{children}
		</Context.Provider>
	);
}
function fresh(p: Props, copy?: Trigger): Trigger {
	if (!copy) {
		try {
			const value = JSON.parse(
				localStorage.getItem(localKey(p.view.bot.id, 'unfinished')) ?? 'null'
			);
			if (
				value &&
				value.draft &&
				typeof value.name === 'string' &&
				typeof value.action?.instructions === 'string' &&
				isTrigger({ ...value, name: 'Draft', action: { ...value.action, instructions: 'Draft' } })
			)
				return value;
		} catch {
			/* damaged local copy */
		}
	}
	const id = crypto.randomUUID(),
		createdAt = new Date().toISOString();
	return copy
		? { ...editableTrigger(copy), id, createdAt, paused: false, draft: true }
		: {
				schemaVersion: 1,
				id,
				createdAt,
				paused: false,
				draft: true,
				name: '',
				listensTo: 'schedule',
				event: 'Repeat',
				timing: defaultTriggerTiming(),
				action: { kind: 'reply', chat: p.chat ?? p.view.chats[0]?.id ?? 'first', instructions: '' },
				filters: {},
				runOnce: false,
			};
}
function command(
	p: Props,
	v: Pick<Trigger, 'id'>,
	op: 'pause' | 'resume' | 'delete' | 'decline' | 'run' | 'skip' | 'catchUp'
) {
	return window.brigadir
		.botAction({ kind: 'trigger', id: p.view.bot.id, trigger: v.id, op })
		.catch(() => toastError(t(p.locale, 'Could not run the trigger.')));
}
function restore(p: Props, v: Trigger) {
	try {
		const saved = JSON.parse(localStorage.getItem(localKey(p.view.bot.id, v.id)) ?? 'null');
		if (isTrigger(saved) && saved.id === v.id && saved.draft === v.draft) return saved;
	} catch {
		/* damaged local copy */
	}
	return v;
}
function TriggerRow({ v }: { v: TriggerView }) {
	const p = useTriggers(),
		{ locale: l } = p;
	const [menu, show] = useState(false),
		[remove, confirm] = useState(false);
	const more = useRef<HTMLButtonElement>(null);
	const at = v.next ?? v.runs[0]?.at,
		paused = v.paused;
	const pause = () => void command(p, v, paused ? 'resume' : 'pause');
	const change = () => p.edit(restore(p, v));
	return (
		<div
			className={s.row}
			data-size="s"
			data-bad={v.failed || undefined}
			data-open={menu || undefined}>
			<button
				title={date(l, at)}
				className={s.main}
				onClick={() => (v.draft ? change() : p.open(v.id))}>
				<Glyph name={glyphs[v.listensTo]} size={14} />
				<span className={s.copy}>
					<b>{v.name}</b>
					<small>
						{v.failed
							? t(l, 'Could not run the trigger.')
							: v.event === 'Template'
								? t(l, 'Paused')
								: [triggerWhen(l, v), actionName(l, v.action)].join(' · ')}
					</small>
				</span>
			</button>
			<span className={s.tail} title={date(l, at)}>
				{paused ? (
					<Tag>{t(l, 'Paused')}</Tag>
				) : v.failed ? (
					t(l, 'Retry')
				) : at ? (
					new Intl.DateTimeFormat(l, {
						weekday: 'short',
						hour: '2-digit',
						minute: '2-digit',
					}).format(new Date(at))
				) : null}
			</span>
			<span className={s.actions}>
				{v.failed && <Button onClick={() => void command(p, v, 'run')}>{t(l, 'Retry')}</Button>}
				{!v.completed && !v.draft && v.event !== 'Template' && (
					<Button variant="ghost" onClick={pause}>
						{t(l, paused ? 'Resume (schedule)' : 'Pause')}
					</Button>
				)}
				<IconButton ref={more} label={t(l, 'More')} aria-expanded={menu} onClick={() => show(true)}>
					<Glyph name="more" size={14} />
				</IconButton>
			</span>
			<MenuPopover
				open={menu}
				anchor={more}
				align="end"
				label={v.name}
				locale={l}
				onClose={() => show(false)}>
				{v.event !== 'Template' && !v.completed && (
					<MenuItem onSelect={change}>{t(l, 'Edit')}</MenuItem>
				)}
				{!v.draft && !v.completed && v.event !== 'Template' && (
					<MenuItem onSelect={() => void command(p, v, 'run')}>{t(l, 'Run now')}</MenuItem>
				)}
				{v.event !== 'Template' && (
					<MenuItem onSelect={() => p.edit(fresh(p, v))}>{t(l, 'Duplicate…')}</MenuItem>
				)}
				{!v.draft && !v.completed && v.event !== 'Template' && (
					<MenuItem onSelect={pause}>{t(l, paused ? 'Resume (schedule)' : 'Pause')}</MenuItem>
				)}
				<MenuItem danger onSelect={() => confirm(true)}>
					{t(l, 'Delete…')}
				</MenuItem>
			</MenuPopover>
			{remove && (
				<ConfirmDialog
					locale={l}
					title={t(l, 'Delete trigger?')}
					danger
					action={t(l, 'Delete')}
					cancel={() => confirm(false)}
					confirm={async () => {
						await command(p, v, v.draft ? 'decline' : 'delete');
						confirm(false);
					}}>
					{v.name}
				</ConfirmDialog>
			)}
		</div>
	);
}
export function TriggerPanel() {
	const p = useTriggers(),
		{ locale: l, view, draft, selected } = p;
	const [query, setQuery] = useState(''),
		[dismissed, dismiss] = useState(
			() => typeof window !== 'undefined' && !!window.localStorage.getItem('triggers.notice')
		);
	const all = (view.triggers ?? []).filter((v) => !v.baseline?.declined);
	const item = all.find((v) => v.id === selected);
	if (draft) return <Editor key={draft.id} value={draft} />;
	if (item) return <Detail key={item.id} v={item} />;
	const unreadable = t(l, "Can't read this trigger.");
	const invalid = (view.invalidTriggers ?? []).filter((id) =>
		[id, unreadable].join(' ').toLowerCase().includes(query.toLowerCase())
	);
	const list = all.filter((v) =>
		[v.name, triggerWhen(l, v), actionName(l, v.action)]
			.join(' ')
			.toLowerCase()
			.includes(query.toLowerCase())
	);
	const active = all.some((v) => !v.paused && !v.completed && !v.draft);
	const status =
		view.bot.paused || (!active && all.length)
			? 'Paused'
			: all.some((v) => v.runs[0]?.outcome === 'Access lost')
				? 'Access lost'
				: 'Listening';
	return (
		<div className={s.page}>
			<div className={s.toolbar} data-size="m">
				<SearchField locale={l} label={t(l, 'Filter triggers')} value={query} onChange={setQuery} />
				<Button onClick={() => p.edit(fresh(p))}>
					<Glyph name="plus" size={12} />
					{t(l, 'New trigger')}
				</Button>
			</div>
			<div className={s.state} data-status={status}>
				{t(l, status)}
			</div>
			{active && !dismissed && (
				<div className={s.notice} data-size="s">
					{t(l, 'Bots run while Brigadir is open.')}
					<Button variant="ghost" appearance="primary" onClick={p.startup}>
						{t(l, 'Open settings')}
					</Button>
					<Button
						variant="ghost"
						onClick={() => {
							localStorage.setItem('triggers.notice', '1');
							dismiss(true);
						}}>
						{t(l, 'Dismiss')}
					</Button>
				</div>
			)}
			{invalid.map((id) => (
				<div key={id} className={s.row} data-size="s" data-bad>
					<span className={s.copy}>
						<b>{id}</b>
						<small>{unreadable}</small>
					</span>
					<Button onClick={() => void command(p, { id }, 'delete')}>{t(l, 'Delete')}</Button>
				</div>
			))}
			{(['Active', 'Paused', 'Draft', 'Completed'] as const).map((group) => {
				const rows = list.filter(
					(v) =>
						(v.draft ? 'Draft' : v.completed ? 'Completed' : v.paused ? 'Paused' : 'Active') ===
						group
				);
				return rows.length ? (
					<section key={group}>
						<h3>
							{t(l, group)} · {rows.length.toLocaleString(l)}
						</h3>
						{rows.map((v) => (
							<TriggerRow key={v.id} v={v} />
						))}
					</section>
				) : null;
			})}
			{!list.length && !invalid.length && (
				<EmptyState glyph="schedule" title={t(l, query ? 'No matches' : 'No triggers yet')} />
			)}
		</div>
	);
}
function Header({ title, back, saved }: { title: string; back(): void; saved?: boolean }) {
	const { locale } = useTriggers();
	return (
		<div className={s.header} data-size="s">
			<Button variant="ghost" onClick={back}>
				‹ {t(locale, 'Triggers')}
			</Button>
			<b>{title}</b>
			{saved && <small role="status">{t(locale, 'Draft saved')}</small>}
		</div>
	);
}
function Conditions({ value: v }: { value: Trigger }) {
	const { projects, bots, locale: l } = useTriggers();
	const f = v.filters;
	const started = bots.find((b) => b.bot.id === f.startedBy);
	return (
		<>
			{f.project && (
				<>
					<dt>{t(l, 'Project')}</dt>
					<dd>{projects.find((p) => p.id === f.project)?.name ?? f.project}</dd>
				</>
			)}
			{f.startedBy && (
				<>
					<dt>{t(l, 'Started by')}</dt>
					<dd>
						{f.startedBy === 'you' ? t(l, 'You') : started ? botName(started.bot, l) : f.startedBy}
					</dd>
				</>
			)}
			{f.list && (
				<>
					<dt>{t(l, 'List')}</dt>
					<dd>{f.list}</dd>
				</>
			)}
			{f.tag && (
				<>
					<dt>{t(l, 'Tag')}</dt>
					<dd>#{f.tag}</dd>
				</>
			)}
		</>
	);
}
function Detail({ v }: { v: TriggerView }) {
	const p = useTriggers(),
		{ locale: l } = p;
	const last = v.runs[0],
		state = v.completed
			? 'Completed'
			: v.paused
				? 'Paused'
				: v.pending
					? 'Missed'
					: last && last.outcome !== 'Completed'
						? last.outcome
						: v.next
							? 'Waiting'
							: 'Active';
	const run = () => void command(p, v, 'run');
	const [older, setOlder] = useState<TriggerView['runs']>([]);
	const [loading, setLoading] = useState(false);
	const count = v.runCount ?? v.runs.length;
	const recent = new Set(v.runs.map((r) => r.eventKey));
	const visible = [...v.runs, ...older.filter((r) => !recent.has(r.eventKey))].slice(0, count);
	async function loadMore() {
		const before = visible.at(-1)?.eventKey;
		if (loading || !before || visible.length >= count) return;
		setLoading(true);
		try {
			const page = await window.brigadir.botAction({
				kind: 'trigger',
				id: p.view.bot.id,
				op: 'runs',
				trigger: v.id,
				before,
			});
			if (!Array.isArray(page) || !page.every(isTriggerRun)) throw Error('Invalid runs');
			setOlder([...visible, ...page]);
		} catch {
			toastError(t(l, 'Could not load bots.'));
		} finally {
			setLoading(false);
		}
	}
	const groups = new Map<string, TriggerView['runs']>();
	for (const run of visible) {
		const key = new Date(run.at).toLocaleDateString(l, { dateStyle: 'long' });
		if (!groups.has(key)) groups.set(key, []);
		groups.get(key)!.push(run);
	}
	return (
		<div className={s.shell}>
			<Header title={v.name} back={() => p.open(null)} />
			<div
				className={s.form}
				onScroll={(e) => {
					const el = e.currentTarget;
					if (el.scrollHeight - el.scrollTop - el.clientHeight < 120) void loadMore();
				}}>
				{!v.completed && v.event !== 'Template' && (
					<div className={s.buttons} data-size="s">
						<Button onClick={() => p.edit(restore(p, v))}>{t(l, 'Edit')}</Button>
						<Button onClick={() => void command(p, v, v.paused ? 'resume' : 'pause')}>
							{t(l, v.paused ? 'Resume (schedule)' : 'Pause')}
						</Button>
						<Button disabled={p.view.bot.paused} onClick={run}>
							{t(l, v.failed ? 'Retry' : 'Run now')}
						</Button>
					</div>
				)}
				<dl className={s.facts}>
					<dt>{t(l, 'State')}</dt>
					<dd>
						{t(l, state)} · {date(l, v.createdAt)}
					</dd>
					<dt>{t(l, 'Last run')}</dt>
					<dd>{date(l, last?.at)}</dd>
					<dt>{t(l, 'Next run')}</dt>
					<dd>{date(l, v.next)}</dd>
					<dt>{t(l, 'When')}</dt>
					<dd>
						{triggerWhen(l, v)} {v.timing?.timeZone}
					</dd>
					{v.timing && (
						<>
							<dt>{t(l, 'If missed')}</dt>
							<dd>
								{t(
									l,
									v.timing.missed === 'ask'
										? 'Ask (missed)'
										: v.timing.missed === 'skip'
											? 'Skip'
											: 'Catch up'
								)}
							</dd>
						</>
					)}
					<dt>{t(l, 'Action')}</dt>
					<dd>{actionName(l, v.action)}</dd>
					<Conditions value={v} />
					{v.action.kind === 'task' ? (
						<>
							<dt>{t(l, 'Project')}</dt>
							<dd>
								{
									p.projects.find(
										(project) => project.id === (v.action.kind === 'task' ? v.action.project : '')
									)?.name
								}
							</dd>
							<dt>{t(l, 'Approval')}</dt>
							<dd>{t(l, v.action.approval === 'ask' ? 'Ask in Brigadir' : 'Start')}</dd>
						</>
					) : (
						<>
							<dt>{t(l, 'Chat')}</dt>
							<dd>
								{p.view.chats.find((chat) => chat.id === v.action.chat)?.title || t(l, 'New chat')}
							</dd>
						</>
					)}
					<dt>{t(l, 'Instructions')}</dt>
					<dd>{v.action.kind === 'reply' ? v.action.instructions : v.action.task.prompt}</dd>
				</dl>
				{v.pending && (
					<div className={s.notice} data-size="s">
						{t(l, 'Missed')} · {date(l, v.pending)}
						<Button onClick={() => void command(p, v, 'skip')}>{t(l, 'Skip')}</Button>
						<Button onClick={() => void command(p, v, 'catchUp')}>{t(l, 'Run once')}</Button>
					</div>
				)}
				<h3>
					{t(l, 'Runs')} · {count.toLocaleString(l)}
				</h3>
				{!v.runs.length && <EmptyState glyph="schedule" title={t(l, 'No runs yet')} />}
				{Array.from(groups, ([day, rows]) => (
					<section key={day}>
						<h4>{day}</h4>
						{rows.map((r) => {
							const bad = r.outcome === 'Error' || r.outcome === 'Access lost',
								title = r.destination ? t(l, 'Open task') : r.chat ? t(l, 'Open chat') : undefined;
							return (
								<RunLine
									key={r.eventKey}
									time={new Date(r.at).toLocaleTimeString(l, {
										hour: '2-digit',
										minute: '2-digit',
										hourCycle: 'h23',
									})}
									glyph={{
										name: bad ? 'check-fail' : r.outcome === 'Completed' ? 'check-pass' : 'clock',
										tone: bad
											? 'var(--red)'
											: r.outcome === 'Completed'
												? 'var(--green)'
												: 'var(--fg3)',
									}}
									reason={r.error === 'Queue full' ? t(l, 'Queue full') : undefined}
									label={t(
										l,
										r.outcome === 'Completed'
											? r.destination
												? 'Started a task'
												: 'Replied in chat'
											: r.outcome
									)}
									bad={bad}
									title={title}
									open={
										r.destination
											? () => p.onOpenTask(r.destination!)
											: r.chat
												? () => p.onOpenChat(r.chat!)
												: undefined
									}
									tail={
										bad ? (
											<Button size="s" onClick={run}>
												{t(l, 'Retry')}
											</Button>
										) : (
											title
										)
									}
								/>
							);
						})}
					</section>
				))}
				{visible.length < count && (
					<div className={s.buttons} data-size="s">
						<Button variant="ghost" disabled={loading} onClick={() => void loadMore()}>
							{t(l, loading ? 'Loading…' : 'Show more')}
						</Button>
					</div>
				)}
			</div>
		</div>
	);
}
type Options = ComponentProps<typeof Popup>['options'];
function Field({
	label,
	value,
	options,
	change,
	under,
	icon,
}: {
	label: MessageKey;
	value: string;
	options: Options;
	change(value: string): void;
	under?: ReactNode;
	icon?: ReactNode;
}) {
	const { locale } = useTriggers(),
		title = t(locale, label);
	return (
		<FormRow label={title} under={under}>
			<Popup
				filled
				label={title}
				header={{ title, locale }}
				menuWidth={252}
				value={value}
				options={options}
				icon={icon}
				onChange={change}
			/>
		</FormRow>
	);
}
function Editor({ value: v }: { value: Trigger }) {
	const p = useTriggers(),
		{ locale: l, view } = p,
		id = view.bot.id,
		a = v.action;
	const [saved, setSaved] = useState(false),
		[provider, setProvider] = useState<'codex' | 'claude'>(view.bot.agent?.provider ?? 'codex');
	const [crews, setCrews] = useState<Options>([]),
		[lists, setLists] = useState<Options>([]);
	const projects = p.projects
		.filter((project) => id === brigadirBotId || view.bot.projects.includes(project.id))
		.map((project) => ({ value: project.id, label: project.name }));
	const conflictWith = v.draft && conflict(p, v);
	const missing = a.kind === 'task' && view.bot.permissions === 'read';
	const text = a.kind === 'task' ? a.task.prompt : a.instructions;
	const key = localKey(id, v.id);
	const project = a.kind === 'task' ? a.project : '';
	const launch = a.kind === 'task' ? a.task.launch : undefined;
	const [defaults, setDefaults] = useState<TaskLaunch | null>(null);
	useEffect(() => {
		void window.brigadir
			.readSettings()
			.then(({ settings }) => setProvider(view.bot.agent?.provider ?? settings.agents.provider))
			.catch(() => {});
		void window.brigadir
			.readTemplates()
			.then((lib) => setCrews(lib.crews.map((c) => ({ value: c.id, label: c.name }))))
			.catch(() => {});
		void window.brigadir
			.todoLists()
			.then((rows) => setLists(rows.map((r) => ({ value: r.name, label: r.name }))))
			.catch(() => {});
	}, [id]);
	useEffect(() => {
		let live = true;
		setDefaults(null);
		if (project)
			void window.brigadir
				.readLaunchSettings(project)
				.then((settings) => {
					if (live) setDefaults({ ...settings, branch: '' });
				})
				.catch(() => {});
		return () => {
			live = false;
		};
	}, [project]);
	useEffect(() => {
		setSaved(false);
		const timer = setTimeout(async () => {
			try {
				if (!v.name.trim() && !text.trim()) return;
				localStorage.setItem(key, JSON.stringify(v));
				if (v.draft && !isTrigger(v))
					localStorage.setItem(localKey(id, 'unfinished'), JSON.stringify(v));
				else if (v.draft) localStorage.removeItem(localKey(id, 'unfinished'));
				if (v.draft && isTrigger(v))
					await window.brigadir.botAction({ kind: 'trigger', id, op: 'draft', value: v });
				setSaved(true);
			} catch {
				toastError(t(l, 'Could not save the trigger.'));
			}
		}, 600);
		return () => clearTimeout(timer);
	}, [v, key]);
	function patch(change: Partial<Trigger>) {
		p.edit({ ...v, ...change });
	}
	function filter(k: keyof Trigger['filters'], value: string) {
		const filters = { ...v.filters };
		if (value) filters[k] = value;
		else delete filters[k];
		patch({ filters });
	}
	function timing(next: NonNullable<Trigger['timing']>, ok: boolean) {
		p.setInvalid(!ok);
		patch({
			timing: next,
			event: next.rule.kind === 'once' ? 'Once' : 'Repeat',
			runOnce: next.rule.kind === 'once',
		});
	}
	const cancel = () => {
		localStorage.removeItem(key);
		if (v.draft) localStorage.removeItem(localKey(id, 'unfinished'));
		p.edit(null);
	};
	const chat = a.chat ?? p.chat ?? view.chats[0]?.id ?? 'first';
	const choice = launch ?? defaults;
	const input = (
		label: MessageKey,
		value: string,
		change: (text: string) => void,
		error?: string
	) => (
		<FormRow label={t(l, label)} under={error}>
			<TextInput
				aria-label={t(l, label)}
				value={value}
				maxLength={120}
				onChange={(e) => change(e.target.value)}
			/>
		</FormRow>
	);
	const enabled = !p.invalid && valid(p, v) && !p.pending;
	return (
		<div className={s.shell}>
			<Header
				title={t(l, v.draft ? 'New trigger' : 'Edit trigger')}
				saved={saved}
				back={() => p.open(null)}
			/>
			<div className={s.form}>
				<div className={s.name} data-size="m">
					<TextInput
						autoFocus
						maxLength={120}
						placeholder={t(l, 'Trigger name')}
						aria-label={t(l, 'Trigger name')}
						value={v.name}
						onChange={(e) => patch({ name: e.target.value })}
					/>
					{!v.name.trim() && <small>{t(l, 'Enter a name.')}</small>}
				</div>
				<Field
					label="Listens to"
					value={v.listensTo}
					icon={<Glyph name={glyphs[v.listensTo]} size={14} />}
					options={sources.map(([value, label, line]) => ({
						value,
						label: t(l, label),
						tail: t(l, line),
						icon: <Glyph name={glyphs[value]} size={14} />,
						disabled: value !== 'schedule' && value !== 'brigadir',
					}))}
					change={(source) => {
						if (source === v.listensTo) return;
						p.setInvalid(false);
						const { timing: old, ...rest } = v;
						p.edit({
							...rest,
							filters: {},
							runOnce: false,
							...(source === 'schedule'
								? { listensTo: 'schedule', event: 'Repeat', timing: defaultTriggerTiming() }
								: { listensTo: 'brigadir', event: 'Task finished' }),
						});
					}}
				/>
				{v.timing ? (
					<ScheduleEditor
						locale={l}
						value={v.timing}
						onChange={timing}
						showInTasks={a.kind === 'task'}
						eventLabel
					/>
				) : (
					<>
						<Field
							label="Event"
							value={v.event}
							options={brigadirEvents.map((value) => ({ value, label: t(l, value) }))}
							change={(event) =>
								patch({
									event: event as Trigger['event'],
									filters: v.filters.project ? { project: v.filters.project } : {},
								})
							}
						/>
						<Field
							label="Project"
							value={v.filters.project ?? ''}
							options={[{ value: '', label: t(l, 'All projects') }, ...projects]}
							change={(value) => filter('project', value)}
						/>
						{v.event === 'New note with tag' ? (
							input(
								'Tag',
								v.filters.tag ?? '',
								(value) => filter('tag', value.replace(/^#/, '')),
								v.filters.tag?.trim() ? undefined : t(l, 'Enter a tag.')
							)
						) : v.event === 'New to-do' ? (
							<Field
								label="List"
								value={v.filters.list ?? ''}
								options={[{ value: '', label: t(l, 'All lists') }, ...lists]}
								change={(value) => filter('list', value)}
							/>
						) : (
							<Field
								label="Started by"
								value={v.filters.startedBy ?? ''}
								options={[
									{ value: '', label: t(l, 'Anyone') },
									{ value: 'you', label: t(l, 'You') },
									...p.bots.map(({ bot }) => ({ value: bot.id, label: botName(bot, l) })),
								]}
								change={(value) => filter('startedBy', value)}
							/>
						)}
					</>
				)}
				<div className={s.divider} />
				<Field
					label="Action"
					value={a.kind}
					options={[
						{ value: 'reply', label: t(l, 'Reply in chat') },
						{ value: 'task', label: t(l, 'Start a task') },
					]}
					change={(kind) => {
						if (kind !== a.kind)
							patch({
								action:
									kind === 'reply'
										? { kind: 'reply', chat, instructions: text }
										: {
												kind: 'task',
												project: v.filters.project ?? projects[0]?.value ?? '',
												approval: 'ask',
												task: { prompt: text, provider, transport: 'gui' },
												...(chat !== 'first' ? { chat } : {}),
											},
							});
					}}
					under={
						missing ? (
							<>
								{t(l, '{bot} needs permission to start tasks.').replace(
									'{bot}',
									botName(view.bot, l)
								)}{' '}
								<Button variant="ghost" onClick={p.settings}>
									{t(l, 'Open settings')}
								</Button>
							</>
						) : null
					}
				/>
				{a.kind === 'reply' ? (
					<Field
						label="Chat"
						value={a.chat}
						change={(chat) => patch({ action: { ...a, chat } })}
						options={[
							...view.chats.map((c) => ({ value: c.id, label: c.title || t(l, 'New chat') })),
							{ value: 'first', label: t(l, 'First chat') },
						]}
					/>
				) : (
					<>
						<Field
							label="Project"
							value={a.project}
							options={projects}
							change={(project) => {
								const { launch, ...task } = a.task;
								patch({ action: { ...a, project, task } });
							}}
							under={
								!projects.some((item) => item.value === a.project) ? t(l, 'Choose project…') : null
							}
						/>
						{choice && (
							<>
								{input('Base', choice.baseRef, (baseRef) =>
									patch({ action: { ...a, task: { ...a.task, launch: { ...choice, baseRef } } } })
								)}
								{choice.scopes.length > 1 &&
									choice.scopes.map((scope) => (
										<FormRow key={scope.id} label={t(l, 'Repos')}>
											<Switch
												text
												checked={scope.selected}
												label={scope.name}
												onChange={(selected) =>
													patch({
														action: {
															...a,
															task: {
																...a.task,
																launch: {
																	...choice,
																	scopes: choice.scopes.map((s) =>
																		s.id === scope.id ? { ...s, selected } : s
																	),
																},
															},
														},
													})
												}
											/>
										</FormRow>
									))}
							</>
						)}
						<Field
							label="Agent"
							value={
								a.task.crew && 'templateId' in a.task.crew
									? a.task.crew.templateId
									: a.task.provider
							}
							options={[
								{ value: 'codex', label: t(l, 'Codex') },
								{ value: 'claude', label: t(l, 'Claude') },
								...crews,
							]}
							change={(value) => {
								const { crew, ...task } = a.task;
								patch({
									action: {
										...a,
										task:
											value === 'codex' || value === 'claude'
												? { ...task, provider: value }
												: { ...task, crew: { templateId: value } },
									},
								});
							}}
						/>
						<Field
							label="Approval"
							value={a.approval}
							options={[
								{ value: 'start', label: t(l, 'Start') },
								{ value: 'ask', label: t(l, 'Ask in Brigadir') },
							]}
							change={(value) =>
								patch({ action: { ...a, approval: value === 'ask' ? 'ask' : 'start' } })
							}
						/>
					</>
				)}
				<label className={s.name}>
					{t(l, 'Instructions')}
					<TextArea
						layout="compact"
						rows={3}
						maxLength={8000}
						value={text}
						onChange={(e) =>
							patch({
								action:
									a.kind === 'reply'
										? { ...a, instructions: e.target.value }
										: { ...a, task: { ...a.task, prompt: e.target.value } },
							})
						}
					/>
					{!text.trim() && <small>{t(l, 'Enter instructions.')}</small>}
				</label>
				{!v.timing && (
					<FormRow label={t(l, 'Run once')}>
						<span>
							<Switch
								label={t(l, 'Run once')}
								checked={v.runOnce}
								onChange={(runOnce) => patch({ runOnce })}
							/>
						</span>
					</FormRow>
				)}
				{conflictWith && (
					<div className={s.notice} data-size="s">
						{overlapWarning(l, botName(conflictWith.bot, l), v.event)}
						<Button
							onClick={() =>
								useWorkspace
									.getState()
									.openBot(conflictWith.bot.id, null, 'triggers', conflictWith.rule.id)
							}>
							{t(l, 'Open trigger')}
						</Button>
					</div>
				)}
				{p.error && <small role="alert">{t(l, 'Could not save the trigger.')}</small>}
			</div>
			<footer className={s.footer} data-size="l">
				<Button onClick={cancel}>{t(l, 'Cancel')}</Button>
				<Button
					appearance="primary"
					disabled={!enabled}
					onClick={() => void p.save(v, !!conflictWith)}>
					{t(
						l,
						p.error
							? 'Retry'
							: conflictWith
								? 'Create anyway'
								: v.draft
									? 'Create trigger'
									: 'Save changes'
					)}
				</Button>
			</footer>
		</div>
	);
}
export function TriggerCard({
	card,
}: {
	card: Extract<BrigadirCard, { type: 'trigger' | 'covered' }>;
}) {
	const p = useTriggers();
	const [mode, setMode] = useState<'send' | 'another' | null>(null),
		[text, setText] = useState('');
	if (!p) return null;
	const { view, locale: l } = p,
		id = view.bot.id;
	if (card.type === 'covered') {
		const execute = async () => {
			if (!mode) return;
			try {
				await window.brigadir.botAction({
					kind: 'trigger',
					id,
					op: mode,
					trigger: card.trigger,
					key: card.key,
					text,
				});
				setMode(null);
				setText('');
			} catch {
				toastError(t(l, 'Could not run the trigger.'));
			}
		};
		return (
			<ChatCard
				glyph="base-task"
				title={t(l, 'A task already covers this.')}
				actions={
					<div className={s.buttons} data-size="s">
						<Button onClick={() => p.onOpenTask(card.task)}>{t(l, 'Open task')}</Button>
						{mode ? (
							<>
								<Button onClick={() => setMode(null)}>{t(l, 'Cancel')}</Button>
								<Button
									disabled={mode === 'send' && !text.trim()}
									appearance="primary"
									onClick={() => void execute()}>
									{t(l, mode === 'send' ? 'Send' : 'Start')}
								</Button>
							</>
						) : (
							<>
								<Button onClick={() => setMode('send')}>{t(l, 'Send to task…')}</Button>
								<Button onClick={() => setMode('another')}>{t(l, 'Start another task…')}</Button>
							</>
						)}
					</div>
				}>
				{card.title}
				{mode === 'send' && (
					<TextArea
						autoFocus
						aria-label={t(l, 'Send to task…')}
						value={text}
						onChange={(e) => setText(e.target.value)}
					/>
				)}
				{mode === 'another' && <p>{t(l, 'Start another task?')}</p>}
			</ChatCard>
		);
	}
	const saved = view.triggers?.find((v) => v.id === card.id);
	if (!saved || saved.baseline?.declined || p.declined === card.id)
		return (
			<ChatCard title={t(l, 'Trigger not created')} glyph="schedule">
				{null}
			</ChatCard>
		);
	const editing = p.draft?.id === saved.id;
	const v = editing ? p.draft! : saved;
	if (!saved.draft)
		return (
			<ChatCard
				glyph="check-pass"
				title={[t(l, 'Trigger created'), saved.name, triggerWhen(l, saved)].join(' · ')}
				actions={
					<Button size="s" onClick={() => p.open(saved.id)}>
						{t(l, 'Open trigger')}
					</Button>
				}>
				{null}
			</ChatCard>
		);
	const a = v.action;
	const project = a.kind === 'task' && a.project !== v.filters.project ? a.project : null;
	return (
		<ChatCard
			data-brigadir-card="trigger"
			glyph="schedule"
			title={t(l, 'New trigger')}
			hint={t(l, 'Draft')}
			waiting
			actions={
				<div className={s.buttons} data-size="s">
					<Button
						onClick={() => {
							if (editing) p.edit(null);
							void command(p, v, 'decline');
						}}>
						{t(l, 'Decline')}
					</Button>
					<Button onClick={() => p.edit(v)}>{t(l, 'Edit')}</Button>
					<Button
						appearance="primary"
						disabled={p.pending || (editing && p.invalid)}
						onClick={() => {
							if (!valid(p, v) || conflict(p, v)) p.edit(v);
							else void p.save(v);
						}}>
						{t(l, 'Create trigger')}
					</Button>
				</div>
			}>
			<b>{v.name}</b>
			<dl className={s.facts}>
				<dt>{t(l, 'When')}</dt>
				<dd>{isTrigger(v) ? triggerWhen(l, v) : t(l, 'Draft')}</dd>
				{v.timing && (
					<>
						<dt>{t(l, 'Time zone')}</dt>
						<dd>{v.timing.timeZone}</dd>
					</>
				)}
				<Conditions value={v} />
				{project && (
					<>
						<dt>{t(l, 'Project')}</dt>
						<dd>{p.projects.find((x) => x.id === project)?.name}</dd>
					</>
				)}
				<dt>{t(l, 'Action')}</dt>
				<dd>{actionName(l, a)}</dd>
				{a.kind === 'task' && (
					<>
						<dt>{t(l, 'Approval')}</dt>
						<dd>{t(l, a.approval === 'ask' ? 'Ask in Brigadir' : 'Start')}</dd>
					</>
				)}
			</dl>
		</ChatCard>
	);
}
