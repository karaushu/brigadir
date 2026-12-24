import type { TodoRemindInput, TodoRepeat } from './todo-reminder';

/**
 * spec/todo-and-slack-inbox#todo-when: a time written in a to-do's words, in Ukrainian and English — «глянути PR завтра об 11», «call Olena
 * every Monday at 9». Only words that can hardly mean anything else count, because the time leaves the title.
 */
export type TodoWhen = {
	/** The title without the time. */ title: string;
	/** The words that say when, as they stand in the text. */ words: string;
	remind: TodoRemindInput & { repeat: TodoRepeat | null };
};

/** `\b` knows Latin letters only. */
const start = '(?<![\\p{L}\\p{N}_#/.:-])',
	end = '(?![\\p{L}\\p{N}_/-]|[.:]\\d)';
const re = (body: string) => new RegExp(`${start}(?:${body})${end}`, 'giu');
const apostrophe = "['ʼ’]?";
const weekdays: [uk: string, en: string][] = [
	['неділ[яюі]', 'sunday'],
	['понеділ(?:ок|ка)', 'monday'],
	['вівтор(?:ок|ка)', 'tuesday'],
	['серед[ауи]', 'wednesday'],
	['четвер(?:га)?', 'thursday'],
	[`п${apostrophe}ятниц[яюі]`, 'friday'],
	['субот[ауи]', 'saturday'],
];
const months: [uk: string, en: string][] = [
	['січня', 'jan(?:uary)?'],
	['лютого', 'feb(?:ruary)?'],
	['березня', 'mar(?:ch)?'],
	['квітня', 'apr(?:il)?'],
	['травня', 'may'],
	['червня', 'june?'],
	['липня', 'july?'],
	['серпня', 'aug(?:ust)?'],
	['вересня', 'sep(?:t(?:ember)?)?'],
	['жовтня', 'oct(?:ober)?'],
	['листопада', 'nov(?:ember)?'],
	['грудня', 'dec(?:ember)?'],
];
const ukDays = weekdays.map(([uk]) => uk).join('|'),
	enDays = weekdays.map(([, en]) => en).join('|'),
	ukMonths = months.map(([uk]) => uk).join('|'),
	enMonths = months.map(([, en]) => en).join('|');
const indexOf = (names: [string, string][], word: string) =>
	names.findIndex(([uk, en]) => new RegExp(`^(?:${uk}|${en})$`, 'iu').test(word));

type Found = { from: number; to: number; match: RegExpExecArray };
/** A deadline or a span («до завтра», «by Monday», «since May 5») keeps its words: they are part of the to-do. */
const bound = /(?:^|[^\p{L}])(?:до|після|від|з|із|за|by|until|till|before|after|since|from)\s+$/iu;
function last(text: string, body: string): Found | null {
	let found: Found | null = null;
	for (const match of text.matchAll(re(body))) {
		if (bound.test(text.slice(0, match.index))) continue;
		found = { from: match.index, to: match.index + match[0].length, match };
	}
	return found;
}
type Day = { y: number; m: number; d: number };
const dayOf = (date: Date, add = 0): Day => {
	const next = new Date(date.getFullYear(), date.getMonth(), date.getDate() + add);
	return { y: next.getFullYear(), m: next.getMonth(), d: next.getDate() };
};
const at = (day: Day, minute: number) =>
	new Date(day.y, day.m, day.d, Math.floor(minute / 60), minute % 60).getTime();
const morning = 9 * 60,
	evening = 19 * 60;

