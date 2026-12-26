import { useEffect, useMemo, useRef, useState } from 'react';
import {
	closedToday,
	reviewGroups,
	t,
	type Locale,
	type MessageKey,
	type PRQueueGroup,
	type WorkspaceSnapshot,
} from '@brigadir/core';
import { queueRowMenu, type useBoardPRs } from './ProjectPRs';
import { NewPRButton } from './NewPRButton';
import { PRQueueRow, type QueueEntry } from './PRQueueRow';
import { queueGroupLabels } from './pr-queue-view';
import { useBotDirectory } from './bots-data';
import { usePRPage } from './pr-review';
import {
	sectionKey,
	sectionPR,
	sectionTask,
	selectSectionPR,
	setSectionFilter,
	usePRSection,
	type SectionPR,
} from './pr-section';
import { useWorkspace } from './store';
import { useCanNudge } from './NudgeDialog';
import { IconButton } from './ui/Controls';
import { Glyph } from './ui/Glyph';
import { QueueGroup } from './ui/QueueGroup';
import { SkeletonRows } from './ui/Loading';
import { SearchField } from './ui/PanelSearch';
import { MenuItem, MenuPopover, MenuSeparator } from './ui/Popover';
import { BotIcon, ProjectIcon } from './ui/ProjectIcon';
import { repoName } from './ui/RepoPicker';
import app from './App.module.css';
import s from './SidebarPRs.module.css';

export type QueueGroups = { group: PRQueueGroup; entries: QueueEntry[] }[];

/**
 * spec/pull-requests-and-ci#pr-queue: the sidebar of the Pull requests section — the filter, `+`, the reviewer bot's line and the queue: whose turn
 * each PR is, with the reason on its row. While the PR on the right shows its code, its files stand here instead
 * (spec/pull-requests-and-ci#review-form).
 */
export function SidebarPRs(props: {
	prs: ReturnType<typeof useBoardPRs>;
	groups: QueueGroups;
	workspace: WorkspaceSnapshot;
	locale: Locale;
	colors: Map<string, number>;
}) {
	const selected = usePRSection((state) => state.selected);
	return selected ? (
		<QueueOrFiles key={sectionKey(selected)} selected={selected} {...props} />
	) : (
		<Queue selected={null} {...props} />
	);
}
function QueueOrFiles({
	selected,
	...props
}: Parameters<typeof SidebarPRs>[0] & { selected: SectionPR }) {
	const page = usePRPage(sectionTask(selected), selected).tab,
		// The full view of the PR's agent has no files to put here: the queue leads back.
		full = useWorkspace((state) => !!state.selectedTask),
		code = page === 'code' && !full;
	return code ? (
		<div
			className={s.files}
			data-sidebar-files
			ref={(node) => usePRSection.setState({ files: node })}
		/>
	) : (
		<Queue selected={selected} {...props} />
	);
}

