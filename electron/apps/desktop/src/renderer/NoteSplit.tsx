import { useEffect, useState } from 'react';
import {
	chosenTasks,
	createTasksLabel,
	t,
	type Locale,
	type NoteSplit,
	type TaskKey,
} from '@brigadir/core';
import { ProposedTasks } from './TasksCard';
import { Button } from './ui/Controls';
import { SkeletonRows } from './ui/Loading';
import { ModalDialog } from './ui/ModalDialog';
import { PanelEmpty } from './ui/PanelEmpty';

/** The note whose text is split, and the project the tasks go to. */
export type NoteSplitSource = { id: string; title: string; text: string; projectId: string };

const failures = {
	off: 'The Helper agent is off',
	quota: 'The Helper agent is out of quota',
	none: 'No tasks found in the note',
	failed: 'Could not split the note',
} as const satisfies Record<Exclude<NoteSplit['kind'], 'tasks'>, string>;

/** spec/notifications-slack-notes-and-schedules#note-split: the tasks the Helper agent found in a note; the person checks what to create. */
export function NoteSplitDialog({
	source,
	locale,
	close,
	created,
	onOpenTask,
}: {
	source: NoteSplitSource;
	locale: Locale;
	close(): void;
	/** Some of the tasks exist now: the workspace is read again. */ created(): void;
	onOpenTask(task: TaskKey): void;
}) {
	const [split, setSplit] = useState<NoteSplit | null>(null),
		[chosen, setChosen] = useState<ReadonlySet<number>>(new Set()),
		[attempt, setAttempt] = useState(0),
		[creating, setCreating] = useState(false),
		[error, setError] = useState(false);
	useEffect(() => {
		let live = true;
		setSplit(null);
		void window.brigadir
			.splitNote(source.id, source.projectId, source.text)
			.catch((): NoteSplit => ({ kind: 'failed' }))
			.then((next) => {
				if (!live) return;
				setSplit(next);
				if (next.kind === 'tasks') setChosen(new Set(chosenTasks(next.card, undefined)));
			});
		return () => {
			live = false;
		};
	}, [attempt]);
	const card = split?.kind === 'tasks' ? split.card : null,
		proposed = card?.state === 'proposed';
	const create = async () => {
		if (!card) return;
		setCreating(true);
		setError(false);
		try {
			const made = await window.brigadir.createNoteTasks(
				source.id,
				source.projectId,
				card,
				[...chosen].sort((a, b) => a - b)
			);
			created();
			// The note now links the tasks; the dialog stays only to say which could not be created.
			if (made.items.some((item) => item.failed)) setSplit({ kind: 'tasks', card: made });
			else close();
		} catch {
			setError(true);
		} finally {
			setCreating(false);
		}
	};
	return (
		<ModalDialog
			locale={locale}
			title={t(locale, proposed ? 'Which tasks to create?' : 'Split into tasks')}
			note={source.title}
			width={560}
			divided
			close={close}
			data-note-split
			footer={
				proposed && (
					<>
						{error && <span role="alert">{t(locale, 'Could not create the tasks')}</span>}
						<Button onClick={close}>{t(locale, 'Cancel')}</Button>
						<Button
							appearance="primary"
							disabled={!chosen.size || creating}
							aria-busy={creating}
							onClick={() => void create()}>
							{createTasksLabel(locale, chosen.size)}
						</Button>
					</>
				)
			}>
			{!split ? (
				<div role="status" aria-label={t(locale, 'Reading the note…')}>
					<SkeletonRows count={4} height={53} />
				</div>
			) : split.kind === 'tasks' ? (
				<ProposedTasks
					card={split.card}
					flush
					locale={locale}
					chosen={chosen}
					onChosen={setChosen}
					disabled={creating}
					onOpenTask={onOpenTask}
				/>
			) : (
				<PanelEmpty
					glyph="tasks"
					title={t(locale, failures[split.kind])}
					actions={
						split.kind === 'failed' && (
							<Button onClick={() => setAttempt((value) => value + 1)}>
								{t(locale, 'Try again')}
							</Button>
						)
					}
				/>
			)}
		</ModalDialog>
	);
}
