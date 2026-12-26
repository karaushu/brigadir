/** spec/chat#day-lines: where a conversation passes into another local day, for every chat of the app. */
import { t, type Locale } from './messages';
import { addDays, dayKey, dayStart } from './slack-inbox';

export type ChatDayRow = { id: string; kind: 'day'; day: string };
/**
 * Reads the moments of a log from its top and answers the day that starts at each, `null` when none does. A log that opens today has no
 * line over it. A moment that is unknown or earlier than the day already shown starts nothing.
 */
export function chatDayMarker(today: string): (at: string | number | undefined) => string | null {
	let shown = '',
		until = -Infinity;
	return (at) => {
		const ms = typeof at === 'string' ? Date.parse(at) : (at ?? NaN);
		// Most rows belong to the day already shown: they cost one comparison while an answer streams.
		if (!(ms >= until)) return null;
		const first = !shown;
		shown = dayKey(ms);
		until = dayStart(addDays(shown, 1));
		return first && shown === today ? null : shown;
	};
}
const dayRows = new Map<string, ChatDayRow>();
/** The log with a row over the first row of each day. A day keeps its object, so the row is not drawn again while an answer streams. */
export function withChatDays<T>(
	rows: readonly T[],
	at: (row: T) => string | number | undefined,
	today: string
): (T | ChatDayRow)[] {
	const starts = chatDayMarker(today);
	return rows.flatMap((row): (T | ChatDayRow)[] => {
		const day = starts(at(row));
		if (!day) return [row];
		let line = dayRows.get(day);
		if (!line) dayRows.set(day, (line = { id: `day-${day}`, kind: 'day', day }));
		return [line, row];
	});
}
/** `Today`, `Yesterday`, then `Sat, Nov 28`, with the year when it is not this one. */
export function chatDayLabel(locale: Locale, day: string, today = dayKey(Date.now())): string {
	if (day === today) return t(locale, 'Today');
	if (day === addDays(today, -1)) return t(locale, 'Yesterday');
	return new Intl.DateTimeFormat(locale, {
		weekday: 'short',
		month: 'short',
		day: 'numeric',
		...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }),
	}).format(new Date(dayStart(day) + 12 * 3_600_000));
}
