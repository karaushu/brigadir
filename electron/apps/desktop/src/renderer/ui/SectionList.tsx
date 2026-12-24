import type { MouseEventHandler, ReactNode } from 'react';
import { t, type Locale } from '@brigadir/core';
import { Glyph, type GlyphName } from './Glyph';
import { StatusTile, type StatusTone } from './StatusTile';
import s from './SectionList.module.css';
/**
 * spec/sidebar#section-list: a group of a section's list — a quiet heading with its count, the whole of it folds the group (rule 15); `action`
 * stands at its end with a hover of its own.
 */
export function ListGroup({
	locale,
	name,
	title,
	count,
	action,
	shut,
	onFold,
	children,
	...data
}: {
	locale: Locale;
	name: string;
	/** The name's tooltip: a project's folder. */ title?: string | undefined;
	count?: number | undefined;
	action?: ReactNode;
	shut: boolean;
	onFold(): void;
	children: ReactNode;
} & { [key: `data-${string}`]: string | undefined }) {
	return (
		<section className={s.group} data-open={!shut} {...data}>
			<div className={s.head}>
				<h3 title={title}>
					<button
						aria-label={`${t(locale, shut ? 'Expand project' : 'Collapse project')} · ${name}`}
						aria-expanded={!shut}
						onClick={onFold}>
						{name}
					</button>
				</h3>
				{count !== undefined && <span className={s.count}>{count}</span>}
				<span className={s.chevron} aria-hidden="true">
					<Glyph name="sidebar-chevron" size={10} />
				</span>
				<span className={s.gap} />
				{action}
			</div>
			<div className={s.fold} data-open={!shut} inert={shut} aria-hidden={shut}>
				<div>{children}</div>
			</div>
		</section>
	);
}
/**
 * spec/sidebar#section-list: a row of a section's list — a 20 px tile, the title, what it is about (`state` in bold before the text) and the
 * quiet line under them.
 */
export function ListRow({
	glyph,
	tone = 'neutral',
	title,
	state,
	stateTone,
	text,
	note,
	selected,
	onClick,
	onContextMenu,
	...data
}: {
	glyph: GlyphName;
	tone?: StatusTone;
	title: string;
	state?: string | null | undefined;
	stateTone?: 'accent' | 'amber' | 'red' | undefined;
	text?: string | undefined;
	note?: ReactNode;
	selected: boolean;
	onClick(): void;
	onContextMenu?: MouseEventHandler<HTMLButtonElement>;
} & { [key: `data-${string}`]: string | undefined }) {
	return (
		<button
			className={s.row}
			aria-pressed={selected}
			title={title}
			onClick={onClick}
			onContextMenu={onContextMenu}
			{...data}>
			<StatusTile size="xs" glyph={glyph} tone={selected && tone === 'neutral' ? 'accent' : tone} />
			<span className={s.copy}>
				<span className={s.title}>{title}</span>
				{(state || text) && (
					<span className={s.text}>
						{state && <b data-tone={stateTone}>{state}</b>}
						{state && text && ' · '}
						{text}
					</span>
				)}
				{note && <span className={s.note}>{note}</span>}
			</span>
		</button>
	);
}
