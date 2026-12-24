import { FindSuggestions, SuggestionRow } from './ui/SuggestionRow';
import { ReviewerRow } from './ui/ReviewerRow';
import { reviewGroups } from '@brigadir/core';
import { useEffect, useState, type ReactNode } from 'react';
import {
	offlineCopy,
	suggestionMatches,
	jointLabel,
	slackInboxCount,
	runningJoints,
	botRequests,
	botRoster,
	responsibility,
	triggerWhen,
	botCount,
	brigadirBotId,
	formatTime,
	formatDateTime,
	isBotActivity,
	botWork,
	relativeAge,
	t,
	type AgentTask,
	type BotActivity,
	type BotView,
	type BotsState,
	type Locale,
	type MessageKey,
	type OverviewSection,
	type Project,
	type TaskKey,
} from '@brigadir/core';
import { useWorkspace } from './store';
import { BotRequestRow } from './ui/BotRequestRow';
import { Button, StatusGlyph } from './ui/Controls';
import { FoldButton } from './ui/FoldButton';
import { Banner } from './ui/Banner';
import { EmptyState } from './ui/EmptyState';
import { ScreenHead } from './ui/ScreenHead';
import { TitlebarTools } from './ProjectBoard';
import { SkeletonRows } from './ui/Loading';
import { Glyph } from './ui/Glyph';
import { JointIcon, BotIcon } from './ui/ProjectIcon';
import { toastError } from './ui/Toast';
import { statusLabels } from './task-line';
import { botName } from './bots-data';
import { archiveTask } from './Archive';
import { RunFeedback } from './ui/RunFeedback';
import app from './App.module.css';
import s from './BotPanel.module.css';
import w from './BotWindow.module.css';

type Context = {
	locale: Locale;
	tasks: readonly AgentTask[];
	projects: readonly Project[];
	onOpenTask(key: TaskKey): void;
	onOpenChat(id: string, bot: string): void;
};
const names: Record<BotActivity['kind'], MessageKey> = {
	'started-task': 'Started a task',
	'finished-task': 'Finished a task',
	'retried-task': 'Tried the task again',
	replied: 'Replied in chat',
	failed: 'Failed',
	remembered: 'Remembered',
	posted: 'Posted a message',
	'handed-over': 'Requests handed off',
	asked: 'Asked for approval',
	checked: 'Check completed',
	skipped: 'Skipped',
};
const titles: Record<OverviewSection, MessageKey> = {
	needs: 'Needs you',
	bots: 'Bots',
	progress: 'In progress',
	activity: 'Recent activity',
	waiting: 'Waiting',
	done: 'Done today',
	suggestions: 'Suggestions',
	triggers: 'Triggers',
};