/** The query and the folds outlive the switch between the queue and the files. */
const kept = { query: '', open: { later: false, drafts: false, done: false }, scroll: 0 };
function Queue({
	prs,
	groups,
	workspace,
	locale,
	colors,
	selected,
}: Parameters<typeof SidebarPRs>[0] & { selected: SectionPR | null }) {
	const [query, setQuery] = useState(kept.query),
		[open, setOpen] = useState(kept.open),
		list = useRef<HTMLDivElement>(null),
		project = usePRSection((state) => state.project),
		now = Date.now();
	useEffect(() => {
		kept.query = query;
		kept.open = open;
	}, [query, open]);
	useEffect(() => {
		list.current?.scrollTo({ top: kept.scroll });
	}, []);
	const nudge = useCanNudge(useWorkspace((state) => state.appearance.modules.slack)),
		needle = query.trim().toLowerCase();
	const shown = useMemo(
		() =>
			needle
				? groups.flatMap(({ group, entries }) => {
						const hits = entries.filter(
							({ item: { pr } }) =>
								pr.title.toLowerCase().includes(needle) ||
								String(pr.number).includes(needle) ||
								pr.author.toLowerCase().includes(needle) ||
								pr.head.toLowerCase().includes(needle)
						);
						return hits.length ? [{ group, entries: hits }] : [];
					})
				: groups,
		[groups, needle]
	);
	// The project's name where the queue holds several; the repo's where the project has more than one.
	const place = (entry: QueueEntry) => {
		const owner = workspace.projects.find((item) => item.id === entry.item.projectId)?.name ?? '',
			repos = prs.repos.filter(
				(repo) => repo.projectId === entry.item.projectId && repo.repository
			),
			repo = repos.find((item) => item.scopeId === entry.item.scopeId),
			own = repo && repos.length > 1 ? repoName(repo, owner) : '';
		return project || workspace.projects.length < 2
			? own
			: [owner, own === owner ? '' : own].filter(Boolean).join(' / ');
	};
	const rows = (entries: readonly QueueEntry[]) =>
		entries.map((entry) => {
			const pr = sectionPR(entry.item);
			return (
				<PRQueueRow
					key={sectionKey(pr)}
					entry={entry}
					locale={locale}
					now={now}
					repo={place(entry)}
					selected={!!selected && sectionKey(selected) === sectionKey(pr)}
					open={() => selectSectionPR(pr)}
					menu={() => void queueRowMenu(entry, locale, nudge)}
				/>
			);
		});
	const needs = groups.some(({ group }) => group === 'needs');
	return (
		<>
			<div className={app.taskFilter} data-size="m">
				<SearchField
					className={app.taskFilterField}
					locale={locale}
					label={t(locale, 'Filter pull requests')}
					value={query}
					onChange={setQuery}
					onKeyDown={(event) => {
						if (event.key === 'Escape' && query) {
							event.preventDefault();
							setQuery('');
						}
					}}
				/>
				<QueueFilter locale={locale} workspace={workspace} colors={colors} />
				<NewPRButton
					iconOnly
					appearance="neutral"
					locale={locale}
					repos={prs.repos.filter(
						(repo) => repo.repository && (!project || repo.projectId === project)
					)}
					projects={workspace.projects}
				/>
			</div>
			<ReviewerLine locale={locale} />
			<div
				ref={list}
				data-sidebar-list
				data-sidebar-prs
				className={app.projectList}
				onScroll={(event) => {
					kept.scroll = event.currentTarget.scrollTop;
				}}>
				{!prs.loaded ? (
					<SkeletonRows count={5} height={66} />
				) : needle && !shown.length ? (
					<p className={app.muted}>{t(locale, 'No matches')}</p>
				) : (
					<>
						{!needle && !needs && (
							<QueueGroup group="needs" label={t(locale, 'Needs you')} count={0} locale={locale} />
						)}
						{shown.map(({ group, entries }) => {
							const folds = group === 'later' || group === 'drafts' || group === 'done',
								today =
									group === 'done' ? entries.filter(({ item }) => closedToday(item.pr, now)) : [],
								earlier = group === 'done' ? entries.filter((entry) => !today.includes(entry)) : [];
							return (
								<QueueGroup
									key={group}
									group={group}
									label={t(locale, queueGroupLabels[group])}
									count={entries.length}
									locale={locale}
									open={!folds || !!needle || open[group]}
									toggle={
										folds && !needle
											? () => setOpen((state) => ({ ...state, [group]: !state[group] }))
											: undefined
									}>
									{today.length > 0 && earlier.length > 0 ? (
										<>
											<h4>{t(locale, 'Today')}</h4>
											{rows(today)}
											<h4>{t(locale, 'Earlier this week')}</h4>
											{rows(earlier)}
										</>
									) : (
										rows(entries)
									)}
								</QueueGroup>
							);
						})}
					</>
				)}
			</div>
		</>
	);
}

