import {
	coordinatorNow,
	t,
	type AgentTask,
	type CoordinatorNow,
	taskCount,
	type DecisionCard,
	type GoalCard,
	type Locale,
	type MessageKey,
	type OrderCard,
	type Project,
	type TaskPR,
	type TasksCard,
} from '@brigadir/core';
import type { GlyphName } from './ui/Glyph';

/** What the coordinator's cards and rows say, the same on the computer and on the phone (spec/coordinator#coordinator-phone). */

/** spec/coordinator#coordinator-chat: the coordinator's four tiles; `draft` — the text waits in the composer for the goal. */
export const coordinatorExamples: {
	glyph: GlyphName;
	text: MessageKey;
	hint: MessageKey;
	draft?: MessageKey;
}[] = [
	{ glyph: 'activity', text: 'What is happening now?', hint: 'All tasks in short' },
	{ glyph: 'list', text: 'What should come first?', hint: 'Order and dependencies' },
	{
		glyph: 'plus',
		text: 'Split the work into tasks',
		hint: 'Describe the goal, get a plan',
		draft: 'Split this work into tasks:',
	},
	{ glyph: 'gauge', text: 'What do you decide yourself?', hint: 'By the autonomy level' },
];
/** When a proposed task starts, in the app's words, and the agent's note after it. */
export function proposedLine(card: TasksCard, index: number, locale: Locale): string {
	const item = card.items[index]!,
		first = typeof item.after === 'number' ? card.items[item.after]!.title : item.after?.title;
	return [
		first !== undefined
			? t(locale, 'After «{title}»').replace('{title}', () => first)
			: t(
					locale,
					item.start === 'backlog'
						? 'Waits in the backlog'
						: card.state === 'created'
							? 'Started'
							: 'Starts now'
				),
		item.note,
	]
		.filter(Boolean)
		.join(' · ');
}
/** What an order card says, also in the list of decisions. */
export function orderText(card: OrderCard, locale: Locale): string {
	const { after } = card;
	return after
		? t(locale, '«{title}» starts after «{first}»')
				.replace('{title}', () => card.title)
				.replace('{first}', () => after.title)
		: t(locale, 'Task «{title}» no longer waits').replace('{title}', () => card.title);
}
/** `by Mon, 28 Dec`: the day a goal is due, a year only when it is not this one. */
export function goalDue(due: string, locale: Locale): string {
	const [year, month, day] = due.split('-').map(Number),
		date = new Date(year!, month! - 1, day);
	return t(locale, 'by {date}').replace(
		'{date}',
		new Intl.DateTimeFormat(locale === 'uk' ? 'uk' : 'en-GB', {
			weekday: 'short',
			day: 'numeric',
			month: 'short',
			...(year === new Date().getFullYear() ? {} : { year: 'numeric' }),
		}).format(date)
	);
}
export const goalTitle = (card: GoalCard, locale: Locale): string =>
	t(
		locale,
		card.action === 'set'
			? 'Goal «{title}»'
			: card.action === 'changed'
				? 'Goal «{title}» changed'
				: 'Goal «{title}» closed'
	).replace('{title}', () => card.goal.title);
export const goalNote = ({ goal }: GoalCard, locale: Locale): string =>
	[taskCount(locale, goal.tasks.length), goal.due && goalDue(goal.due, locale)]
		.filter(Boolean)
		.join(' · ');
/** An answered or withdrawn decision in a few words. */
export function decisionOutcome(card: DecisionCard, locale: Locale): string {
	if (card.state === 'withdrawn')
		return t(
			locale,
			card.ask === 'plan' ? 'The agent withdrew the plan' : 'The agent withdrew the question'
		);
	return card.ask === 'plan'
		? t(locale, card.approved ? 'Plan approved' : 'Plan sent back')
		: (card.reply ?? t(locale, 'Skipped'));
}
export type OverviewRow = { project: Project; slot: number; parts: CoordinatorNow };
/** spec/coordinator#all-projects: what waits comes first; a project where nothing happens stays out of the overview. */
export function overviewRows(
	projects: readonly Project[],
	tasks: readonly AgentTask[],
	slotOf: (project: string) => number,
	prOf: (task: AgentTask) => TaskPR | null,
	waits: (task: AgentTask) => boolean,
	now: number
): OverviewRow[] {
	const all = projects.map((project) => ({
		project,
		slot: slotOf(project.id),
		parts: coordinatorNow(
			tasks.filter((task) => task.projectId === project.id),
			prOf,
			waits,
			now
		),
	}));
	return [
		...all.filter((row) => row.parts.needsYou.length),
		...all.filter(
			({ parts }) =>
				!parts.needsYou.length && (parts.inProgress.length || parts.completedToday.length)
		),
	];
}
/** The main point of a project's row: the agent's words, or the titles of the tasks. */
export function projectWords(
	{ needsYou, inProgress, completedToday }: CoordinatorNow,
	words: { lead: string; text: string } | null | undefined,
	locale: Locale
): { lead: string; text: string } {
	if (words) return words;
	const [lead, tasks] = needsYou.length
		? ([t(locale, 'Waits for you:'), needsYou] as const)
		: inProgress.length
			? ([t(locale, 'In progress:'), inProgress] as const)
			: ([t(locale, 'Completed today:'), completedToday] as const);
	return {
		lead,
		text: new Intl.ListFormat(locale, { type: 'conjunction' }).format(
			tasks.slice(0, 2).map((task) => `«${task.title}»`)
		),
	};
}
