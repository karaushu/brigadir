import { NotionPicker } from './ui/NotionPicker';
import {
	createContext,
	Fragment,
	useContext,
	useState,
	useRef,
	useEffect,
	type ReactNode,
	type ComponentProps,
} from 'react';
import {
	type TriggerMiss,
	type HeardEvent,
	type PastEvents,
	botLeave,
	isAutonomyLevel,
	brigadirBotId,
	brigadirEvents,
	githubEvents,
	isIssueEvent,
	notionEvents,
	slackTriggerEvents,
	githubMatches,
	reviewerSettings,
	takesPR,
	matchingPRCount,
	isOpenPR,
	type RepoPullRequests,
	type AgentTask,
	defaultTriggerTiming,
	editableTrigger,
	isTrigger,
	isTriggerRun,
	triggerOverlap,
	triggerWhen,
	t,
	type Trigger,
	type TriggerView,
	type SlackDirectory,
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
import { Chip, Button, IconButton, Tag, Popup, Switch } from './ui/Controls';
import { SearchField } from './ui/PanelSearch';
import { TextInput, TextArea } from './ui/Input';
import { Glyph, type GlyphName } from './ui/Glyph';
import { ChatCard } from './ui/ChatCard';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { EmptyState } from './ui/EmptyState';
import { FormRow } from './ui/FormRow';
import { MenuItem, MenuPopover } from './ui/Popover';
import { ScheduleEditor } from './ui/ScheduleEditor';
import { BotIcon } from './ui/ProjectIcon';
import { RunLine } from './ui/RunRow';
import { GaugeGlyph } from './ui/Glyph';
import {
	autonomyChoices,
	autonomyFallback,
	autonomyGaugeShare,
	autonomyLevelName,
} from './autonomy-ui';
import { showToast, toastError } from './ui/Toast';
import { useWorkspace } from './store';
import { botName } from './bots-data';
import s from './BotTriggers.module.css';

export const TriggerPRs = createContext<{
	repos: (RepoPullRequests & { projectId: string })[];
	tasks: AgentTask[];
	loaded: boolean;
}>({ repos: [], tasks: [], loaded: false });
type Props = {
	locale: Locale;
	bots: readonly BotView[];
	view: BotView;
	projects: readonly Project[];
	chat: string | null;
	settings(): void;
	startup(): void;
	setupSlack?(): void;
	panel(): void;
	onOpenTask(task: TaskKey): void;
	onOpenChat(id: string): void;
};
type State = Props & {
	runKey: string | null;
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
	['github', 'GitHub', 'PRs, CI and issues'],
	['notion', 'Notion', 'A database'],
	['slack', 'Slack', 'Messages, reactions'],
	['brigadir', 'Brigadir (section)', 'Tasks, reviews, notes'],
];
const actionName = (l: Locale, a: TriggerAction) =>
	t(
		l,
		a.kind === 'post'
			? 'Post to Slack'
			: a.kind === 'task'
				? a.review
					? 'Review with an agent'
					: 'Start a task'
				: 'Reply in chat'
	);
/** spec/bots#passed-over */
const postAct = (a: { target: string }) => (a.target === 'dm' ? 'dms' : 'posts');
const missNames: Record<TriggerMiss, MessageKey> = {
	repo: 'Another repo',
	bot: 'A bot’s pull request',
	fromTasks: 'Not from a Brigadir task',
	branch: 'Another branch',
	author: 'Another author',
	project: 'Another project',
	startedBy: 'Started by another bot',
	list: 'Another list',
	tag: 'Another tag',
	label: 'Another label',
};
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
	if (!(event in overlapConditions))
		return t(locale, '{bot} already starts a task for this event.').replace('{bot}', bot);
	return t(locale, '{bot} already starts a task when {when}.')
		.replace('{bot}', bot)
		.replace('{when}', t(locale, overlapConditions[event as BrigadirEvent]));
}
function conflict({ bots, view }: Props, v: Trigger) {
	for (const other of bots)
		if (other.bot.id !== view.bot.id && !other.bot.paused) {
			const rule = other.triggers?.find((b) => !b.completed && triggerOverlap(v, b));
			if (rule) return { bot: other.bot, rule };
		}
}
function needsReactions(view: BotView, v: Trigger) {
	return v.event === 'Reaction added' && view.missingReactions;
}
function ReactionWarning({ value }: { value: Trigger }) {
	const p = useTriggers();
	if (!needsReactions(p.view, value)) return null;
	return (
		<div className={s.notice} data-size="s">
			{t(p.locale, 'Slack app needs reaction access')}
			<Button onClick={p.view.bot.slack.mode === 'own' ? p.settings : p.setupSlack}>
				{t(p.locale, 'Open setup')}
			</Button>
		</div>
	);
}
function missingSlack(view: BotView, v: Trigger) {
	return v.listensTo === 'slack'
		? !view.slackListening
		: v.action.kind === 'post' && !view.slackReady;
}
function valid(p: Props, v: Trigger) {
	const target =
		v.action.kind === 'task'
			? v.action.review
				? (p.view.bot.projects[0] ?? 'first')
				: v.action.project
			: null;
	const allowed = (id: string) =>
		p.projects.some((project) => project.id === id) &&
		(p.view.bot.id === brigadirBotId || p.view.bot.projects.includes(id));
	return (
		isTrigger(v) &&
		(v.listensTo !== 'notion' || !!v.filters.database) &&
		!missingSlack(p.view, v) &&
		!(v.action.kind === 'post' && botLeave(p.view.bot, postAct(v.action)) === 'never') &&
		(!target || allowed(target)) &&
		(!v.filters.project || v.filters.project.split(',').every(allowed)) &&
		!(v.timing?.rule.kind === 'once' && Date.parse(v.timing.rule.at) <= Date.now()) &&
		!(v.action.kind === 'task' && botLeave(p.view.bot, 'tasks') === 'never')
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
			select(lit.split('/')[0]!);
			setDraft(null);
		}
	}, [lit]);
	const current = view.triggers?.find((v) => v.id === draft?.id);
	useEffect(() => {
		if (current && (current.declined || (!current.draft && draft?.draft))) {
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
				runKey: lit?.startsWith(selected + '/') ? lit.slice(lit.indexOf('/') + 1) : null,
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
	op: 'dismissExisting' | 'pause' | 'resume' | 'delete' | 'decline' | 'run' | 'skip' | 'catchUp'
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
	const pause = () =>
		v.listensTo === 'notion' && !v.filters.database
			? change()
			: void command(p, v, paused ? 'resume' : 'pause');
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
						{v.lostAt
							? t(l, 'Access lost')
							: v.failed
								? t(
										l,
										v.runs[0]?.error === 'Slack destination unavailable'
											? 'Slack destination unavailable'
											: v.action.kind === 'post'
												? 'Could not post to Slack.'
												: 'Could not run the trigger.'
									)
								: needsReactions(p.view, v)
									? t(l, 'Slack app needs reaction access')
									: missingSlack(p.view, v)
										? t(l, 'Connect Slack first')
										: v.event === 'Template'
											? t(l, 'Paused')
											: [triggerWhen(l, v, botName(p.view.bot, l)), actionName(l, v.action)].join(
													' · '
												)}
					</small>
				</span>
			</button>
			{v.partial && (
				<span aria-label={t(l, 'Some pull requests are missing')} role="img" className={s.marker}>
					<Glyph name="toast-warning" size={12} />
				</span>
			)}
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
				{v.failed && (
					<Button onClick={v.lostAt ? change : () => void command(p, v, 'run')}>
						{t(l, 'Retry')}
					</Button>
				)}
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
				{!v.watch && v.event !== 'Template' && !v.completed && (
					<MenuItem onSelect={change}>{t(l, 'Edit')}</MenuItem>
				)}
				{!v.watch &&
					!v.draft &&
					!v.completed &&
					v.event !== 'Template' &&
					!v.lostAt &&
					(v.listensTo !== 'notion' || !!v.filters.database) &&
					!(v.action.kind === 'post' && v.action.target === 'thread') && (
						<MenuItem onSelect={() => void command(p, v, 'run')}>{t(l, 'Run now')}</MenuItem>
					)}
				{!v.watch && v.event !== 'Template' && (
					<MenuItem onSelect={() => p.edit(fresh(p, v))}>{t(l, 'Duplicate')}</MenuItem>
				)}
				{!v.draft && !v.completed && v.event !== 'Template' && (
					<MenuItem onSelect={pause}>{t(l, paused ? 'Resume (schedule)' : 'Pause')}</MenuItem>
				)}
				<MenuItem danger onSelect={() => confirm(true)}>
					{t(l, 'Delete')}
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
	const all = (view.triggers ?? []).filter((v) => !v.declined);
	const item = all.find((v) => v.id === selected);
	if (draft) return <Editor key={draft.id} value={draft} />;
	if (item) return <Detail key={item.id} v={item} />;
	const unreadable = t(l, "Can't read this trigger.");
	const invalid = (view.invalidTriggers ?? []).filter((id) =>
		[id, unreadable].join(' ').toLowerCase().includes(query.toLowerCase())
	);
	const list = all.filter((v) =>
		[v.name, triggerWhen(l, v, botName(p.view.bot, l)), actionName(l, v.action)]
			.join(' ')
			.toLowerCase()
			.includes(query.toLowerCase())
	);
	const active = all.some((v) => !v.paused && !v.completed && !v.draft);
	const status = view.bot.paused
		? 'Paused'
		: all.some(
					(v) =>
						!v.paused &&
						!v.draft &&
						!v.completed &&
						(!!v.lostAt || v.runs[0]?.outcome === 'Access lost')
			  )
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
			{active && (
				<div className={s.state} data-status={status}>
					{t(l, status)}
				</div>
			)}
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
/** An event a trigger heard: a filter with its reason, or the check of one that fits. */
function HeardLine({ event, value: v }: { event: HeardEvent; value: Trigger }) {
	const { locale: l, projects, view } = useTriggers(),
		subject = event.pr ?? event.issue;
	return (
		<RunLine
			time={new Date(event.at).toLocaleTimeString(l, {
				hour: '2-digit',
				minute: '2-digit',
				hourCycle: 'h23',
			})}
			glyph={
				event.miss
					? { name: 'filter', tone: 'var(--fg3)' }
					: { name: 'check-pass', tone: 'var(--green)' }
			}
			label={
				subject
					? ['#' + subject.number, subject.title].filter(Boolean).join(' · ')
					: (projects.find((project) => project.id === event.project)?.name ??
						triggerWhen(l, v, botName(view.bot, l)))
			}
			reason={[
				event.miss
					? t(l, event.miss === 'bot' && event.issue ? 'A bot’s issue' : missNames[event.miss])
					: t(l, 'Would run'),
				event.miss === 'branch' && event.pr?.branch,
				event.miss === 'label' && event.issue?.labels.join(', '),
				event.miss === 'author' && subject && '@' + subject.author,
				date(l, event.at),
			]
				.filter(Boolean)
				.join(' · ')}
			title={subject && t(l, event.pr ? 'Open PR' : 'Open on GitHub')}
			open={subject ? () => void window.brigadir.openWebLink(subject.url) : undefined}
		/>
	);
}
/** spec/bots#live-rule: the rule as it stands in the editor, in words. */
function LiveRule({ value: v, past }: { value: Trigger; past: PastEvents | null }) {
	const { projects, bots, locale: l, view } = useTriggers(),
		{ filters: f, action: a } = v,
		name = botName(view.bot, l),
		started = bots.find((b) => b.bot.id === f.startedBy);
	const when = [
		triggerWhen(l, v, name),
		f.repo,
		f.branch,
		f.label && `${t(l, 'Labels')}: ${f.label}`,
		f.authors &&
			`${t(l, f.authorMode === 'only' ? 'Only these people' : 'Everyone except')}: ${f.authors}`,
		f.fromTasks && t(l, 'Only PRs from Brigadir tasks'),
		f.project
			?.split(',')
			.map((id) => projects.find((project) => project.id === id)?.name ?? id)
			.join(', '),
		f.startedBy && (f.startedBy === 'you' ? t(l, 'You') : started && botName(started.bot, l)),
		f.list,
		f.tag && '#' + f.tag.replace(/^#/, ''),
		f.channel,
		f.phrase && `“${f.phrase}”`,
		f.emoji,
	];
	const act = a.kind === 'task' ? 'tasks' : a.kind === 'post' ? postAct(a) : null,
		leave = act && botLeave(view.bot, act);
	const does = [
		actionName(l, a),
		a.kind === 'task' && projects.find((project) => project.id === a.project)?.name,
		a.kind === 'post' && (a.target === 'thread' ? t(l, 'In the thread') : a.channel),
		a.kind !== 'reply' &&
			leave &&
			t(
				l,
				leave === 'never'
					? 'Not allowed in Trust'
					: a.approval === 'ask' || leave === 'ask'
						? 'Asks you first'
						: 'Without asking'
			),
		v.runOnce && t(l, 'Run once'),
	];
	return (
		<div className={s.live} data-live-rule>
			<Glyph name={glyphs[v.listensTo]} size={14} />
			<span>{when.filter(Boolean).join(' · ')}</span>
			<BotIcon
				bot={view.bot}
				size={14}
				slot={Math.max(
					0,
					bots.findIndex(({ bot }) => bot.id === view.bot.id)
				)}
			/>
			<b>{does.filter(Boolean).join(' · ')}</b>
			{!!past?.count && (
				<>
					<Glyph name="schedule" size={14} />
					<span>
						{t(l, 'On past events')} · {pastCount(l, past)}
					</span>
				</>
			)}
		</div>
	);
}
/** spec/bots#past-events: the filters as they stand, over the events already heard. */
function usePast(v: Trigger) {
	const { view } = useTriggers(),
		{ listensTo, event } = v,
		id = view.bot.id,
		filters = JSON.stringify(v.filters);
	const [past, setPast] = useState<PastEvents | null>(null);
	useEffect(() => {
		if (listensTo !== 'github' && listensTo !== 'brigadir') {
			setPast(null);
			return;
		}
		let live = true;
		const timer = setTimeout(
			() =>
				void window.brigadir
					.botAction({
						kind: 'trigger',
						id,
						op: 'past',
						listensTo,
						event,
						filters: JSON.parse(filters) as Trigger['filters'],
					})
					.then((value) => live && setPast(value as PastEvents))
					.catch(() => live && setPast(null)),
			250
		);
		return () => {
			live = false;
			clearTimeout(timer);
		};
	}, [listensTo, event, filters, id]);
	return past;
}
const pastCount = (l: Locale, past: PastEvents) =>
	t(l, 'would run {n} of {count}')
		.replace('{n}', past.matched.toLocaleString(l))
		.replace('{count}', past.count.toLocaleString(l));
function Past({ value: v, past }: { value: Trigger; past: PastEvents | null }) {
	const { locale: l } = useTriggers();
	if (!past) return null;
	return (
		<section className={s.past} data-past-events>
			<h3>
				{t(l, 'On past events')}
				{past.count > 0 && ' · ' + pastCount(l, past)}
			</h3>
			{past.events.map((item) => (
				<HeardLine key={item.key} event={item} value={v} />
			))}
			{!past.count && <small>{t(l, 'No events like this were heard yet.')}</small>}
		</section>
	);
}
function Conditions({ value: v }: { value: Trigger }) {
	const { projects, bots, locale: l } = useTriggers();
	const f = v.filters;
	const started = bots.find((b) => b.bot.id === f.startedBy);
	return (
		<>
			{(
				[
					['Database', f.database],
					['Status', f.status],
					['Property', f.property],
					['Property values', f.filterProperty && f.filterProperty + ' · ' + f.value],
					['Notion user ID or name', f.assignee],
					['Repos', f.repo],
					['Branch', f.branch],
					['Labels', f.label],
					[
						'Authors',
						f.authors &&
							t(l, f.authorMode === 'only' ? 'Only these people' : 'Everyone except') +
								' · ' +
								f.authors,
					],
					['From tasks', f.fromTasks && t(l, 'Only PRs from Brigadir tasks')],
					['Channel', f.channel],
					['Member IDs', f.people],
					['Phrase', f.phrase],
					['Emoji', f.emoji],
				] as const
			).map(([k, x]) =>
				x ? (
					<Fragment key={k}>
						<dt>{t(l, k)}</dt>
						<dd>{x}</dd>
					</Fragment>
				) : null
			)}
			{f.project && (
				<>
					<dt>{t(l, 'Project')}</dt>
					<dd>
						{f.project
							.split(',')
							.map((id) => projects.find((p) => p.id === id)?.name ?? id)
							.join(', ')}
					</dd>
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
		state = v.lostAt
			? 'Access lost'
			: v.completed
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
	const globalAutonomy = useWorkspace((state) => state.appearance.autonomy) ?? autonomyFallback;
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
	const target = useRef<HTMLDivElement>(null);
	useEffect(() => {
		if (!p.runKey) return;
		const match = visible.findIndex((r) => r.eventKey === p.runKey);
		if (match >= 0)
			target.current?.querySelector<HTMLButtonElement>('[data-run-target] button')?.focus();
		else if (visible.length < count) void loadMore();
	}, [p.runKey, visible.length]);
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
				ref={target}
				className={s.form}
				onScroll={(e) => {
					const el = e.currentTarget;
					if (el.scrollHeight - el.scrollTop - el.clientHeight < 120) void loadMore();
				}}>
				{!v.completed && v.event !== 'Template' && (
					<div className={s.buttons} data-size="s">
						{!v.watch && <Button onClick={() => p.edit(restore(p, v))}>{t(l, 'Edit')}</Button>}
						<Button
							onClick={() =>
								v.listensTo === 'notion' && !v.filters.database
									? p.edit(restore(p, v))
									: void command(p, v, v.paused ? 'resume' : 'pause')
							}>
							{t(l, v.paused ? 'Resume (schedule)' : 'Pause')}
						</Button>
						{!v.watch && (
							<Button
								disabled={
									p.view.bot.paused ||
									(v.listensTo === 'notion' && !v.filters.database) ||
									(v.action.kind === 'post' && v.action.target === 'thread' && !v.failed)
								}
								onClick={v.lostAt ? () => p.edit(restore(p, v)) : run}>
								{t(l, v.failed ? 'Retry' : 'Run now')}
							</Button>
						)}
					</div>
				)}
				<Existing value={v} />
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
						{triggerWhen(l, v, botName(p.view.bot, l))} {v.timing?.timeZone}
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
							{!v.action.review && (
								<>
									<dt>{t(l, 'Autonomy')}</dt>
									<dd>
										{v.action.task.autonomy
											? autonomyLevelName(l, v.action.task.autonomy)
											: t(l, 'As in Settings · {level}').replace(
													'{level}',
													autonomyLevelName(l, globalAutonomy.level)
												)}
									</dd>
								</>
							)}
						</>
					) : v.action.kind === 'post' ? (
						<PostFacts action={v.action} />
					) : (
						<>
							<dt>{t(l, 'Chat')}</dt>
							<dd>
								{p.view.chats.find((chat) => chat.id === v.action.chat)?.title || t(l, 'New chat')}
							</dd>
						</>
					)}
					<dt>{t(l, 'Instructions')}</dt>
					<dd>{v.action.kind !== 'task' ? v.action.instructions : v.action.task.prompt}</dd>
				</dl>
				{!!v.rules?.length && (
					<section data-trigger-rules>
						<h3>
							{t(l, 'Your rules')} · {v.rules.length.toLocaleString(l)}
						</h3>
						{v.rules.map((rule) => (
							<div key={rule} className={s.rule} data-size="s">
								<span>{rule}</span>
								<Button
									variant="ghost"
									onClick={() =>
										void window.brigadir
											.botAction({
												kind: 'trigger',
												id: p.view.bot.id,
												trigger: v.id,
												op: 'dropRule',
												text: rule,
											})
											.catch(() => toastError(t(l, 'Could not change the rule.')))
									}>
									{t(l, 'Remove')}
								</Button>
							</div>
						))}
					</section>
				)}
				{v.pending && (
					<div className={s.notice} data-size="s">
						{t(l, 'Missed')} · {date(l, v.pending)}
						<Button onClick={() => void command(p, v, 'skip')}>{t(l, 'Skip')}</Button>
						<Button onClick={() => void command(p, v, 'catchUp')}>{t(l, 'Run once')}</Button>
					</div>
				)}
				{v.heard && (
					<section data-passed-over>
						<h3>
							{t(l, 'Passed over')} · {(v.heardCount ?? v.heard.length).toLocaleString(l)}
						</h3>
						{v.heard.map((event) => (
							<HeardLine key={event.key} event={event} value={v} />
						))}
					</section>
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
								title = r.link
									? t(l, 'Open thread')
									: r.destination
										? t(l, 'Open task')
										: r.chat
											? t(l, 'Open chat')
											: undefined;
							return (
								<RunLine
									key={r.eventKey}
									target={p.runKey === r.eventKey}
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
									reason={
										r.error === 'Queue full' || r.error === 'Slack destination unavailable'
											? t(l, r.error)
											: undefined
									}
									label={t(
										l,
										bad && v.action.kind === 'post'
											? 'Could not post to Slack.'
											: r.link || (r.post && r.outcome === 'Completed')
												? 'Post to Slack'
												: r.outcome === 'Completed'
													? r.destination
														? 'Started a task'
														: 'Replied in chat'
													: r.outcome
									)}
									bad={bad}
									title={title}
									open={
										r.link
											? () => void window.brigadir.openWebLink(r.link!)
											: r.destination
												? () => p.onOpenTask(r.destination!)
												: r.chat
													? () => p.onOpenChat(r.chat!)
													: undefined
									}
									tail={
										bad ? (
											<Button
												size="s"
												onClick={
													r.post || r.retry
														? () =>
																void window.brigadir
																	.botAction({
																		kind: 'trigger',
																		id: p.view.bot.id,
																		trigger: v.id,
																		op: 'retryPost',
																		key: r.eventKey,
																	})
																	.catch(() => toastError(t(l, 'Could not post to Slack.')))
														: run
												}>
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
							{t(l, loading ? 'Loading' : 'Show more')}
						</Button>
					</div>
				)}
			</div>
		</div>
	);
}
type Options = ComponentProps<typeof Popup>['options'];
function searchProps(l: Locale) {
	return { placeholder: t(l, 'Search'), empty: t(l, 'No matches'), clear: t(l, 'Clear the field') };
}
function Choices({
	label,
	add,
	options,
	value,
	change,
	custom,
}: {
	label: MessageKey;
	add: MessageKey;
	options: Options;
	value: string | undefined;
	change(x: string): void;
	custom?: boolean;
}) {
	const { locale: l } = useTriggers();
	const chosen =
		value
			?.split(',')
			.map((x) => x.trim())
			.filter(Boolean) ?? [];
	const free = options.filter((o) => !chosen.includes(o.value));
	const title = t(l, add);
	return (
		<FormRow label={t(l, label)}>
			<div className={s.buttons} data-size="s">
				{chosen.map((x) => {
					const name = options.find((o) => o.value === x)?.label ?? x;
					return (
						<Chip
							key={x}
							tone="selected"
							aria-label={t(l, 'Remove') + ' · ' + name}
							onClick={() => change(chosen.filter((y) => y !== x).join(','))}>
							<Glyph name="close" size={9} />
							{name}
						</Chip>
					);
				})}
				<Popup
					chip
					align="end"
					label={title}
					header={{ title, locale: l }}
					icon={<Glyph name="plus" size={12} />}
					search={searchProps(l)}
					value=""
					displayValue={title}
					options={
						custom ? [...free, { value: '', label: t(l, 'Use GitHub name'), always: true }] : free
					}
					onChange={(option, query) => {
						const next = option || query.trim().replace(/^@/, '');
						if (next && !chosen.includes(next) && (option || /^[a-z0-9-]+$/i.test(next)))
							change([...chosen, next].join(','));
					}}
				/>
			</div>
		</FormRow>
	);
}
const standardEmoji = [
	'eyes',
	'eye',
	'eyeglasses',
	'eye-in-speech-bubble',
	'white_check_mark',
	'heavy_check_mark',
	'+1',
	'-1',
	'thumbsup',
	'thumbsdown',
	'rocket',
	'tada',
	'fire',
	'heart',
	'star',
	'ok_hand',
	'pray',
	'raised_hands',
	'clap',
	'wave',
	'smile',
	'grinning',
	'laughing',
	'joy',
	'thinking_face',
	'sunglasses',
	'bug',
	'warning',
	'x',
	'no_entry',
	'rotating_light',
	'hourglass',
	'clock1',
	'memo',
	'speech_balloon',
	'bell',
	'pushpin',
	'mag',
	'question',
	'exclamation',
	'100',
	'sparkles',
	'zap',
	'bulb',
	'construction',
	'ship',
	'checkered_flag',
	'large_green_circle',
	'red_circle',
];
function EmojiField({
	names,
	value,
	change,
}: {
	names: string[];
	value: string;
	change(x: string): void;
}) {
	const { locale: l } = useTriggers(),
		title = t(l, 'Emoji');
	const selected = value.replace(/^:|:$/g, '');
	const choices = Array.from(new Set([...standardEmoji, ...names, selected])).filter(Boolean);
	return (
		<FormRow label={title}>
			<Popup
				filled
				label={title}
				header={{ title, locale: l }}
				value={selected}
				search={searchProps(l)}
				options={[
					{ value: '', label: t(l, 'Any emoji') },
					...choices.map((value) => ({ value, label: ':' + value + ':' })),
					{ value: 'custom-name:', always: true, label: t(l, 'Use emoji name') },
				]}
				onChange={(x, q) => {
					if (x !== 'custom-name:') change(x);
					else if (/^:?[\w+-]+:?$/.test(q.trim())) change(q.trim().replace(/^:|:$/g, ''));
				}}
			/>
		</FormRow>
	);
}
function Field({
	label,
	value,
	options,
	change,
	under,
	searchable,
	leave,
	icon,
}: {
	label: MessageKey;
	value: string;
	options: Options;
	change(value: string): void;
	under?: ReactNode;
	searchable?: boolean;
	leave?(): void;
	icon?: ReactNode;
}) {
	const opened = useRef(false);
	const { locale } = useTriggers(),
		title = t(locale, label);
	return (
		<FormRow label={title} under={under}>
			<Popup
				filled
				label={title}
				header={{
					title: options.some((o) => o.group) ? t(locale, 'GitHub events') : title,
					locale,
				}}
				menuWidth={274}
				onOpenChange={(open) => {
					if (!open && opened.current) leave?.();
					opened.current = open;
				}}
				{...(searchable
					? {
							search: searchProps(locale),
							displayValue:
								options.find((o) => o.value === value)?.label ?? (value || t(locale, 'Search')),
						}
					: {})}
				{...(options.some((o) => o.group)
					? {
							groups: {
								PR: { label: t(locale, 'PR') },
								CI: { label: t(locale, 'CI') },
								Review: { label: t(locale, 'Review') },
								Issues: { label: t(locale, 'Issues') },
							},
						}
					: {})}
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
	const past = usePast(v),
		issue = isIssueEvent(v.event);
	const [left, setLeft] = useState<string[]>([]);
	const touch = (key: string) => setLeft((old) => (old.includes(key) ? old : [...old, key]));
	const showError = (key: string) => left.includes(key) || left.includes('*');
	const { repos } = useContext(TriggerPRs);
	const available = repos.filter(
		(repo) =>
			repo.repository && (id === brigadirBotId || view.bot.projects.includes(repo.projectId))
	);
	const repoNames = [...new Set(available.map((repo) => repo.repository!.name))];
	const authors = [
		...new Set(
			available.flatMap((repo) =>
				repo.prs.flatMap((pr) => [
					...(pr.botAuthor ? [] : [pr.author]),
					...pr.reviewers.map((r) => r.login),
				])
			)
		),
	];
	const [directory, setDirectory] = useState<SlackDirectory | null>();
	const [attempt, retry] = useState(0);
	const directoryNeeded = view.slackReady && (v.listensTo === 'slack' || a.kind === 'post');
	useEffect(() => {
		let live = true;
		setDirectory(undefined);
		if (directoryNeeded)
			void window.brigadir.botAction({ kind: 'slackDirectory', id }).then(
				(result) => {
					if (live) setDirectory((result as SlackDirectory) ?? null);
				},
				() => {
					if (live) setDirectory(null);
				}
			);
		return () => {
			live = false;
		};
	}, [directoryNeeded, id, attempt]);
	const [saved, setSaved] = useState(false),
		[provider, setProvider] = useState<'codex' | 'claude'>(view.bot.agent?.provider ?? 'codex');
	const [crews, setCrews] = useState<Options>([]),
		[lists, setLists] = useState<Options>([]);
	const projects = p.projects
		.filter((project) => id === brigadirBotId || view.bot.projects.includes(project.id))
		.map((project) => ({ value: project.id, label: project.name }));
	const conflictWith = v.draft && conflict(p, v);
	const missing = a.kind === 'task' && botLeave(view.bot, 'tasks') === 'never';
	const text = a.kind === 'task' ? a.task.prompt : a.instructions;
	const key = localKey(id, v.id);
	const project = a.kind === 'task' ? a.project : '';
	const launch = a.kind === 'task' ? a.task.launch : undefined;
	const globalAutonomy = useWorkspace((state) => state.appearance.autonomy) ?? autonomyFallback;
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
		placeholder?: string,
		error?: string
	) => (
		<FormRow label={t(l, label)} under={showError(label) ? error : undefined}>
			<TextInput
				{...(placeholder ? { placeholder } : {})}
				aria-label={t(l, label)}
				onBlur={() => touch(label)}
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
				<LiveRule value={v} past={past} />
				<div className={s.name} data-size="m">
					<TextInput
						autoFocus
						maxLength={120}
						placeholder={t(l, 'Trigger name')}
						aria-label={t(l, 'Trigger name')}
						value={v.name}
						onBlur={() => touch('name')}
						onChange={(e) => patch({ name: e.target.value })}
					/>
					{showError('name') && !v.name.trim() && <small>{t(l, 'Enter a name.')}</small>}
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
					}))}
					change={(source) => {
						if (source === v.listensTo) return;
						p.setInvalid(false);
						const { timing: old, ...rest } = v;
						p.edit({
							...rest,
							...(a.kind === 'post' && a.target === 'thread'
								? { action: { ...a, target: 'channel' as const } }
								: {}),
							filters: {},
							runOnce: false,
							...(source === 'schedule'
								? { listensTo: 'schedule', event: 'Repeat', timing: defaultTriggerTiming(a.kind) }
								: source === 'github'
									? { listensTo: 'github', event: 'PR opened' }
									: source === 'notion'
										? { listensTo: 'notion', event: 'New page' }
										: source === 'slack'
											? { listensTo: 'slack', event: 'Bot mentioned' }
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
				) : v.listensTo === 'notion' ? (
					<>
						<NotionPicker
							locale={l}
							value={v.filters.database ?? ''}
							change={(database) => patch({ filters: { database } })}>
							{(db) => {
								const f = v.filters;
								const propertyOptions = db.properties.map((value) => ({ value, label: value }));
								const none = { value: '', label: t(l, 'All') };
								return (
									<>
										<Field
											label="Event"
											value={v.event}
											options={notionEvents.map((value) => ({
												value,
												label: t(l, value).replace('{bot}', botName(view.bot, l)),
											}))}
											change={(event) =>
												patch({ event: event as Trigger['event'], filters: { database: db.id } })
											}
										/>
										{v.event === 'Status changed to' && (
											<Field
												label="Status"
												value={JSON.stringify([f.property, f.status])}
												options={db.statuses.flatMap((s) =>
													s.values.map((value) => ({
														value: JSON.stringify([s.property, value]),
														label: s.property + ' · ' + value,
													}))
												)}
												change={(value) => {
													const [property, status] = JSON.parse(value);
													patch({ filters: { ...f, property, status } });
												}}
											/>
										)}
										{v.event === 'Property changed' && (
											<Field
												label="Property"
												value={f.property ?? ''}
												options={propertyOptions}
												change={(value) => filter('property', value)}
											/>
										)}
										{v.event.startsWith('Assigned') &&
											input(
												'Person',
												f.assignee ?? '',
												(x) => filter('assignee', x),
												v.event === 'Assigned to {bot}'
													? botName(view.bot, l)
													: t(l, 'Notion user ID or name')
											)}
										<Field
											label="Property values"
											value={f.filterProperty ?? ''}
											options={[none, ...propertyOptions]}
											change={(value) => {
												const { filterProperty, value: old, ...rest } = f;
												patch({ filters: value ? { ...rest, filterProperty: value } : rest });
											}}
										/>
										{f.filterProperty && input('Value', f.value ?? '', (x) => filter('value', x))}
									</>
								);
							}}
						</NotionPicker>
					</>
				) : v.listensTo === 'github' ? (
					<>
						<Field
							label="Event"
							value={v.event}
							options={githubEvents.map((value, i) => ({
								value,
								label: t(l, value),
								group: isIssueEvent(value) ? 'Issues' : i < 6 ? 'PR' : i < 9 ? 'CI' : 'Review',
							}))}
							change={(event) => {
								const filters = { ...v.filters };
								if (isIssueEvent(event)) {
									delete filters.branch;
									delete filters.fromTasks;
								} else delete filters.label;
								patch({
									event: event as Trigger['event'],
									filters,
									// A review needs a PR: an issue starts a task.
									...(a.kind === 'task' && a.review && isIssueEvent(event)
										? {
												action: { kind: 'task', project: a.project, task: a.task, approval: 'ask' },
											}
										: {}),
								});
							}}
						/>
						<Choices
							label="Repos"
							add="Add repo"
							options={repoNames.map((value) => ({ value, label: value }))}
							value={v.filters.repo}
							change={(x) => filter('repo', x)}
						/>
						{issue ? (
							<Choices
								label="Labels"
								add="Add label"
								custom
								options={[]}
								value={v.filters.label}
								change={(x) => filter('label', x)}
							/>
						) : (
							<FormRow
								label={t(l, 'Branch')}
								under={
									<span className={s.caption}>{t(l, 'Comma-separated; * matches any part.')}</span>
								}>
								<TextInput
									aria-label={t(l, 'Branch')}
									value={v.filters.branch ?? ''}
									maxLength={512}
									onChange={(e) => filter('branch', e.target.value)}
								/>
							</FormRow>
						)}
						<Field
							label="Authors"
							value={v.filters.authorMode ?? ''}
							options={[
								{ value: '', label: t(l, 'Everyone') },
								{ value: 'only', label: t(l, 'Only these people') },
								{ value: 'except', label: t(l, 'Everyone except') },
							]}
							change={(mode) => {
								const filters = { ...v.filters };
								if (mode) filters.authorMode = mode;
								else {
									delete filters.authorMode;
									delete filters.authors;
								}
								patch({ filters });
							}}
						/>
						{v.filters.authorMode && (
							<Choices
								label="People"
								add="Add person"
								custom
								options={authors.map((value) => ({ value, label: '@' + value }))}
								value={v.filters.authors}
								change={(x) => filter('authors', x)}
							/>
						)}
						{!issue && (
							<>
								<FormRow label={t(l, 'From tasks')}>
									<span>
										<Switch
											label={t(l, 'Only PRs from Brigadir tasks')}
											checked={!!v.filters.fromTasks}
											onChange={(on) => filter('fromTasks', on ? 'yes' : '')}
										/>{' '}
										{t(l, 'Only PRs from Brigadir tasks')}
									</span>
								</FormRow>
								<Preview value={v} />
							</>
						)}
					</>
				) : v.listensTo === 'slack' ? (
					<>
						<Field
							label="Event"
							value={v.event}
							options={slackTriggerEvents.map((value) => ({ value, label: t(l, value) }))}
							change={(event) => {
								const filters = { ...v.filters };
								delete filters.emoji;
								delete filters.phrase;
								patch({ event: event as Trigger['event'], filters });
							}}
						/>
						{v.event === 'Reaction added' && (
							<EmojiField
								names={directory?.emoji ?? []}
								value={v.filters.emoji ?? ''}
								change={(x) => filter('emoji', x)}
							/>
						)}
						{v.event === 'Message contains' &&
							input(
								'Phrase',
								v.filters.phrase ?? '',
								(x) => filter('phrase', x),
								undefined,
								v.filters.phrase?.trim() ? undefined : t(l, 'Message contains')
							)}
						<Field
							searchable
							label="Channel"
							value={v.filters.channel ?? ''}
							options={[{ value: '', label: t(l, 'Any channel') }, ...(directory?.channels ?? [])]}
							change={(x) => filter('channel', x)}
						/>
						<Choices
							label="People"
							add="Add person"
							options={directory?.people ?? []}
							value={v.filters.people}
							change={(x) => filter('people', x)}
						/>
					</>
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
						<Choices
							label="Projects"
							add="Add project"
							options={projects}
							value={v.filters.project}
							change={(x) => filter('project', x)}
						/>
						{v.event === 'New note with tag' ? (
							input(
								'Tag',
								v.filters.tag ?? '',
								(value) => filter('tag', value.replace(/^#/, '')),
								undefined,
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
						{ value: 'post', label: t(l, 'Post to Slack') },
					]}
					change={(kind) => {
						if (kind !== a.kind)
							patch({
								...(kind === 'post' && v.timing ? { timing: { ...v.timing, missed: 'ask' } } : {}),
								action:
									kind === 'post'
										? {
												kind: 'post',
												target: v.listensTo === 'slack' ? 'thread' : 'channel',
												instructions: text,
												approval: 'ask',
											}
										: kind === 'reply'
											? { kind: 'reply', chat, instructions: text }
											: {
													kind: 'task',
													project: v.filters.project?.split(',')[0] ?? projects[0]?.value ?? '',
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
				<ReactionWarning value={v} />
				{directoryNeeded &&
					!directory &&
					(directory === null ? (
						<div className={s.notice} data-size="s">
							{t(l, 'Could not load Slack channels and people.')}
							<Button onClick={() => retry((x) => x + 1)}>{t(l, 'Retry')}</Button>
						</div>
					) : (
						<small>{t(l, 'Loading')}</small>
					))}
				{missingSlack(view, v) && <small role="alert">{t(l, 'Connect Slack first')}</small>}
				{a.kind === 'post' ? (
					<>
						<Field
							label="Where"
							value={a.target}
							options={[
								{ value: 'channel', label: t(l, 'Channel') },
								{ value: 'dm', label: t(l, 'Direct message') },
								...(v.listensTo === 'slack'
									? [{ value: 'thread', label: t(l, 'In the thread') }]
									: []),
							]}
							change={(target) =>
								patch({ action: { ...a, target: target as typeof a.target, channel: '' } })
							}
						/>
						{a.target !== 'thread' && (
							<Field
								searchable
								label={a.target === 'dm' ? 'Direct message' : 'Channel'}
								value={a.channel ?? ''}
								options={(a.target === 'dm' ? directory?.people : directory?.channels) ?? []}
								change={(channel) => patch({ action: { ...a, channel } })}
							/>
						)}
						<Field
							label="Approval"
							value={a.approval}
							options={[
								{ value: 'ask', label: t(l, 'Ask before posting') },
								{
									value: 'post',
									label: t(l, 'Post without asking'),
								},
							]}
							change={(value) =>
								patch({ action: { ...a, approval: value === 'post' ? 'post' : 'ask' } })
							}
							under={
								botLeave(view.bot, postAct(a)) === 'never'
									? t(l, 'Not allowed on the Trust tab.')
									: a.approval === 'post' && botLeave(view.bot, postAct(a)) === 'ask'
										? t(l, 'Asks first because of the Trust tab.')
										: null
							}
						/>
					</>
				) : a.kind === 'reply' ? (
					<Field
						label="Chat"
						value={a.chat}
						change={(chat) => patch({ action: { ...a, chat } })}
						options={[
							...view.chats.map((c) => ({ value: c.id, label: c.title || t(l, 'New chat') })),
							{ value: 'first', label: t(l, 'First chat') },
						]}
					/>
				) : a.review ? (
					<Button onClick={() => useWorkspace.getState().openBot(view.bot.id, null, 'settings')}>
						{t(l, 'Review settings')}
					</Button>
				) : (
					<>
						<Field
							label="Project"
							leave={() => touch('Project')}
							value={a.project}
							options={projects}
							change={(project) => {
								const { launch, ...task } = a.task;
								patch({ action: { ...a, project, task } });
							}}
							under={
								showError('Project') && !projects.some((item) => item.value === a.project)
									? t(l, 'Choose project')
									: null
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
						{!a.review && a.task.transport === 'gui' && (
							<Field
								label="Autonomy"
								value={a.task.autonomy ?? 'settings'}
								icon={
									<GaugeGlyph
										size={14}
										share={autonomyGaugeShare(
											a.task.autonomy ?? globalAutonomy.level,
											globalAutonomy.custom
										)}
									/>
								}
								options={[
									{
										value: 'settings',
										label: t(l, 'As in Settings · {level}').replace(
											'{level}',
											autonomyLevelName(l, globalAutonomy.level)
										),
									},
									...autonomyChoices(globalAutonomy.custom).map((level) => ({
										value: level,
										label: autonomyLevelName(l, level),
									})),
								]}
								change={(value) => {
									const { autonomy, ...task } = a.task;
									patch({
										action: {
											...a,
											task: isAutonomyLevel(value) ? { ...task, autonomy: value } : task,
										},
									});
								}}
							/>
						)}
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
				{!(a.kind === 'task' && a.review) && (
					<label className={s.name}>
						{t(l, 'Instructions')}
						<TextArea
							layout="compact"
							rows={3}
							maxLength={8000}
							value={text}
							onBlur={() => touch('instructions')}
							onChange={(e) =>
								patch({
									action:
										a.kind !== 'task'
											? { ...a, instructions: e.target.value }
											: { ...a, task: { ...a.task, prompt: e.target.value } },
								})
							}
						/>
						{showError('instructions') && !text.trim() && (
							<small>{t(l, 'Enter instructions.')}</small>
						)}
					</label>
				)}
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
				<Past value={v} past={past} />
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
					disabled={p.pending}
					onClick={() => {
						touch('*');
						if (enabled) void p.save(v, !!conflictWith);
					}}>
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
				glyph="tasks"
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
								<Button onClick={() => setMode('send')}>{t(l, 'Send to task')}</Button>
								<Button onClick={() => setMode('another')}>{t(l, 'Start another task')}</Button>
							</>
						)}
					</div>
				}>
				{card.title}
				{mode === 'send' && (
					<TextArea
						autoFocus
						aria-label={t(l, 'Send to task')}
						value={text}
						onChange={(e) => setText(e.target.value)}
					/>
				)}
				{mode === 'another' && <p>{t(l, 'Start another task?')}</p>}
			</ChatCard>
		);
	}
	const saved = view.triggers?.find((v) => v.id === card.id);
	if (!saved || saved.declined || p.declined === card.id)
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
				title={[
					t(l, 'Trigger created'),
					saved.name,
					triggerWhen(l, saved, botName(view.bot, l)),
				].join(' · ')}
				aside={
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
			glyph={glyphs[v.listensTo]}
			title={t(l, 'New trigger')}
			aside={<Tag>{t(l, 'Draft')}</Tag>}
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
				<dd>{isTrigger(v) ? triggerWhen(l, v, botName(p.view.bot, l)) : t(l, 'Draft')}</dd>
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
				{missingSlack(view, v) && <dd>{t(l, 'Connect Slack first')}</dd>}
				{a.kind === 'post' && <PostFacts action={a} />}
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
function PostFacts({ action: a }: { action: Extract<TriggerAction, { kind: 'post' }> }) {
	const { locale: l } = useTriggers();
	return (
		<>
			<dt>{t(l, 'Channel')}</dt>
			<dd>{a.target === 'thread' ? t(l, 'In the thread') : a.channel}</dd>
			<dt>{t(l, 'Approval')}</dt>
			<dd>{t(l, a.approval === 'ask' ? 'Ask before posting' : 'Post without asking')}</dd>
		</>
	);
}
function Preview({ value: v }: { value: Trigger }) {
	const { repos, tasks, loaded } = useContext(TriggerPRs);
	const {
		locale,
		view: { bot },
	} = useTriggers();
	if (!loaded) return null;
	const matched = new Map<string, number>();
	for (const list of repos) {
		if (
			!list.repository ||
			list.error ||
			(bot.id !== brigadirBotId && !bot.projects.includes(list.projectId)) ||
			(v.filters.project && v.filters.project !== list.projectId)
		)
			continue;
		const reviewing = v.action.kind === 'task' && v.action.review && bot.template === 'prReviewer';
		const settings = reviewerSettings(bot);
		for (const pr of list.prs) {
			const mine = tasks.some(
				(task) =>
					task.projectId === list.projectId &&
					(!reviewing || !task.archived) &&
					Object.values(task.pullRequests ?? {}).some((p) => p.url === pr.url)
			);
			if (
				isOpenPR(pr) &&
				(!reviewing || takesPR(settings, pr, mine)) &&
				githubMatches(
					v.filters,
					list.repository.name.toLowerCase(),
					pr,
					mine,
					!!reviewing && settings.includeBots
				)
			)
				matched.set(pr.url, pr.number);
		}
	}
	return (
		<div className={s.notice}>
			<Glyph name="github" size={14} />
			{matchingPRCount(locale, matched.size)}
			<small>
				{[...matched.values()]
					.slice(0, 5)
					.map((n) => '#' + n)
					.join(' · ')}
			</small>
		</div>
	);
}
function Existing({ value: v }: { value: TriggerView }) {
	const p = useTriggers(),
		l = p.locale;
	const rows = v.offers ?? [];
	const [open, setOpen] = useState(false);
	return (
		<>
			{missingSlack(p.view, v) && <small>{t(l, 'Connect Slack first')}</small>}
			<ReactionWarning value={v} />
			{v.partial && <small>{t(l, 'Some pull requests are missing')}</small>}
			{!!rows.length && (
				<div className={s.notice} data-size="s">
					<Button aria-expanded={open} onClick={() => setOpen(!open)}>
						{t(l, 'Review existing PRs')} · {new Intl.NumberFormat(l).format(rows.length)}
					</Button>
					<Button variant="ghost" onClick={() => void command(p, v, 'dismissExisting')}>
						{t(l, 'Dismiss')}
					</Button>
					{open &&
						rows.map((x) => (
							<Button
								key={x.url}
								variant="ghost"
								onClick={() => void window.brigadir.openWebLink(x.url)}>
								{x.repo} #{x.number}
							</Button>
						))}
				</div>
			)}
		</>
	);
}
