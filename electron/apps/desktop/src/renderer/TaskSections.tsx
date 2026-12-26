import { useMemo } from 'react';
import {
	canArchive,
	t,
	taskSectionKey,
	taskSections,
	type AgentTask,
	type Locale,
	type MessageKey,
	type Project,
	type TaskPhase,
} from '@brigadir/core';
import { CompletedRow } from './CompletedRow';
import { CrewCard, TaskRow } from './SidebarTasks';
import { TaskSwipe } from './TaskSwipe';
import { collapseSection, useSidebarSections } from './section-collapse';
import { taskPRWaits, useTaskPRs } from './task-pr';
import { FoldButton } from './ui/FoldButton';
import { Glyph } from './ui/Glyph';
import styles from './App.module.css';

/** The sections' names, also the project screen's (spec/tasks#task-phases). */
export const phaseLabels: Record<TaskPhase, MessageKey> = {
	progress: 'In progress',
	review: 'In review (section)',
	completed: 'Completed',
	backlog: 'Backlog',
	later: 'Snoozed',
};
/**
 * spec/sidebar#task-sections: the tasks of one project, or of every project together (`projectId` null), in sections by phase. A
 * section folds; a filter opens them all (`filtered`) without changing the saved folds.
 */
export function TaskSections({
	tasks,
	all,
	projectId,
	projects,
	filtered,
	quietRuns,
	locale,
	onMenu,
	onOpen,
}: {
	/** What the list shows, after the filters. */ tasks: readonly AgentTask[];
	/** Every task of the workspace: a foreman's workers, what can be archived. */ all: readonly AgentTask[];
	projectId: string | null;
	projects: readonly Project[];
	filtered: boolean;
	quietRuns: boolean;
	locale: Locale;
	onMenu(task: AgentTask): void;
	onOpen(task: AgentTask): void;
}) {
	const byTask = useTaskPRs((state) => state.byTask),
		collapsed = useSidebarSections((state) => state.collapsed);
	const prOf = (task: AgentTask) => byTask.get(`${task.projectId}/${task.id}`);
	const sections = useMemo(
		() => taskSections(tasks, prOf, quietRuns, (task) => taskPRWaits(task, byTask)),
		[tasks, byTask, quietRuns]
	);
	const names = useMemo(
		() => new Map(projects.map((project) => [project.id, project.name])),
		[projects]
	);
	const row = (item: AgentTask) => {
		const place = projectId === null ? { project: names.get(item.projectId) ?? '' } : {};
		return (
			<TaskSwipe key={`${item.projectId}/${item.id}`} task={item} tasks={all} locale={locale}>
				{item.status === 'completed' ? (
					<CompletedRow
						task={item}
						archivable={canArchive(item, all)}
						onMenu={onMenu}
						onOpen={onOpen}
						{...place}
					/>
				) : item.crew || item.reviewCrew ? (
					<CrewCard task={item} tasks={all} onMenu={onMenu} onOpen={onOpen} {...place} />
				) : (
					<TaskRow task={item} onMenu={onMenu} onOpen={onOpen} {...place} />
				)}
			</TaskSwipe>
		);
	};
	return sections.map(({ phase, tasks: items }) => {
		const key = taskSectionKey(projectId, phase),
			// spec/sidebar#task-sections: `Snoozed` is folded until the person opens it, so its key says «open».
			open = filtered || collapsed.has(key) === (phase === 'later'),
			name = t(locale, phaseLabels[phase]);
		// spec/tasks#review-states: with every project together the two states of a review stand apart under their own names.
		const states =
			phase === 'review' && projectId === null
				? (['awaiting', 'reviewing'] as const).flatMap((state) => {
						const found = items.filter((task) => prOf(task)?.review?.state === state);
						return found.length ? [{ state, found }] : [];
					})
				: null;
		return (
			<section
				key={phase}
				className={styles.taskSection}
				data-task-section={phase}
				aria-label={name}>
				<FoldButton
					tone="section"
					className={styles.sectionFold}
					data-section-fold={phase}
					open={open}
					disabled={filtered}
					title={t(locale, open ? 'Collapse section' : 'Expand section')}
					onClick={() => collapseSection(key, phase === 'later' ? !open : open, locale)}>
					{name} · {new Intl.NumberFormat(locale).format(items.length)}
				</FoldButton>
				{open &&
					(states
						? states.map(({ state, found }) => (
								<div key={state} data-review-state={state}>
									<h4 className={styles.reviewState}>
										<Glyph name={state === 'awaiting' ? 'clock' : 'sidebar-eye'} size={12} />
										{t(locale, state === 'awaiting' ? 'Awaiting review' : 'In review')}
										<small>{new Intl.NumberFormat(locale).format(found.length)}</small>
									</h4>
									{found.map(row)}
								</div>
							))
						: items.map(row))}
			</section>
		);
	});
}
