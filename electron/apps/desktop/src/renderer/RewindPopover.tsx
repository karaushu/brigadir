import { useEffect, useRef, useState, type RefObject } from 'react';
import {
	formatDateTime,
	formatTime,
	rewindFilesText,
	moreFileCount,
	t,
	type Locale,
	type RewindPreview,
	type SessionEvent,
	type TaskKey,
} from '@brigadir/core';
import { Banner } from './ui/Banner';
import { ChoiceList } from './ui/ChoiceList';
import { Button } from './ui/Controls';
import { Glyph } from './ui/Glyph';
import { LogRow } from './ui/LogRow';
import { Popover } from './ui/Popover';
import styles from './RewindPopover.module.css';

const namedFiles = 3,
	fileName = (path: string) => path.slice(path.lastIndexOf('/') + 1);
/** The moment of a message: the time alone today, the date with it on another day. */
export const momentText = (at: number, now = new Date()) =>
	new Date(at).toDateString() === now.toDateString()
		? formatTime(new Date(at))
		: formatDateTime(new Date(at));

/** The files the person changed after the message, the first three by name. */
export function KeptFiles({ kept, locale }: { kept: readonly string[]; locale: Locale }) {
	const [before, after] = t(locale, 'You changed {files} after this message. They stay.').split(
		'{files}'
	);
	return (
		<span>
			{before}
			{kept.slice(0, namedFiles).map((path, index) => (
				<span key={path}>
					{index > 0 && ', '}
					<code title={path}>{fileName(path)}</code>
				</span>
			))}
			{kept.length > namedFiles && ` ${moreFileCount(locale, kept.length - namedFiles)}`}
			{after}
		</span>
	);
}
/**
 * spec/chat-turns-plans-and-questions#rewind: what going back to a message takes with it. The files are counted while the popover is open;
 * without a state of them from before the message only the conversation goes back.
 */
export function RewindPopover({
	task,
	message,
	anchor,
	busy,
	locale,
	onClose,
	onBack,
	onNewTask,
}: {
	task: TaskKey;
	/** The message; null — closed. */ message: { seq: number; at: number } | null;
	anchor: RefObject<HTMLElement | null>;
	busy: boolean;
	locale: Locale;
	onClose(): void;
	/** Resolves to false when it failed: the popover stays. */ onBack(
		seq: number,
		files: boolean
	): Promise<boolean>;
	/** spec/tasks#relay-message: the same place, in a new task; this one stays as it is. */
	onNewTask?: ((seq: number, files: boolean) => void) | undefined;
}) {
	const [held, setHeld] = useState(message),
		[preview, setPreview] = useState<RewindPreview | 'loading' | 'failed' | null>('loading'),
		[choice, setChoice] = useState<'files' | 'chat' | null>(null),
		[going, setGoing] = useState(false),
		seq = message?.seq ?? null;
	useEffect(() => {
		if (message) setHeld(message);
	}, [seq]);
	useEffect(() => {
		if (seq === null) return;
		let active = true;
		setPreview('loading');
		setChoice(null);
		setGoing(false);
		void window.brigadir.rewindPreview(task, seq).then(
			(value) => {
				if (active) setPreview(value);
			},
			() => {
				if (active) setPreview('failed');
			}
		);
		return () => {
			active = false;
		};
	}, [task.id, task.projectId, seq]);
	const known = preview !== null && typeof preview === 'object' ? preview : null,
		canFiles = Boolean(known?.files),
		value = choice ?? (canFiles || preview === 'loading' ? 'files' : 'chat'),
		at = (message ?? held)?.at ?? 0;
	const body = useRef<HTMLDivElement>(null);
	// The choice the count turned off had the focus: it goes to the one that stays.
	useEffect(() => {
		if (seq !== null && body.current?.querySelector('[data-choice]:disabled:focus'))
			body.current.querySelector<HTMLElement>('[aria-checked=true]')?.focus();
	}, [seq, preview]);
	const back = async () => {
		if (seq === null || going || preview === 'loading') return;
		setGoing(true);
		if (await onBack(seq, value === 'files' && canFiles)) onClose();
		setGoing(false);
	};
	return (
		<Popover
			open={message !== null}
			// While it goes back the popover shows it; Esc cannot take that back.
			onClose={() => {
				if (!going) onClose();
			}}
			anchor={anchor}
			label={t(locale, 'Go back to this message')}
			locale={locale}
			width={440}
			align="end"
			initialFocus={(popover) => popover.querySelector<HTMLElement>('[aria-checked=true]')}
			data-rewind>
			<div ref={body} className={styles.body}>
				<ChoiceList
					radio
					label={t(locale, 'What goes back')}
					value={value}
					onChoose={(next) => setChoice(next as 'files' | 'chat')}
					items={[
						{
							value: 'files',
							label: t(locale, 'The files too'),
							disabled: going || (preview !== 'loading' && !canFiles),
							description:
								preview === 'loading'
									? t(locale, 'Checking the files')
									: preview === 'failed'
										? t(locale, 'The files could not be checked')
										: !known
											? t(locale, 'Their state from before this message was not saved')
											: known.files
												? rewindFilesText(locale, known.files, momentText(at))
												: t(locale, 'The agent has not changed files since'),
						},
						{
							value: 'chat',
							label: t(locale, 'The conversation only'),
							disabled: going,
							description: t(locale, 'Changes in the files stay'),
						},
					]}
				/>
				{value === 'files' && Boolean(known?.kept.length) && (
					<Banner
						tone="warning"
						wrap
						className={styles.kept}
						title={<KeptFiles kept={known!.kept} locale={locale} />}
					/>
				)}
				{busy && (
					<Banner
						tone="quiet"
						title={t(locale, 'The agent is working. It will stop.')}
						glyph={<Glyph name="stop" size={14} />}
					/>
				)}
				<div className={styles.actions} data-size="m">
					{onNewTask && (
						<Button
							data-rewind-new-task
							disabled={going || preview === 'loading'}
							onClick={() => {
								// Unchanged files are still not the project's: a saved state goes along then too.
								if (seq !== null)
									onNewTask(seq, known !== null && (value === 'files' || !canFiles));
							}}>
							<Glyph name="task-new" size={14} />
							{t(locale, 'To a new task')}
						</Button>
					)}
					<Button
						appearance="primary"
						data-rewind-go
						aria-busy={going || undefined}
						disabled={going || preview === 'loading'}
						onClick={() => void back()}>
						{going && <Glyph name="agent-spinner" size={13} />}
						{t(locale, 'Go back')}
					</Button>
				</div>
			</div>
		</Popover>
	);
}
/** spec/chat-turns-plans-and-questions#rewind: the row that says the conversation went back, and what became of the files. */
export function RewindLogRow({
	event,
	locale,
	onOpen,
}: {
	event: Extract<SessionEvent, { kind: 'conversation.rewound' }>;
	locale: Locale;
	onOpen(checkpoint: number): void;
}) {
	const { checkpoint, restored, kept } = event;
	return (
		<LogRow
			data-rewind-row
			icon={<Glyph name="undo" size={12} />}
			label={t(locale, 'Went back to an earlier message')}
			detail={
				restored === null
					? t(locale, 'the files stayed as they were')
					: rewindFilesText(locale, restored)
			}
			title={
				kept.length
					? `${t(locale, 'Your changes stayed:')} ${kept.slice(0, 20).join(', ')}`
					: undefined
			}
			action={t(locale, 'View diff')}
			onOpen={checkpoint !== null && checkpoint > 0 ? () => onOpen(checkpoint) : undefined}
		/>
	);
}
