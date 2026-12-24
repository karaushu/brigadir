import { Glyph, type GlyphName } from './Glyph';
import s from './StatusTile.module.css';
/** spec/appearance#status-tile: what a card is about, at the head's left end — the glyph on the soft colour of its state. */
export type StatusTone = 'accent' | 'amber' | 'neutral';
export function StatusTile({ glyph, tone = 'accent' }: { glyph: GlyphName; tone?: StatusTone }) {
	return (
		<span className={s.tile} data-status-tile={tone} aria-hidden="true">
			<Glyph name={glyph} size={18} />
		</span>
	);
}