const unitMinutes: [RegExp, number][] = [
	[/^(?:хв|min)/iu, 1],
	[/^(?:год|h)/iu, 60],
	[/^(?:д|day)/iu, 1440],
	[/^(?:тиж|week)/iu, 10_080],
];
/** «через 2 години», «in 20 minutes»: minutes and hours from now, days at the time of day. */
function relative(text: string): (Found & { minutes: number }) | null {
	const half = last(text, 'через\\s+пів\\s*години|in\\s+half\\s+an\\s+hour');
	if (half) return { ...half, minutes: 30 };
	const found = last(
		text,
		'(?:через|in)\\s+(?:(\\d{1,3}|an?)\\s+)?(хвилин[уи]?|хв|годин[уи]?|год|день|дні|днів|тиждень|тижні|тижнів|minutes?|min|hours?|h|days?|weeks?)'
	);
	if (!found) return null;
	const [, count, unit] = found.match,
		each = unitMinutes.find(([name]) => name.test(unit!))![1];
	// English needs a number or an article: «in days» says nothing.
	if (!count && /^in/i.test(found.match[0])) return null;
	const minutes = (Number(count) || 1) * each;
	return count === '0' ? null : { ...found, minutes };
}
function clock(text: string, dayTo: Found | null): (Found & { minute: number }) | null {
	const hours = (hour: number, written: string | undefined, part?: string) => {
		const minutes = Number(written ?? 0),
			word = part?.toLowerCase() ?? '';
		if (hour > 23 || minutes > 59) return null;
		if (/^(?:pm|вечора|дня)$/.test(word)) return ((hour % 12) + 12) * 60 + minutes;
		if (/^(?:am|ранку|ночі)$/.test(word)) return (hour % 12) * 60 + minutes;
		// «о 5» is five in the afternoon; nobody plans for 5:00 without saying so.
		return (!part && !written && hour >= 1 && hour <= 6 ? hour + 12 : hour) * 60 + minutes;
	};
	const uk = last(
		text,
		'(?:об?|на)\\s+(\\d{1,2})(?:[:.](\\d{2}))?(?:\\s+(ранку|вечора|дня|ночі))?'
	);
	if (uk && (uk.match[2] || uk.match[3] || !/^на/i.test(uk.match[0]))) {
		const minute = hours(Number(uk.match[1]), uk.match[2], uk.match[3]);
		if (minute !== null) return { ...uk, minute };
	}
	const en = last(
		text,
		'(?:at\\s+)?(\\d{1,2})(?::(\\d{2}))?\\s*(am|pm)|(?:at\\s+)?(\\d{1,2}):(\\d{2})'
	);
	if (en) {
		const minute = en.match[3]
			? hours(Number(en.match[1]), en.match[2], en.match[3])
			: hours(Number(en.match[4]), en.match[5]);
		if (minute !== null) return { ...en, minute };
	}
	// «look at 3 files»: a bare hour counts only at the end or beside a day.
	const bare = last(text, 'at\\s+(\\d{1,2})');
	if (bare) {
		const beside =
			!text.slice(bare.to).trim() ||
			(dayTo &&
				(!text.slice(bare.to, dayTo.from).trim() || !text.slice(dayTo.to, bare.from).trim()));
		const minute = hours(Number(bare.match[1]), undefined);
		if (beside && minute !== null) return { ...bare, minute };
	}
	return null;
}
type DayFound = Found & {
	day(now: Date, minute: number | null): Day;
	/** «ввечері», «morning»: the time when no hour is written. */ minute?: number;
};
function writtenDay(text: string): DayFound | null {
	const near = last(
		text,
		'(?:(сьогодні|today)|(післязавтра)|(завтра|tomorrow))(?:\\s+(?:(вранці|зранку|morning)|(ввечері|увечері|evening)))?|(tonight|ввечері|увечері)'
	);
	if (near) {
		const [, , afterTomorrow, tomorrow, early, late, tonight] = near.match,
			add = afterTomorrow ? 2 : tomorrow ? 1 : 0;
		return {
			...near,
			day: (now) => dayOf(now, add),
			...(early ? { minute: morning } : late || tonight ? { minute: evening } : {}),
		};
	}
	const week = last(text, 'наступного\\s+тижня|next\\s+week');
	if (week) return { ...week, day: (now) => dayOf(now, (8 - now.getDay()) % 7 || 7) };
	const weekday = last(
		text,
		`(?:[ву]\\s+(?:наступн(?:ий|у)\\s+)?|наступно(?:го|ї)\\s+)(${ukDays})|(?:on|next)\\s+(${enDays})`
	);
	if (weekday) {
		const wanted = indexOf(weekdays, weekday.match[1] ?? weekday.match[2]!);
		return {
			...weekday,
			day: (now, minute) => {
				const add = (wanted - now.getDay() + 7) % 7,
					today = add === 0 && minute !== null && at(dayOf(now), minute) > now.getTime();
				return dayOf(now, add || today ? add : 7);
			},
		};
	}
	const date = last(
		text,
		`(\\d{1,2})\\s+(${ukMonths}|${enMonths})|(?:on\\s+)?(${enMonths})\\s+(\\d{1,2})(?:st|nd|rd|th)?`
	);
	if (date) {
		const d = Number(date.match[1] ?? date.match[4]),
			m = indexOf(months, date.match[2] ?? date.match[3]!);
		if (d < 1 || d > new Date(2024, m + 1, 0).getDate()) return null;
		return {
			...date,
			day: (now) => {
				const y = now.getFullYear();
				return { y: at({ y, m, d }, 1439) > now.getTime() ? y : y + 1, m, d };
			},
		};
	}
	return null;
}
function writtenRepeat(text: string): (Found & { repeat: TodoRepeat; weekday?: number }) | null {
	const rules: [TodoRepeat, string][] = [
		['weekdays', 'по\\s+буднях|щобудня|every\\s+weekday|on\\s+weekdays'],
		['daily', 'щодня|кож(?:ного\\s+дня|ен\\s+день)|every\\s+day'],
		['monthly', 'щомісяця|кожного\\s+місяця|every\\s+month'],
		['weekly', 'щотижня|кожного\\s+тижня|every\\s+week'],
	];
	for (const [repeat, body] of rules) {
		const found = last(text, body);
		if (found) return { ...found, repeat };
	}
	const day = last(text, `(?:що|кож(?:ного|ен|ну|ної)\\s+)(${ukDays})|every\\s+(${enDays})`);
	return (
		day && {
			...day,
			repeat: 'weekly',
			weekday: indexOf(weekdays, day.match[1] ?? day.match[2]!),
		}
	);
}
/** The time in the words of a new to-do, in this computer's zone; null — there is none, or nothing else is written. */
export function parseTodoWhen(text: string, nowMs = Date.now()): TodoWhen | null {
	const now = new Date(nowMs);
	const repeat = writtenRepeat(text),
		// «щотижня в понеділок»: the day stands beside the rule; «щодня» needs none.
		day = repeat?.weekday !== undefined ? null : writtenDay(text),
		ago = repeat || day ? null : relative(text),
		time = clock(text, day ?? repeat ?? ago);
	const parts: Found[] = [repeat, day, ago, time].filter((part) => part !== null);
	if (!parts.length) return null;
	const minute = time?.minute ?? day?.minute ?? null;
	let when: number;
	if (ago)
		when =
			ago.minutes < 1440
				? Math.ceil((nowMs + ago.minutes * 60_000) / 60_000) * 60_000
				: at(dayOf(now, ago.minutes / 1440), minute ?? morning);
	else if (repeat && !day) {
		const fits = (date: Day) => {
			const of = new Date(date.y, date.m, date.d).getDay();
			return repeat.repeat === 'weekdays'
				? of >= 1 && of <= 5
				: repeat.weekday === undefined || of === repeat.weekday;
		};
		let add = 0;
		while (!fits(dayOf(now, add)) || at(dayOf(now, add), minute ?? morning) <= nowMs) add++;
		when = at(dayOf(now, add), minute ?? morning);
	} else if (day) {
		const date = day.day(now, minute);
		when = at(date, minute ?? morning);
		// «сьогодні» with no hour: the end of the working day, or in an hour.
		if (when <= nowMs && minute === null)
			when =
				at(dayOf(now), 17 * 60) - nowMs > 3_600_000
					? at(dayOf(now), 17 * 60)
					: Math.ceil((nowMs + 3_600_000) / 60_000) * 60_000;
	} else {
		when = at(dayOf(now), minute!);
		if (when <= nowMs) when = at(dayOf(now, 1), minute!);
	}
	if (!Number.isFinite(when) || when <= nowMs) return null;
	parts.sort((a, b) => a.from - b.from);
	// Two readings of the same words are one part.
	const own = parts.filter((part, index) => !index || part.from >= parts[index - 1]!.to);
	let title = '',
		cursor = 0;
	for (const part of own) {
		title += `${text.slice(cursor, part.from)} `;
		cursor = part.to;
	}
	title = (title + text.slice(cursor))
		.replace(/\s+/g, ' ')
		.replace(/\s+([,.;:!?])/g, '$1')
		.replace(/^[\s,.;:–—-]+|[\s,;:–—-]+$/g, '')
		.trim();
	if (!title) return null;
	return {
		title,
		words: own.map((part) => part.match[0]).join(' '),
		remind: { at: new Date(when).toISOString(), repeat: repeat?.repeat ?? null },
	};
}
