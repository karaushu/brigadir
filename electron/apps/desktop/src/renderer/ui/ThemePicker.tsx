import { t, type AppSettings, type Locale } from '@brigadir/core';
import { useRef } from 'react';
import s from './ThemePicker.module.css';
type Appearance = AppSettings['appearance'];
const themes = ['light', 'dark', 'system'] as const satisfies readonly Appearance[];
const names = { light: 'Light', dark: 'Dark', system: 'System' } as const;
/** A small window in one palette: the sidebar, a line of text and a line in the accent. */
function Preview({ palette }: { palette: 'light' | 'dark' }) {
	return (
		<span className={s.window} data-palette={palette}>
			<i />
			<span>
				<b />
				<b data-accent />
			</span>
		</span>
	);
}
/**
 * spec/appearance#theme-picker: the theme as three pictures — one radio group with a single Tab stop; arrows, Home and End move the choice.
 * `System` shows both palettes, split across the picture.
 */
export function ThemePicker({
	locale,
	value,
	disabled = false,
	onChange,
}: {
	locale: Locale;
	value: Appearance;
	disabled?: boolean;
	onChange(value: Appearance): void;
}) {
	const group = useRef<HTMLDivElement>(null);
	const move = (key: string) => {
		const index = themes.indexOf(value),
			next =
				key === 'Home'
					? 0
					: key === 'End'
						? themes.length - 1
						: key === 'ArrowRight' || key === 'ArrowDown'
							? (index + 1) % themes.length
							: key === 'ArrowLeft' || key === 'ArrowUp'
								? (index - 1 + themes.length) % themes.length
								: -1;
		if (next < 0) return false;
		group.current?.querySelectorAll<HTMLButtonElement>('[role=radio]')[next]?.focus();
		if (themes[next] !== value) onChange(themes[next]!);
		return true;
	};
	return (
		<div ref={group} role="radiogroup" aria-label={t(locale, 'Theme')} className={s.group}>
			{themes.map((theme) => (
				<button
					key={theme}
					type="button"
					role="radio"
					aria-checked={value === theme}
					tabIndex={value === theme ? 0 : -1}
					disabled={disabled}
					className={s.theme}
					onClick={() => {
						if (theme !== value) onChange(theme);
					}}
					onKeyDown={(event) => {
						if (move(event.key)) event.preventDefault();
					}}>
					<span className={s.picture} aria-hidden="true">
						<Preview palette={theme === 'dark' ? 'dark' : 'light'} />
						{theme === 'system' && <Preview palette="dark" />}
					</span>
					{t(locale, names[theme])}
				</button>
			))}
		</div>
	);
}
