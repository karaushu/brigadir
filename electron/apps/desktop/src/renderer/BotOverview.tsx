import { useEffect, useState, type ReactNode } from 'react';
import {
	botRequests,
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
import { BotRequestRow } from './ui/BotRequestRow';
import { Button, StatusGlyph } from './ui/Controls';
import { FoldButton } from './ui/FoldButton';
import { EmptyState } from './ui/EmptyState';
import { SkeletonRows } from './ui/Loading';
import { Glyph } from './ui/Glyph';
import { BotIcon } from './ui/ProjectIcon';
import { toastError } from './ui/Toast';
import { statusLabels } from './task-line';
import { botName } from './bots-data';
import app from './App.module.css';
import s from './BotPanel.module.css';
import w from './BotWindow.module.css';
import chat from './BrigadirChat.module.css';

type Context = {
	locale: Locale;
	tasks: readonly AgentTask[];
	projects: readonly Project[];
	onOpenTask(key: TaskKey): void;
	onOpenChat(id: string, bot: string): void;
};
const names: Record<BotActivity['kind'], MessageKey> = {
	'started-task': 'Started a task',
	replied: 'Replied in chat',
	failed: 'Failed',
	remembered: 'Remembered',
	posted: 'Posted a message',
	'handed-over': 'Handed over',
	checked: 'Check completed',
	skipped: 'Skipped',
};
const titles: Record<OverviewSection, MessageKey> = {
	needs: 'Needs you',
	progress: 'In progress',
	activity: 'Recent activity',
	waiting: 'Waiting',
	triggers: 'Triggers',
};

function Section({
	requestIds = [],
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
			<FoldButton className={s.sectionTitle} open={open} onClick={toggle}>
				{t(locale, titles[section])} · {count.toLocaleString(locale)}
			</FoldButton>
			<div className={app.projectDisclosure} data-open={open} inert={!open}>
				<div>{children}</div>
			</div>
		</section>
	);
}
function More({
	locale,
	all,
	setAll,
	count,
}: {
	locale: Locale;
	all: boolean;
	setAll(value: boolean): void;
	count?: number;
}) {
	return (
		<div className={s.footer} data-size="s">
			<Button variant="ghost" aria-expanded={all} onClick={() => setAll(!all)}>
				{all
					? t(locale, 'Show less')
					: count
						? t(locale, 'Show all {n}').replace('{n}', count.toLocaleString(locale))
						: t(locale, 'View all')}
			</Button>
		</div>
	);
}
function Events({
	entries,
	view,
	context,
	days = false,
}: {
	entries: BotActivity[];
	view: BotView;
	context: Context;
	days?: boolean;
}) {
	const { locale, onOpenChat, onOpenTask, projects } = context;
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
				const detail = [
					entry.kind === 'remembered' ? meta?.title : entry.outcome,
					entry.destination ?? project,
				]
					.filter(Boolean)
					.join(' · ');
				return (
					<div key={entry.at + '-' + i}>
						{heading && <h4 className={s.day}>{day}</h4>}
						<button
							type="button"
							className={s.row}
							data-bot-activity={entry.kind}
							title={detail}
							disabled={!entry.task && !meta}
							onClick={() =>
								entry.task ? onOpenTask(entry.task) : meta && onOpenChat(meta.id, view.bot.id)
							}>
							<Glyph
								name={
									entry.kind === 'failed'
										? 'check-fail'
										: entry.kind === 'remembered'
											? 'brain'
											: entry.kind === 'replied'
												? 'bubble'
												: 'check-pass'
								}
								size={14}
							/>
							<span className={s.copy}>
								<b>{t(locale, names[entry.kind])}</b>
								<small>{detail}</small>
							</span>
							<time className={s.time} dateTime={entry.at}>
								{relativeAge(locale, entry.at)}
							</time>
						</button>
					</div>
				);
			})}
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
	const [open, setOpen] = useState(false);
	const count = view.activity.length;
	useEffect(() => {
		if (count > (view.bot.visited ?? 0))
			void window.brigadir
				.botAction({ kind: 'visit', id: view.bot.id, count })
				.catch(() => toastError(t(locale, 'Could not change the bot.')));
	}, [count, view.bot.id]);
	if (count <= baseline) return null;
	const entries = view.activity.slice(0, count - baseline);
	const counts = new Map<BotActivity['kind'], number>();
	for (const entry of entries) counts.set(entry.kind, (counts.get(entry.kind) ?? 0) + 1);
	return (
		<section className={s.summary}>
			<FoldButton open={open} onClick={() => setOpen(!open)}>
				<strong>
					<BotIcon bot={view.bot} size={16} slot={slot} />
					{botName(view.bot, locale)}
				</strong>
				<small>
					{[...counts]
						.map(([kind, n]) => t(locale, names[kind]) + ' · ' + n.toLocaleString(locale))
						.join('  ·  ')}
				</small>
			</FoldButton>
			<div className={app.projectDisclosure} data-open={open} inert={!open}>
				<div>{open && <Events context={context} entries={entries} view={view} />}</div>
			</div>
		</section>
	);
}
function Work({
	context,
	items,
	view,
	waiting = false,
	wide,
}: {
	context: Context;
	items: ReturnType<typeof botWork>;
	view: BotView | undefined;
	waiting?: boolean;
	wide: boolean;
}) {
	const [all, setAll] = useState(false);
	const { locale, projects, onOpenTask } = context;
	const rows = items.filter((item) => item.waiting === waiting);
	return (
		<Section
			locale={locale}
			view={view}
			section={waiting ? 'waiting' : 'progress'}
			count={rows.length}>
			{rows.slice(0, all || wide ? undefined : 3).map(({ task, view: owner }) => (
				<button
					key={task.projectId + '/' + task.id}
					type="button"
					className={s.row}
					data-bot-task={task.id}
					onClick={() => onOpenTask({ projectId: task.projectId, id: task.id })}>
					<StatusGlyph status={task.status} size={14} />
					<span className={s.copy}>
						<b>{task.title}</b>
						<small>
							{[
								!view && botName(owner.bot, locale),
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
			{!wide && rows.length > 3 && (
				<More locale={locale} count={rows.length} all={all} setAll={setAll} />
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
	return (
		<Section
			locale={context.locale}
			view={view}
			section="needs"
			count={requests.length}
			requestIds={requests.map((item) => item.request.id)}>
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
					}}
				/>
			))}
		</Section>
	);
}

// spec/bots#overview: the same live rows and destinations as All bots, scoped to one bot.
export function BotOverview({
	view,
	wide,
	onTriggers,
	...context
}: Context & { view: BotView; wide: boolean; onTriggers(): void }) {
	const { locale } = context;
	const [history, setHistory] = useState(false);
	const work = botWork([view], context.tasks);
	const triggers = view.triggers ?? [];
	const upcoming = triggers
		.filter((item) => !item.failed && item.next)
		.sort((a, b) => a.next!.localeCompare(b.next!))
		.slice(0, 2);
	if (!view.activity.length && !view.requests?.length && !triggers.length)
		return <EmptyState glyph="bots" title={t(locale, 'Nothing here yet')} />;
	return (
		<>
			<Needs context={context} view={view} views={[view]} />
			<Section locale={locale} view={view} section="activity" count={view.activity.length}>
				<Events
					context={context}
					view={view}
					entries={history ? view.activity : view.activity.slice(0, 3)}
					days={history}
				/>
				<More locale={locale} all={history} setAll={setHistory} />
			</Section>
			<Work context={context} view={view} items={work} wide={wide} />
			<Work context={context} view={view} items={work} wide={wide} waiting />
			<Section locale={locale} view={view} section="triggers" count={triggers.length}>
				{[...triggers.filter((item) => item.failed), ...upcoming].map((trigger) => (
					<button type="button" key={trigger.id} className={s.row} onClick={onTriggers}>
						<Glyph name={trigger.failed ? 'check-fail' : 'schedule'} size={14} />
						{trigger.name}
					</button>
				))}
				<div className={s.footer} data-size="s">
					<Button variant="ghost" onClick={onTriggers}>
						{t(locale, 'View all')}
					</Button>
				</div>
			</Section>
		</>
	);
}
// spec/bots#all-bots: local counts and requests, available even without a running agent.
export function AllBots({ state, ...context }: Context & { state: BotsState | null }) {
	const { locale } = context;
	const bots = state?.bots ?? [];
	const work = botWork(bots, context.tasks);
	// Keep this visit’s starting counts as main acknowledges each displayed journal.
	const [baseline] = useState(() => new Map<string, number>());
	for (const view of bots)
		if (!baseline.has(view.bot.id)) baseline.set(view.bot.id, view.bot.visited ?? 0);
	const changed = bots.filter((v) => v.activity.length > (baseline.get(v.bot.id) ?? 0));
	const empty = !changed.length && !botRequests(bots).length && !work.some((item) => !item.waiting);
	return (
		<section className={w.window} aria-label={t(locale, 'All bots')} data-bots-all-screen>
			<header className={chat.head} data-size="m">
				<Glyph name="bots" size={16} />
				<span className={chat.titles}>
					<strong>{t(locale, 'All bots')}</strong>
				</span>
			</header>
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
							<Needs views={bots} context={context} />
							{!!changed.length && (
								<section>
									<h3 className={s.day}>{t(locale, 'Since your last visit')}</h3>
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
							<Work items={work} view={undefined} context={context} wide />
						</>
					)}
				</div>
			</div>
		</section>
	);
}
