import { describe, expect, it } from 'vitest';
import { chatDayLabel, chatDayMarker, withChatDays } from './chat-days';
const local = (day: number, hour: number, minute = 0) =>
	new Date(2026, 11, day, hour, minute).getTime();
describe('the days of a chat (spec/chat#day-lines)', () => {
	const days = (moments: (number | string | undefined)[], today = '2026-12-26') => {
		const starts = chatDayMarker(today);
		return moments.map((at) => starts(at));
	};
	it('starts a day at its first moment, and none over a log that opens today', () => {
		expect(days([local(26, 0), local(26, 9)])).toEqual([null, null]);
		expect(days([local(25, 23, 59), local(26, 0), local(26, 1)])).toEqual([
			'2026-12-25',
			'2026-12-26',
			null,
		]);
		expect(days([local(20, 9), local(24, 9)])).toEqual(['2026-12-20', '2026-12-24']);
	});
	it('starts none at an unknown moment or one out of order', () => {
		expect(days([undefined, 'a', local(25, 9), local(24, 9), local(25, 10)])).toEqual([
			null,
			null,
			'2026-12-25',
			null,
			null,
		]);
		expect(days([new Date(local(25, 9)).toISOString()])).toEqual(['2026-12-25']);
	});
	it('keeps the row of a day the same object', () => {
		const rows = [{ at: local(25, 9) }, { at: local(26, 9) }],
			read = () => withChatDays(rows, (row) => row.at, '2026-12-26');
		expect(read().map((row) => ('day' in row ? row.day : row.at))).toEqual([
			'2026-12-25',
			local(25, 9),
			'2026-12-26',
			local(26, 9),
		]);
		expect(read()[0]).toBe(read()[0]);
	});
	it('names the day', () => {
		const label = (day: string) => chatDayLabel('en', day, '2026-01-02');
		expect(label('2026-01-02')).toBe('Today');
		expect(label('2026-01-01')).toBe('Yesterday');
		expect(label('2025-12-30')).toBe('Tue, Dec 30, 2025');
		expect(chatDayLabel('en', '2026-11-28', '2026-12-26')).toBe('Sat, Nov 28');
		expect(chatDayLabel('uk', '2026-12-25', '2026-12-26')).toBe('Вчора');
	});
});
