import { expect, it, vi } from 'vitest';
import type { AgentTask, EventRecord, OrderCard } from '@brigadir/core';
import { CoordinatorWorks } from './coordinator-work';

const now = new Date(2026, 0, 2, 15).getTime(),
	at = (hour: number, day = 2) => new Date(2026, 0, day, hour).toISOString();
const task = (id: string, extra: Partial<AgentTask> = {}): AgentTask => ({
	id,
	projectId: 'p1',
	title: id,
	status: 'working',
	updatedAt: at(12),
	...extra,
});
const decided = (seq: number, time: string) =>
	({
		seq,
		at: time,
		event: {
			kind: 'autonomy.decided',
			point: 'plan',
			by: 'host',
			level: 'full',
			summary: 'plan',
			ref: { kind: 'plan', id: 'x' },
		},
	}) as unknown as EventRecord;
const order = (id: string, projectId: string, time: string): OrderCard => ({
	type: 'order',
	id,
	at: time,
	task: { projectId, id: 'b' },
	title: 'b',
	after: { id: 'a', title: 'a' },
	before: null,
	reason: '',
	state: 'done',
});

it('lists today’s decisions of a project, the newest first, and reads a journal once (spec/coordinator#decided-itself)', async () => {
	const journal = [decided(1, at(20, 1)), decided(2, at(9))];
	const records = vi.fn(async (_: unknown, after: number) =>
		journal.filter((record) => record.seq > after)
	);
	const works = new CoordinatorWorks({
		tasks: async () => [task('a'), task('old', { updatedAt: at(20, 1) })],
		files: async () => null,
		records,
		goals: async () => [],
		orders: async () => [
			{ chat: 'c', card: order('o1', 'p1', at(11)) },
			{ chat: 'c', card: order('o2', 'p2', at(12)) },
		],
	});
	const kinds = async (scope: string) =>
		(await works.read(scope, now)).decided.map((item) =>
			item.kind === 'order' ? item.card.id : item.kind
		);
	expect(await kinds('p1')).toEqual(['o1', 'autonomy']);
	journal.push(decided(3, at(13)));
	expect(await kinds('*')).toEqual(['autonomy', 'o2', 'o1', 'autonomy']);
	expect(records.mock.calls.map((call) => call[1])).toEqual([0, 2]);
});
it('compares only open tasks of the project (spec/coordinator#shared-files)', async () => {
	const works = new CoordinatorWorks({
		tasks: async () => [
			task('a'),
			task('b'),
			task('c', { status: 'completed' }),
			task('d', { projectId: 'p2' }),
			task('e', { crewTaskId: 'a' }),
		],
		files: async ({ id }) => ({ files: ['root\0x.ts'], folders: { root: `/${id}` } }),
		records: async () => [],
		goals: async () => [],
		orders: async () => [],
	});
	expect((await works.read('p1', now)).overlaps).toEqual([
		{
			tasks: [
				{ id: 'a', title: 'a' },
				{ id: 'b', title: 'b' },
			],
			files: ['x.ts'],
		},
	]);
	expect(await works.text('*')).toContain('«a» and «b» change the same files: x.ts.');
});
