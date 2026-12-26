import { useWorkspace } from './store';
import { useEffect, useRef, useState } from 'react';
import {
	autonomyAnswererLabel,
	autonomyLevelLine,
	autonomyPointTable,
	autonomyPoints,
	autonomyTable,
	defaultStopEntries,
	defaultStopList,
	isGuardedStopEntry,
	stopEntryText,
	stopListLimits,
	t,
	type StopEntry,
	type AppSettings,
	type AutonomyLevel,
	type AutonomyPoint,
	type AutonomySettings as Autonomy,
	type Locale,
} from '@brigadir/core';
import { Button, IconButton, Popup, Segments, Switch } from './ui/Controls';
import { Glyph } from './ui/Glyph';
import { TextInput } from './ui/Input';
import { SettingsRow, SettingsSection } from './SettingsForm';
import { AutonomyPopup } from './AutonomyPopup';
import { autonomyChoices, autonomyLevelName, autonomyPointLabel } from './autonomy-ui';
import styles from './AutonomySettings.module.css';

/**
 * spec/autonomy#settings: Settings ▸ Autonomy — `Level` (the presets as segments, `Custom` once the table exists, the level's line under
 * them), `Decision points` (who answers each point at the chosen level; a choice off the preset's column makes the level Custom and saves
 * the table as it stands) and `Stop list` (edited in place). A preset picked again keeps the Custom table for later.
 */
export function AutonomySettings({
	settings,
	locale,
	busy,
	update,
	setLevel,
	setProjectLevel,
}: {
	settings: AppSettings;
	locale: Locale;
	busy: boolean;
	update(patch: Partial<AppSettings>): Promise<void>;
	/** spec/autonomy#change: the global level goes through the one command that changes a level. */
	setLevel(level: AutonomyLevel): Promise<void>;
	/** spec/autonomy#project-level: null — the project follows the global level. */
	setProjectLevel(projectId: string, level: AutonomyLevel | null): Promise<void>;
}) {
	const autonomy = settings.autonomy,
		level = autonomy.level === 'custom' && !autonomy.custom ? 'off' : autonomy.level,
		shown = autonomyTable(level, autonomy.custom);
	// The level may have changed since this window read its settings (the rail tile, another window): a save of the table or the stop
	// list carries the live level, so it never brings an old one back.
	const live = useWorkspace((state) => state.appearance.autonomy);
	const projects = useWorkspace((state) => state.workspace?.projects) ?? [];
	const save = (patch: Partial<Autonomy>) =>
		update({
			autonomy: {
				...autonomy,
				...(live
					? {
							level: live.level,
							custom: live.custom,
							...(live.projects ? { projects: live.projects } : {}),
						}
					: {}),
				...patch,
			},
		});
	const answer = (point: AutonomyPoint, value: string) => {
		if (value === shown[point]) return;
		void save({ level: 'custom', custom: { ...shown, [point]: value } });
	};
	return (
		<>
			<SettingsSection title={t(locale, 'Level')} disabled={busy} plain>
				<div className={styles.level} data-size="m" data-settings-row={t(locale, 'Level')}>
					<Segments
						stretch
						label={t(locale, 'Autonomy')}
						value={level}
						options={autonomyChoices(autonomy.custom).map((value) => ({
							value,
							label: autonomyLevelName(locale, value),
						}))}
						optionAttribute="autonomy-level"
						onChange={(value) => {
							void setLevel(value as AutonomyLevel);
						}}
					/>
					<small className={styles.line}>{t(locale, autonomyLevelLine[level])}</small>
				</div>
			</SettingsSection>
			{projects.length > 0 && (
				<SettingsSection title={t(locale, 'Projects')} disabled={busy}>
					{projects.map((project) => (
						<SettingsRow key={project.id} label={project.name}>
							<span data-autonomy-project={project.id}>
								<AutonomyPopup
									project
									locale={locale}
									level={(live?.projects ?? autonomy.projects)?.[project.id] ?? null}
									global={{ level, custom: autonomy.custom }}
									noGit={false}
									onChange={(value) => void setProjectLevel(project.id, value)}
								/>
							</span>
						</SettingsRow>
					))}
				</SettingsSection>
			)}
			<SettingsSection title={t(locale, 'Decision points')} disabled={busy}>
				{autonomyPoints.map((point) => (
					<SettingsRow key={point} label={t(locale, autonomyPointLabel[point])}>
						<span data-autonomy-point={point}>
							<Popup
								fit
								align="end"
								label={t(locale, autonomyPointLabel[point])}
								value={shown[point]}
								options={autonomyPointTable[point].choices.map((value) => ({
									value,
									label: t(locale, autonomyAnswererLabel[value]),
								}))}
								onChange={(value) => answer(point, value)}
							/>
						</span>
					</SettingsRow>
				))}
			</SettingsSection>
			<StopList
				list={autonomy.stopList}
				locale={locale}
				busy={busy}
				save={(stopList) => save({ stopList })}
			/>
		</>
	);
}

