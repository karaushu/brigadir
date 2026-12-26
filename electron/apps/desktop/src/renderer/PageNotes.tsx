import { useEffect, useRef, useState } from 'react';
import {
	sendNoteCount,
	t,
	type AgentTask,
	type AttachmentInput,
	type Locale,
} from '@brigadir/core';
import { attachTaskContext, setTaskDraft } from './task-state';
import {
	notesContext,
	notesText,
	pageNotes,
	sendNotes,
	setPageNotes,
	usePageNotes,
} from './page-notes';
import { Button, IconButton, Switch } from './ui/Controls';
import { Glyph } from './ui/Glyph';
import { TextArea } from './ui/Input';
import { PopupClose } from './ui/PopupClose';
import { toastError } from './ui/Toast';
import styles from './PageNotes.module.css';

/** The person's last choice of «Add page screenshot», until the app closes. */
let lastShot = true;
/**
 * spec/browser-and-simulator#page-notes: the notes beside the page — a card per picked element, one more pick, and one message with all of
 * them. The page has the same numbers on its elements.
 */
export function PageNotes({
	task,
	tab,
	locale,
	picking,
	pick,
	screenshot,
	onSent,
}: {
	task: AgentTask;
	tab: string;
	locale: Locale;
	picking: boolean;
	pick(): void;
	/** The page as it is on the screen, with its numbered frames; null — it could not be taken. */ screenshot(): Promise<AttachmentInput | null>;
	onSent(): void;
}) {
	const { notes, active } = usePageNotes(task, tab),
		[shot, setShot] = useState(lastShot),
		[busy, setBusy] = useState(false);
	const list = useRef<HTMLDivElement>(null);
	const terminal = task.transport === 'terminal';
	// A new note takes the caret: the person has just picked its element.
	useEffect(() => {
		if (active)
			list.current
				?.querySelector<HTMLTextAreaElement>(`[data-page-note="${active}"] textarea`)
				?.focus();
	}, [notes.length]);
	const close = () => setPageNotes(task, tab, () => ({ open: false }));
	async function hand(send: boolean) {
		if (busy) return;
		setBusy(true);
		// What is sent is what is on the screen now; a note written meanwhile stays.
		const sent = pageNotes(task, tab).notes;
		try {
			const picture = shot ? await screenshot() : null;
			if (shot && !picture) return;
			const inputs: AttachmentInput[] = [
				{
					kind: 'text',
					name: t(locale, 'Page notes'),
					text: notesContext(sent, !!picture),
				},
				...(picture ? [picture] : []),
			];
			if (!send || !(await sendNotes(task, sent, inputs))) {
				if (terminal) {
					// The CLI has no message to add to: its next prompt gets the notes' words with the elements.
					const [context, ...rest] = inputs;
					if (context?.kind === 'text')
						await attachTaskContext(task, {
							...context,
							text: `${context.text}\n\n${notesText(sent, []).trim()}`,
						});
					for (const input of rest) await attachTaskContext(task, input);
				} else {
					const made = [];
					for (const input of inputs)
						made.push(await window.brigadir.createAttachment(task, input));
					setTaskDraft(
						task,
						made,
						notesText(
							sent,
							made.map((item) => item.id)
						)
					);
				}
			}
			setPageNotes(task, tab, (state) => {
				const left = state.notes.filter((note) => !sent.some((item) => item.token === note.token));
				return { notes: left, active: null, open: left.length > 0 };
			});
			onSent();
		} catch {
			toastError(t(locale, 'Could not send the page notes.'));
		} finally {
			setBusy(false);
		}
	}
	return (
		<section
			className={styles.panel}
			aria-label={t(locale, 'Page notes')}
			onKeyDown={(event) => {
				if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
					event.preventDefault();
					event.stopPropagation();
					close();
				}
			}}>
			<div className={styles.head} data-size="m">
				<h3>
					{t(locale, 'Page notes')} · {new Intl.NumberFormat(locale).format(notes.length)}
				</h3>
				<PopupClose locale={locale} close={close} />
			</div>
			<div ref={list} className={styles.list}>
				{notes.map((note, index) => (
					<div
						key={note.token}
						className={styles.note}
						data-page-note={note.token}
						data-active={note.token === active || undefined}
						data-size="s"
						onFocus={() => {
							if (pageNotes(task, tab).active !== note.token)
								setPageNotes(task, tab, () => ({ active: note.token }));
						}}
						onClick={(event) => {
							if (event.target instanceof Element && !event.target.closest('button'))
								event.currentTarget.querySelector('textarea')?.focus();
						}}>
						<span className={styles.number} aria-hidden="true">
							{index + 1}
						</span>
						<div className={styles.words}>
							<span className={styles.name} title={note.name}>
								{note.name}
							</span>
							<TextArea
								embedded
								className={styles.text}
								rows={1}
								maxLength={4000}
								aria-label={`${index + 1} · ${note.name}`}
								placeholder={t(locale, 'What to change')}
								value={note.text}
								onChange={(event) => {
									const text = event.target.value;
									setPageNotes(task, tab, (state) => ({
										notes: state.notes.map((item) =>
											item.token === note.token ? { ...item, text } : item
										),
									}));
								}}
								onKeyDown={(event) => {
									if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing)
										return;
									event.preventDefault();
									if (event.metaKey || event.ctrlKey) void hand(!terminal);
									else if (!picking) pick();
								}}
							/>
						</div>
						<IconButton
							label={`${t(locale, 'Delete note')} ${index + 1}`}
							disabled={busy}
							onClick={() =>
								setPageNotes(task, tab, (state) => {
									const left = state.notes.filter((item) => item.token !== note.token);
									return { notes: left, active: null, open: left.length > 0 };
								})
							}>
							<Glyph name="trash" size={13} />
						</IconButton>
					</div>
				))}
				<Button variant="ghost" className={styles.more} aria-pressed={picking} onClick={pick}>
					<Glyph name="pick" size={14} />
					{t(locale, 'Select another element')}
				</Button>
			</div>
			<div className={styles.foot} data-size="l">
				<div className={styles.toggle}>
					<span aria-hidden="true">{t(locale, 'Add page screenshot')}</span>
					<Switch
						label={t(locale, 'Add page screenshot')}
						checked={shot}
						onChange={(value) => {
							lastShot = value;
							setShot(value);
						}}
					/>
				</div>
				{!terminal && (
					<Button
						appearance="primary"
						disabled={busy}
						aria-busy={busy}
						onClick={() => {
							void hand(true);
						}}>
						{sendNoteCount(locale, notes.length)}
					</Button>
				)}
				<Button
					appearance={terminal ? 'primary' : 'neutral'}
					disabled={busy}
					onClick={() => {
						void hand(false);
					}}>
					{t(locale, 'Add to message')}
				</Button>
			</div>
		</section>
	);
}
