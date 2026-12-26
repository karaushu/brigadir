import { useEffect, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';
import { create } from 'zustand';
import {
	formatSpend,
	providerName,
	spendAxis,
	t,
	tokenSpendPeriods,
	tokenSpendView,
	type AgentProvider,
	type AgentTask,
	type Locale,
	type MessageKey,
	type Project,
	type TokenSpend,
	type TokenSpendPeriod,
	type TokenSpendView,
} from '@brigadir/core';
import { Button, Popup, PopupMarks, Segments } from './ui/Controls';
import { Delayed, SkeletonText } from './ui/Loading';
import { EmptyState } from './ui/EmptyState';
import { Glyph } from './ui/Glyph';
import { ListCard, ListRow } from './ui/ListCard';
import { ScreenHead } from './ui/ScreenHead';
import { TitlebarTools } from './ProjectBoard';
import s from './TokenSpendScreen.module.css';

/** What the page shows, kept while the app runs: it opens again on the same period and project with the last figures. */
const useSpend = create<{
	spend: TokenSpend | null;
	failed: boolean;
	period: TokenSpendPeriod;
	project: string | null;
}>(() => ({ spend: null, failed: false, period: 14, project: null }));
const readSpend = () =>
	window.brigadir.readTokenSpend().then(
		(spend) => useSpend.setState({ spend, failed: false }),
		() => useSpend.setState({ failed: true })
	);

const providers = ['claude', 'codex'] as const satisfies readonly AgentProvider[];
const dayDate = (day: string) => new Date(`${day}T00:00:00Z`);
const shortDay = (locale: Locale, day: string) =>
	new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
		dayDate(day)
	);
/** Rows past the limit become one `Other` row. */
const barLimit = 6;

/** spec/agents-and-providers#token-history: how many tokens the tasks used — by day, by model, by project — and the costliest tasks. */
export function TokenSpendScreen({
	locale,
	projects,
	tasks,
	onOpenTask,
	onSearch,
}: {
	locale: Locale;
	projects: readonly Project[];
	tasks: readonly AgentTask[];
	onOpenTask(task: AgentTask): void;
	onSearch(): void;
}) {
	const { spend, failed, period, project: picked } = useSpend();
	useEffect(() => {
		void readSpend();
		const timer = setInterval(() => void readSpend(), 60_000);
		return () => clearInterval(timer);
	}, []);
	const project = projects.some((item) => item.id === picked) ? picked : null,
		view = useMemo(
			() => (spend ? tokenSpendView(spend, period, project) : null),
			[spend, period, project]
		);
	return (
		<section className={s.screen} aria-label={t(locale, 'Token usage')} data-token-spend>
			<ScreenHead
				title={t(locale, 'Token usage')}
				tools={<TitlebarTools locale={locale} onSearch={onSearch} plain />}>
				<Segments
					label={t(locale, 'Period')}
					options={tokenSpendPeriods.map((days) => ({
						value: String(days),
						label: t(locale, '{n} days').replace('{n}', String(days)),
					}))}
					value={String(period)}
					onChange={(value) => useSpend.setState({ period: Number(value) as TokenSpendPeriod })}
				/>
				<PopupMarks.Provider value>
					<Popup
						chevron
						filled
						align="end"
						label={t(locale, 'Project')}
						value={project ?? '*'}
						options={[
							{ value: '*', label: t(locale, 'All projects') },
							...projects.map((item) => ({ value: item.id, label: item.name })),
						]}
						onChange={(value) => useSpend.setState({ project: value === '*' ? null : value })}
					/>
				</PopupMarks.Provider>
			</ScreenHead>
			{!view ? (
				failed ? (
					<EmptyState glyph="gauge" title={t(locale, 'Could not read the token usage.')}>
						<Button onClick={() => void readSpend()}>{t(locale, 'Try again')}</Button>
					</EmptyState>
				) : (
					<Delayed>
						<SkeletonText lines={8} />
					</Delayed>
				)
			) : view.total === 0 ? (
				<EmptyState glyph="gauge" title={t(locale, 'No tokens used in this period')} />
			) : (
				<div className={s.page}>
					<Totals locale={locale} view={view} period={period} />
					<Days locale={locale} view={view} />
					<div className={s.cards}>
						<Card title={t(locale, 'Models')}>
							<Bars
								locale={locale}
								rows={view.models.map(({ provider, model, tokens }) => ({
									key: `${provider}/${model}`,
									lead: <Glyph name={provider === 'claude' ? 'claude' : 'openai'} size={12} />,
									name: model ?? t(locale, 'Unknown model'),
									hint: `${providerName(provider)} · ${model ?? t(locale, 'Unknown model')}`,
									series: provider,
									tokens,
								}))}
							/>
						</Card>
						{project === null && (
							<Card title={t(locale, 'Projects')}>
								<Bars
									locale={locale}
									rows={view.projects.map(({ projectId, tokens }) => {
										const name = projects.find((item) => item.id === projectId)?.name ?? projectId;
										return { key: projectId, name, hint: name, series: 'plain', tokens };
									})}
								/>
							</Card>
						)}
						<Card title={t(locale, 'Costliest tasks')}>
							{view.costliest.slice(0, 5).map((row) => {
								const task = tasks.find(
									(item) => item.id === row.taskId && item.projectId === row.projectId
								);
								if (!task) return null;
								const name = projects.find((item) => item.id === row.projectId)?.name;
								return (
									<ListRow
										key={`${row.projectId}/${row.taskId}`}
										title={task.title}
										detail={[name, shortDay(locale, row.day)].filter(Boolean).join(' · ')}
										control={<span className={s.value}>{formatSpend(locale, row.tokens)}</span>}
										open={{ label: task.title, run: () => onOpenTask(task) }}
									/>
								);
							})}
						</Card>
					</div>
				</div>
			)}
		</section>
	);
}

