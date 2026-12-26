import {
	autonomyNeedsWorktree,
	t,
	type AutonomyLevel,
	type AutonomySettings,
	type Locale,
} from '@brigadir/core';
import { autonomyChoices, autonomyGaugeShare, autonomyLevelName } from './autonomy-ui';
import { Popup, PopupMarks } from './ui/Controls';
import { GaugeGlyph } from './ui/Glyph';

/** The popup's value of `As in Settings` — the task follows the global level. */
const asInSettings = 'settings';

/** spec/autonomy#task-level: a task's own level — `As in Settings · <level>`, then the levels (Custom once its table exists). */
export function AutonomyPopup({
	locale,
	level,
	global,
	noGit,
	disabled = false,
	project = false,
	onChange,
}: {
	locale: Locale;
	/** Null — the task follows the global level. */ level: AutonomyLevel | null;
	global: Pick<AutonomySettings, 'level' | 'custom'>;
	/** spec/autonomy#worktree: no git repository, so a level that needs a worktree cannot be chosen. */ noGit: boolean;
	disabled?: boolean;
	/** spec/autonomy#project-level: the level of a project, not of a task: its first item is `As for all projects`. */ project?: boolean;
	onChange(level: AutonomyLevel | null): void;
}) {
	// spec/autonomy#worktree: the level the task gets — Custom before its table runs as Off, and without a git repository a level that
	// needs a worktree runs at Light.
	const settingsLevel: AutonomyLevel =
			noGit && autonomyNeedsWorktree(global.level, global.custom)
				? 'light'
				: global.level === 'custom' && !global.custom
					? 'off'
					: global.level,
		gauge = (value: AutonomyLevel) => (
			<GaugeGlyph size={14} share={autonomyGaugeShare(value, global.custom)} />
		);
	return (
		<PopupMarks.Provider value>
			<Popup
				filled
				label={t(locale, 'Autonomy')}
				align="end"
				value={level ?? asInSettings}
				header={{ title: t(locale, 'Autonomy'), locale }}
				options={[
					{
						value: asInSettings,
						label: t(
							locale,
							project ? 'As for all projects · {level}' : 'As in Settings · {level}'
						).replace('{level}', autonomyLevelName(locale, settingsLevel)),
						icon: gauge(settingsLevel),
					},
					...autonomyChoices(global.custom).map((value) => ({
						value,
						label: autonomyLevelName(locale, value),
						icon: gauge(value),
						...(noGit && autonomyNeedsWorktree(value, global.custom)
							? { disabled: true, description: t(locale, 'Needs a Git repository.') }
							: {}),
					})),
				]}
				onChange={(value) => onChange(value === asInSettings ? null : (value as AutonomyLevel))}
				disabled={disabled}
			/>
		</PopupMarks.Provider>
	);
}
