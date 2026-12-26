import { expect, it } from 'vitest';
import {
	formatSpend,
	spendAxis,
	spendDays,
	tokenSpendView,
	type TokenSpendRow,
} from './token-spend';

const row = (day: string, tokens: number, more: Partial<TokenSpendRow> = {}): TokenSpendRow => ({
	projectId: 'p',
	taskId: 'a',
	day,
	provider: 'claude',
	model: 'Opus',
	tokens,
	...more,
});

it('lists the days of a period across a month', () => {
	expect(spendDays('2026-03-02', 4)).toEqual([
		'2026-02-27',
		'2026-02-28',
		'2026-03-01',
		'2026-03-02',
	]);
});

it('folds rows into totals, days, models, projects and tasks', () => {
	const spend = {
		today: '2026-12-26',
		rows: [
			row('2026-12-26', 100),
			row('2026-12-24', 300),
			row('2026-12-24', 200, { taskId: 'b', provider: 'codex', model: 'GPT' }),
			row('2026-12-20', 100, { projectId: 'q', taskId: 'a', model: 'Haiku' }),
			// The seven days before, and a day out of both.
			row('2026-12-19', 350),
			row('2026-12-01', 999),
		],
	};
	const view = tokenSpendView(spend, 7, null);
	expect(view.total).toBe(700);
	expect(view.change).toBe(1);
	expect(view.average).toBe(100);
	expect(view.peak).toEqual({ day: '2026-12-24', tokens: 500 });
	expect(view.tasks).toBe(3);
	expect(view.days).toHaveLength(7);
	expect(view.days[4]).toEqual({ day: '2026-12-24', claude: 300, codex: 200 });
	expect(view.models.map(({ model, tokens }) => [model, tokens])).toEqual([
		['Opus', 400],
		['GPT', 200],
		['Haiku', 100],
	]);
	expect(view.projects).toEqual([
		{ projectId: 'p', tokens: 600 },
		{ projectId: 'q', tokens: 100 },
	]);
	expect(view.costliest[0]).toEqual({
		projectId: 'p',
		taskId: 'a',
		tokens: 400,
		day: '2026-12-26',
	});
	expect(tokenSpendView(spend, 7, 'q')).toMatchObject({ total: 100, change: null, tasks: 1 });
	expect(spend.rows[0]!.tokens).toBe(100);
});

it('has nothing to compare or average without rows', () => {
	expect(tokenSpendView({ today: '2026-12-26', rows: [] }, 14, null)).toMatchObject({
		total: 0,
		change: null,
		peak: null,
		perTask: 0,
	});
	expect(spendAxis(0)).toEqual({ top: 0, step: 0 });
});

it('rounds the axis', () => {
	expect(spendAxis(4_500_000)).toEqual({ top: 5_000_000, step: 1_000_000 });
	expect(spendAxis(3_900_000)).toEqual({ top: 4_000_000, step: 1_000_000 });
	expect(spendAxis(100)).toEqual({ top: 100, step: 20 });
});

it('writes short counts', () => {
	expect(formatSpend('en', 33_300_000)).toBe('33.3m');
	expect(formatSpend('en', 810_400)).toBe('810k');
	expect(formatSpend('uk', 33_300_000)).toBe('33,3\u00a0млн');
});
