import { expect, it } from 'vitest';
import { activityRows } from './activity';
import type { EventRecord, SessionEvent } from './session';

const records = (events: SessionEvent[]): EventRecord[] =>
	events.map((event, i) => ({ schemaVersion: 1, seq: i + 1, at: '2026-12-10T00:00:00Z', event }));

it('every autonomy fact is an event row of its own, in journal order (spec/autonomy#rows)', () => {
	const events = [
		{ kind: 'turn.started', text: 'Build it' },
		{ kind: 'autonomy.level', level: 'full', by: 'person', scope: 'task' },
		{
			kind: 'autonomy.decided',
			point: 'plan',
			by: 'host',
			level: 'full',
			summary: 'after the plan review',
			ref: { kind: 'plan', id: 'plan-1' },
		},
		{
			kind: 'autonomy.decided',
			point: null,
			by: 'agent',
			level: 'full',
			summary: 'Cache layer',
			ref: {
				kind: 'decision',
				topic: 'Cache layer',
				decision: 'Use the LRU.',
				reason: 'No store is named.',
			},
		},
		// A kind a later slice adds: read by its fields, no new row type needed.
		{ kind: 'autonomy.returned', point: 'codeDisputes', reason: 'no-arbiter' },
		{ kind: 'turn.completed', reason: 'end_turn' },
	] as unknown as SessionEvent[];
	const rows = activityRows(records(events));
	const autonomy = rows.filter(
		(row) => row.kind === 'event' && row.record.event.kind.startsWith('autonomy.')
	);
	expect(autonomy.map((row) => row.kind === 'event' && row.record.seq)).toEqual([2, 3, 4, 5]);
	expect(autonomy.map((row) => row.id)).toEqual(['event-2', 'event-3', 'event-4', 'event-5']);
	expect(autonomy.map((row) => row.kind === 'event' && row.record.event.kind)).toEqual([
		'autonomy.level',
		'autonomy.decided',
		'autonomy.decided',
		'autonomy.returned',
	]);
});

it('a global change journalled on a following task is a row too (spec/autonomy#change)', () => {
	const rows = activityRows(
		records([
			{ kind: 'autonomy.level', level: null, by: 'person', scope: 'global' },
		] as unknown as SessionEvent[])
	);
	expect(rows).toHaveLength(1);
	expect(rows[0]!.kind).toBe('event');
});

it('Settings ▸ Autonomy is a section of its own, right after Agents (spec/autonomy#settings)', async () => {
	const { settingsTabs } = await import('./search');
	expect(settingsTabs.indexOf('autonomy')).toBe(settingsTabs.indexOf('agents') + 1);
});
