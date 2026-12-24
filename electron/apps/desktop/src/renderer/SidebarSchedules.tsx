import { useRef, useState } from 'react';
import {
	describeRule,
	scheduleState,
	t,
	type AgentTask,
	type Locale,
	type MessageKey,
	type Project,
	type ScheduleState,
	type ScheduleSummary,
} from '@brigadir/core';
import { useScheduleEdit, useSchedules } from './SchedulesScreen';
import { nextText, runView, stateGlyph, stateText } from './schedule-view';
import { SearchField } from './ui/PanelSearch';
import { Button, IconButton } from './ui/Controls';
import { Glyph } from './ui/Glyph';
import { ListGroup, ListRow } from './ui/SectionList';
import { MenuItem, MenuPopover } from './ui/Popover';
import { toastError } from './ui/Toast';
import { SkeletonRows } from './ui/Loading';
import styles from './App.module.css';
import s from './SidebarSchedules.module.css';

type Filter = 'all' | 'active' | 'paused';
/** The groups in the order a person looks: what waits, what runs, what is to come, what stands. */
const scheduleGroups: { id: string; name: MessageKey; states: ScheduleState[] }[] = [
	{ id: 'needs-you', name: 'Needs you', states: ['ask', 'failed'] },
	{ id: 'running', name: 'Running now (schedule)', states: ['running'] },
	{ id: 'scheduled', name: 'Scheduled (group)', states: ['scheduled'] },
	{ id: 'paused', name: 'Paused', states: ['paused'] },
	{ id: 'done', name: 'Completed', states: ['done'] },
];
/**
 * spec/notifications-slack-notes-and-schedules#schedules: the sidebar of the Schedules section — the filter with All · Active ·
 * Paused, `All schedules · N`, then the schedules grouped by state (spec/sidebar#section-list): when it runs next and how the last run
 * went, then «rule · project». Hover covers the row (rule 15) and raises Run now · Pause · ⋯ over it.
 */
export function SidebarSchedules({
	locale,
	projects,
	tasks,
	selected,
	onSelect,
	onNew,
}: {
	locale: Locale;
	projects: Project[];
	tasks: AgentTask[];
	selected: { projectId: string; id: string } | 'all' | null;
	onSelect(schedule: { projectId: string; id: string } | 'all'): void;
	onNew(): void;
}) {
	const schedules = useSchedules(),
		[query, setQuery] = useState(''),
		[filter, setFilter] = useState<Filter>('all'),
		[filterOpen, setFilterOpen] = useState(false),
		[collapsed, setCollapsed] = useState<string[]>([]);
	const filterButton = useRef<HTMLButtonElement>(null);
	const needle = query.trim().toLowerCase();
	const shown = (schedules ?? []).filter(
		(item) =>
			(filter === 'all' || (filter === 'paused') === item.paused) &&
			(!needle ||
				item.name.toLowerCase().includes(needle) ||
				item.task.prompt.toLowerCase().includes(needle))
	);
	const names = new Map(projects.map((project) => [project.id, project.name]));
	const groups = scheduleGroups
		.map((group) => ({
			...group,
			rows: shown.filter(
				(item) => names.has(item.projectId) && group.states.includes(scheduleState(item, tasks))
			),
		}))
		.filter((group) => group.rows.length);
	return (
		<>
			<div className={styles.taskFilter} data-size="m">
				<SearchField
					className={styles.taskFilterField}
					locale={locale}
					label={t(locale, 'Filter schedules')}
					value={query}
					onChange={setQuery}
					onKeyDown={(event) => {
						if (event.key === 'Escape' && query) {
							event.preventDefault();
							setQuery('');
						}
					}}
				/>
				<IconButton
					ref={filterButton}
					label={t(locale, 'Filter schedules')}
					aria-expanded={filterOpen}
					dot={filter === 'all' ? null : 'var(--accent)'}
					onClick={() => setFilterOpen(true)}>
					<Glyph name="filter" size={15} />
				</IconButton>
				{/* spec/sidebar#section-rail: the section's one action beside its filter, as Notes has it. */}
				<IconButton label={t(locale, 'New schedule')} onClick={onNew}>
					<Glyph name="plus" size={14} />
				</IconButton>
				<MenuPopover
					open={filterOpen}
					onClose={() => setFilterOpen(false)}
					anchor={filterButton}
					label={t(locale, 'Filter schedules')}
					locale={locale}
					focus="checked">
					{(['all', 'active', 'paused'] as const).map((value) => (
						<MenuItem
							key={value}
							kind="radio"
							checked={filter === value}
							onSelect={() => setFilter(value)}>
							{t(locale, value === 'all' ? 'All' : value === 'active' ? 'Active' : 'Paused')}
						</MenuItem>
					))}
				</MenuPopover>
			</div>
			<div className={styles.leadRow} data-selected={selected === 'all'}>
				<button
					className={styles.leadRowButton}
					aria-pressed={selected === 'all'}
					onClick={() => onSelect('all')}>
					<Glyph name="schedule" size={14} />
					{t(locale, 'All schedules')}
				</button>
				<span className={styles.sectionGroupCount}>{schedules?.length ?? ''}</span>
			</div>
			<div data-sidebar-list data-sidebar-schedules className={styles.projectList}>
				{!schedules ? (
					<SkeletonRows count={3} height={46} />
				) : !schedules.length ? (
					<div className={s.empty}>
						<Glyph name="schedule" size={28} />
						<span>{t(locale, 'No schedules')}</span>
						<Button size="s" appearance="primary" onClick={onNew}>
							{t(locale, 'New schedule')}
						</Button>
					</div>
				) : !groups.length ? (
					<p className={styles.muted}>{t(locale, 'No matches')}</p>
				) : (
					groups.map(({ id, name, rows }) => (
						<ListGroup
							key={id}
							locale={locale}
							name={t(locale, name)}
							count={rows.length}
							shut={collapsed.includes(id)}
							onFold={() =>
								setCollapsed((list) =>
									list.includes(id) ? list.filter((item) => item !== id) : [...list, id]
								)
							}
							data-schedule-group={id}>
							{rows.map((item) => (
								<ScheduleRow
									key={`${item.projectId}/${item.id}`}
									locale={locale}
									schedule={item}
									project={names.get(item.projectId)!}
									tasks={tasks}
									selected={
										selected !== 'all' &&
										selected?.projectId === item.projectId &&
										selected.id === item.id
									}
									onOpen={() => onSelect({ projectId: item.projectId, id: item.id })}
								/>
							))}
						</ListGroup>
					))
				)}
			</div>
		</>
	);
}

