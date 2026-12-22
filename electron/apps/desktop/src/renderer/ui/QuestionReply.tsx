import { useState } from 'react';
import { t, type Locale } from '@brigadir/core';
import { Button } from './Controls';
import { TextInput } from './Input';
import s from './BotRequestRow.module.css';

/** spec/bots#attention: the answer to a bot's question — its choices, or a field with `Reply`. */
export function QuestionReply({
	choices,
	locale,
	answer,
	size = 's',
}: {
	locale: Locale;
	choices?: { id: string; name: string }[] | undefined;
	answer(action: 'reply' | 'decline', value?: string): void;
	/** `l` — the phone's. */
	size?: 's' | 'l';
}) {
	const [reply, setReply] = useState('');
	if (choices)
		return (
			<div className={s.actions} data-size={size}>
				{choices.map((item) => (
					<Button key={item.id} onClick={() => answer('reply', item.id)}>
						{item.name}
					</Button>
				))}
				<Button variant="ghost" onClick={() => answer('decline')}>
					{t(locale, 'Decline')}
				</Button>
			</div>
		);
	return (
		<form
			className={s.actions}
			data-size={size}
			onSubmit={(event) => {
				event.preventDefault();
				if (reply.trim()) answer('reply', reply.trim());
			}}>
			<TextInput
				className={s.field}
				aria-label={t(locale, 'Answer')}
				placeholder={t(locale, 'Answer')}
				maxLength={500}
				value={reply}
				onChange={(event) => setReply(event.target.value)}
			/>
			<Button type="button" variant="ghost" onClick={() => answer('decline')}>
				{t(locale, 'Decline')}
			</Button>
			<Button type="submit" appearance="primary" disabled={!reply.trim()}>
				{t(locale, 'Reply')}
			</Button>
		</form>
	);
}
