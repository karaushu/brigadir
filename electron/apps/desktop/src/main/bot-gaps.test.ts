import { expect, it, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { defaultTriggerTiming, dueDecision, offlineCopy } from '@brigadir/core';
import { BotGaps, missedSlots, type TimedTrigger } from './bot-gaps';
import { loginItem } from './login-item';
const last = Date.parse('2026-01-05T07:00Z'),
	now = last + 8 * 3600000;
const rule: TimedTrigger = {
	...defaultTriggerTiming(),
	timeZone: 'UTC',
	checkedUntil: new Date(last).toISOString(),
	bot: 'scout',
	id: 't',
	name: 'Digest',
	rule: { kind: 'weekly' as const, days: [1], times: ['09:00', '13:00'] },
};
it('reads the OS on every call and changes startup only on request', () => {
	let actual = false;
	const app = {
		getLoginItemSettings: () => ({ openAtLogin: actual }),
		setLoginItemSettings: vi.fn(({ openAtLogin }: { openAtLogin: boolean }) => {
			actual = openAtLogin;
		}),
	} as unknown as Electron.App;
	expect(loginItem(app, null, 'darwin')).toBe(false);
	expect(app.setLoginItemSettings).not.toHaveBeenCalled();
	expect(loginItem(app, true, 'darwin')).toBe(true);
	actual = false;
	expect(loginItem(app, null, 'darwin')).toBe(false);
	expect(loginItem(app, true, 'linux')).toBeNull();
	expect(app.setLoginItemSettings).toHaveBeenCalledOnce();
});
it('counts only missed slots, respects scheduler grace, Ask, Skip and catch-up', () => {
	expect(missedSlots(last, last + 7201000, [rule], new Set()).size).toBe(0);
	expect(missedSlots(last, now, [rule], new Set(['scout'])).get('scout')?.runs).toHaveLength(2);
	expect(defaultTriggerTiming('post').missed).toBe('ask');
	for (const missed of ['ask', 'skip', 'catch-up'] as const) {
		const result = dueDecision({ ...rule, paused: false, missed }, now);
		expect(result.kind).toBe(missed === 'catch-up' ? 'run' : missed);
	}
});
it('restores a gap across restart, remembers dismissal and shows the next gap', async () => {
	const root = await mkdtemp(join(tmpdir(), 'bot-gaps-'));
	try {
		const open = async (at = now) => {
			const gaps = new BotGaps(root, vi.fn());
			await gaps.load(at);
			return gaps;
		};
		const read = async () => ({ schedules: [rule], slack: new Set(['scout']) });
		await (await open(last)).active(last);
		const wake = await open();
		await wake.active(now);
		await wake.review(read);
		expect((await open()).view('scout')).toMatchObject({
			at: now,
			duration: now - last,
			slack: true,
		});
		await wake.dismiss(now);
		const restart = await open();
		await restart.review(read);
		expect(restart.view('scout')).toBeUndefined();
		await restart.suspend(now + 1000);
		await restart.resume(now + 7 * 86400000);
		await restart.review(read);
		expect(restart.view('scout')?.runs).toHaveLength(2);
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});
it('formats the banner in both languages and all Ukrainian forms', () => {
	expect(offlineCopy('en', now - last, 2)).toEqual({
		title: 'Brigadir was offline for 8 hr.',
		note: '2 scheduled runs were missed.',
	});
	expect(offlineCopy('en', now - last, 1).note).toBe('1 scheduled run was missed.');
	for (const [n, form] of [
		[1, 'запуск'],
		[2, 'запуски'],
		[5, 'запусків'],
		[1.5, 'запуску'],
	] as const)
		expect(offlineCopy('uk', now - last, n).note).toContain(' ' + form + ' за розкладом.');
});

it('ignores a stalled timer, a long trigger queue and resume without suspend', async () => {
	const root = await mkdtemp(join(tmpdir(), 'bot-gaps-'));
	try {
		const gaps = new BotGaps(root, vi.fn());
		const read = vi.fn(async () => ({ schedules: [rule], slack: new Set<string>() }));
		await gaps.active(last);
		await gaps.active(now);
		await gaps.resume(now + 1000);
		await gaps.review(read);
		expect(read).not.toHaveBeenCalled();
		expect(gaps.view('scout')).toBeUndefined();
		const restart = new BotGaps(root, vi.fn());
		await restart.load(now + 2000);
		await restart.review(read);
		expect(read).not.toHaveBeenCalled();
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});

it('bounds missed slots by actual sleep and keeps other bots’ undismissed gaps on disk', async () => {
	const root = await mkdtemp(join(tmpdir(), 'bot-gaps-'));
	try {
		const gaps = new BotGaps(root, vi.fn());
		const sleep = async (start: number, bot: string) => {
			await gaps.suspend(start);
			await gaps.active(start + 3600000);
			await gaps.resume(start + 3 * 3600000);
			await gaps.active(start + 8 * 3600000);
			await gaps.review(async () => ({ schedules: [{ ...rule, bot }], slack: new Set<string>() }));
		};
		await sleep(last, 'scout');
		await sleep(last + 7 * 86400000, 'other');
		const restart = new BotGaps(root, vi.fn());
		await restart.load(now + 7 * 86400000);
		expect(restart.view('scout')?.runs).toHaveLength(1);
		expect(restart.view('other')?.runs).toHaveLength(1);
		await restart.dismiss(restart.view('other')!.at);
		expect(restart.view('other')).toBeUndefined();
		expect(restart.view('scout')?.duration).toBe(3 * 3600000);
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});

it('localizes offline minutes, hours and missed runs using the locale plural rules', () => {
	expect(offlineCopy('en', 180000, 0)).toEqual({
		title: 'Brigadir was offline for 3 min.',
		note: '0 scheduled runs were missed.',
	});
	expect(offlineCopy('uk', 180000, 1).title).toContain('3 хв.');
	expect(offlineCopy('uk', 3600000, 1).title).toContain('1 год.');
	for (const [n, word] of [
		[0, 'запусків'],
		[11, 'запусків'],
		[21, 'запуск'],
		[22, 'запуски'],
		[25, 'запусків'],
	] as const)
		expect(offlineCopy('uk', 3600000, n).note).toBe(`Пропущено ${n} ${word} за розкладом.`);
});
