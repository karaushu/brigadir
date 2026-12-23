import { memo } from 'react';
import {
	archiveSoon,
	defaultArchiveAfterDays,
	relativeAge,
	t,
	withShortcut,
	type AgentTask,
} from '@brigadir/core';
import { archiveTask } from './Archive';
import { useCommandShortcut } from './ui/use-command-shortcut';
import { statusLabels } from './task-line';
import { useWorkspace } from './store';
import { IconButton, StatusIcon } from './ui/Controls';
import { Glyph } from './ui/Glyph';
import { TitleMark } from './ui/TitleMark';
import { toastError } from './ui/Toast';
import styles from './App.module.css';

/**
 * spec/sidebar#done-rows: a completed task is a quiet 30 px row, not a card: tick, title, unread dot, archive-soon clock, age. The row hovers as a whole;
 * under the pointer or focus the age gives way to the «Archive» button (its own hover), when the task can go to the archive (spec/tasks#archive).
 * The primary button fills the row and holds the text; the archive button is a sibling raised above it, so it never opens the task.
 */
export const CompletedRow = memo(function CompletedRow({
	task,
	archivable,
	project,
	onMenu,
	onOpen,
}: {
	task: AgentTask;
	archivable: boolean;
	/** spec/sidebar#task-grouping: the project's name while projects are listed together. */ project?: string;
	onMenu(task: AgentTask): void;
	onOpen(task: AgentTask): void;
}) {
	const locale = useWorkspace((state) => state.appearance.locale),
		selected = useWorkspace(
			(state) =>
				state.selectedTask?.id === task.id && state.selectedTask.projectId === task.projectId
		);
	const soon = archiveSoon(
			task,
			useWorkspace((state) => state.appearance.archiveAfterDays) ?? defaultArchiveAfterDays,
			Date.now()
		),
		statusText = t(locale, statusLabels[task.status]),
		archiveKey = useCommandShortcut()('archive-task');
	return (
		<div
			className={styles.doneRow}
			data-done-row
			data-selected={selected}
			data-archivable={archivable}>
			<button
				type="button"
				className={styles.doneMain}
				data-sidebar-task={task.id}
				data-sidebar-order={`${task.projectId}/${task.id}`}
				data-pinned={!!task.pinned}
				data-status={task.status}
				title={`${task.title}${task.pinned ? ' · ' + t(locale, 'Pinned') : ''} · ${statusText}`}
				aria-pressed={selected}
				onClick={() => onOpen(task)}
				onContextMenu={(event) => {
					event.preventDefault();
					onMenu(task);
				}}
				onKeyDown={(event) => {
					if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
						event.preventDefault();
						onMenu(task);
					}
				}}>
				<StatusIcon status={task.status} label={statusText} size={16} />
				<span className={styles.doneTitle}>{task.title}</span>
				{task.hasUnread && (
					<span
						className={styles.doneUnread}
						aria-label={t(locale, 'Unread')}
						title={t(locale, 'Unread')}
					/>
				)}
				{soon && (
					<TitleMark
						icon="clock"
						className={styles.doneSoon}
						data-archive-soon={soon}
						title={t(
							locale,
							soon === 'today' ? 'Goes to the archive today' : 'Goes to the archive tomorrow'
						)}
					/>
				)}
				{project && <span className={styles.taskProject}>{project}</span>}
				<span className={styles.doneAge}>
					{relativeAge(locale, task.completedAt ?? task.updatedAt)}
				</span>
				{archivable && <span className={styles.doneSlot} aria-hidden="true" />}
			</button>
			{archivable && (
				<IconButton
					size="s"
					className={styles.doneArchive}
					label={t(locale, 'Archive')}
					hint={withShortcut(t(locale, 'Archive'), archiveKey)}
					data-done-archive
					onClick={() => {
						void archiveTask(task).catch(() =>
							toastError(t(locale, 'Could not archive the task.'))
						);
					}}>
					<Glyph name="archive-box" size={14} />
				</IconButton>
			)}
		</div>
	);
});