function Card({ title, children }: { title: string; children: ReactNode }) {
	return (
		<ListCard role="group" aria-label={title}>
			<h2 className={s.title}>{title}</h2>
			{children}
		</ListCard>
	);
}

function Totals({
	locale,
	view,
	period,
}: {
	locale: Locale;
	view: TokenSpendView;
	period: TokenSpendPeriod;
}) {
	const share = view.change === null ? null : Math.round(Math.abs(view.change) * 100),
		change: MessageKey | null =
			share === null || view.change === null
				? null
				: share === 0
					? 'the same as in the previous {d} days'
					: view.change > 0
						? '{n}% more than in the previous {d} days'
						: '{n}% less than in the previous {d} days';
	return (
		<dl className={s.totals}>
			<div>
				<dt>{t(locale, 'Total for {n} days').replace('{n}', String(period))}</dt>
				<dd>{formatSpend(locale, view.total)}</dd>
				{change && (
					<dd className={s.note}>
						{t(locale, change)
							.replace('{n}', new Intl.NumberFormat(locale).format(share!))
							.replace('{d}', String(period))}
					</dd>
				)}
			</div>
			<div>
				<dt>{t(locale, 'Average per day')}</dt>
				<dd>{formatSpend(locale, view.average)}</dd>
				{view.peak && (
					<dd className={s.note}>
						{t(locale, 'most on {day}: {n}')
							.replace('{day}', shortDay(locale, view.peak.day))
							.replace('{n}', formatSpend(locale, view.peak.tokens))}
					</dd>
				)}
			</div>
			<div>
				<dt>{t(locale, 'Tasks (count)')}</dt>
				<dd>{new Intl.NumberFormat(locale).format(view.tasks)}</dd>
				<dd className={s.note}>
					{t(locale, '{n} per task on average').replace('{n}', formatSpend(locale, view.perTask))}
				</dd>
			</div>
		</dl>
	);
}

/**
 * The days' chart: Claude below, Codex above it, one axis. The pointer or ← → pick a day and its figures stand in a tooltip; a table
 * behind the picture carries the same for a screen reader.
 */
