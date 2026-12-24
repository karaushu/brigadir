import type { MouseEvent, MouseEventHandler, ReactNode } from 'react';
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
	lead,
	mark,
	action,
	shut,
	onFold,
	onContextMenu,
	children,
	...data
}: {
	locale: Locale;
	name: string;
	/** The name's tooltip: a project's folder. */ title?: string | undefined;
	count?: number | undefined;
	/** Before the name: a person's avatar. */ lead?: ReactNode;
	/** After the name: a person's star. */ mark?: ReactNode;
	action?: ReactNode;
	shut: boolean;
	onFold(): void;
	onContextMenu?: () => void;
	children: ReactNode;
} & { [key: `data-${string}`]: string | undefined }) {
	return (
		<section className={s.group} data-open={!shut} {...data}>
			<div
				className={s.head}
				onContextMenu={
					onContextMenu &&
					((event) => {
						event.preventDefault();
						onContextMenu();
					})
				}>
				{lead}
				<h3 title={title}>
					<button
						aria-label={`${t(locale, shut ? 'Expand project' : 'Collapse project')} · ${name}`}
						aria-expanded={!shut}
						onClick={onFold}>
						{name}
					</button>
				</h3>
				{mark}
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
 * spec/sidebar#section-list: a row of a section's list — a 20 px tile or an avatar, the title, what it is about (`state` in bold before the text) and the
 * quiet line under them.
 */
export function ListRow({
	glyph,
	lead,
	tone = 'neutral',
	title,
	aside,
	state,
	stateTone,
	text,
	note,
	mark,
	dot,
	actions,
	dim,
	waiting,
	selected,
	onClick,
	onContextMenu,
	...data
}: {
	/** What the row is, on its tile. */ glyph?: GlyphName;
	/** In place of the tile: a person's avatar. */ lead?: ReactNode;
	tone?: StatusTone;
	title: string;
	/** Quiet words after the title: where a conversation is. */ aside?: string | undefined;
	state?: string | null | undefined;
	stateTone?: 'accent' | 'amber' | 'red' | undefined;
	text?: string | undefined;
	note?: ReactNode;
	/** At the end of the title's line: how the last run went. */ mark?:
		{ name: GlyphName; tone: string } | undefined;
	/** An amber dot after the title: what waits for the person here. */ dot?: string | undefined;
	/** Size S buttons that take the mark's place on hover and focus. */ actions?: ReactNode;
	/** The title in --fg2: a paused schedule. */ dim?: boolean;
	/** The row waits for the person: a soft amber ground. */ waiting?: boolean;
	selected: boolean;
	onClick(event: MouseEvent<HTMLButtonElement>): void;
	onContextMenu?: MouseEventHandler<HTMLButtonElement>;
} & { [key: `data-${string}`]: string | undefined }) {
	const row = (
		<button
			className={s.row}
			data-waiting={waiting || undefined}
			aria-pressed={selected}
			title={title}
			onClick={onClick}
			onContextMenu={onContextMenu}
			{...data}>
			{lead ??
				(glyph && (
					<StatusTile
						size="xs"
						glyph={glyph}
						tone={selected && tone === 'neutral' ? 'accent' : tone}
					/>
				))}
			<span className={s.copy}>
				<span className={s.line} data-dim={dim || undefined}>
					<span className={s.title}>
						{title}
						{aside && <small> {aside}</small>}
					</span>
					{dot && <span className={s.dot} role="img" aria-label={dot} />}
					{mark && (
						<span className={s.mark} style={{ color: mark.tone }}>
							<Glyph name={mark.name} size={14} />
						</span>
					)}
				</span>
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
	return actions ? (
		<div className={s.wrap}>
			{row}
			<span className={s.actions} data-size="s">
				{actions}
			</span>
		</div>
	) : (
		row
	);
}
