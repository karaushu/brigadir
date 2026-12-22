import { useRef, useState } from 'react';
import {
	autonomyLevelLine,
	t,
	type AutonomyLevel,
	type AutonomyTable,
	type Locale,
} from '@brigadir/core';
import { Button, IconButton } from './ui/Controls';
import { GaugeGlyph } from './ui/Glyph';
import { Popover } from './ui/Popover';
import { ChoiceList } from './ui/ChoiceList';
import { useWorkspace } from './store';
import {
	autonomyChoices,
	autonomyFallback,
	autonomyGaugeShare,
	autonomyLevelName,
} from './autonomy-ui';
import s from './AutonomyTile.module.css';

/** spec/autonomy#tile: the tile's glyph — the gauge at the level, lit above Off; the intro's sample window shows it too. */
export function AutonomyFace({
	level,
	custom,
}: {
	level: AutonomyLevel;
	custom: AutonomyTable | null;
}) {
	return (
		<span className={s.face} data-lit={level !== 'off' || undefined}>
			<GaugeGlyph size={18} share={autonomyGaugeShare(level, custom)} />
		</span>
	);
}
/**
 * spec/autonomy#tile, spec/sidebar#rail-foot: the rail-foot tile `Autonomy`, above `Talk to Brigadir` — the `gauge` at the global level
 * (Off: `--fg2`, no filled arc; a level above Off: the text colour with the accent arc). A click opens the level popover from the foot:
 * one list of the levels (Custom once the table exists), a pick applies at once — to running tasks too — and closes it; `Customize…`
 * opens Settings ▸ Autonomy.
 */
export function AutonomyTile({ locale, onCustomize }: { locale: Locale; onCustomize(): void }) {
	const global = useWorkspace((store) => store.appearance.autonomy) ?? autonomyFallback,
		anchor = useRef<HTMLButtonElement>(null),
		[open, setOpen] = useState(false),
		[error, setError] = useState('');
	const name = t(locale, 'Autonomy'),
		level = global.level === 'custom' && !global.custom ? 'off' : global.level;
	const close = () => {
		setOpen(false);
		setError('');
	};
	const choose = (value: string) => {
		const next = value as AutonomyLevel;
		close();
		// The pick applies at once; main's one serialized command decides whether it changes anything — a check here against a level
		// still on its way from another pick would drop this one. A refusal opens the popover again with its reason.
		void window.brigadir.setAutonomy(next).catch(() => {
			setOpen(true);
			setError(t(locale, 'The level could not be changed.'));
		});
	};
	return (
		<span className={s.slot}>
			<IconButton
				ref={anchor}
				size="xl"
				label={name}
				hint={`${name} · ${autonomyLevelName(locale, level)}`}
				opensPopover
				aria-haspopup="dialog"
				aria-expanded={open}
				data-autonomy-tile={level}
				onClick={() => (open ? close() : setOpen(true))}>
				<AutonomyFace level={level} custom={global.custom} />
			</IconButton>
			<Popover
				open={open}
				onClose={close}
				anchor={anchor}
				label={name}
				locale={locale}
				side="right"
				align="end"
				width={320}
				size="s"
				initialFocus={(popover) =>
					popover.querySelector<HTMLElement>('[role=menuitemradio][aria-checked=true]')
				}
				data-autonomy-popover>
				<ChoiceList
					label={name}
					value={level}
					items={autonomyChoices(global.custom).map((value) => ({
						value,
						label: autonomyLevelName(locale, value),
						description: t(locale, autonomyLevelLine[value]),
						icon: <GaugeGlyph size={16} share={autonomyGaugeShare(value, global.custom)} />,
					}))}
					onChoose={choose}
				/>
				{error && (
					<p className={s.error} role="alert">
						{error}
					</p>
				)}
				<div className={s.footer} data-size="s">
					<span className={s.caption}>{t(locale, 'Applies to running tasks too.')}</span>
					<Button
						onClick={() => {
							close();
							onCustomize();
						}}>
						{t(locale, 'Customize…')}
					</Button>
				</div>
			</Popover>
		</span>
	);
}
