/** spec/todo-and-slack-inbox#todo-reminder: the reminder form's values — the zone, a local day and time, the repeat's words. The computer's popover and the phone's sheet share them. */
import {
	newTodoRemind,
	parseTodoWhen,
	todoClock,
	type MessageKey,
	type TodoRemind,
	type TodoRepeat,
} from '@brigadir/core';

/** The computer's IANA zone: a reminder set here repeats by this wall clock. */
export const localTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const pad = (value: number) => String(value).padStart(2, '0');
export const clockOf = (ms: number) => {
	const date = new Date(ms);
	return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
};
/** A local day and `HH:MM` as an instant; null when either does not read. */
export function instantOf(day: string, time: string): number | null {
	const [y, m, d] = day.split('-').map(Number),
		match = /^(\d{1,2}):(\d{2})$/.exec(time);
	if (!y || !m || !d || !match) return null;
	const hours = Number(match[1]),
		minutes = Number(match[2]);
	if (hours > 23 || minutes > 59) return null;
	return new Date(y, m - 1, d, hours, minutes, 0, 0).getTime();
}
/**
 * spec/todo-and-slack-inbox#todo-when: what the add field's words make — the title and the reminder named in them. `kept` — the words the
 * person said to leave in the text.
 */
export function todoDraft(
	text: string,
	kept: string | null,
	now = Date.now()
): { title: string; words: string | null; remind: TodoRemind | null } {
	const found = parseTodoWhen(text, now);
	return found && found.words !== kept
		? {
				title: found.title,
				words: found.words,
				remind: newTodoRemind(found.remind, localTimeZone()),
			}
		: { title: text.trim(), words: null, remind: null };
}
export const repeatLabels: Record<'never' | TodoRepeat, MessageKey> = {
	never: 'Never (repeat)',
	daily: 'Every day',
	weekdays: 'Weekdays',
	weekly: 'Every week',
	monthly: 'Every month',
};
/** `9:00` of an instant, the hour without its leading zero — the menu's tails and the toasts. */
export function reminderClock(ms: number) {
	const date = new Date(ms);
	return todoClock(date.getHours() * 60 + date.getMinutes());
}
