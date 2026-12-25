import {
	formatTime,
	t,
	todoChip,
	todoReminderLabel,
	type Locale,
	type MessageKey,
	type AgentTask,
	type TodoItem,
	type TodoRemind,
	type TodoSource,
	type TodoTaskLink,
} from '@brigadir/core';
import { ChatCardChip } from './ui/ChatCard';
import { StatusIcon } from './ui/Controls';
import { statusLabels } from './task-line';
import { Glyph } from './ui/Glyph';

/**
 * spec/todo-and-slack-inbox#todo-reminder: the reminder's chip after a to-do's title — `clock` (`schedule` for a repeating one) and the time,
 * `bell` for a sound of its own; `agent-hourglass` and the event it waits for in place of a time; amber `Due · 17:00` once it went off and is not
 * done. A click opens `Custom…`.
 */
export function ReminderChip({
	locale,
	item,
	hint = 'Edit Reminder…',
	onOpen,
}: {
	locale: Locale;
	item: Pick<TodoItem, 'done' | 'remind' | 'on'>;
	/** The chip's tooltip: on a row it edits the reminder; on a chat card it opens the list. */
	hint?: MessageKey;
	/** Left out where the row around it is the button (the phone). */
	onOpen?: () => void;
}) {
	const chip = todoChip(locale, item, Date.now());
	if (!chip) return null;
	const { due, text } = chip,
		sound = item.on && !item.on.outcome ? item.on.sound : item.remind?.sound;
	return (
		<ChatCardChip
			size="s"
			tone={due ? 'amber' : undefined}
			title={t(locale, hint)}
			data-todo-reminder={due ? 'due' : 'set'}
			onClick={onOpen}>
			<Glyph name={chip.glyph} size={11} />
			<span>{text}</span>
			{sound !== undefined && <Glyph name="bell" size={10} />}
		</ChatCardChip>
	);
}
/** spec/todo-and-slack-inbox#todo-when: the time found in the words being typed; a click leaves them in the text. */
export function WhenChip({
	locale,
	remind,
	size,
	onKeep,
}: {
	locale: Locale;
	remind: TodoRemind;
	size?: 's';
	onKeep(): void;
}) {
	return (
		<ChatCardChip
			size={size}
			title={t(locale, 'Leave the time in the text')}
			data-todo-when
			// The field keeps its focus, and the phone its keyboard.
			onPointerDown={(event) => event.preventDefault()}
			onMouseDown={(event) => event.preventDefault()}
			onClick={onKeep}>
			<Glyph name={remind.repeat ? 'schedule' : 'clock'} size={11} />
			<span>
				{t(locale, 'Reminder · {when}').replace(
					'{when}',
					todoReminderLabel(locale, { done: false, remind }, Date.now())
				)}
			</span>
			<Glyph name="close" size={9} />
		</ChatCardChip>
	);
}
/**
 * spec/todo-and-slack-inbox#todo-task: the task made from a to-do — its state, or `Done by agent` once its completion checked the to-do. A click
 * opens the task; one that is gone has no chip.
 */
export function TaskChip({
	locale,
	link,
	task,
	byAgent,
	size,
	onOpen,
}: {
	locale: Locale;
	link: TodoTaskLink;
	task: AgentTask | undefined;
	byAgent: boolean;
	size?: 's';
	onOpen?: () => void;
}) {
	if (!task && !byAgent) return null;
	const status = task?.status ?? 'completed',
		label = t(locale, byAgent ? 'Done by agent' : statusLabels[status]);
	return (
		<ChatCardChip
			size={size}
			title={`${t(locale, 'Open task')} · ${task?.title ?? link.title}`}
			data-todo-task={link.id}
			onClick={task && onOpen}>
			{byAgent ? (
				<Glyph name="helmet" size={11} />
			) : (
				<StatusIcon status={status} label={label} size={11} />
			)}
			<span>{label}</span>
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
