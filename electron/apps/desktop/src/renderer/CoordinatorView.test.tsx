import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { AgentTask, CoordinatorNow, DecisionCard, TaskPR } from '@brigadir/core';
import { NowList } from './CoordinatorView';

const task = (id: string, extra: Partial<AgentTask> = {}): AgentTask => ({
	id,
	projectId: 'p1',
	title: `Task ${id}`,
	status: 'done',
	...extra,
});
const pr = (number: number, stage: TaskPR['stage']): TaskPR => ({
	number,
	title: 'PR',
	base: 'main',
	stage,
	checks: 'none',
});
const none: CoordinatorNow = { needsYou: [], inProgress: [], next: [], completedToday: [] };
const show = (
	parts: Partial<CoordinatorNow>,
	prs: Record<string, TaskPR> = {},
	decisions: Record<string, DecisionCard> = {}
) =>
	renderToStaticMarkup(
		<NowList
			locale="en"
			parts={{ ...none, ...parts }}
			prOf={(item) => prs[item.id] ?? null}
			waits={(item) => !!prs[item.id]}
			decisionOf={(item) => decisions[item.id]}
			onDecision={() => {}}
			onOpen={() => {}}
			onMenu={() => {}}
			onOpenPR={() => {}}
			onShowAll={() => {}}
		/>
	);

it('gives each waiting task the button that answers it (spec/coordinator#coordinator-now)', () => {
	const plan = {
		type: 'decision',
		id: 'b:1',
		task: { projectId: 'p1', id: 'b' },
		title: 'Task b',
		request: 'r',
		state: 'waiting',
		ask: 'plan',
		plan: '',
		approve: null,
	} as DecisionCard;
	const button = (html: string) => html.match(/<button(?![^>]*title=)[^>]*>([^<]*)</)?.[1];
	expect(button(show({ needsYou: [task('b', { status: 'needs-you' })] }, {}, { b: plan }))).toBe(
		'View plan'
	);
	expect(button(show({ needsYou: [task('a')] }, { a: pr(4, 'ready') }))).toBe('Merge…');
	expect(button(show({ needsYou: [task('a')] }, { a: pr(4, 'failed') }))).toBe('Open PR');
	expect(button(show({ needsYou: [task('a', { status: 'needs-you' })] }))).toBe('Open task');
});
it('shows only the sections that have tasks, and five of the backlog', () => {
	expect(show({})).toContain('No tasks yet');
	const html = show({
		inProgress: [task('w', { status: 'working' })],
		next: Array.from({ length: 7 }, (_, index) => task(`n${index}`, { status: 'backlog' })),
	});
	expect(html).not.toContain('Needs you<');
	expect(html).not.toContain('Completed today');
	expect(html.match(/data-now-task="n/g)).toHaveLength(5);
	expect(html).toContain('Show all');
	expect(html.match(/<i data-state/g)).toHaveLength(5);
});
