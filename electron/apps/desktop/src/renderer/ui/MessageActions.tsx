import { t, type Locale } from '@brigadir/core';
import { IconButton } from './Controls';
import { Glyph } from './Glyph';
import s from './MessageActions.module.css';

/**
 * spec/chat#message-actions: copy, go back and the rest under the person's message, shown while the pointer or the focus is on it. The
 * bubble is the positioned parent and keeps the room under it. «More» opens the message's own menu (spec/chat#context-menu).
 */
export function MessageActions({
	locale,
	chosen,
	onCopy,
	onBack,
}: {
	locale: Locale;
	/** The message whose popover is open keeps its actions shown. */ chosen: boolean;
	onCopy(): void;
	onBack?: (() => void) | undefined;
}) {
	return (
		<div className={s.actions} data-size="s" data-shown={chosen || undefined} data-message-actions>
			<IconButton label={t(locale, 'Copy message')} onClick={onCopy}>
				<Glyph name="copy" size={14} />
			</IconButton>
			{onBack && (
				<IconButton
					label={t(locale, 'Go back to this message')}
					aria-haspopup="dialog"
					aria-expanded={chosen}
					data-message-back
					onClick={onBack}>
					<Glyph name="undo" size={14} />
				</IconButton>
			)}
			<IconButton
				label={t(locale, 'More')}
				aria-haspopup="menu"
				onClick={(event) => {
					const box = event.currentTarget.getBoundingClientRect();
					event.currentTarget.dispatchEvent(
						new MouseEvent('contextmenu', {
							bubbles: true,
							cancelable: true,
							clientX: box.left,
							clientY: box.bottom,
						})
					);
				}}>
				<Glyph name="more" size={14} />
			</IconButton>
		</div>
	);
}
