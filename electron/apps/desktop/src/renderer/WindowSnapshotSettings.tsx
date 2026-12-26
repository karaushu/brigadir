import { useEffect, useState } from 'react';
import { t, type AppSettings, type Locale, type WindowSnapshotState } from '@brigadir/core';
import { Button } from './ui/Controls';
import { SettingsRow, SettingsSection } from './SettingsForm';
import { useSystemShortcutRow } from './SystemShortcutRow';

/** spec/composer#window-snapshot: the module's popup — macOS's Screen Recording permission and the system-wide key. */
export function WindowSnapshotSettings({
	locale,
	settings,
	busy,
	update,
}: {
	locale: Locale;
	settings: AppSettings;
	busy: boolean;
	update(patch: Partial<AppSettings>): void;
}) {
	const [state, setState] = useState<WindowSnapshotState | null>(null);
	// The permission changes in System Settings, so it is read again when the person comes back.
	useEffect(() => {
		let live = true;
		const read = () =>
			void window.brigadir
				.readWindowSnapshotState()
				.then((value) => live && setState(value))
				.catch(() => {});
		read();
		window.addEventListener('focus', read);
		return () => {
			live = false;
			window.removeEventListener('focus', read);
		};
	}, [settings.keymap]);
	const shortcut = useSystemShortcutRow({
		command: 'window-snapshot',
		taken: state?.shortcutTaken === true,
		locale,
		settings,
		busy,
		update,
	});
	return (
		<SettingsSection label={t(locale, 'Window snapshots')} disabled={busy}>
			{shortcut}
			{state && state.access !== 'notNeeded' && (
				<WindowSnapshotAccessRow locale={locale} granted={state.access === 'granted'} />
			)}
		</SettingsSection>
	);
}
export function WindowSnapshotAccessRow({ locale, granted }: { locale: Locale; granted: boolean }) {
	return (
		<SettingsRow
			label={t(locale, 'Screen recording')}
			hint={
				granted ? undefined : t(locale, 'Allow screen recording for Brigadir, then restart it.')
			}
			warning={!granted}>
			{granted ? (
				t(locale, 'Allowed')
			) : (
				<Button onClick={() => void window.brigadir.openWindowSnapshotAccess().catch(() => {})}>
					{t(locale, 'Open System Settings')}
				</Button>
			)}
		</SettingsRow>
	);
}
