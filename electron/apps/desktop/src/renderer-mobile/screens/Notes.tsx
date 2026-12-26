/**
 * spec/remote-access-and-mobile#phone-notes: the machine's notes on the phone — the list grouped by project with its filter, one note to read (the note's
 * own Markdown preview, checkboxes that toggle) and to write (a plain field, saved 500 ms after the last edit and merged by
 * main with changes made elsewhere), its project, copying and deleting. The note chat and tasks from a note stay on the computer.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
	filterNotes,
	noteGroups,
	noteTitle,
	relativeAge,
	t,
	type Locale,
	type NoteDocument,
	type NoteSummary,
} from '@brigadir/core';
import { Button } from '../../renderer/ui/Controls';
import { StatusTile } from '../../renderer/ui/StatusTile';
import { Glyph } from '../../renderer/ui/Glyph';
import { renderNote, toggleInText } from '../../renderer/note-markdown';
import { useNoteImages } from '../../renderer/note-images';
import { BackButton, NavBar, NavIcon, NavState, TitleBar } from '../ui/Nav';
import { Group, RowIcon, Sheet, SheetRow } from '../ui/Sheet';
import { Icon } from '../ui/Icon';
import { DeleteSheet, Empty, GroupHead, ProjectSheet, useProjects } from '../ui/Groups';
import { Loading } from '../ui/Loading';
import { back, leaveScreen, navigate, openSheet, useRouter } from '../router';
import { useMobile, useOffline } from '../store';
import { openTextLink } from '../chat/links';
import s from './Notes.module.css';
import screen from './Screen.module.css';
import lists from '../ui/Groups.module.css';
import files from '../tools/Files.module.css';

const untitled = (locale: Locale, title: string) => title || t(locale, 'Untitled note');
/** The last notes read, kept in this page's memory: a note opens from it while the machine is away. */
const seen = new Map<string, NoteDocument>();

/** Creates a note in `project` (null — none) and opens it, the field first. */
async function createNote(project: string | null, locale: Locale): Promise<string | null> {
	try {
		const id = await window.brigadir.createNote(project, '');
		navigate({ screen: 'note', noteId: id });
		return null;
	} catch {
		return t(locale, 'Could not create the note.');
	}
}

const openChecks = (note: NoteSummary) =>
	note.checks !== undefined && note.checks.done < note.checks.total;
/** «2 of 4 · returns page»: the checkboxes and a line of the note; none of them — no second line. */
function noteLine(note: NoteSummary, locale: Locale) {
	const { checks, excerpt } = note;
	if (!checks && !excerpt) return {};
	return {
		sub: (
			<>
				{checks && (
					<b className={s.checks}>
						{t(locale, '{n} of {total}')
							.replace('{n}', String(checks.done))
							.replace('{total}', String(checks.total))}
					</b>
				)}
				{checks && excerpt && ' · '}
				{excerpt}
			</>
		),
	};
}
/** When it changed, and how many tasks were made from it. */
function NoteTail({ note, locale }: { note: NoteSummary; locale: Locale }) {
	return (
		<>
			{note.tasks > 0 && (
				<span
					className={s.tasks}
					aria-label={`${t(locale, 'Tasks from this note')}: ${note.tasks}`}>
					<Glyph name="task-new" size={12} />
					{note.tasks}
				</span>
			)}
			<time dateTime={note.updatedAt}>{relativeAge(locale, note.updatedAt)}</time>
		</>
	);
}

