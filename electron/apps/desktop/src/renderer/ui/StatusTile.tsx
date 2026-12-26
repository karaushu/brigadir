import type { ReactNode } from 'react';
import { Glyph, type GlyphName } from './Glyph';
import s from './StatusTile.module.css';
/** spec/appearance#status-tile: what a card or a row is about, at its left end — the glyph on the soft colour of its state or kind. */
export type StatusTone =
	'accent' | 'amber' | 'neutral' | 'green' | 'red' | 'purple' | 'teal' | 'claude';
const glyphSizes = { l: 18, m: 15, s: 14, xs: 12 } as const;
export function StatusTile({
	glyph,
	tone = 'accent',
	size = 'l',
	children,
}: {
	glyph?: GlyphName;
	tone?: StatusTone;
	/** `l` — a card's head (34), `m` — a settings row (28), `s` — a row of a dense list (24), `xs` — a sidebar row (20). */
	size?: keyof typeof glyphSizes;
	/** In place of `glyph`: a state's own mark (`StatusIcon`, `PRStateGlyph`). */ children?: ReactNode;
}) {
	return (
		<span className={s.tile} data-status-tile={tone} data-tile-size={size} aria-hidden="true">
			{glyph ? <Glyph name={glyph} size={glyphSizes[size]} /> : children}
		</span>
	);
}
