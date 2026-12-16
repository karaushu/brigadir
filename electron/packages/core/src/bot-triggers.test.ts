import { describe, it, expect } from 'vitest';
import { taskStarter } from './sidebar';
import { isBotAction } from './bots';
import {
	defaultTriggerTiming,
	isTrigger,
	isTriggerRun,
	triggerMatches,
	triggerOverlap,
	type Trigger,
} from './bot-triggers';

const rule: Trigger = {
	schemaVersion: 1,
	id: 'daily',
	createdAt: new Date().toISOString(),
	name: 'Check',
	listensTo: 'brigadir',
	event: 'Task failed or hit a limit',
	filters: { project: 'repo', startedBy: 'you' },
	runOnce: false,
	paused: false,
	draft: false,
	action: {
		kind: 'task',
		approval: 'ask',
		project: 'repo',
		task: { provider: 'codex', prompt: 'Explain', transport: 'gui' },
	},
};
describe('spec/bots#trigger-store', () => {
	it('validates storage, action and source together', () => {
		expect(isTrigger(rule)).toBe(true);
		for (const patch of [
			{ id: '../bad' },
			{ schemaVersion: 2 },
			{ name: ' ' },
			{ action: { kind: 'post' } },
			{ filters: { tag: 'wrong' } },
			{ event: 'Repeat' },
			{ action: { kind: 'reply', chat: '../chat', instructions: 'x' } },
			{ scheduleId: 's_abcdef' },
		])
			expect(isTrigger({ ...rule, ...patch })).toBe(false);
		const schedule: Trigger = {
			...rule,
			listensTo: 'schedule',
			event: 'Repeat',
			filters: {},
			timing: defaultTriggerTiming(),
		};
		expect(isTrigger(schedule)).toBe(true);
		expect(triggerOverlap(schedule, { ...schedule, id: 'second' })).toBe(false);
		expect(isTrigger({ ...schedule, scheduleId: 's_abcdef' })).toBe(false);
		expect(isTrigger({ ...schedule, timing: undefined, scheduleId: 's_abcdef' })).toBe(true);
		expect(isTrigger({ ...schedule, timing: { ...schedule.timing, missed: ['skip'] } })).toBe(
			false
		);
		expect(isTrigger({ ...schedule, timing: { ...schedule.timing, timeZone: 'bad zone' } })).toBe(
			false
		);
		expect(isTriggerRun({ eventKey: 'a', at: rule.createdAt, outcome: 'Running' })).toBe(true);
		expect(isTriggerRun({ eventKey: 'a', at: rule.createdAt, outcome: 'Unknown' })).toBe(false);
	});
	it('keeps schedule links and cursors out of editor IPC', () => {
		const cmd = { kind: 'trigger', id: 'bot', op: 'create', value: rule };
		expect(isBotAction(cmd)).toBe(true);
		const page = {
			kind: 'trigger',
			op: 'runs',
			id: 'bot',
			trigger: rule.id,
			before: 'task/job/finished',
		};
		expect(isBotAction(page)).toBe(true);
		expect(isBotAction({ ...page, before: '' })).toBe(false);
		expect(isBotAction({ ...page, trigger: '../t' })).toBe(false);
		expect(isBotAction({ ...cmd, value: { ...rule, baseline: { declined: true } } })).toBe(false);
		expect(isBotAction({ ...cmd, op: 'approve', trigger: '../t', key: 'event' })).toBe(false);
	});
	it('matches only compatible filters and warns on overlapping task starts', () => {
		const event = {
			key: 'x',
			at: rule.createdAt,
			event: 'Task failed or hit a limit' as const,
			project: 'repo',
			startedBy: taskStarter({}),
		};
		expect(triggerMatches(rule, event)).toBe(true);
		expect(
			triggerMatches(rule, { ...event, startedBy: taskStarter({ startedBy: { bot: 'scout' } }) })
		).toBe(false);
		expect(triggerMatches({ ...rule, draft: true }, event)).toBe(false);
		expect(triggerOverlap(rule, { ...rule, filters: {} })).toBe(true);
		expect(triggerOverlap(rule, { ...rule, filters: { project: 'elsewhere' } })).toBe(false);
	});
});

it('matches and checks overlap across selected projects', () => {
	const many = { ...rule, filters: { project: 'repo,another' } };
	expect(isTrigger(many)).toBe(true);
	expect(
		triggerMatches(many, {
			key: 'a',
			at: rule.createdAt,
			event: 'Task failed or hit a limit',
			project: 'another',
		})
	).toBe(true);
	expect(triggerOverlap(many, rule)).toBe(true);
	expect(triggerOverlap(many, { ...rule, filters: { project: 'other' } })).toBe(false);
});

it('accepts only non-negative integer Notion revisions indexed by page ID', () => {
	const id = 'a'.repeat(32);
	const valid = (revisions: unknown) =>
		isTrigger({
			...rule,
			listensTo: 'notion',
			event: 'New page',
			filters: { database: id },
			baseline: { notion: { cursor: '', pages: { [id]: 'seen' }, revisions } },
		});
	expect(valid({ [id]: 2 })).toBe(true);
	expect(valid({ bad: 1 })).toBe(false);
	expect(valid({ [id]: -1 })).toBe(false);
	expect(valid({ [id]: 1.2 })).toBe(false);
});