function Section({
	requestIds = [],
	action,
	locale,
	view,
	section,
	count,
	children,
}: {
	locale: Locale;
	view?: BotView | undefined;
	section: OverviewSection;
	requestIds?: string[];
	action?: ReactNode;
	count: number;
	children: ReactNode;
}) {
	const [closed, setClosed] = useState<string[] | null>(null);
	const saved = view?.bot.folded?.[section];
	const ids = section === 'needs' ? requestIds : [];
	const folded = view ? saved : closed;
	const open = !folded || ids.some((id) => !folded.includes(id));
	if (!count) return null;
	const toggle = () => {
		if (!view) {
			setClosed(open ? ids : null);
			return;
		}
		void window.brigadir
			.botAction({ kind: 'fold', id: view.bot.id, section, requests: open ? ids : null })
			.catch(() => toastError(t(locale, 'Could not change the bot.')));
	};
	return (
		<section className={s.section} data-bot-section={section}>
			<div className={s.sectionHead} data-size="s">
				<FoldButton
					tone={section === 'needs' ? 'warning' : 'section'}
					className={s.sectionTitle}
					open={open}
					onClick={toggle}>
					{t(locale, titles[section])} · {count.toLocaleString(locale)}
				</FoldButton>
				{open && action}
			</div>
			<div className={app.projectDisclosure} data-open={open} inert={!open}>
				<div>{children}</div>
			</div>
		</section>
	);
}
function Events({
	entries,
	view,
	context,
	days = false,
	feedback = false,
}: {
	entries: BotActivity[];
	view: BotView;
	context: Context;
	days?: boolean;
	/** The feed's rows carry the text of a message and what the person can do about it. */ feedback?: boolean;
}) {
	const { locale, onOpenChat, onOpenTask, projects, tasks } = context;
	const date = new Intl.DateTimeFormat(locale, { dateStyle: 'long' });
	let previous = '';
	return (
		<>
			{entries.map((entry, i) => {
				const day = date.format(new Date(entry.at));
				const heading = days && day !== previous;
				previous = day;
				const meta = view.chats.concat(view.archived).find((item) => item.id === entry.chat);
				const project = projects.find((item) => item.id === entry.task?.projectId)?.name;
				const trigger = feedback
						? view.triggers?.find((item) => item.id === entry.trigger)
						: undefined,
					run = entry.run ? trigger?.runs.find((item) => item.eventKey === entry.run) : undefined,
					task =
						feedback && entry.kind === 'started-task' && entry.trigger
							? tasks.find(
									(item) =>
										item.id === entry.task?.id &&
										item.projectId === entry.task.projectId &&
										!item.archived
								)
							: undefined;
				const handoff = entry.kind === 'handed-over';
				const detail = handoff
					? [
							entry.source === 'slack' ? t(locale, 'Slack') : t(locale, 'Chat'),
							entry.channel ? '#' + entry.channel : undefined,
							entry.outcome,
						]
							.filter(Boolean)
							.join(' · ')
					: [
							entry.kind === 'remembered'
								? meta?.title
								: (run?.post?.text.replace(/\s+/g, ' ') ?? entry.outcome),
							entry.destination ?? project,
						]
							.filter(Boolean)
							.join(' · ');
				return (
					<div key={entry.at + '-' + i} className={feedback ? s.feedRow : undefined}>
						{heading && <h4 className={s.day}>{day}</h4>}
						<button
							type="button"
							className={s.row}
							data-bot-activity={entry.kind}
							title={[detail, formatDateTime(entry.at)].filter(Boolean).join(' · ')}
							disabled={!entry.task && !meta && !entry.trigger}
							onClick={() =>
								entry.task
									? onOpenTask(entry.task)
									: meta
										? onOpenChat(meta.id, view.bot.id)
										: entry.trigger &&
											useWorkspace.getState().openBot(view.bot.id, null, 'triggers', entry.trigger)
							}>
							<Glyph
								name={
									entry.kind === 'failed'
										? 'check-fail'
										: entry.kind === 'asked'
											? 'clock'
											: 'check-pass'
								}
								size={16}
							/>
							<span className={s.copy}>
								<b>
									{handoff
										? t(locale, 'Handed a request to {bot}').replace(
												'{bot}',
												view.bot.id === brigadirBotId ? (entry.destination ?? '') : view.bot.name
											)
										: t(locale, names[entry.kind])}
								</b>
								<small>{detail}</small>
							</span>
							{(entry.task || meta) && (
								<span className={s.eventLink}>
									{t(locale, entry.task ? 'Open task' : 'Open chat')}
								</span>
							)}
							<time className={s.time} dateTime={entry.at}>
								{formatTime(entry.at)}
							</time>
						</button>
						{task && (
							<Button
								size="s"
								variant="ghost"
								onClick={() =>
									void archiveTask(task).catch(() =>
										toastError(t(locale, 'Could not archive the task.'))
									)
								}>
								{t(locale, 'Archive task')}
							</Button>
						)}
						{run && trigger && (entry.kind === 'posted' || entry.kind === 'started-task') && (
							<RunFeedback bot={view.bot.id} trigger={trigger} run={run} locale={locale} />
						)}
					</div>
				);
			})}
		</>
	);
}
function History({
	view,
	context,
	baseline = 0,
	count,
	days = false,
	feedback = false,
}: {
	view: BotView;
	context: Context;
	baseline?: number;
	count: number;
	days?: boolean;
	feedback?: boolean;
}) {
	const { locale } = context;
	const [loaded, setLoaded] = useState<BotActivity[]>([]);
	const [end, setEnd] = useState(false);
	const [loading, setLoading] = useState(false);
	// Keep already loaded pages when new events push rows out of the recent window.
	const lastRecent = Date.parse(view.activity.at(-1)?.at ?? '');
	const entries = [...view.activity, ...loaded.filter((entry) => Date.parse(entry.at) < lastRecent)]
		.filter((entry) => Date.parse(entry.at) > baseline)
		.slice(0, view.activityTotal);
	const last = entries.at(-1);
	const load = async () => {
		if (!last || loading) return;
		setLoading(true);
		try {
			const page = await window.brigadir.botAction({
				kind: 'activity',
				id: view.bot.id,
				before: Date.parse(last.at),
			});
			if (!Array.isArray(page) || !page.every(isBotActivity)) throw new Error('Invalid activity');
			setEnd(!page.length || page.some((entry) => Date.parse(entry.at) <= baseline));
			setLoaded([...entries, ...page]);
		} catch {
			toastError(t(locale, 'Could not load bots.'));
		} finally {
			setLoading(false);
		}
	};
	return (
		<>
			<Events context={context} view={view} entries={entries} days={days} feedback={feedback} />
			{!end && entries.length < count && last && (
				<div className={s.footer} data-size="s">
					<Button variant="ghost" disabled={loading} onClick={() => void load()}>
						{t(locale, loading ? 'Loading…' : 'Show more')}
					</Button>
				</div>
			)}
		</>
	);
}
function Summary({
	view,
	slot,
	context,
	baseline,
}: {
	view: BotView;
	slot: number;
	context: Context;
	baseline: number;
}) {
	const { locale } = context;
	const [open, setOpen] = useState(true);
	const at = Date.parse(view.activity[0]?.at ?? '');
	// Acknowledging the visit clears main's counts. Keep this visit's snapshot and add new arrivals.
	const [initial] = useState(() => ({ at, counts: view.sinceVisit }));
	useEffect(() => {
		if (at > (view.bot.visited ?? 0))
			void window.brigadir
				.botAction({ kind: 'visit', id: view.bot.id, at })
				.catch(() => toastError(t(locale, 'Could not change the bot.')));
	}, [at, view.bot.id, view.bot.visited, locale]);
	const counts = new Map(Object.entries(initial.counts ?? {}) as [BotActivity['kind'], number][]);
	for (const entry of view.activity) {
		if (Date.parse(entry.at) <= (initial.counts ? initial.at : baseline)) break;
		counts.set(entry.kind, (counts.get(entry.kind) ?? 0) + 1);
	}
	const count = [...counts.values()].reduce((sum, n) => sum + n, 0);
	return (
		<section className={s.summary}>
			<FoldButton leading open={open} onClick={() => setOpen(!open)}>
				<strong>
					<BotIcon bot={view.bot} size={16} slot={slot} />
					{botName(view.bot, locale)}
					<span className={s.total}>{botCount(locale, 'event', count)}</span>
				</strong>
				<small>
					{[...counts]
						.map(([kind, n]) => t(locale, names[kind]) + ' · ' + n.toLocaleString(locale))
						.join('  ·  ')}
				</small>
			</FoldButton>
			<div className={app.projectDisclosure} data-open={open} inert={!open}>
				<div className={s.events}>
					{open && (
						<History context={context} view={view} baseline={baseline} count={count} feedback />
					)}
				</div>
			</div>
		</section>
	);
}
function Work({
	bots = [],
	context,
	items,
	view,
	waiting = false,
	wide,
}: {
	context: Context;
	bots?: BotView[];
	items: ReturnType<typeof botWork>;
	view: BotView | undefined;
	waiting?: boolean;
	wide: boolean;
}) {
	const [all, setAll] = useState(false);
	const { locale, projects, onOpenTask } = context;
	const views = view ? [view] : bots;
	const joints = waiting ? [] : runningJoints(views);
	const rows = items.filter((item) => item.waiting === waiting);
	const reviews = views
		.flatMap((v) => v.reviews ?? [])
		.filter((x) => reviewGroups[x.state] === (waiting ? 'waiting' : 'progress'));
	const count = rows.length + joints.length + reviews.length;
	const limit = all || wide ? count : 3;
	return (
		<Section locale={locale} view={view} section={waiting ? 'waiting' : 'progress'} count={count}>
			{joints.slice(0, limit).map((chat) => (
				<button
					key={chat.id}
					type="button"
					className={s.row}
					onClick={() => context.onOpenChat(chat.id, view?.bot.id ?? chat.joint.members[0]!.id)}>
					<StatusGlyph status="working" size={16} />
					<JointIcon members={chat.joint.members} bots={bots} />
					<span className={s.copy}>
						<b>{chat.title}</b>
						<small>
							{jointLabel(chat.joint)} · {slackInboxCount(locale, 'message', chat.joint.count).text}
						</small>
					</span>
				</button>
			))}
			{reviews.slice(0, Math.max(0, limit - joints.length)).map((row) => (
				<ReviewerRow
					key={row.bot + row.pr.url}
					row={row}
					locale={locale}
					owner={view ? undefined : row.name}
				/>
			))}
			{rows
				.slice(0, Math.max(0, limit - joints.length - reviews.length))
				.map(({ task, view: owner }) => (
					<button
						key={task.projectId + '/' + task.id}
						type="button"
						className={s.row}
						data-bot-task={task.id}
						onClick={() => onOpenTask({ projectId: task.projectId, id: task.id })}>
						<StatusGlyph status={task.status} size={16} />
						<span className={s.copy}>
							<b>{task.title}</b>
							<small>
								{!view && (
									<>
										<BotIcon bot={owner.bot} size={14} /> {botName(owner.bot, locale)} ·{' '}
									</>
								)}
								{[
									projects.find((project) => project.id === task.projectId)?.name,
									t(locale, statusLabels[task.status]),
								]
									.filter(Boolean)
									.join(' · ')}
							</small>
						</span>
						{task.updatedAt && (
							<time className={s.time} dateTime={task.updatedAt}>
								{relativeAge(locale, task.updatedAt)}
							</time>
						)}
					</button>
				))}
			{!wide && count > 3 && (
				<div className={s.footer} data-size="s">
					<Button variant="ghost" aria-expanded={all} onClick={() => setAll(!all)}>
						{all
							? t(locale, 'Show less')
							: t(locale, 'Show all {n}').replace('{n}', count.toLocaleString(locale))}
					</Button>
				</div>
			)}
		</Section>
	);
}
function Needs({
	views,
	context,
	view,
}: {
	views: BotView[];
	view?: BotView | undefined;
	context: Context;
}) {
	const requests = botRequests(views);
	// A muted ready row stays on its own bot's Overview.
	const quiet =
		view?.reviews?.filter(
			(row) =>
				row.state === 'ready' &&
				!requests.some(
					({ request }) => request.kind === 'review' && request.row.pr.url === row.pr.url
				)
		) ?? [];
	return (
		<Section
			locale={context.locale}
			view={view}
			section="needs"
			count={requests.length + quiet.length}
			requestIds={requests.map((item) => item.request.id)}>
			{quiet.map((row) => (
				<ReviewerRow key={row.pr.url} row={row} locale={context.locale} />
			))}
			{requests.map(({ request, view: owner, slot }) => (
				<BotRequestRow
					key={request.id}
					request={request}
					locale={context.locale}
					{...(!view
						? { owner: { bot: owner.bot, slot, name: botName(owner.bot, context.locale) } }
						: {})}
					open={() => {
						if ('chat' in request) context.onOpenChat(request.chat, owner.bot.id);
						if (request.kind === 'trigger')
							useWorkspace
								.getState()
								.openBot(
									request.bot,
									null,
									request.reason === 'access' && request.key !== 'notion' ? 'settings' : 'triggers',
									request.trigger
								);
					}}
				/>
			))}
		</Section>
	);
}

