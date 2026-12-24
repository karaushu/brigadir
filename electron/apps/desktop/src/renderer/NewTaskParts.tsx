import { useRef, useState, type ReactNode } from 'react';
import { t, type Locale } from '@brigadir/core';
import { Glyph, type GlyphName } from './ui/Glyph';
import { Popover } from './ui/Popover';
import s from './NewTaskParts.module.css';

/** spec/tasks#new-task-settings: one setting — its name on the left, a dot when it differs from the project's own, the control at the right end. */
export function LaunchRow({
	label,
	changed = false,
	stacked = false,
	tail,
	children,
	locale,
	...data
}: {
	label: string;
	changed?: boolean;
	/** The control is wider than the row's end: it stands under the name. */ stacked?: boolean;
	/** Between the name and the control (the subscription limits). */ tail?: ReactNode;
	children: ReactNode;
	locale: Locale;
} & { [key: `data-${string}`]: string | boolean | undefined }) {
	return (
		<div {...data} className={s.row} data-stacked={stacked || undefined}>
			<span className={s.label}>
				{changed && <i className={s.dot} role="img" aria-label={t(locale, 'changed')} />}
				{label}
			</span>
			{tail}
			<div className={s.control}>{children}</div>
		</div>
	);
}
export function LaunchSection({ title, children }: { title: string; children: ReactNode }) {
	return (
		<section className={s.section} aria-label={title}>
			<h2>{title}</h2>
			{children}
		</section>
	);
}
/** spec/tasks#new-task-summary: one third of the line under the text — what happens after the start; it opens its own settings. */
export function LaunchCell({
	glyph,
	label,
	value,
	changed,
	disabled = false,
	locale,
	children,
	...data
}: {
	glyph: GlyphName;
	label: string;
	value: string;
	changed: boolean;
	disabled?: boolean;
	locale: Locale;
	children: ReactNode;
} & { [key: `data-${string}`]: string | boolean | undefined }) {
	const [open, setOpen] = useState(false),
		anchor = useRef<HTMLButtonElement>(null);
	return (
		<>
			<button
				{...data}
				ref={anchor}
				type="button"
				className={s.cell}
				aria-haspopup="dialog"
				aria-expanded={open}
				disabled={disabled}
				title={value}
				onClick={() => setOpen((shown) => !shown)}>
				<Glyph name={glyph} size={15} />
				<span>
					<small>
						{label}
						{changed && <em> · {t(locale, 'changed')}</em>}
					</small>
					<b>{value}</b>
				</span>
				<Glyph name="chevron-down" size={10} />
			</button>
			<Popover
				open={open}
				onClose={() => setOpen(false)}
				anchor={anchor}
				label={label}
				locale={locale}
				width={340}
				overflow="visible">
				<div className={s.cellBody} data-size="m">
					{children}
				</div>
			</Popover>
		</>
	);
}