export function NotesScreen({ locale }: { locale: Locale }) {
	const notes = useMobile((state) => state.notes),
		offline = useOffline();
	const [query, setQuery] = useState(''),
		[found, setFound] = useState<{ query: string; ids: ReadonlySet<string> } | null>(null),
		[error, setError] = useState<string | null>(null);
	const needle = query.trim().toLowerCase();
	// Titles match at once; main reads the texts and adds the notes they match (spec/notifications-slack-notes-and-schedules#notes-entry).
	useEffect(() => {
		if (!needle || offline) return setFound(null);
		let active = true;
		const timer = setTimeout(
			() =>
				void window.brigadir.searchNotes(needle).then(
					(ids) => active && setFound({ query: needle, ids: new Set(ids) }),
					() => {}
				),
			120
		);
		return () => {
			active = false;
			clearTimeout(timer);
		};
	}, [needle, notes, offline]);
	const { projects } = useProjects();
	const groups = useMemo(
		() => noteGroups(filterNotes(notes ?? [], needle, found), projects),
		[notes, needle, found, projects]
	);
	const create = (project: string | null) => {
		setError(null);
		void createNote(project, locale).then(setError);
	};
	return (
		<div className={screen.screen} data-screen="notes">
			<TitleBar
				title={t(locale, 'Notes')}
				right={
					<NavIcon
						icon="plus"
						label={t(locale, 'New note')}
						disabled={offline}
						onClick={() => create(null)}
					/>
				}
			/>
			<div className={screen.scroll}>
				<label className={screen.search}>
					<Icon name="search" size={18} />
					<input
						type="search"
						value={query}
						aria-label={t(locale, 'Filter notes')}
						placeholder={t(locale, 'Filter notes')}
						onChange={(event) => setQuery(event.target.value)}
					/>
				</label>
				{error && (
					<p className={lists.error} role="alert">
						{error}
					</p>
				)}
				<div className={offline ? `${lists.groups} ${screen.dim}` : lists.groups} data-notes-list>
					{groups.map((group) => {
						const name = group.project ? group.project.name : t(locale, 'No project');
						return (
							<section
								key={group.id || '-'}
								aria-label={name}
								data-notes-group={group.id || 'none'}>
								<GroupHead
									name={name}
									count={group.notes.length}
									add={{
										label: t(locale, 'New note'),
										disabled: offline,
										run: () => create(group.project?.id ?? null),
										data: { 'data-note-new': group.id || 'none' },
									}}
								/>
								<Group flat>
									{group.notes.map((note) => (
										<SheetRow
											key={note.id}
											icon={
												<StatusTile glyph="note" tone={openChecks(note) ? 'accent' : 'neutral'} />
											}
											title={untitled(locale, note.title)}
											{...noteLine(note, locale)}
											tail={<NoteTail note={note} locale={locale} />}
											data={{ noteRow: note.id }}
											onClick={() => navigate({ screen: 'note', noteId: note.id })}
										/>
									))}
								</Group>
							</section>
						);
					})}
					{notes && !groups.length && (
						<Empty glyph="note" title={t(locale, needle ? 'No matches' : 'No notes yet')}>
							{!needle && !offline && (
								<Button size="xl" appearance="primary" onClick={() => create(null)}>
									{t(locale, 'New note')}
								</Button>
							)}
						</Empty>
					)}
					{!notes && !offline && <Loading locale={locale} />}
				</div>
			</div>
		</div>
	);
}

type SaveState = 'saved' | 'saving' | 'failed';
type NoteState =
	| { kind: 'loading' }
	| { kind: 'open'; doc: NoteDocument }
	| { kind: 'deleted' }
	| { kind: 'failed' };
/**
 * One note on the phone, as `NotesScreen` keeps it on the computer (spec/notifications-slack-notes-and-schedules#note-concurrent): an edit is saved 500 ms
 * later with the file text it started from, one save at a time; main merges a file changed since and the field takes the
 * merged text. A change from elsewhere re-reads the note only while none of the phone's edits waits or saves.
 */
