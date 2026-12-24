import { useRef } from 'react';
import { Glyph } from './Glyph';
import styles from './AttentionPill.module.css';

/** A sidebar row's needs-you count pops when it grows, never when it first renders. */
export function AttentionPill({ count, label }: { count: number; label: string }) {
	const previous = useRef(count),
		grew = useRef(0);
	if (previous.current !== count) {
		if (count > previous.current) grew.current++;
		previous.current = count;
	}
	if (!count) return null;
	return (
		<span
			key={grew.current}
			className={styles.projectAttention}
			data-attention-pill
			data-attention={grew.current > 0 || undefined}
			title={label}>
			<Glyph name="sidebar-needs-mark" size={11} />
			{count}
		</span>
	);
}
/** The same amber pill as a switch, named `4 waiting for you`: pressed, the list shows only those (spec/sidebar#task-grouping). */
export function AttentionFilter({
	count,
	label,
	on,
	onToggle,
}: {
	count: number;
	label: string;
	on: boolean;
	onToggle(): void;
}) {
	if (!count && !on) return null;
	return (
		<button
			type="button"
			className={`${styles.projectAttention} ${styles.attentionFilter}`}
			data-attention-filter
			aria-pressed={on}
			aria-label={label}
			title={label}
			onClick={onToggle}>
			<Glyph name="sidebar-needs-mark" size={11} />
			{count}
		</button>
	);
}
