/**
 * One line at the foot of a list (spec/remote-access-and-mobile#phone-todo): Return or the button adds it and keeps the field and the
 * keyboard for the next one; words that were not saved come back.
 */
import { useState, type ReactNode } from 'react';
import { t, type Locale } from '@brigadir/core';
import { Icon } from './Icon';
import s from './Island.module.css';

export function LineField({
	label,
	max,
	locale,
	add,
	over,
	data,
}: {
	label: string;
	max: number;
	locale: Locale;
	add(text: string): Promise<boolean>;
	/** Over the field: what the words being typed mean (a to-do's time). */ over?: (
		text: string
	) => ReactNode;
	data: Record<`data-${string}`, string>;
}) {
	const [draft, setDraft] = useState('');
	return (
		<form
			className={s.foot}
			onSubmit={(event) => {
				event.preventDefault();
				const text = draft.trim();
				if (!text) return;
				setDraft('');
				void add(text).then((ok) => {
					// The words come back when they were not saved and nothing newer was typed.
					if (!ok) setDraft((value) => value || text);
				});
			}}>
			{over?.(draft)}
			<div className={s.island} data-line>
				<input
					className={s.input}
					value={draft}
					maxLength={max}
					enterKeyHint="done"
					autoCapitalize="sentences"
					aria-label={label}
					placeholder={label}
					{...data}
					onChange={(event) => setDraft(event.target.value)}
				/>
				<button
					type="submit"
					className={s.send}
					data-idle={!draft.trim() || undefined}
					aria-label={t(locale, 'Add')}
					// The tap keeps the field's focus, so the keyboard stays.
					onPointerDown={(event) => event.preventDefault()}>
					<Icon name="plus" size={20} />
				</button>
			</div>
		</form>
	);
}