function useNote(id: string) {
	const cached = seen.get(id);
	const [state, setState] = useState<NoteState>(
			cached ? { kind: 'open', doc: cached } : { kind: 'loading' }
		),
		[text, setText] = useState(cached?.text ?? ''),
		[save, setSave] = useState<SaveState>('saved');
	const pending = useRef<{ text: string; base: string | null } | null>(null),
		saving = useRef<string | null>(null),
		known = useRef<string | null>(cached?.text ?? null),
		saves = useRef(0),
		chain = useRef<Promise<void>>(Promise.resolve()),
		timer = useRef<ReturnType<typeof setTimeout>>(undefined);
	const flush = useCallback((): Promise<void> => {
		clearTimeout(timer.current);
		const run = chain.current.then(async () => {
			const next = pending.current;
			if (!next) return;
			pending.current = null;
			saving.current = next.text;
			try {
				const written = await window.brigadir.writeNote(id, next.text, next.base);
				saves.current++;
				saving.current = null;
				if (!pending.current) {
					known.current = written.text;
					if (written.text !== next.text)
						setText((current) => (current === next.text ? written.text : current));
					setSave('saved');
				}
				const doc = seen.get(id);
				if (doc) seen.set(id, { ...doc, text: written.text, updatedAt: written.updatedAt });
			} catch {
				saving.current = null;
				// A newer edit holds this one's words too: it merges from where this one started.
				const typed = pending.current as { text: string; base: string | null } | null;
				pending.current = typed ? { text: typed.text, base: next.base } : next;
				setSave('failed');
			}
		});
		chain.current = run.catch(() => {});
		return run;
	}, [id]);
	useEffect(() => {
		let active = true;
		const read = () => {
			const begun = saves.current;
			return window.brigadir.readNote(id).then(
				(doc) => {
					if (!active) return;
					seen.set(id, doc);
					// An edit waits or saves, or a save ended since this read began: the field keeps its text.
					if (pending.current || saving.current !== null || begun !== saves.current) {
						setState({ kind: 'open', doc: { ...doc, text: known.current ?? doc.text } });
						return;
					}
					known.current = doc.text;
					setState({ kind: 'open', doc });
					setText(doc.text);
				},
				() => {
					if (!active) return;
					setState((current) => (current.kind === 'open' ? current : { kind: 'failed' }));
				}
			);
		};
		void read();
		const off = window.brigadir.onNotesChanged((change) => {
			if (change.id !== id) return;
			if (change.kind === 'deleted') {
				seen.delete(id);
				setState({ kind: 'deleted' });
			} else void read();
		});
		// Locking the phone or leaving the app saves at once: the page may not come back.
		const hide = () => {
			if (document.visibilityState === 'hidden') void flush();
		};
		document.addEventListener('visibilitychange', hide);
		return () => {
			active = false;
			off();
			document.removeEventListener('visibilitychange', hide);
			void flush();
		};
	}, [id, flush]);
	const change = useCallback(
		(next: string) => {
			setText(next);
			const base = pending.current?.base ?? saving.current ?? known.current ?? null;
			pending.current = { text: next, base };
			setSave('saving');
			clearTimeout(timer.current);
			timer.current = setTimeout(() => void flush(), 500);
		},
		[flush]
	);
	return { state, text, save, change, flush };
}

