import type { ReactNode } from 'react';
import { Glyph, type GlyphName } from './Glyph';
import s from './RunRow.module.css';
export { s as runStyles };
export function RunLine({
	target,
	glyph,
	time,
	label,
	reason,
	tail,
	missed,
	bad,
	open,
	title,
	task,
}: {
	target?: boolean;
	glyph: { name: GlyphName; tone: string };
	time: string;
	label: ReactNode;
	reason?: ReactNode;
	tail?: ReactNode;
	missed?: boolean;
	bad?: boolean;
	open?: (() => void) | undefined;
	title?: string | undefined;
	task?: string;
}) {
	return (
		<div
			className={s.run}
			data-run-target={target || undefined}
			data-missed={missed || undefined}
			data-bad={bad || undefined}>
			{open && (
				<button className={s.runOpen} aria-label={title} onClick={open} data-run-task={task} />
			)}
			<span className={s.glyph} style={{ color: glyph.tone }}>
				<Glyph name={glyph.name} size={14} />
			</span>
			<time>{time}</time>
			<span className={s.runText}>
				<b>{label}</b>
				{reason && <small>{reason}</small>}
			</span>
			<em>{tail}</em>
		</div>
	);
}
