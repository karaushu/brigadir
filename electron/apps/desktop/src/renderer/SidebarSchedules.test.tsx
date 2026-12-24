import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { AgentTask, Project, ScheduleSummary } from '@brigadir/core';

const hoisted = vi.hoisted(() => ({ list: [] as ScheduleSummary[] }));
vi.mock('./SchedulesScreen', () => ({
	useSchedules: () => hoisted.list,
	useScheduleEdit: { setState: () => {} },
}));
vi.stubGlobal('window', { brigadir: {} });
const { SidebarSchedules } = await import('./SidebarSchedules');

const project: Project = { id: 'shop', name: 'Shop', path: '/work/shop' };
const schedule = (id: string, value: Partial<ScheduleSummary> = {}): ScheduleSummary => ({
	id,
	projectId: 'shop',
	name: id,
	createdAt: '2026-03-01T00:00:00.000Z',
	paused: false,
	timeZone: 'Europe/Kyiv',
	rule: { kind: 'weekly', days: [1], times: ['09:00'] },
	missed: 'catch-up',
	inTasks: 'needs-you',
	task: { prompt: 'Run the tests', provider: 'claude', transport: 'gui' },
	checkedUntil: '2026-03-01T00:00:00.000Z',
	nextRun: '2099-03-02T07:00:00.000Z',
	...value,
});
const due = '2026-03-02T07:00:00.000Z';
const groups = (tasks: AgentTask[] = []) =>
	renderToStaticMarkup(
		<SidebarSchedules
			locale="en"
			projects={[project]}
			tasks={tasks}
			selected={null}
			onSelect={() => {}}
			onNew={() => {}}
		/>
	)
		.split('<section')
		.slice(1)
		.map((part) => ({
			id: /data-schedule-group="([^"]*)"/.exec(part)?.[1],
			rows: [...part.matchAll(/data-sidebar-schedule="([^"]*)"/g)].map((match) => match[1]),
			html: part,
		}));

describe('spec/notifications-slack-notes-and-schedules#schedule-ui the Schedules sidebar', () => {
	it('groups by state, what needs the person first, and leaves out empty groups', () => {
		hoisted.list = [
			schedule('nightly'),
			schedule('off', { paused: true }),
			schedule('broken', { lastRun: { due, at: due, status: 'failed-to-start' } }),
			schedule('deps', { lastRun: { due, at: due, status: 'started', taskId: 't1' } }),
			schedule('logs', { pendingMissed: { count: 1, latest: due } }),
		];
		const task = { id: 't1', projectId: 'shop', title: 'deps', status: 'working' };
		expect(groups([task as unknown as AgentTask]).map(({ id, rows }) => ({ id, rows }))).toEqual([
			{ id: 'needs-you', rows: ['broken', 'logs'] },
			{ id: 'running', rows: ['deps'] },
			{ id: 'scheduled', rows: ['nightly'] },
			{ id: 'paused', rows: ['off'] },
		]);
	});
	it('says in words only that the last run did not happen', () => {
		const lastRun = { due, at: due, status: 'skipped', reason: 'previous-run-active' } as const;
		hoisted.list = [schedule('nightly', { lastRun })];
		expect(groups()[0]!.html).toContain('last time: skipped');
		hoisted.list = [schedule('nightly', { lastRun: { due, at: due, status: 'started' } })];
		expect(groups()[0]!.html).not.toContain('last time');
	});
});
