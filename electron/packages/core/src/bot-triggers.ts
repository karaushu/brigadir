import { isId, isRecord } from './workspace';
import {
	isScheduleBlank,
	isScheduleRule,
	isTimeZone,
	isScheduleId,
	scheduleLimits,
	describeRule,
	type Schedule,
	type ScheduleBlank,
} from './schedules';
import type { TaskKey } from './session';
import { t, type Locale } from './messages';
import type { BotTriggerSource } from './bot-templates';

export const brigadirEvents = [
	'Task finished',
	'Task needs you',
	'Task failed or hit a limit',
	'Review passed',
	'Review returned fixes',
	'New to-do',
	'New note with tag',
] as const;
export type BrigadirEvent = (typeof brigadirEvents)[number];
export type TriggerTiming = Pick<Schedule, 'rule' | 'timeZone' | 'missed' | 'inTasks'>;
export type TriggerFilters = { project?: string; startedBy?: string; list?: string; tag?: string };
export type TriggerAction =
	| { kind: 'reply'; chat: string; instructions: string }
	| {
			kind: 'task';
			project: string;
			task: ScheduleBlank;
			approval: 'start' | 'ask';
			chat?: string;
	  };
export type Trigger = {
	schemaVersion: 1;
	id: string;
	name: string;
	listensTo: BotTriggerSource;
	event: BrigadirEvent | 'Once' | 'Repeat' | 'Template';
	filters: TriggerFilters;
	action: TriggerAction;
	runOnce: boolean;
	paused: boolean;
	draft: boolean;
	createdAt: string;
	timing?: TriggerTiming;
	scheduleId?: string;
	baseline?: { checkedUntil?: string; pending?: string; declined?: boolean; onceFrom?: string };
};
export type TriggerEvent = TriggerFilters & {
	event: BrigadirEvent | 'Once' | 'Repeat';
	key: string;
	at: string;
	tags?: string[];
	chain?: string[];
};
export const triggerOutcomes = [
	'Running',
	'Approval required',
	'Access lost',
	'Missed',
	'Skipped',
	'Error',
	'Completed',
	'Covered',
] as const;
export type TriggerRun = {
	eventKey: string;
	at: string;
	outcome: (typeof triggerOutcomes)[number];
	destination?: TaskKey;
	chat?: string;
	error?: string;
};
export type TriggerView = Trigger & {
	runs: TriggerRun[];
	runCount?: number;
	failed: boolean;
	completed: boolean;
	next?: string;
	pending?: string;
};
export type TriggerCommand = { kind: 'trigger'; id: string } & (
	| { op: 'create' | 'save' | 'draft'; value: Trigger; anyway?: boolean }
	| { op: 'runs'; trigger: string; before: string }
	| { op: 'decline' | 'delete' | 'pause' | 'resume' | 'run' | 'skip' | 'catchUp'; trigger: string }
	| { op: 'approve' | 'dismiss' | 'another' | 'send'; trigger: string; key: string; text?: string }
);
const date = (v: unknown) =>
	typeof v === 'string' && v.length <= 40 && Number.isFinite(Date.parse(v));
const label = (v: unknown, n = 120) =>
	typeof v === 'string' && !!v.trim() && !v.includes('\0') && v.length <= n;
