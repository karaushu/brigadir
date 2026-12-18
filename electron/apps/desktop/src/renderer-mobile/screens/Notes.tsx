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
	projectColors,
	relativeAge,
	t,
	type Locale,
	type NoteDocument,
	type NoteSummary,
} from '@brigadir/core';
import { Button, Segments } from '../../renderer/ui/Controls';
import { Glyph } from '../../renderer/ui/Glyph';
import { renderNote, toggleInText } from '../../renderer/note-markdown';
import { BackButton, NavBar, NavIcon } from '../ui/Nav';
import { Group, RowIcon, Sheet, SheetRow } from '../ui/Sheet';
import { Icon } from '../ui/Icon';
import { Loading } from '../ui/Loading';
import { back, leaveScreen, navigate, openSheet, useRouter } from '../router';
import { useMobile, useOffline } from '../store';
import s from './Notes.module.css';
import screen from './Screen.module.css';
import sheets from './Sheets.module.css';
import files from '../tools/Files.module.css';

const untitled = (locale: Locale, title: string) => title || t(locale, 'Untitled note');
/** The note glyph on a 30 pt tile, as a sheet row's icon. */
const NoteTile = () => (
	<RowIcon>
		<Glyph name="note" size={18} />
	</RowIcon>
);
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

/** Home's `Notes` row: the count and a chevron; shown while the machine's notes module is on. */
export function NotesRow({ locale }: { locale: Locale }) {
	const module = useMobile((state) => state.notesModule),
		notes = useMobile((state) => state.notes);
	if (!module) return null;
	return (
		<Group className={s.flush}>
			<SheetRow
				icon={<NoteTile />}
				title={t(locale, 'Notes')}
				tail={notes ? <span className={s.count}>{notes.length}</span> : undefined}
				chevron
				data={{ notesRow: '' }}
				onClick={() => navigate({ screen: 'notes' })}
			/>
		</Group>
	);
}

/** «edited 5 min ago · ✎ 2»: when it changed, and the tasks made from it. */
function NoteLine({ note, locale }: { note: NoteSummary; locale: Locale }) {
	return (
		<>
			<time dateTime={note.updatedAt}>{relativeAge(locale, note.updatedAt)}</time>
			{note.tasks > 0 && (
				<>
					{' · '}
					<span
						className={s.tasks}
						aria-label={`${t(locale, 'Tasks from this note')}: ${note.tasks}`}>
						<Glyph name="task-new" size={11} />
						{note.tasks}
					</span>
				</>
			)}
		</>
	);
}

