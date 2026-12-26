import type { AgentProvider } from './agent';
import type { Locale } from './messages';

/**
 * spec/agents-and-providers#token-history: what finished turns used, by day, model, project and task. Main reads the rows from the journals;
 * the page folds them for the period and the project the person picked, so a change of either asks for nothing.
 */
export type TokenSpendRow = {
	projectId: string;
	/** The task the tokens belong to: a crew's root for its members (spec/agents-and-providers#task-tokens). */ taskId: string;
	/** `YYYY-MM-DD` in the machine's own time zone. */ day: string;
	provider: AgentProvider;
	/** The provider's name of the model; null while the journal does not tell it. */ model:
		string | null;
	tokens: number;
};
export type TokenSpend = { today: string; rows: TokenSpendRow[] };

export const tokenSpendPeriods = [7, 14, 30] as const;
export type TokenSpendPeriod = (typeof tokenSpendPeriods)[number];
/** The longest period and the one before it, which it is compared with. */
export const TOKEN_SPEND_DAYS = 60;

/** The `count` days that end with `today`, oldest first. */
export function spendDays(today: string, count: number): string[] {
	const [y, m, d] = today.split('-').map(Number) as [number, number, number];
	return Array.from({ length: count }, (_, index) =>
		new Date(Date.UTC(y, m - 1, d - (count - 1 - index))).toISOString().slice(0, 10)
	);
}

export type TokenSpendView = {
	total: number;
	/** The change against the period before it, a share; null when that period has nothing. */ change:
		number | null;
	average: number;
	peak: { day: string; tokens: number } | null;
	tasks: number;
	perTask: number;
	days: { day: string; claude: number; codex: number }[];
	models: { provider: AgentProvider; model: string | null; tokens: number }[];
	projects: { projectId: string; tokens: number }[];
	/** The costliest first; `day` — the last day the task used tokens. */ costliest: {
		projectId: string;
		taskId: string;
		tokens: number;
		day: string;
	}[];
};
export function tokenSpendView(
	spend: TokenSpend,
	period: TokenSpendPeriod,
	projectId: string | null
): TokenSpendView {
	const both = spendDays(spend.today, period * 2),
		before = new Set(both.slice(0, period)),
		days = new Map(both.slice(period).map((day) => [day, { day, claude: 0, codex: 0 }])),
		models = new Map<string, TokenSpendView['models'][number]>(),
		projects = new Map<string, TokenSpendView['projects'][number]>(),
		tasks = new Map<string, TokenSpendView['costliest'][number]>();
	let total = 0,
		previous = 0;
	const add = <T extends { tokens: number }>(map: Map<string, T>, key: string, fresh: T) => {
		const item = map.get(key);
		if (item) item.tokens += fresh.tokens;
		else map.set(key, fresh);
		return item ?? fresh;
	};
	for (const { tokens, ...row } of spend.rows) {
		if (projectId !== null && row.projectId !== projectId) continue;
		if (before.has(row.day)) previous += tokens;
		const day = days.get(row.day);
		if (!day || tokens <= 0) continue;
		total += tokens;
		day[row.provider] += tokens;
		add(models, `${row.provider}/${row.model ?? ''}`, {
			provider: row.provider,
			model: row.model,
			tokens,
		});
		add(projects, row.projectId, { projectId: row.projectId, tokens });
		const task = add(tasks, `${row.projectId}/${row.taskId}`, {
			projectId: row.projectId,
			taskId: row.taskId,
			tokens,
			day: row.day,
		});
		if (row.day > task.day) task.day = row.day;
	}
	const most = <T extends { tokens: number }>(map: Map<string, T>) =>
			[...map.values()].sort((a, b) => b.tokens - a.tokens),
		list = [...days.values()],
		peak = list.reduce<TokenSpendView['peak']>((best, { day, claude, codex }) => {
			const tokens = claude + codex;
			return tokens > (best?.tokens ?? 0) ? { day, tokens } : best;
		}, null);
	return {
		total,
		change: previous > 0 ? total / previous - 1 : null,
		average: total / period,
		peak,
		tasks: tasks.size,
		perTask: tasks.size ? total / tasks.size : 0,
		days: list,
		models: most(models),
		projects: most(projects),
		costliest: most(tasks),
	};
}

/** The axis of the days' chart: up to five round steps over the largest day. */
export function spendAxis(max: number): { top: number; step: number } {
	if (max <= 0) return { top: 0, step: 0 };
	const rough = max / 5,
		power = 10 ** Math.floor(Math.log10(rough)),
		step = [1, 2, 2.5, 5, 10].map((n) => n * power).find((n) => n >= rough)!;
	return { top: Math.ceil(max / step) * step, step };
}

/** `33,3 млн`, `810 тис.`; English keeps the short letters of the token counters, `33.3m`. */
export function formatSpend(locale: Locale, tokens: number): string {
	const text = new Intl.NumberFormat(locale, {
		notation: 'compact',
		maximumFractionDigits: tokens >= 1_000_000 ? 1 : 0,
	}).format(tokens);
	return locale === 'en' ? text.toLowerCase() : text;
}
