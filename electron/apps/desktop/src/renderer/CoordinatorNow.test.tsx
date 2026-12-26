import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type {
	AgentTask,
	CoordinatorNow,
	DecisionCard,
	PendingNotice,
	TaskPR,
	TodoEntry,
} from '@brigadir/core';
import { NowList } from './CoordinatorNow';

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
	decisions: Record<string, DecisionCard> = {},
	todos: TodoEntry[] = [],
	permissions: Record<string, PendingNotice> = {}
) =>
	renderToStaticMarkup(
		<NowList
			locale="en"
			parts={{ ...none, ...parts }}
			prOf={(item) => prs[item.id] ?? null}
			waits={(item) => !!prs[item.id]}
			decisionOf={(item) => decisions[item.id]}
			permissionOf={(item) => permissions[item.id]}
			onDecision={() => {}}
			onOpen={() => {}}
			onMenu={() => {}}
			onOpenPR={() => {}}
			onShowAll={() => {}}
			todos={todos}
			onOpenTodo={() => {}}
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
	expect(button(show({ needsYou: [task('a')] }, { a: pr(4, 'ready') }))).toBe('Merge');
	expect(button(show({ needsYou: [task('a')] }, { a: pr(4, 'failed') }))).toBe('Open PR');
	expect(button(show({ needsYou: [task('a', { status: 'needs-you' })] }))).toBe('Open task');
});
it('answers a permission on the row, only with one-time answers (spec/coordinator#now-permission)', () => {
	const asked = (extra: Partial<PendingNotice> = {}): PendingNotice => ({
			id: 'p1/a/r1',
			at: 1,
			kind: 'permission',
			task: { projectId: 'p1', id: 'a' },
			title: 'Task a',
			body: 'npm test',
			allow: 'once',
			deny: 'no',
			...extra,
		}),
		row = (item: PendingNotice) =>
			show({ needsYou: [task('a', { status: 'needs-you' })] }, {}, {}, [], { a: item });
	expect(row(asked())).toMatch(/npm test.*>Allow<.*>Deny</);
	expect(row(asked({ deny: null }))).not.toContain('>Deny<');
	expect(row(asked({ allow: null }))).toContain('>Open task<');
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
it('a due to-do needs the person too, after the tasks', () => {
	const at = '2026-03-01T00:00:00.000Z',
		entry = {
			list: {
				id: 'todo-home',
				name: 'Home',
				project: 'p1',
				createdAt: at,
				updatedAt: at,
				items: [],
			},
			item: {
				id: 'item-call',
				title: 'Call Olena',
				description: '',
				done: false,
				doneAt: null,
				open: false,
				createdAt: at,
				source: null,
				remind: { at, timeZone: 'Europe/Kyiv', repeat: null, firedAt: at },
			},
		} satisfies TodoEntry;
	const html = show({ needsYou: [task('a')] }, {}, {}, [entry]);
	expect(html).toMatch(/Needs you.*2.*data-now-task="a".*data-now-todo="item-call"/s);
	expect(html).toContain('Snooze · 10 min');
	expect(show({}, {}, {}, [entry])).toContain('Call Olena');
});

it('shows a goal with what holds it back over the sections (spec/coordinator#goals)', () => {
	const view = (tasks: { id: string; title: string; done: boolean }[], due = '2099-12-28') =>
		renderToStaticMarkup(
			<NowList
				locale="en"
				parts={{
					...none,
					needsYou: [task('a', { status: 'needs-you' })],
					next: [task('b', { status: 'backlog', after: { id: 'a', title: 'Task a' } })],
				}}
				work={{
					goals: [
						{
							id: 'g',
							project: 'p1',
							title: 'Release',
							due,
							tasks,
							createdAt: '2026-12-01T00:00:00.000Z',
							closedAt: null,
						},
					],
					overlaps: [],
					decided: [],
				}}
				prOf={() => null}
				waits={() => false}
				decisionOf={() => undefined}
				onDecision={() => {}}
				onOpen={() => {}}
				onMenu={() => {}}
				onOpenPR={() => {}}
				onShowAll={() => {}}
				onCloseGoal={() => {}}
				onSetGoal={() => {}}
			/>
		);
	const open = ['a', 'b'].map((id) => ({ id, title: `Task ${id}`, done: false })),
		done = [1, 2, 3, 4].map((n) => ({ id: `d${n}`, title: `Done ${n}`, done: true }));
	const html = view([...done, ...open]);
	expect(html.indexOf('data-goal="g"')).toBeLessThan(html.indexOf('Needs you'));
	expect(html).toContain('4 of 6');
	expect(html).toContain('data-goal-hold="a"');
	expect(html).toContain('And 1 more');
	expect(html).not.toContain('Done 4');
	expect(html).not.toContain('data-late');
	expect(html).not.toContain('Set a goal');
	expect(view(open, '2020-01-01')).toContain('data-late');
	const reached = view(done);
	expect(reached).toContain('Goal reached');
	expect(reached).not.toContain('Remove goal');
});