/** All or only yours, and one project or every one. */
function QueueFilter({
	locale,
	workspace,
	colors,
}: {
	locale: Locale;
	workspace: WorkspaceSnapshot;
	colors: Map<string, number>;
}) {
	const [open, setOpen] = useState(false),
		button = useRef<HTMLButtonElement>(null),
		{ mine, project } = usePRSection(),
		picked = workspace.projects.find((item) => item.id === project);
	const owners: { value: boolean; label: MessageKey; icon: 'pr-branch' | 'person' }[] = [
		{ value: false, label: 'All pull requests', icon: 'pr-branch' },
		{ value: true, label: 'Yours', icon: 'person' },
	];
	return (
		<>
			<IconButton
				ref={button}
				data-pr-filter={mine ? 'mine' : 'all'}
				data-pr-filter-project={project ?? undefined}
				label={[t(locale, 'PR filter'), mine ? t(locale, 'Yours') : '', picked?.name]
					.filter(Boolean)
					.join(' · ')}
				aria-haspopup="menu"
				aria-expanded={open}
				dot={mine || picked ? 'var(--accent)' : null}
				onClick={() => setOpen((state) => !state)}>
				<Glyph name="filter" size={14} />
			</IconButton>
			<MenuPopover
				open={open}
				onClose={() => setOpen(false)}
				anchor={button}
				side="bottom"
				width={240}
				label={t(locale, 'PR filter')}
				locale={locale}
				focus="checked">
				{owners.map((entry) => (
					<MenuItem
						key={entry.label}
						kind="radio"
						checked={mine === entry.value}
						icon={<Glyph name={entry.icon} size={14} />}
						onSelect={() => setSectionFilter({ mine: entry.value })}>
						{t(locale, entry.label)}
					</MenuItem>
				))}
				{workspace.projects.length > 1 && (
					<>
						<MenuSeparator />
						<MenuItem
							kind="radio"
							checked={!picked}
							icon={<Glyph name="folder" size={14} />}
							onSelect={() => setSectionFilter({ project: null })}>
							{t(locale, 'All projects')}
						</MenuItem>
						{workspace.projects.map((item) => (
							<MenuItem
								key={item.id}
								kind="radio"
								checked={project === item.id}
								icon={<ProjectIcon project={item} slot={colors.get(item.id) ?? 0} size={14} />}
								onSelect={() => setSectionFilter({ project: item.id })}>
								{item.name}
							</MenuItem>
						))}
					</>
				)}
			</MenuPopover>
		</>
	);
}

/** spec/pull-requests-and-ci#pr-queue: the reviewer bots and what they do now; a click opens the bot. No reviewer — no line. */
function ReviewerLine({ locale }: { locale: Locale }) {
	const { bots } = useBotDirectory(),
		reviewers = bots.filter((view) => view.bot.template === 'prReviewer');
	return (
		<>
			{reviewers.map((view) => {
				const watched = (view.reviews ?? []).filter(
						(row) => reviewGroups[row.state] !== 'done' && row.state !== 'covered'
					).length,
					running = (view.reviews ?? []).filter(
						(row) => row.state === 'reviewing' || row.state === 'checking'
					).length;
				return (
					<button
						key={view.bot.id}
						type="button"
						className={s.bot}
						data-queue-bot={view.bot.id}
						onClick={() => useWorkspace.getState().openBot(view.bot.id, null, 'overview')}>
						<BotIcon bot={view.bot} slot={bots.indexOf(view)} size={22} />
						<span>
							<b>{view.bot.name}</b>
							<small>
								{view.bot.paused
									? t(locale, 'Paused')
									: [
											t(locale, 'Watches: {n}').replace('{n}', watched.toLocaleString(locale)),
											running &&
												t(locale, 'reviews now: {n}').replace(
													'{n}',
													running.toLocaleString(locale)
												),
										]
											.filter(Boolean)
											.join(' · ')}
							</small>
						</span>
						<Glyph name="sidebar-chevron" size={10} />
					</button>
				);
			})}
		</>
	);
}
