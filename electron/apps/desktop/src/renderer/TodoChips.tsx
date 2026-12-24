import {
	formatTime,
	t,
	todoReminderDue,
	todoReminderLabel,
	todoReminderSnoozed,
	type Locale,
	type MessageKey,
	type TodoRemind,
	type TodoSource,
} from '@brigadir/core';
import { ChatCardChip } from './ui/ChatCard';
import { Glyph } from './ui/Glyph';

/**
 * spec/todo-and-slack-inbox#todo-reminder: the reminder's chip after a to-do's title — `clock` (`schedule` for a repeating one) and the time,
 * `bell` for a sound of its own; amber `Due · 17:00` once it went off and is not done. A click opens `Custom…`.
 */
export function ReminderChip({
	locale,
	item,
	hint = 'Edit Reminder…',
	onOpen,
}: {
	locale: Locale;
	item: { done: boolean; remind: TodoRemind };
	/** The chip's tooltip: on a row it edits the reminder; on a chat card it opens the list. */
	hint?: MessageKey;
	/** Left out where the row around it is the button (the phone). */
	onOpen?: () => void;
}) {
	const due = todoReminderDue(item),
		label = todoReminderLabel(locale, item, Date.now());
	return (
		<ChatCardChip
			size="s"
			tone={due ? 'amber' : undefined}
			title={t(locale, hint)}
			data-todo-reminder={due ? 'due' : 'set'}
			onClick={onOpen}>
			<Glyph
				name={item.remind.repeat && !todoReminderSnoozed(item.remind) ? 'schedule' : 'clock'}
				size={11}
			/>
			<span>{label}</span>
			{item.remind.sound !== undefined && <Glyph name="bell" size={10} />}
		</ChatCardChip>
	);
}

const sourceTime = (ts: string) => {
	const seconds = Number(ts.split('.')[0]);
	return Number.isFinite(seconds) && seconds > 0 ? formatTime(seconds * 1000) : '';
};

/** spec/todo-and-slack-inbox#todo-item: where a to-do came from — the channel, the author and the time of the Slack message. */
export function SourceChip({
	locale,
	source,
	size,
	onOpen,
}: {
	locale: Locale;
	source: TodoSource;
	/** `s` — in a row's title line. */ size?: 's';
	onOpen?: () => void;
}) {
	const time = sourceTime(source.ts);
	return (
		<ChatCardChip size={size} title={t(locale, 'Open in Slack')} onClick={onOpen}>
			<Glyph name="slack" size={11} />
			<b>{source.channel}</b>
			{` · ${source.author}`}
			{time ? ` · ${time}` : ''}
		</ChatCardChip>
	);
}