export function isTriggerTiming(v: unknown): v is TriggerTiming {
	return (
		isRecord(v) &&
		isScheduleRule(v.rule) &&
		isTimeZone(v.timeZone) &&
		['catch-up', 'skip', 'ask'].some((k) => v.missed === k) &&
		(v.inTasks === 'always' || v.inTasks === 'needs-you')
	);
}
export function isTrigger(v: unknown): v is Trigger {
	if (
		!isRecord(v) ||
		v.schemaVersion !== 1 ||
		!isId(v.id) ||
		!label(v.name) ||
		!date(v.createdAt) ||
		typeof v.runOnce !== 'boolean' ||
		typeof v.paused !== 'boolean' ||
		typeof v.draft !== 'boolean'
	)
		return false;
	const a = v.action,
		f = v.filters,
		b = v.baseline;
	if (
		b !== undefined &&
		(!isRecord(b) ||
			(b.onceFrom !== undefined && !date(b.onceFrom)) ||
			(b.checkedUntil !== undefined && !date(b.checkedUntil)) ||
			(b.pending !== undefined && !date(b.pending)) ||
			(b.declined !== undefined && typeof b.declined !== 'boolean'))
	)
		return false;
	if (
		!isRecord(a) ||
		!isRecord(f) ||
		Object.keys(f).some((k) => !['project', 'startedBy', 'tag', 'list'].includes(k))
	)
		return false;
	if (
		(f.project !== undefined && !isId(f.project)) ||
		(f.startedBy !== undefined && !isId(f.startedBy)) ||
		(f.list !== undefined && !label(f.list)) ||
		(f.tag !== undefined && !label(f.tag))
	)
		return false;
	if (a.kind === 'reply') {
		if (
			!isId(a.chat) ||
			!label(a.instructions, 8000) ||
			Object.keys(a).some((k) => !['kind', 'chat', 'instructions'].includes(k))
		)
			return false;
	} else if (
		a.kind !== 'task' ||
		!isScheduleBlank(a.task) ||
		a.task.prompt.length > scheduleLimits.prompt - 1000 ||
		!isId(a.project) ||
		!['start', 'ask'].some((k) => a.approval === k) ||
		(a.chat !== undefined && !isId(a.chat))
	)
		return false;
	if (v.listensTo === 'schedule') {
		if (
			!['Once', 'Repeat'].some((k) => v.event === k) ||
			v.runOnce !== (v.event === 'Once') ||
			Object.keys(f).length
		)
			return false;
		if (v.scheduleId !== undefined)
			return a.kind === 'task' && isScheduleId(v.scheduleId) && v.timing === undefined;
		return isTriggerTiming(v.timing) && (v.timing.rule.kind === 'once') === v.runOnce;
	}
	if (v.scheduleId !== undefined || v.timing !== undefined) return false;
	if (v.listensTo === 'brigadir')
		return (
			brigadirEvents.some((k) => k === v.event) &&
			(v.event === 'New note with tag') === (f.tag !== undefined) &&
			(f.list === undefined || v.event === 'New to-do') &&
			(f.startedBy === undefined || !['New note with tag', 'New to-do'].includes(String(v.event)))
		);
	return (
		(v.listensTo === 'github' || v.listensTo === 'notion') && v.event === 'Template' && v.paused
	);
}
export function isTriggerRun(v: unknown): v is TriggerRun {
	return (
		isRecord(v) &&
		label(v.eventKey, 600) &&
		date(v.at) &&
		triggerOutcomes.some((k) => k === v.outcome) &&
		(v.chat === undefined || isId(v.chat)) &&
		(v.error === undefined || label(v.error, 400)) &&
		(v.destination === undefined ||
			(isRecord(v.destination) && isId(v.destination.id) && isId(v.destination.projectId)))
	);
}
export function isTriggerCommand(v: unknown): v is TriggerCommand {
	if (!isRecord(v) || v.kind !== 'trigger' || !isId(v.id)) return false;
	switch (v.op) {
		case 'create':
		case 'save':
		case 'draft':
			return (
				isTrigger(v.value) &&
				v.value.event !== 'Template' &&
				!v.value.scheduleId &&
				!v.value.baseline &&
				(v.anyway === undefined || typeof v.anyway === 'boolean')
			);
		case 'runs':
			return isId(v.trigger) && label(v.before, 600);
		case 'pause':
		case 'resume':
		case 'delete':
		case 'decline':
		case 'run':
		case 'skip':
		case 'catchUp':
			return isId(v.trigger);
		case 'send':
		case 'another':
		case 'dismiss':
		case 'approve':
			return isId(v.trigger) && label(v.key, 600) && (v.op !== 'send' || label(v.text, 12000));
		default:
			return false;
	}
}
export function triggerMatches(rule: Trigger, e: TriggerEvent) {
	const f = rule.filters;
	return (
		!rule.paused &&
		!rule.draft &&
		rule.listensTo === 'brigadir' &&
		rule.event === e.event &&
		(!f.project || f.project === e.project) &&
		(!f.startedBy || f.startedBy === e.startedBy) &&
		(!f.list || f.list === e.list) &&
		(!f.tag || e.tags?.includes(f.tag.replace(/^#/, '').toLowerCase()) === true)
	);
}
export function triggerOverlap(a: Trigger, b: Trigger) {
	if (
		a.action.kind !== 'task' ||
		b.action.kind !== 'task' ||
		b.draft ||
		b.paused ||
		a.event !== b.event ||
		a.listensTo !== b.listensTo
	)
		return false;
	if (a.listensTo === 'schedule') return false;
	return (['project', 'startedBy', 'list', 'tag'] as const).every((k) => {
		const left = a.filters[k],
			right = b.filters[k];
		if (!left || !right) return true;
		return k === 'tag'
			? left.replace(/^#/, '').toLowerCase() === right.replace(/^#/, '').toLowerCase()
			: left === right;
	});
}
export function triggerWhen(locale: Locale, v: Trigger) {
	return v.timing
		? describeRule(locale, v.timing.rule, v.timing.timeZone)
		: v.event === 'Template'
			? v.name
			: t(locale, v.event);
}
export function defaultTriggerTiming(): TriggerTiming {
	return {
		rule: { kind: 'weekly', days: [1, 2, 3, 4, 5], times: ['09:00'] },
		timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
		missed: 'catch-up',
		inTasks: 'needs-you',
	};
}

/** spec/bots#trigger-ui: only editable fields cross the submission boundary. */
export function editableTrigger(v: Trigger): Trigger {
	const { id, name, listensTo, event, filters, action, runOnce, paused, draft, createdAt, timing } =
		v;
	return {
		schemaVersion: 1,
		id,
		name,
		listensTo,
		event,
		filters,
		action,
		runOnce,
		paused,
		draft,
		createdAt,
		...(timing ? { timing } : {}),
	};
}
