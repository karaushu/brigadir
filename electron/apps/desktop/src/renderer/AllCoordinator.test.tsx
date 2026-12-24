import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { AgentTask, CoordinatorNow, TaskPR } from '@brigadir/core';
import { ProjectRow } from './AllCoordinator';
import { AwayCard } from './AwayCard';

const task = (id: string, extra: Partial<AgentTask> = {}): AgentTask => ({
	id,
	projectId: 'p1',
	title: `Task ${id}`,
	status: 'done',
	...extra,
});
const none: CoordinatorNow = { needsYou: [], inProgress: [], next: [], completedToday: [] };
const row = (
	parts: Partial<CoordinatorNow>,
	prs: Record<string, TaskPR> = {},
	words: { lead: string; text: string } | null = null
) =>
	renderToStaticMarkup(
		<ProjectRow
			project={{ id: 'p1', name: 'b2c', path: '/b2c' }}
			slot={0}
			parts={{ ...none, ...parts }}
			words={words}
			prOf={(item) => prs[item.id] ?? null}
			locale="en"
			onOpenPR={() => {}}
		/>
	).replace(/<[^>]+>/g, '|');
const pr = (stage: TaskPR['stage']): TaskPR => ({
	number: 7,
	title: 'PR',
	base: 'main',
	stage,
	checks: 'none',
});

it('gives a project the buttons of its first two waiting tasks (spec/coordinator#all-projects)', () => {
	const plan = task('a', {
		status: 'needs-you',
		activity: { kind: 'plan', name: '', detail: '' } as unknown as NonNullable<
			AgentTask['activity']
		>,
	});
	const html = row({ needsYou: [plan, task('b'), task('c')] }, { b: pr('ready'), c: pr('failed') });
	expect(html).toContain('View plan');
	expect(html).toContain('Merge #7…');
	expect(html).not.toContain('Open PR');
	expect(html).toContain('Waits for you:');
	expect(html).toContain('«Task a» and «Task b»');
	expect(row({ needsYou: [task('c')] }, { c: pr('failed') })).toContain('Open PR #7');
});
it('says the words of the agent, or its own while there are none', () => {
	expect(row({ inProgress: [task('w')] })).toContain('In progress:');
	const html = row({ inProgress: [task('w')] }, {}, { lead: 'Moves on.', text: 'By itself.' });
	expect(html).toContain('Moves on.');
	expect(html).not.toContain('In progress:');
	expect(html).toContain('Open project');
});
it('lists five changes and counts the rest (spec/coordinator#while-away)', () => {
	const html = renderToStaticMarkup(
		<AwayCard
			since={new Date(0).toISOString()}
			now={8 * 3600_000}
			locale="en"
			changes={Array.from({ length: 7 }, (_, index) => ({
				kind: 'completed' as const,
				project: 'p1',
				id: String(index),
				title: `T${index}`,
			}))}
			projectName={() => 'b2c'}
			onOpen={() => {}}
		/>
	);
	expect(html).toContain('8 hr');
	expect(html.match(/<button/g)).toHaveLength(5);
	expect(html).toContain('And 2 more');
});
