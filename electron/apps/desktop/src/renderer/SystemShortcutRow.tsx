import { useEffect, useState } from 'react';
import {
	assignShortcut,
	commandAccelerator,
	keymapConflicts,
	menuCommands,
	shortcutConflict,
	t,
	type AppSettings,
	type Locale,
} from '@brigadir/core';
import { ShortcutField, commandName, shortcutConflictText } from './ui/ShortcutField';
import { SettingsRow } from './SettingsForm';

/**
 * spec/search-menus-and-commands#system-wide-shortcut (rule 17): the row of a module's popup with the system-wide key of its command, in the keymap's key field; amber
 * `Taken by another app` when the system refuses the registration.
 */
export function useSystemShortcutRow({
	command: id,
	taken,
	locale,
	settings,
	busy,
	update,
}: {
	command: string;
	taken: boolean;
	locale: Locale;
	settings: AppSettings;
	busy: boolean;
	update(patch: Partial<AppSettings>): void;
}) {
	const [recording, setRecording] = useState(false),
		[clash, setClash] = useState<string | null>(null);
	// The menu and the system-wide registration would take the key before the field sees it.
	useEffect(() => {
		void window.brigadir.setShortcutRecording(recording).catch(() => {});
	}, [recording]);
	useEffect(() => () => void window.brigadir.setShortcutRecording(false).catch(() => {}), []);
	const { keymap, modules } = settings,
		command = menuCommands.find((item) => item.id === id),
		key = command ? (commandAccelerator(command, keymap) ?? null) : null,
		conflict = keymapConflicts(keymap, modules).some((pair) => pair.includes(id));
	return (
		<SettingsRow
			label={t(locale, 'System-wide shortcut')}
			hint={
				clash ??
				(taken
					? t(locale, 'Taken by another app')
					: t(locale, 'Works when Brigadir is in the background.'))
			}
			warning={clash !== null || taken}>
			<ShortcutField
				locale={locale}
				label={commandName(locale, id)}
				value={key}
				recording={recording}
				conflict={conflict || taken}
				disabled={busy}
				onRecording={(on) => {
					if (on) setClash(null);
					setRecording(on);
				}}
				onKey={(accelerator) => {
					// A key another command or the system holds is not taken from it here: the line says who has it.
					const found = shortcutConflict(keymap, id, accelerator, modules);
					if (found) {
						setClash(shortcutConflictText(locale, accelerator, found));
						return;
					}
					setClash(null);
					update({ keymap: assignShortcut(keymap, id, accelerator, false, modules) });
				}}
			/>
		</SettingsRow>
	);
}
