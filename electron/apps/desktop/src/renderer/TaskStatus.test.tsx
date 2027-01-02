import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import type { AgentTask } from '@brigadir/core';
import { TaskStatus } from './TaskStatus';
vi.mock('./task-state', () => ({
	openTaskPR: () => {},
	useTaskState: () => [{ prHanded: [] }, () => {}],
}));
const todo = vi.hoisted(() => ({ lists: [] as unknown[] }));
vi.mock('./todo-data', () => ({ useTodoListsWhile: () => todo.lists }));

const task: AgentTask = {
	projectId: 'p',
	id: 't',
	title: 'Cart',
	status: 'working',
	changeSummary: { additions: 12, deletions: 3 },
	activity: { kind: 'tool', title: 'Read', path: 'src/cart.ts' },
};
const draw = (extra: Partial<AgentTask> = {}) =>
	renderToStaticMarkup(
		<TaskStatus task={{ ...task, ...extra }} records={[]} locale="en" revision={0} files={2} />
	);

it('says what the agent does while a turn runs, and what waits when it asks (spec/task-window#panel-status)', () => {
	const working = draw();
	expect(working).toContain('Read · cart.ts');
	expect(working).not.toContain('data-status="waits"');
	const asking = draw({
		status: 'needs-you',
		activity: { kind: 'question', title: 'Which currency?', path: null },
	});
	expect(asking).toContain('data-status="waits"');
	expect(asking.match(/Which currency\?/g)).toHaveLength(1);
});
it('names the branch and where it is while there is no pull request', () => {
	const own = draw({ taskTree: { branch: 'brigadir/cart', worktree: true } });
	expect(own).toContain('brigadir/cart');
	expect(own).toContain('Worktree');
	expect(draw({ taskTree: { branch: 'main', worktree: false } })).toContain(
		'No isolation, in the project folder'
	);
	expect(draw()).not.toContain('data-status="branch"');
});
it('names the changed files and who started the task; a worker has no starter, a CLI task no autonomy', () => {
	expect(draw()).toContain('2 files');
	expect(draw({ startedBy: { bot: 'scout', name: 'Scout' } })).toContain('Scout');
	expect(draw({ crewTaskId: 'lead' })).not.toContain('Started by');
	expect(draw({ transport: 'terminal' })).not.toContain('Autonomy');
});

it('lists the to-dos of a task made from several, with how many are ready (spec/task-window#panel-status)', () => {
	const item = (title: string, extra = {}) => ({
		id: `item-${title}`,
		title,
		done: false,
		task: { projectId: 'p', id: 't', title: 'Cart', ...extra },
	});
	todo.lists = [{ id: 'todo-l', items: [item('one', { ready: true }), item('two')] }];
	const html = draw();
	expect(html).toContain('data-status="todos"');
	expect(html).toContain('1 of 2 ready');
	todo.lists = [{ id: 'todo-l', items: [item('one')] }];
	expect(draw()).not.toContain('data-status="todos"');
	todo.lists = [];
});