export function NoteScreen({ noteId, locale }: { noteId: string; locale: Locale }) {
	const offline = useOffline(),
		{ sheet } = useRouter();
	const note = useNote(noteId);
	const doc = note.state.kind === 'open' ? note.state.doc : null;
	const [view, setView] = useState<'preview' | 'text' | null>(null),
		field = useRef<HTMLTextAreaElement>(null);
	// A note opens as the preview; an empty one as the field (a new note too).
	const shown = offline ? 'preview' : (view ?? (doc && !doc.text.trim() ? 'text' : 'preview'));
	useEffect(() => {
		if (shown === 'text' && view === null && doc) field.current?.focus({ preventScroll: true });
	}, [shown, view === null, doc !== null]);
	const { projects } = useProjects();
	const project = doc?.project ? projects.find((item) => item.id === doc.project) : undefined;
	const projectName = project?.name ?? t(locale, 'No project');
	const title = untitled(locale, doc ? noteTitleOf(note.text, doc) : '');
	const html = useMemo(() => (doc && !doc.tooLarge ? renderNote(note.text) : ''), [note.text, doc]);
	const preview = useRef<HTMLDivElement>(null);
	useNoteImages(preview, shown === 'preview' ? html : '');
	const editable = !offline && doc !== null && !doc.tooLarge;
	return (
		<div className={screen.screen} data-screen="note" data-note={noteId}>
			<NavBar
				left={<BackButton label={t(locale, 'Notes')} locale={locale} onClick={back} />}
				title={doc ? title : t(locale, 'Notes')}
				{...(doc
					? {
							sub:
								note.save === 'saved' ? (
									`${projectName} · ${relativeAge(locale, doc.updatedAt)}`
								) : (
									<>
										{projectName}
										{' · '}
										<NavState tone={note.save === 'failed' ? 'red' : 'neutral'}>
											{t(locale, note.save === 'failed' ? 'Not saved' : 'Saving')}
										</NavState>
									</>
								),
						}
					: {})}
				right={
					doc && !offline ? (
						<>
							{editable && (
								<NavIcon
									{...(shown === 'text' ? { icon: 'eye' as const } : { glyph: 'edit' as const })}
									label={t(locale, shown === 'text' ? 'Preview' : 'Edit')}
									onClick={() => setView(shown === 'text' ? 'preview' : 'text')}
								/>
							)}
							<NavIcon
								icon="more"
								label={t(locale, 'Note actions')}
								onClick={() => openSheet({ kind: 'note-actions' })}
							/>
						</>
					) : undefined
				}
			/>
			{note.save === 'failed' && (
				<div className={s.save} data-note-save="failed" role="alert">
					<span className={s.failed}>
						{t(locale, 'Could not save the note. Changes are kept.')}
					</span>
					<button type="button" className={s.retry} onClick={() => void note.flush()}>
						{t(locale, 'Retry')}
					</button>
				</div>
			)}
			{note.state.kind === 'loading' ? (
				<Loading locale={locale} />
			) : note.state.kind === 'deleted' || note.state.kind === 'failed' ? (
				<Empty
					glyph="note"
					title={t(
						locale,
						note.state.kind === 'deleted' ? 'The note was deleted' : 'Could not open the note.'
					)}
				/>
			) : doc?.tooLarge ? (
				<Empty glyph="note" title={t(locale, 'The note is too large to open')} />
			) : shown === 'text' ? (
				<textarea
					ref={field}
					className={s.field}
					value={note.text}
					aria-label={t(locale, 'Note text')}
					placeholder={t(locale, 'Write a note in Markdown')}
					autoCapitalize="sentences"
					spellCheck
					data-note-text
					onChange={(event) => note.change(event.target.value)}
				/>
			) : note.text.trim() ? (
				<div className={screen.scroll}>
					<div
						ref={preview}
						className={`${files.markdown} ${s.preview}`}
						data-markdown
						data-note-preview
						onClick={(event) => {
							const target = event.target as HTMLElement;
							const mark = target.closest<HTMLInputElement>('input[data-note-line]');
							if (mark) {
								event.preventDefault();
								if (!editable) return;
								const next = toggleInText(note.text.split('\n'), Number(mark.dataset.noteLine) - 1);
								if (next) note.change(next.join('\n'));
								return;
							}
							openTextLink(event);
						}}
						dangerouslySetInnerHTML={{ __html: html }}
					/>
				</div>
			) : (
				<Empty glyph="note" title={t(locale, 'Empty note')}>
					{editable && (
						<Button size="xl" appearance="primary" onClick={() => setView('text')}>
							{t(locale, 'Write')}
						</Button>
					)}
				</Empty>
			)}
			{doc && sheet?.kind === 'note-actions' && (
				<Sheet label={t(locale, 'Note actions')} title={title} locale={locale} close={back}>
					<Group>
						<SheetRow
							icon={
								<RowIcon>
									<Icon name="folder" size={18} />
								</RowIcon>
							}
							title={t(locale, 'Project')}
							sub={projectName}
							chevron
							data={{ noteProject: '' }}
							onClick={() => openSheet({ kind: 'note-project' })}
						/>
						{!doc.tooLarge && (
							<SheetRow
								icon={
									<RowIcon>
										<Icon name="copy" size={18} />
									</RowIcon>
								}
								title={t(locale, 'Copy Markdown')}
								onClick={() => {
									void navigator.clipboard?.writeText(note.text).catch(() => {});
									back();
								}}
							/>
						)}
					</Group>
					<Group>
						<SheetRow
							icon={
								<RowIcon danger>
									<Glyph name="trash" size={18} />
								</RowIcon>
							}
							title={t(locale, 'Delete note')}
							danger
							data={{ noteDelete: '' }}
							onClick={() => openSheet({ kind: 'note-delete' })}
						/>
					</Group>
				</Sheet>
			)}
			{doc && sheet?.kind === 'note-project' && (
				<ProjectSheet
					label={t(locale, 'Note project')}
					locale={locale}
					glyph="note"
					value={doc.project}
					choose={(project) => void window.brigadir.setNoteProject(noteId, project).catch(() => {})}
					data={(id) => ({ noteProjectChoice: id })}
				/>
			)}
			{doc && sheet?.kind === 'note-delete' && (
				<DeleteSheet
					title={t(locale, 'Delete the note?')}
					text={t(locale, 'The note and its chat will be deleted. Tasks from it stay.')}
					error={t(locale, 'Could not delete the note.')}
					locale={locale}
					run={async () => {
						await window.brigadir.deleteNote(noteId);
						seen.delete(noteId);
						leaveScreen();
					}}
					data={{
						sheet: { 'data-note-delete-sheet': '' },
						confirm: { 'data-note-delete-confirm': '' },
					}}
				/>
			)}
		</div>
	);
}
/** The title the field's text gives now (the list's title until the first save comes back). */
function noteTitleOf(text: string, doc: NoteDocument): string {
	return text === doc.text ? doc.title : noteTitle(text);
}