function Days({ locale, view }: { locale: Locale; view: TokenSpendView }) {
	const [active, setActive] = useState<number | null>(null),
		{ top, step } = spendAxis(view.peak?.tokens ?? 0),
		used = providers.filter((provider) => view.days.some((day) => day[provider] > 0)),
		ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, index) => index * step),
		day = active === null ? undefined : view.days[active];
	const move = (event: KeyboardEvent) => {
		const last = view.days.length - 1,
			next =
				event.key === 'ArrowLeft'
					? Math.max(0, (active ?? last + 1) - 1)
					: event.key === 'ArrowRight'
						? Math.min(last, (active ?? -1) + 1)
						: event.key === 'Home'
							? 0
							: event.key === 'End'
								? last
								: undefined;
		if (next === undefined) return;
		event.preventDefault();
		setActive(next);
	};
	return (
		<ListCard role="group" aria-label={t(locale, 'By day')}>
			<div className={s.chartHead}>
				<h2 className={s.title}>{t(locale, 'By day')}</h2>
				{used.map((provider) => (
					<span key={provider} className={s.key}>
						<i data-series={provider} />
						{providerName(provider)}
					</span>
				))}
			</div>
			<table className={s.table}>
				<caption>{t(locale, 'By day')}</caption>
				<thead>
					<tr>
						<th scope="col">{t(locale, 'Day')}</th>
						{used.map((provider) => (
							<th key={provider} scope="col">
								{providerName(provider)}
							</th>
						))}
					</tr>
				</thead>
				<tbody>
					{view.days.map((item) => (
						<tr key={item.day}>
							<th scope="row">{shortDay(locale, item.day)}</th>
							{used.map((provider) => (
								<td key={provider}>{formatSpend(locale, item[provider])}</td>
							))}
						</tr>
					))}
				</tbody>
			</table>
			<div
				className={s.chart}
				role="img"
				aria-label={
					day
						? `${shortDay(locale, day.day)}: ${used
								.map(
									(provider) => `${providerName(provider)} ${formatSpend(locale, day[provider])}`
								)
								.join(', ')}`
						: t(locale, 'Tokens by day')
				}
				tabIndex={0}
				onKeyDown={move}
				onBlur={() => setActive(null)}
				onPointerLeave={() => setActive(null)}>
				{ticks.map((value) => (
					<div
						key={value}
						className={s.tick}
						data-base={value === 0 || undefined}
						style={{ '--at': value / top } as React.CSSProperties}>
						<span>{formatSpend(locale, value)}</span>
					</div>
				))}
				<div className={s.columns}>
					{view.days.map((item, index) => (
						<div
							key={item.day}
							className={s.column}
							data-active={active === index || undefined}
							data-day={item.day}
							onPointerEnter={() => setActive(index)}>
							<div className={s.stack}>
								{[...used]
									.reverse()
									.map(
										(provider) =>
											item[provider] > 0 && (
												<i
													key={provider}
													data-series={provider}
													style={{ height: `${(item[provider] / top) * 100}%` }}
												/>
											)
									)}
							</div>
							<span>{dayDate(item.day).getUTCDate()}</span>
						</div>
					))}
				</div>
				{day && active !== null && (
					<div
						className={s.tip}
						data-side={active < view.days.length / 2 ? 'after' : 'before'}
						style={{ '--at': (active + 0.5) / view.days.length } as React.CSSProperties}>
						<strong>{shortDay(locale, day.day)}</strong>
						{used.map((provider) => (
							<span key={provider}>
								<i data-series={provider} />
								{providerName(provider)}
								<b>{formatSpend(locale, day[provider])}</b>
							</span>
						))}
					</div>
				)}
			</div>
		</ListCard>
	);
}

type Bar = {
	key: string;
	lead?: ReactNode;
	name: string;
	hint: string;
	series: AgentProvider | 'plain';
	tokens: number;
};
/** Names with a bar each, the largest one full width. */
function Bars({ locale, rows }: { locale: Locale; rows: Bar[] }) {
	const rest = rows.length > barLimit ? rows.slice(barLimit - 1) : [],
		shown: Bar[] = rest.length
			? [
					...rows.slice(0, barLimit - 1),
					{
						key: 'other',
						name: t(locale, 'Other'),
						hint: rest.map((row) => row.hint).join(', '),
						series: 'plain',
						tokens: rest.reduce((sum, row) => sum + row.tokens, 0),
					},
				]
			: rows,
		most = Math.max(...shown.map((row) => row.tokens));
	return (
		<ul className={s.bars} data-lead={rows.some((row) => row.lead) || undefined}>
			{shown.map((row) => (
				<li key={row.key} title={row.hint}>
					<span className={s.name}>
						{row.lead}
						<span>{row.name}</span>
					</span>
					<span className={s.track} aria-hidden="true">
						<i data-series={row.series} style={{ width: `${(row.tokens / most) * 100}%` }} />
					</span>
					<span className={s.value}>{formatSpend(locale, row.tokens)}</span>
				</li>
			))}
		</ul>
	);
}
