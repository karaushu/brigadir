import { useRef, useState, type ReactNode } from 'react';
import { Glyph } from './Glyph';
import s from './ChoiceList.module.css';

export type ChoiceListItem = {
	value: string;
	label: string;
	/** The line under the name: what the choice does. */ description?: string;
	icon?: ReactNode;
	disabled?: boolean;
};
/**
 * spec/autonomy#tile: a popover's list of choices that apply at once — a glyph, the name (13 / 500) and its line (12 --fg2), a tick at the
 * end of the chosen one. Rows hover whole (rule 15); ↑/↓ move and wrap, Home/End, Enter or Space picks. The chosen row lights its glyph
 * in the accent. `radio` — a choice another button applies (going back to a message, spec/chat-turns-plans-and-questions#rewind): a radio
 * circle in the glyph's column, the chosen row filled with --accent-soft, no tick; the arrows choose. One list, one look (rule 17).
 */
export function ChoiceList({
	label,
	items,
	value,
	onChoose,
	radio = false,
}: {
	label: string;
	items: readonly ChoiceListItem[];
	value: string;
	onChoose(value: string): void;
	radio?: boolean;
}) {
	const list = useRef<HTMLDivElement>(null),
		[keyboard, setKeyboard] = useState(false);
	return (
		<div
			ref={list}
			role={radio ? 'radiogroup' : 'menu'}
			data-radio={radio || undefined}
			aria-label={label}
			className={s.list}
			data-keyboard={keyboard || undefined}
			onPointerMove={() => {
				if (keyboard) setKeyboard(false);
			}}
			onKeyDown={(event) => {
				const rows = [
						...event.currentTarget.querySelectorAll<HTMLElement>('[data-choice]:not(:disabled)'),
					],
					index = rows.indexOf(document.activeElement as HTMLElement);
				const next =
					event.key === 'Home'
						? 0
						: event.key === 'End'
							? rows.length - 1
							: event.key === 'ArrowDown'
								? (index + 1) % rows.length
								: event.key === 'ArrowUp'
									? (index - 1 + rows.length) % rows.length
									: null;
				if (next === null || !rows.length) return;
				event.preventDefault();
				setKeyboard(true);
				rows[next]?.focus({ preventScroll: true });
				if (radio) onChoose(rows[next]!.dataset.choice!);
			}}>
			{items.map((item) => {
				const chosen = item.value === value;
				return (
					<button
						key={item.value}
						type="button"
						role={radio ? 'radio' : 'menuitemradio'}
						disabled={item.disabled}
						aria-checked={chosen}
						tabIndex={chosen ? 0 : -1}
						className={s.row}
						data-choice={item.value}
						onClick={() => onChoose(item.value)}>
						<span className={s.icon}>
							{radio ? <i className={s.radio} aria-hidden="true" /> : item.icon}
						</span>
						<span className={s.text}>
							<span className={s.name}>{item.label}</span>
							{item.description && <small>{item.description}</small>}
						</span>
						<span className={s.tick} aria-hidden="true">
							{chosen && !radio && <Glyph name="tick" size={12} />}
						</span>
					</button>
				);
			})}
		</div>
	);
}
