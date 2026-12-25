import { describe, expect, it } from 'vitest';
import { parseTodoWhen } from './todo-when';

/** Thursday, 24 December 2026, 10:00 of this computer. */
const now = new Date(2026, 11, 24, 10, 0).getTime();
const read = (text: string, from = now) => {
	const found = parseTodoWhen(text, from);
	if (!found) return null;
	const at = new Date(found.remind.at),
		pad = (value: number) => String(value).padStart(2, '0');
	return [
		found.title,
		`${pad(at.getMonth() + 1)}-${pad(at.getDate())} ${pad(at.getHours())}:${pad(at.getMinutes())}`,
		...(found.remind.repeat ? [found.remind.repeat] : []),
	];
};

describe('a time in the words of a to-do (spec/todo-and-slack-inbox#todo-when)', () => {
	it.each([
		['Глянути PR завтра об 11', 'Глянути PR', '12-25 11:00'],
		['завтра о 9:30 подзвонити Олені', 'подзвонити Олені', '12-25 09:30'],
		['Зустріч сьогодні о 17:00', 'Зустріч', '12-24 17:00'],
		['Забрати посилку о 5', 'Забрати посилку', '12-24 17:00'],
		['Випити ліки о 8 ранку', 'Випити ліки', '12-25 08:00'],
		['Перевірити білд через 2 години', 'Перевірити білд', '12-24 12:00'],
		['Глянути логи через пів години', 'Глянути логи', '12-24 10:30'],
		['Оновити ключ через тиждень', 'Оновити ключ', '12-31 09:00'],
		['Звіт у пʼятницю о 15', 'Звіт', '12-25 15:00'],
		['Написати Марті в понеділок', 'Написати Марті', '12-28 09:00'],
		['Полити квіти ввечері', 'Полити квіти', '12-24 19:00'],
		['Реліз 5 січня', 'Реліз', '01-05 09:00'],
		['Look at the PR tomorrow at 11', 'Look at the PR', '12-25 11:00'],
		['call Olena at 5pm', 'call Olena', '12-24 17:00'],
		['check the build in 20 minutes', 'check the build', '12-24 10:20'],
		['send the invoice on Monday', 'send the invoice', '12-28 09:00'],
		['pay rent on Jan 5th', 'pay rent', '01-05 09:00'],
		['Щось сьогодні', 'Щось', '12-24 17:00'],
	])('%s', (text, title, at) => {
		expect(read(text)).toEqual([title, at]);
	});
	it.each([
		['Стендап щодня о 9:30', 'Стендап', '12-25 09:30', 'daily'],
		['Пошта по буднях', 'Пошта', '12-25 09:00', 'weekdays'],
		['Звіт щопонеділка о 10', 'Звіт', '12-28 10:00', 'weekly'],
		['План кожного понеділка', 'План', '12-28 09:00', 'weekly'],
		['review every Friday at 16:00', 'review', '12-25 16:00', 'weekly'],
	])('%s', (text, title, at, repeat) => {
		expect(read(text)).toEqual([title, at, repeat]);
	});
	it('leaves words that are not a time of the to-do', () => {
		for (const text of [
			'Подивитися PR з підсумками кошика',
			'Реліз 2.4',
			'look at 3 files',
			'Здати звіт до завтра',
			'finish by Monday',
			'Помилка через кеш',
			'Замовити стіл на 6 людей',
			'Fix https://example.com/today',
			'завтра о 9',
			'Update the Monday report',
			'Написати про 24 години',
		])
			expect(read(text), text).toBeNull();
	});
	it('takes the next time that has not passed', () => {
		const friday = new Date(2026, 11, 25, 10, 0).getTime();
		expect(read('Звіт у пʼятницю о 15', friday)).toEqual(['Звіт', '12-25 15:00']);
		expect(read('Звіт у пʼятницю о 9', friday)).toEqual(['Звіт', '01-01 09:00']);
		expect(read('Дзвінок о 9', friday)).toEqual(['Дзвінок', '12-26 09:00']);
		expect(read('Дзвінок сьогодні о 9', friday)).toBeNull();
	});
});