export function NotesScreen({ locale }: { locale: Locale }) {
	const notes = useMobile((state) => state.notes),
		workspace = useMobile((state) => state.workspace),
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
	const projects = workspace?.projects ?? [];
	const colors = useMemo(() => projectColors(projects.map((project) => project.id)), [workspace]);
	const groups = useMemo(
		() => noteGroups(filterNotes(notes ?? [], needle, found), projects),
		[notes, needle, found, workspace]
	);
	const create = (project: string | null) => {
		setError(null);
		void createNote(project, locale).then(setError);
	};
	return (
		<div className={screen.screen} data-screen="notes">
			<NavBar
				left={<BackButton label={t(locale, 'Projects')} locale={locale} onClick={back} />}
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
					<p className={s.error} role="alert">
						{error}
					</p>
				)}
				<div className={offline ? `${s.groups} ${screen.dim}` : s.groups} data-notes-list>
					{groups.map((group) => {
						const name = group.project ? group.project.name : t(locale, 'No project');
						return (
							<section
								key={group.id || '-'}
								aria-label={name}
								data-notes-group={group.id || 'none'}>
								<div className={s.head}>
									{group.project ? (
										<i
											className={s.dot}
											style={{
												background: `var(--project-${colors.get(group.project.id) ?? 0})`,
											}}
										/>
									) : (
										<Glyph name="note" size={14} />
									)}
									<span className="ell">{name}</span>
									<span className={s.headCount}>{group.notes.length}</span>
									<span className={s.space} />
									<button
										type="button"
										className={s.headNew}
										aria-label={`${t(locale, 'New note')} · ${name}`}
										disabled={offline}
										data-note-new={group.id || 'none'}
										onClick={() => create(group.project?.id ?? null)}>
										<Icon name="plus" size={20} />
									</button>
								</div>
								<Group>
									{group.notes.map((note) => (
										<SheetRow
											key={note.id}
											icon={<NoteTile />}
											title={untitled(locale, note.title)}
											sub={<NoteLine note={note} locale={locale} />}
											data={{ noteRow: note.id }}
											onClick={() => navigate({ screen: 'note', noteId: note.id })}
										/>
									))}
								</Group>
							</section>
						);
					})}
					{notes && !groups.length && (
						<div className={s.empty}>
							<Glyph name="note" size={28} />
							<b>{t(locale, needle ? 'No matches' : 'No notes yet')}</b>
							{!needle && !offline && (
								<Button size="xl" appearance="primary" onClick={() => create(null)}>
									{t(locale, 'New note')}
								</Button>
							)}
						</div>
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
		workspace = useMobile((state) => state.workspace),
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
	const projects = workspace?.projects ?? [];
	const colors = useMemo(() => projectColors(projects.map((project) => project.id)), [workspace]);
	const project = doc?.project ? projects.find((item) => item.id === doc.project) : undefined;
	const projectName = project?.name ?? t(locale, 'No project');
	const title = untitled(locale, doc ? noteTitleOf(note.text, doc) : '');
	const html = useMemo(() => (doc && !doc.tooLarge ? renderNote(note.text) : ''), [note.text, doc]);
	const editable = !offline && doc !== null && !doc.tooLarge;
	return (
		<div className={screen.screen} data-screen="note" data-note={noteId}>
			<NavBar
				line={false}
				left={<BackButton label={t(locale, 'Notes')} locale={locale} onClick={back} />}
				title={doc ? title : t(locale, 'Notes')}
				{...(doc
					? {
							sub:
								note.save === 'saving' ? `${projectName} · ${t(locale, 'Saving…')}` : projectName,
						}
					: {})}
				right={
					doc && !offline ? (
						<NavIcon
							icon="more"
							quiet
							label={t(locale, 'Note actions')}
							onClick={() => openSheet({ kind: 'note-actions' })}
						/>
					) : undefined
				}
			/>
			{doc && !doc.tooLarge && (
				<div className={files.segments} data-size="l">
					<Segments
						size="l"
						className={files.wideSegments}
						label={t(locale, 'View')}
						options={[
							{ value: 'preview', label: t(locale, 'Preview') },
							{ value: 'text', label: t(locale, 'Text'), disabled: !editable },
						]}
						value={shown}
						onChange={(value) => setView(value as 'preview' | 'text')}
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
				</div>
			)}
			{note.state.kind === 'loading' ? (
				<Loading locale={locale} />
			) : note.state.kind === 'deleted' || note.state.kind === 'failed' ? (
				<div className={s.empty}>
					<Glyph name="note" size={28} />
					<b>
						{t(
							locale,
							note.state.kind === 'deleted' ? 'The note was deleted' : 'Could not open the note.'
						)}
					</b>
				</div>
			) : doc?.tooLarge ? (
				<div className={s.empty}>
					<Glyph name="note" size={28} />
					<b>{t(locale, 'The note is too large to open')}</b>
				</div>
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
							const link = target.closest('a');
							if (!link) return;
							event.preventDefault();
							const href = link.getAttribute('href') ?? '';
							const task = /^brigadir:\/\/task\/([\w-]+)\/([\w-]+)$/.exec(href);
							if (task) navigate({ screen: 'task', projectId: task[1]!, taskId: task[2]! });
							else if (/^(https?:|mailto:)/i.test(href))
								window.open(href, '_blank', 'noopener,noreferrer');
						}}
						dangerouslySetInnerHTML={{ __html: html }}
					/>
				</div>
			) : (
				<div className={s.empty}>
					<Glyph name="note" size={28} />
					<b>{t(locale, 'Empty note')}</b>
					{editable && (
						<Button size="xl" appearance="primary" onClick={() => setView('text')}>
							{t(locale, 'Write')}
						</Button>
					)}
				</div>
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
							title={t(locale, 'Delete note…')}
							danger
							data={{ noteDelete: '' }}
							onClick={() => openSheet({ kind: 'note-delete' })}
						/>
					</Group>
				</Sheet>
			)}
			{doc && sheet?.kind === 'note-project' && (
				<Sheet
					label={t(locale, 'Note project')}
					title={t(locale, 'Project')}
					locale={locale}
					close={back}>
					<Group>
						{[null, ...projects].map((item) => (
							<SheetRow
								key={item?.id ?? '-'}
								icon={
									<RowIcon>
										{item ? (
											<i
												className={s.dot}
												style={{ background: `var(--project-${colors.get(item.id) ?? 0})` }}
											/>
										) : (
											<Glyph name="note" size={18} />
										)}
									</RowIcon>
								}
								title={item?.name ?? t(locale, 'No project')}
								role="menuitemradio"
								checked={(item?.id ?? null) === (project ? doc.project : null)}
								selected={(item?.id ?? null) === (project ? doc.project : null)}
								tail={
									(item?.id ?? null) === (project ? doc.project : null) ? (
										<Icon name="tick" size={18} className={s.tick} />
									) : undefined
								}
								data={{ noteProjectChoice: item?.id ?? 'none' }}
								onClick={() => {
									void window.brigadir.setNoteProject(noteId, item?.id ?? null).catch(() => {});
									back();
								}}
							/>
						))}
					</Group>
				</Sheet>
			)}
			{doc && sheet?.kind === 'note-delete' && <DeleteSheet noteId={noteId} locale={locale} />}
		</div>
	);
}
/** The title the field's text gives now (the list's title until the first save comes back). */
function noteTitleOf(text: string, doc: NoteDocument): string {
	return text === doc.text ? doc.title : noteTitle(text);
}
function DeleteSheet({ noteId, locale }: { noteId: string; locale: Locale }) {
	const [busy, setBusy] = useState(false),
		[failed, setFailed] = useState(false);
	const run = async () => {
		setBusy(true);
		try {
			await window.brigadir.deleteNote(noteId);
			seen.delete(noteId);
			leaveScreen();
		} catch {
			setBusy(false);
			setFailed(true);
		}
	};
	return (
		<Sheet
			label={t(locale, 'Delete the note?')}
			title={t(locale, 'Delete the note?')}
			locale={locale}
			close={back}>
			<div data-note-delete-sheet>
				<p className={sheets.dialogText}>
					{t(locale, 'The note and its chat will be deleted. Tasks from it stay.')}
				</p>
				{failed && (
					<p className={`${sheets.dialogText} ${s.failed}`} role="alert">
						{t(locale, 'Could not delete the note.')}
					</p>
				)}
				<div className={sheets.dialogButtons} data-size="xl">
					<Button
						appearance="danger"
						className={sheets.wide}
						disabled={busy}
						data-note-delete-confirm
						onClick={() => void run()}>
						{t(locale, 'Delete')}
					</Button>
					<Button className={sheets.wide} onClick={back}>
						{t(locale, 'Cancel')}
					</Button>
				</div>
			</div>
		</Sheet>
	);
}