function rowsFor(views: readonly BotView[], context: Context) {
	return views
		.flatMap((view) =>
			(view.suggestions ?? []).flatMap((row) => {
				const project = context.projects.find((p) => p.id === row.project);
				return project &&
					!context.tasks.some((task) => suggestionMatches(row, task.projectId, task.title))
					? [{ project, row, view }]
					: [];
			})
		)
		.sort((a, b) => b.row.at.localeCompare(a.row.at));
}
function Suggestions({
	view,
	context,
	rows,
	wide,
}: {
	view?: BotView;
	context: Context;
	rows: ReturnType<typeof rowsFor>;
	wide: boolean;
}) {
	const { locale } = context;
	const [expanded, show] = useState(false);
	const find = view && <FindSuggestions locale={locale} view={view} />;
	if (!rows.length)
		return find ? (
			<div className={s.footer} data-size="s">
				{find}
			</div>
		) : null;
	const limit = expanded || wide ? rows.length : 3;
	return (
		<Section locale={locale} view={view} section="suggestions" count={rows.length} action={find}>
			{rows.slice(0, limit).map((item) => (
				<SuggestionRow key={item.row.id} {...item} locale={locale} all={!view} />
			))}
			{limit < rows.length && (
				<div className={s.footer} data-size="s">
					<Button variant="ghost" onClick={() => show(true)}>
						{t(locale, 'Show all {n}').replace('{n}', String(rows.length))}
					</Button>
				</div>
			)}
		</Section>
	);
}
function ReturnBanners({ views, locale }: { views: BotView[]; locale: Locale }) {
	const groups = new Map<number, BotView[]>();
	for (const view of views) {
		if (!view.gap) continue;
		const group = groups.get(view.gap.at) ?? [];
		group.push(view);
		groups.set(view.gap.at, group);
	}
	return [...groups]
		.sort(([a], [b]) => b - a)
		.map(([at, group]) => <ReturnBanner key={at} views={group} locale={locale} />);
}
function ReturnBanner({ views, locale }: { views: BotView[]; locale: Locale }) {
	const [expanded, show] = useState(false);
	const gap = views.find((v) => v.gap)?.gap;
	if (!gap) return null;
	const runs = views
		.flatMap((v) => v.gap?.runs.map((run) => ({ ...run, bot: v.bot })) ?? [])
		.sort((a, b) => b.due - a.due);
	const copy = offlineCopy(locale, gap.duration, runs.length);
	return (
		<section>
			<Banner
				tone="quiet"
				wrap
				title={<b>{copy.title}</b>}
				note={[
					copy.note,
					views.some((v) => v.gap?.slack) && t(locale, 'Slack mentions may have been missed.'),
				]
					.filter(Boolean)
					.join(' ')}
				action={
					<>
						<Button disclosure aria-expanded={expanded} onClick={() => show(!expanded)}>
							{t(locale, 'Review missed runs')}
						</Button>
						<Button
							variant="ghost"
							onClick={() =>
								void window.brigadir
									.botAction({ kind: 'dismissGap', at: gap.at })
									.catch(() => toastError(t(locale, 'Could not change the bot.')))
							}>
							{t(locale, 'Dismiss (notice)')}
						</Button>
					</>
				}
			/>
			<div className={app.projectDisclosure} data-open={expanded} inert={!expanded}>
				<div>
					{runs.map((run) => (
						<button
							type="button"
							className={s.row}
							key={[run.bot.id, run.trigger, run.due].join('/')}
							onClick={() =>
								useWorkspace.getState().openBot(run.bot.id, null, 'triggers', run.trigger)
							}>
							<BotIcon bot={run.bot} size={16} />
							<span className={s.copy}>
								<b>{run.name}</b>
								<small>
									{botName(run.bot, locale)} · {new Date(run.due).toLocaleString(locale)}
								</small>
							</span>
						</button>
					))}
				</div>
			</div>
		</section>
	);
}
// spec/bots#overview: the same live rows and destinations as All bots, scoped to one bot.
export function BotOverview({
	onOpenSlack,
	bots,
	onOpenBot,
	view,
	wide,
	onTriggers,
	...context
}: Context & {
	bots: readonly BotView[];
	onOpenBot(id: string, chat: string | null): void;
	view: BotView;
	wide: boolean;
	onTriggers(): void;
	onOpenSlack?(): void;
}) {
	const { locale } = context;
	const [history, setHistory] = useState(false);
	const work = botWork([view], context.tasks);
	const rows = rowsFor([view], context);
	const done =
		view.reviews?.filter(
			(row) =>
				reviewGroups[row.state] === 'done' &&
				new Date(row.at).toDateString() === new Date().toDateString()
		) ?? [];
	const triggers = (view.triggers ?? []).filter((v) => !v.paused && !v.completed && !v.draft);
	const upcoming = triggers
		.filter((item) => !item.failed)
		.sort((a, b) => (a.next ?? '~').localeCompare(b.next ?? '~'))
		.slice(0, 2);
	const roster =
		view.bot.id === brigadirBotId ? bots.filter((item) => item.bot.id !== brigadirBotId) : [];
	if (
		!view.gap &&
		!rows.length &&
		!view.invalidSupervision &&
		!view.missingCustomize &&
		!roster.length &&
		!work.length &&
		!done.length &&
		!view.reviews?.some((row) => reviewGroups[row.state] !== 'done') &&
		!runningJoints([view]).length &&
		!view.activity.length &&
		!view.requests?.length &&
		!triggers.length
	)
		return (
			<>
				<EmptyState glyph="bots" title={t(locale, 'Nothing here yet')} />
				<Suggestions view={view} context={context} rows={rows} wide={wide} />
			</>
		);
	return (
		<>
			<ReturnBanner views={[view]} locale={locale} />
			<Needs context={context} view={view} views={[view]} />
			{(view.bot.paused ||
				triggers.some((v) => !!v.lostAt || v.runs[0]?.outcome === 'Access lost')) && (
				<div className={s.day}>{t(locale, view.bot.paused ? 'Paused' : 'Access lost')}</div>
			)}
			{view.invalidSupervision && (
				<Banner tone="warning" size="s" title={t(locale, "Couldn't read a supervision record")} />
			)}
			{view.missingCustomize && (
				<Banner
					tone="warning"
					size="s"
					title={t(
						locale,
						'Add chat:write.customize to Brigadir’s bot scopes and reinstall the Slack app to show bot names and icons.'
					)}
					action={onOpenSlack && <Button onClick={onOpenSlack}>{t(locale, 'Open setup')}</Button>}
				/>
			)}
			<Section locale={locale} view={view} section="bots" count={roster.length}>
				{roster.map((item) => {
					const { bot } = item;
					const info = botRoster([item], context.projects, context.tasks)[0]!;
					const current = info.running[0];
					const status = bot.paused
						? t(locale, 'Paused')
						: (item.requests?.[0]?.title ??
							item.answering ??
							(current
								? current.status === 'working'
									? current.title
									: t(locale, statusLabels[current.status]) + ' · ' + current.title
								: info.next
									? t(locale, 'Idle · next run {time}').replace(
											'{time}',
											new Date(info.next)
												.toLocaleTimeString(locale, {
													hour: 'numeric',
													minute: '2-digit',
													hourCycle: 'h23',
												})
												.replace(/^0(?=\d:)/, '')
										)
									: t(locale, 'Idle')));
					const duty = responsibility(info),
						reach = t(locale, bot.slack.mode === 'own' ? 'Own Slack app' : 'Through Brigadir'),
						summary = [duty, reach].filter(Boolean).join(' · ');
					return (
						<button
							key={bot.id}
							type="button"
							className={s.row}
							onClick={() => onOpenBot(bot.id, item.chats[0]?.id ?? null)}>
							<BotIcon bot={bot} size={20} slot={bots.indexOf(item)} />
							<span className={s.copy} data-roster={info.state}>
								<b>{botName(bot, locale)}</b>
								<small title={status}>
									<Glyph
										name={
											bot.paused
												? 'pause'
												: item.requests?.length
													? 'agent-permission'
													: info.state === 'active'
														? 'agent-spinner'
														: 'clock'
										}
										size={12}
									/>
									{status}
								</small>
								<small title={summary} data-roster-line>
									{duty && <span>{duty}</span>}
									{duty && ' · '}
									<span>{reach}</span>
								</small>
							</span>
						</button>
					);
				})}
			</Section>
			<Section
				locale={locale}
				view={view}
				section="activity"
				action={
					<Button
						appearance="primary"
						variant="ghost"
						aria-expanded={history}
						onClick={() => setHistory(!history)}>
						{t(locale, history ? 'Show less' : 'View all')}
					</Button>
				}
				count={view.activityTotal ?? view.activity.length}>
				{history || wide ? (
					<History
						key={view.bot.id}
						context={context}
						view={view}
						days={history}
						count={view.activityTotal ?? view.activity.length}
					/>
				) : (
					<Events context={context} view={view} entries={view.activity.slice(0, 3)} />
				)}
			</Section>
			<Work bots={[...bots]} context={context} view={view} items={work} wide={wide} />
			<Work context={context} view={view} items={work} wide={wide} waiting />
			<Suggestions view={view} context={context} rows={rows} wide={wide} />
			<Section view={view} locale={locale} section="done" count={done.length}>
				{done.map((row) => (
					<ReviewerRow key={row.pr.url} row={row} locale={locale} />
				))}
			</Section>
			<Section
				locale={locale}
				view={view}
				section="triggers"
				count={triggers.length}
				action={
					<Button appearance="primary" variant="ghost" onClick={onTriggers}>
						{t(locale, 'View all')}
					</Button>
				}>
				{[...triggers.filter((item) => item.failed), ...upcoming].map((trigger) => (
					<button
						type="button"
						key={trigger.id}
						className={s.row}
						data-bot-activity={trigger.failed ? 'failed' : undefined}
						onClick={() =>
							useWorkspace.getState().openBot(view.bot.id, null, 'triggers', trigger.id)
						}>
						<Glyph
							name={
								trigger.failed ? 'check-fail' : trigger.listensTo === 'notion' ? 'note' : 'schedule'
							}
							size={16}
						/>
						<span className={s.copy}>
							<b>{trigger.name}</b>
							<small>
								{trigger.lostAt
									? t(locale, 'Access lost')
									: trigger.failed
										? t(locale, 'Could not run the trigger.')
										: trigger.next
											? new Date(trigger.next).toLocaleString(locale)
											: triggerWhen(locale, trigger, botName(view.bot, locale))}
							</small>
						</span>
					</button>
				))}
			</Section>
		</>
	);
}
// spec/bots#all-bots: local counts and requests, available even without a running agent.
/** spec/bots#stop-all: one press pauses every bot; `Resume bots` starts again only the ones it paused. */
function StopAll({ locale, bots }: { locale: Locale; bots: readonly BotView[] }) {
	const running = bots.some(({ bot }) => !bot.paused),
		stopped = bots.some(({ bot }) => bot.stopped);
	const act = (stop: boolean) =>
		void window.brigadir
			.botAction({ kind: 'stopAll', stop })
			.catch(() => toastError(t(locale, 'Could not change every bot.')));
	return (
		<span className={s.stopAll}>
			{stopped && <Button onClick={() => act(false)}>{t(locale, 'Resume bots')}</Button>}
			{running && (
				<Button onClick={() => act(true)}>
					<Glyph name="stop" size={12} />
					{t(locale, 'Stop all bots')}
				</Button>
			)}
		</span>
	);
}
export function AllBots({
	state,
	onSearch,
	...context
}: Context & { state: BotsState | null; onSearch(): void }) {
	const { locale } = context;
	const bots = state?.bots ?? [];
	const work = botWork(bots, context.tasks);
	// Keep this visit’s starting timestamps as main acknowledges each displayed journal.
	const [baseline] = useState(() => new Map<string, number>());
	for (const view of bots)
		if (!baseline.has(view.bot.id)) baseline.set(view.bot.id, view.bot.visited ?? 0);
	const changed = bots.filter(
		(v) => Date.parse(v.activity[0]?.at ?? '') > (baseline.get(v.bot.id) ?? 0)
	);
	const rows = rowsFor(bots, context);
	const empty =
		!rows.length &&
		!bots.some((v) => v.gap) &&
		!runningJoints(bots).length &&
		!changed.length &&
		!botRequests(bots).length &&
		!work.some((item) => !item.waiting);
	return (
		<section className={w.window} aria-label={t(locale, 'All bots')} data-bots-all-screen>
			<ScreenHead
				title={t(locale, 'All bots')}
				tools={<TitlebarTools locale={locale} onSearch={onSearch} plain />}>
				<StopAll locale={locale} bots={bots} />
			</ScreenHead>
			<div className={s.scroll}>
				<div className={s.column + ' ' + s.allColumn}>
					{!state ? (
						<SkeletonRows count={4} height={44} />
					) : empty ? (
						<EmptyState
							glyph="bots"
							title={t(locale, state.error ? 'Could not load bots.' : 'Nothing needs you')}
						/>
					) : (
						<>
							<ReturnBanners views={bots} locale={locale} />
							<Needs views={bots} context={context} />
							{!!changed.length && (
								<section>
									<h3 className={s.day}>{t(locale, 'While you were away')}</h3>
									{changed.map((view) => (
										<Summary
											key={view.bot.id}
											baseline={baseline.get(view.bot.id) ?? 0}
											view={view}
											slot={bots.indexOf(view)}
											context={context}
										/>
									))}
								</section>
							)}
							<Work bots={bots} items={work} view={undefined} context={context} wide />
							<Suggestions context={context} rows={rows} wide />
						</>
					)}
				</div>
			</div>
		</section>
	);
}
