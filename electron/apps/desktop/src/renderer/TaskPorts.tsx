import { useEffect, useRef, useState } from 'react';
import {
	runState,
	t,
	taskPortCount,
	type AgentTask,
	type Locale,
	type TerminalInfo,
} from '@brigadir/core';
import { commandFailed, openCommandPort } from './ProjectCommands';
import { useWorkspace } from './store';
import { statusLabels } from './task-line';
import { IconButton, StatusIcon, Switch } from './ui/Controls';
import { FormRow } from './ui/FormRow';
import { Glyph } from './ui/Glyph';
import { TextInput } from './ui/Input';
import { ListCard, ListRow } from './ui/ListCard';
import { ModalDialog } from './ui/ModalDialog';
import s from './TaskPorts.module.css';

const example = 'vite --port $BRIGADIR_PORT';
export type TaskPortRow = { task: AgentTask; first: number; runs: TerminalInfo[] };
/** The live commands of a task that named their local address. */
const serving = (runs: TerminalInfo[]) =>
	runs.filter((run) => run.run?.port && runState(run) === 'running');
/** spec/search-menus-and-commands#task-ports: a task, its ten ports, what runs on them and the way to its address. */
export function TaskPortsList({
	rows,
	locale,
	open,
}: {
	rows: TaskPortRow[];
	locale: Locale;
	open(task: AgentTask, run: TerminalInfo): void;
}) {
	return (
		<ListCard>
			{rows.map(({ task, first, runs }) => {
				const live = serving(runs);
				return (
					<ListRow
						key={task.id}
						line={{ 'data-task-ports': task.id }}
						lead={<StatusIcon status={task.status} label={t(locale, statusLabels[task.status])} />}
						title={task.title}
						control={
							<>
								<code className={s.range}>{`${first}–${first + taskPortCount - 1}`}</code>
								<span className={s.runs}>
									{live.length
										? live.map((run) => `${run.run!.name} · ${run.run!.port}`).join(', ')
										: t(locale, 'nothing is running')}
								</span>
								<span className={s.open}>
									{live[0] && (
										<IconButton
											size="s"
											label={t(locale, 'Open in browser')}
											onClick={() => open(task, live[0]!)}>
											<Glyph name="external" size={14} />
										</IconButton>
									)}
								</span>
							</>
						}
					/>
				);
			})}
		</ListCard>
	);
}
export function TaskPortsDialog({
	projectId,
	locale,
	close,
}: {
	projectId: string;
	locale: Locale;
	close(): void;
}) {
	const project = useWorkspace((state) =>
			state.workspace?.projects.find((item) => item.id === projectId)
		),
		tasks = useWorkspace((state) => state.workspace?.tasks);
	const [ports, setPorts] = useState<Record<string, number> | null>(null),
		[runs, setRuns] = useState<Record<string, TerminalInfo[]>>({}),
		[on, setOn] = useState(project?.taskPorts !== false),
		[saving, setSaving] = useState(false),
		[error, setError] = useState(''),
		version = useRef(0);
	const listed = (tasks ?? []).filter(
		(task) => task.projectId === projectId && !task.archived && ports?.[task.id] !== undefined
	);
	async function refresh() {
		const current = ++version.current;
		try {
			const value = await window.brigadir.readTaskPorts(projectId);
			const owners = (useWorkspace.getState().workspace?.tasks ?? []).filter(
				(task) => task.projectId === projectId && value[task.id] !== undefined
			);
			const found = await Promise.all(
				owners.map(
					async (task) =>
						[task.id, await window.brigadir.readCommandRuns(task).catch(() => [])] as const
				)
			);
			if (current !== version.current) return;
			setPorts(value);
			setRuns(Object.fromEntries(found));
		} catch {
			if (current === version.current) setError(t(locale, 'Could not read the task ports.'));
		}
	}
	useEffect(() => {
		void refresh();
		let timer: ReturnType<typeof setTimeout> | undefined;
		const stop = window.brigadir.onTerminalEvent(({ key, event }) => {
			if (key.projectId !== projectId || !(event.run || event.exited)) return;
			clearTimeout(timer);
			timer = setTimeout(() => void refresh(), 60);
		});
		return () => {
			version.current++;
			clearTimeout(timer);
			stop();
		};
	}, [projectId]);
	async function save(next: boolean) {
		setOn(next);
		setSaving(true);
		setError('');
		try {
			await window.brigadir.saveTaskPorts(projectId, next);
			await useWorkspace.getState().load();
		} catch {
			setOn(!next);
			setError(t(locale, 'Could not save the task ports.'));
		} finally {
			setSaving(false);
		}
	}
	const [before, after] = t(
		locale,
		'Each task in a worktree gets {count} ports of its own. Commands read the first one from {name}.'
	)
		.replace('{count}', String(taskPortCount))
		.split('{name}');
	return (
		<ModalDialog
			title={t(locale, 'Task ports')}
			note={project?.name}
			locale={locale}
			close={close}
			width={760}
			headerExtra={
				<Switch
					label={t(locale, 'Task ports')}
					checked={on}
					disabled={saving}
					onChange={(next) => void save(next)}
				/>
			}>
			<p className={s.about}>
				{before}
				<code>BRIGADIR_PORT</code>
				{after}
			</p>
			{on && listed.length > 0 && (
				<TaskPortsList
					rows={listed.map((task) => ({
						task,
						first: ports![task.id]!,
						runs: runs[task.id] ?? [],
					}))}
					locale={locale}
					open={(task, run) => {
						close();
						useWorkspace.getState().selectTask(task.projectId, task.id);
						void openCommandPort(task, run).catch(() =>
							commandFailed(locale, 'Could not open localhost:{port}.', {
								port: run.run?.port ?? 0,
							})
						);
					}}
				/>
			)}
			{on && ports && !listed.length && (
				<p className={s.about}>{t(locale, 'No tasks with ports')}</p>
			)}
			{on && (
				<FormRow label={t(locale, 'Command')}>
					<TextInput
						className={s.example}
						readOnly
						aria-label={t(locale, 'Command')}
						value={example}
						onFocus={(event) => event.target.select()}
					/>
				</FormRow>
			)}
			{error && (
				<p role="alert" className={s.error}>
					{error}
				</p>
			)}
		</ModalDialog>
	);
}
