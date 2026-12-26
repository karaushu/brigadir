import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { AgentTask, TerminalInfo } from '@brigadir/core';
import { TaskPortsList } from './TaskPorts';

const task = (id: string, status: AgentTask['status']): AgentTask => ({
	id,
	projectId: 'p1',
	title: id,
	status,
	provider: 'claude',
});
const run = (name: string, port: number | null, exited = false) =>
	({
		id: name,
		title: name,
		role: 'console',
		exited,
		exitCode: exited ? 0 : null,
		run: { commandId: name, name, line: name, directory: '', port, stopped: false },
	}) as unknown as TerminalInfo;
it('a row shows the range, the running commands with their ports and the way to the browser (spec/search-menus-and-commands#task-ports)', () => {
	const html = renderToStaticMarkup(
		<TaskPortsList
			rows={[
				{
					task: task('Loyalty', 'working'),
					first: 5220,
					runs: [run('Dev server', 5220), run('Storybook', 5221), run('Build', null)],
				},
				{ task: task('Reports', 'completed'), first: 5230, runs: [run('Dev server', 5230, true)] },
			]}
			locale="en"
			open={() => {}}
		/>
	);
	expect(html).toContain('5220–5229');
	expect(html).toContain('Dev server · 5220, Storybook · 5221<');
	expect(html).toContain('5230–5239');
	expect(html).toContain('nothing is running');
	expect(html.match(/aria-label="Open in browser"/g)).toHaveLength(1);
});