/**
 * spec/autonomy#settings, spec/autonomy#stop-list: one row per entry — its text, a click on it edits in place (Enter saves, Esc cancels);
 * `Delete` on the row's hover, then the entry's `Ask` switch at the end (spec/autonomy#stop-ask: off, the agent does it without asking; its
 * text in --fg2). `Add entry` puts an empty field at the end, its switch on; `Restore defaults` brings the eleven back, every switch on. A
 * default entry shows in the interface language and stays English unless the person rewrites it.
 */
function StopList({
	list,
	locale,
	busy,
	save,
}: {
	list: readonly StopEntry[];
	locale: Locale;
	busy: boolean;
	save(list: StopEntry[]): Promise<void>;
}) {
	/** The row being edited; `list.length` — the new entry at the end. */
	const [editing, setEditing] = useState<number | null>(null),
		[draft, setDraft] = useState(''),
		field = useRef<HTMLInputElement>(null),
		/** The row the field edits now: a blur after Esc or Enter finds it closed. */
		open = useRef<number | null>(null);
	const shown = (entry: string) => stopEntryText(locale, entry);
	useEffect(() => {
		if (editing === null) return;
		field.current?.focus();
		field.current?.select();
	}, [editing]);
	const edit = (index: number) => {
		open.current = index;
		setEditing(index);
		setDraft(index < list.length ? shown(list[index]!.text) : '');
	};
	const finish = (keep: boolean) => {
		const index = open.current;
		open.current = null;
		setEditing(null);
		if (index === null || !keep) return;
		const text = draft.replace(/\s+/g, ' ').trim().slice(0, stopListLimits.chars);
		if (!text) return;
		if (index >= list.length) {
			void save([...list, { text, ask: true }]);
			return;
		}
		// An unchanged default entry keeps its English text: the agent reads it as typed.
		if (text === shown(list[index]!.text)) return;
		void save(list.map((entry, at) => (at === index ? { ...entry, text } : entry)));
	};
	const restored =
		list.length === defaultStopList.length &&
		list.every((entry, index) => entry.text === defaultStopList[index] && entry.ask);
	return (
		<SettingsSection
			title={t(locale, 'Stop list')}
			disabled={busy}
			actions={
				<>
					<Button
						variant="ghost"
						disabled={busy || restored}
						onClick={() => {
							open.current = null;
							setEditing(null);
							void save(defaultStopEntries());
						}}>
						{t(locale, 'Restore defaults')}
					</Button>
					<Button
						disabled={busy || list.length >= stopListLimits.entries || editing === list.length}
						onClick={() => edit(list.length)}>
						<Glyph name="plus" size={11} />
						{t(locale, 'Add entry')}
					</Button>
				</>
			}
			footnote={t(
				locale,
				'Brigadir holds common commands for these actions until you answer. Scripts and unusual commands can pass.'
			)}>
			{[...list, ...(editing === list.length ? [{ text: '', ask: true }] : [])].map(
				(entry, index) =>
					editing === index ? (
						<div key={`edit-${index}`} className={styles.stop} data-editing data-size="s">
							<TextInput
								ref={field}
								value={draft}
								maxLength={stopListLimits.chars}
								aria-label={t(locale, 'Stop list')}
								placeholder={t(locale, 'A new action')}
								className={styles.field}
								onChange={(event) => setDraft(event.target.value)}
								onBlur={() => finish(true)}
								onKeyDown={(event) => {
									if (event.key === 'Enter') {
										event.preventDefault();
										finish(true);
									} else if (event.key === 'Escape') {
										// Esc cancels the edit only; the Settings window stays.
										event.preventDefault();
										event.stopPropagation();
										finish(false);
									}
								}}
							/>
						</div>
					) : (
						<div
							key={`${index}-${entry.text}`}
							className={styles.stop}
							data-size="s"
							data-stop-entry
							data-ask={entry.ask}>
							<button
								type="button"
								className={styles.text}
								title={t(locale, 'Edit')}
								onClick={() => edit(index)}>
								{shown(entry.text)}
							</button>
							<IconButton
								label={t(locale, 'Delete')}
								className={styles.delete}
								onClick={() => {
									open.current = null;
									setEditing(null);
									void save(list.filter((_, at) => at !== index));
								}}>
								<Glyph name="trash" size={13} />
							</IconButton>
							{!isGuardedStopEntry(entry.text) && entry.ask && (
								<small className={styles.hold}>{t(locale, 'Instruction only')}</small>
							)}
							<span className={styles.ask}>
								<Switch
									label={t(locale, 'Ask (stop list)')}
									checked={entry.ask}
									onChange={(ask) =>
										void save(list.map((item, at) => (at === index ? { ...item, ask } : item)))
									}
								/>
							</span>
						</div>
					)
			)}
		</SettingsSection>
	);
}