function ScheduleRow({
	locale,
	schedule,
	project,
	tasks,
	selected,
	onOpen,
}: {
	locale: Locale;
	schedule: ScheduleSummary;
	/** Its project's name. */ project: string;
	tasks: AgentTask[];
	selected: boolean;
	onOpen(): void;
}) {
	const [menu, setMenu] = useState(false);
	const more = useRef<HTMLButtonElement>(null);
	const state = scheduleState(schedule, tasks),
		last = schedule.lastRun && runView(locale, schedule.lastRun, schedule, tasks),
		// A run that went well says so by its mark; the words are for one that did not happen.
		result =
			last?.glyph.name === 'check-skipped' &&
			`${last.label[0]!.toLocaleLowerCase(locale)}${last.label.slice(1)}`;
	const fail = () => toastError(t(locale, 'Could not start the run.'));
	const { projectId, id } = schedule;
	return (
		<>
			<ListRow
				glyph={state === 'paused' ? 'pause' : schedule.rule.kind === 'once' ? 'clock' : 'schedule'}
				tone={
					state === 'ask'
						? 'amber'
						: state === 'failed'
							? 'red'
							: state === 'running'
								? 'accent'
								: 'neutral'
				}
				title={schedule.name}
				dim={schedule.paused}
				waiting={state === 'ask'}
				state={stateText(locale, state, schedule)}
				stateTone={
					state === 'ask'
						? 'amber'
						: state === 'failed'
							? 'red'
							: state === 'running'
								? 'accent'
								: undefined
				}
				text={
					state === 'scheduled'
						? result
							? t(locale, 'last time: {result}').replace('{result}', result)
							: undefined
						: state === 'failed'
							? nextText(locale, schedule)
							: undefined
				}
				note={[
					schedule.botTrigger && t(locale, 'By {bot}').replace('{bot}', schedule.botTrigger.name),
					schedule.rule.kind === 'once'
						? t(locale, 'Once')
						: describeRule(locale, schedule.rule, schedule.timeZone),
					project,
				]
					.filter(Boolean)
					.join(' · ')}
				mark={
					state === 'ask' || state === 'failed' || state === 'running'
						? { name: stateGlyph[state].glyph, tone: stateGlyph[state].tone }
						: last?.glyph
				}
				selected={selected}
				data-sidebar-schedule={id}
				data-state={state}
				onClick={onOpen}
				onContextMenu={(event) => {
					event.preventDefault();
					setMenu(true);
				}}
				actions={
					<>
						<IconButton
							label={t(locale, 'Run now')}
							onClick={() => void window.brigadir.runScheduleNow(projectId, id).catch(fail)}>
							<Glyph name="resume" size={12} />
						</IconButton>
						<IconButton
							label={t(locale, schedule.paused ? 'Resume (schedule)' : 'Pause')}
							onClick={() =>
								void window.brigadir.setSchedulePaused(projectId, id, !schedule.paused).catch(fail)
							}>
							<Glyph name={schedule.paused ? 'schedule' : 'pause'} size={12} />
						</IconButton>
						<IconButton
							ref={more}
							label={t(locale, 'More')}
							aria-expanded={menu}
							onClick={() => setMenu(true)}>
							<Glyph name="more" size={12} />
						</IconButton>
					</>
				}
			/>
			<MenuPopover
				open={menu}
				onClose={() => setMenu(false)}
				anchor={more}
				label={schedule.name}
				locale={locale}
				align="end">
				<MenuItem
					icon={<Glyph name="resume" size={14} />}
					onSelect={() => void window.brigadir.runScheduleNow(projectId, id).catch(fail)}>
					{t(locale, 'Run now')}
				</MenuItem>
				<MenuItem
					icon={<Glyph name={schedule.paused ? 'schedule' : 'pause'} size={14} />}
					onSelect={() =>
						void window.brigadir.setSchedulePaused(projectId, id, !schedule.paused).catch(fail)
					}>
					{t(locale, schedule.paused ? 'Resume (schedule)' : 'Pause')}
				</MenuItem>
				<MenuItem
					icon={<Glyph name="edit" size={14} />}
					onSelect={() => {
						onOpen();
						useScheduleEdit.setState({ id });
					}}>
					{t(locale, 'Edit schedule…')}
				</MenuItem>
			</MenuPopover>
		</>
	);
}
