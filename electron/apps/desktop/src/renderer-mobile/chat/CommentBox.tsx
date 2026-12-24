/**
 * spec/remote-access-and-mobile#phone-task-tools, spec/remote-access-and-mobile#phone-bots: the PR's comment box and a bot chat's field — the phone composer's island (`ui/Island`, rule 17) in one
 * row: the field and Send (Stop while the bot answers). A reply to a thread says whom it answers and can be let go of with ×.
 */
import { useEffect, useRef, useState } from 'react';
import { t, type Locale, type MessageKey } from '@brigadir/core';
import { Icon } from '../ui/Icon';
import { Glyph } from '../../renderer/ui/Glyph';
import island from '../ui/Island.module.css';
import c from './Composer.module.css';
import s from './CommentBox.module.css';

export function CommentBox({
	locale,
	placeholder,
	disabled,
	replyTo,
	cancelReply,
	label = 'Send the comment',
	stop,
	draft,
	send,
}: {
	locale: Locale;
	placeholder: string;
	disabled: boolean;
	/** What the button says. */
	label?: MessageKey;
	/** The bot answers: the button stops it. With `steers` a typed message can go meanwhile. */
	stop?: { steers: boolean; run(): void } | undefined;
	/** Text to go on with, put in the field with the cursor after it; a new object each time. */ draft?: {
		text: string;
	} | null;
	/** The author a reply answers; null — a comment on the PR. */
	replyTo: string | null;
	cancelReply(): void;
	send(text: string): Promise<boolean>;
}) {
	const [text, setText] = useState(''),
		[sending, setSending] = useState(false);
	const field = useRef<HTMLTextAreaElement>(null);
	useEffect(() => {
		if (!draft) return;
		setText(draft.text);
		field.current?.focus();
	}, [draft]);
	const filled = text.trim().length > 0;
	return (
		<div className={`${c.wrap} ${s.foot}`} data-comment-box data-reply={replyTo ?? undefined}>
			<div className={`${island.island} ${s.island}`} data-line>
				{replyTo && (
					<button
						type="button"
						className={c.attach}
						aria-label={t(locale, 'Cancel the reply')}
						onClick={cancelReply}>
						<Icon name="x2" size={20} />
					</button>
				)}
				<textarea
					ref={field}
					className={`${c.field} ${s.field}`}
					rows={1}
					value={text}
					disabled={disabled || sending}
					aria-label={placeholder}
					placeholder={placeholder}
					onChange={(event) => setText(event.target.value)}
				/>
				{stop && !(stop.steers && filled) ? (
					<button
						type="button"
						className={island.send}
						aria-label={t(locale, 'Stop')}
						data-stop
						disabled={disabled}
						onClick={stop.run}>
						<Icon name="stop" size={18} />
					</button>
				) : (
					<button
						type="button"
						className={island.send}
						data-idle={!filled || undefined}
						aria-label={t(locale, label)}
						disabled={disabled || sending || !filled}
						data-comment-send
						onClick={() => {
							setSending(true);
							void send(text.trim())
								.then((ok) => ok && setText(''))
								.finally(() => setSending(false));
						}}>
						<Glyph name="send-plane" size={19} />
					</button>
				)}
			</div>
		</div>
	);
}
