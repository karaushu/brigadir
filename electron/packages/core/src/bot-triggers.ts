import {
	githubMiss,
	issueMiss,
	isIssueEvent,
	type IssueBaseline,
	notionEvents,
	isNotionId,
	type NotionBaseline,
	type NotionEvent,
	githubEvents,
	slackTriggerEvents,
	triggerMisses,
	type TriggerMiss,
	type GithubEvent,
	type SlackTriggerEvent,
	type RepoBaseline,
} from './trigger-sources';
import { isSlackWatch, type SlackWatch } from './slack-watches';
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
export type TriggerFilters = {
	database?: string;
	property?: string;
	status?: string;
	assignee?: string;
	filterProperty?: string;
	value?: string;
	project?: string;
	startedBy?: string;
	list?: string;
	tag?: string;
	repo?: string;
	branch?: string;
	authorMode?: string;
	authors?: string;
	fromTasks?: string;
	label?: string;
	channel?: string;
	people?: string;
	phrase?: string;
	emoji?: string;
};
export type ChatWatch = { chat: string; task: TaskKey; kind: 'ci' | 'merged' | 'done' };
export type SlackPost = { channel: string; thread?: string; text: string; account: string };
export type TriggerAction =
	| {
			kind: 'post';
			target: 'channel' | 'dm' | 'thread';
			channel?: string;
			instructions: string;
			approval: 'ask' | 'post';
			chat?: never;
	  }
	| { kind: 'reply'; chat: string; instructions: string }
	| {
			kind: 'task';
			review?: true;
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
	event:
		BrigadirEvent | NotionEvent | GithubEvent | SlackTriggerEvent | 'Once' | 'Repeat' | 'Template';
	watch?: ChatWatch | SlackWatch;
	filters: TriggerFilters;
	action: TriggerAction;
	/** spec/bots#not-right: the person's corrections, followed on every run. */
	rules?: string[];
	runOnce: boolean;
	paused: boolean;
	draft: boolean;
	createdAt: string;
	timing?: TriggerTiming;
	scheduleId?: string;
	baseline?: {
		github?: RepoBaseline[];
		issues?: IssueBaseline[];
		notion?: NotionBaseline;
		lostAt?: string;
		checkedUntil?: string;
		pending?: string;
		declined?: boolean;
		onceFrom?: string;
		/** spec/bots#safety-stop: when failures in a row paused it. */ stoppedAt?: string;
		/** Failures count from here: the last resume. */ failuresFrom?: string;
	};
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
/** The PR a run is about, as facts for its case (spec/bots#case-page). */
export type TriggerSubject = { repo: string; number: number; title?: string; url: string };
/** spec/bots#passed-over: an event of the trigger's kind as facts for its filters; `miss` — the filter that turned it away. */
export type HeardEvent = {
	key: string;
	at: string;
	miss?: TriggerMiss;
	startedBy?: string;
	list?: string;
	tags?: string[];
	/** The PR came from a Brigadir task. */
	fromTask?: boolean;
	project?: string;
	pr?: TriggerSubject & { author: string; branch: string; bot?: boolean };
	/** `labels` — what the label filter looked at: the issue's, or the one just added. */
	issue?: TriggerSubject & { author: string; labels: string[]; bot?: boolean };
};
/** spec/bots#past-events: what the filters being edited would have done with a recorded event. */
export type PastEvent = HeardEvent & { bot: string };
export type PastEvents = { count: number; matched: number; events: PastEvent[] };
export type TriggerRun = {
	/** Why it waits although the trigger itself does not ask (spec/bots#trust, spec/bots#daily-limits). */
	held?: 'trust' | 'limit';
	event?: TriggerSubject;
	/** The person changed the text before it was sent. */
	edited?: boolean;
	sourceProject?: string;
	eventKey: string;
	at: string;
	outcome: (typeof triggerOutcomes)[number];
	destination?: TaskKey;
	chat?: string;
	error?: string;
	post?: SlackPost;
	approved?: boolean;
	/** When the person took the sent message back (spec/bots#undo). */
	undone?: string;
	retry?: { data: string; channel: string; thread?: string; account?: string };
	link?: string;
	/** How the task this run started ended, and that it was tried again once (spec/bots#follow-through). */
	ended?: 'finished' | 'failed';
	again?: boolean;
	/** The last words of the task's agent, cut. */
	summary?: string;
};
export type TriggerView = Omit<Trigger, 'baseline'> & {
	stoppedAt?: string;
	lostAt?: string;
	declined?: boolean;
	partial?: boolean;
	offers?: { number: number; url: string; repo: string }[];
	runs: TriggerRun[];
	runCount?: number;
	heard?: HeardEvent[];
	heardCount?: number;
	failed: boolean;
	completed: boolean;
	next?: string;
	pending?: string;
};
export type TriggerCommand = { kind: 'trigger'; id: string } & (
	| { op: 'create' | 'save' | 'draft'; value: Trigger; anyway?: boolean }
	| { op: 'runs'; trigger: string; before: string }
	/** spec/bots#not-right: `correct` answers with a proposed rule, `rule` saves it, `dropRule` removes it. */
	| { op: 'correct'; trigger: string; key: string; text: string }
	| { op: 'rule' | 'dropRule'; trigger: string; text: string }
	/** spec/bots#past-events: answers with `PastEvents`. */
	| { op: 'past'; listensTo: 'github' | 'brigadir'; event: string; filters: TriggerFilters }
	| {
			op:
				'dismissExisting' | 'decline' | 'delete' | 'pause' | 'resume' | 'run' | 'skip' | 'catchUp';
			trigger: string;
	  }
	| {
			op: 'retryPost' | 'approve' | 'dismiss' | 'another' | 'send' | 'undo';
			trigger: string;
			key: string;
			text?: string;
	  }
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
export const triggerRuleLimits = { count: 20, length: 400 } as const;
/** The instructions with the person's corrections (rule 12: the frame is English, the words are the person's). */
export function ruledInstructions(text: string, rules: readonly string[] = []): string {
	return rules.length
		? `${text}\n\nThe person corrected earlier results. Follow each of these rules:\n${rules.map((rule) => '- ' + rule).join('\n')}`
		: text;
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
		typeof v.draft !== 'boolean' ||
		(v.rules !== undefined &&
			(!Array.isArray(v.rules) ||
				v.rules.length > triggerRuleLimits.count ||
				!v.rules.every((rule) => label(rule, triggerRuleLimits.length))))
	)
		return false;
	const a = v.action,
		f = v.filters,
		b = v.baseline;
	if (
		b !== undefined &&
		(!isRecord(b) ||
			(b.lostAt !== undefined && !date(b.lostAt)) ||
			(b.notion !== undefined &&
				(!isRecord(b.notion) ||
					!(b.notion.cursor === '' || date(b.notion.cursor)) ||
					(b.notion.revisions !== undefined &&
						(!isRecord(b.notion.revisions) ||
							!Object.entries(b.notion.revisions).every(
								([id, n]) =>
									isNotionId(id) && typeof n === 'number' && Number.isSafeInteger(n) && n >= 0
							))) ||
					!isRecord(b.notion.pages) ||
					!Object.entries(b.notion.pages).every(
						([k, x]) => isNotionId(k) && typeof x === 'string' && x.length <= 64
					))) ||
			(b.github !== undefined &&
				(!Array.isArray(b.github) ||
					!b.github.every(
						(x) =>
							isRecord(x) &&
							label(x.repo, 512) &&
							isRecord(x.points) &&
							date(x.since) &&
							typeof x.partial === 'boolean' &&
							Array.isArray(x.offer) &&
							x.offer.every(
								(o) =>
									isRecord(o) &&
									Number.isSafeInteger(o.number) &&
									typeof o.url === 'string' &&
									o.url.startsWith('https://')
							)
					))) ||
			(b.issues !== undefined &&
				(!Array.isArray(b.issues) ||
					!b.issues.every(
						(x) =>
							isRecord(x) &&
							label(x.repo, 512) &&
							(x.cursor === '' || date(x.cursor)) &&
							Array.isArray(x.at) &&
							x.at.every((key) => label(key, 600))
					))) ||
			(b.onceFrom !== undefined && !date(b.onceFrom)) ||
			(b.stoppedAt !== undefined && !date(b.stoppedAt)) ||
			(b.failuresFrom !== undefined && !date(b.failuresFrom)) ||
			(b.checkedUntil !== undefined && !date(b.checkedUntil)) ||
			(b.pending !== undefined && !date(b.pending)) ||
			(b.declined !== undefined && typeof b.declined !== 'boolean'))
	)
		return false;
	if (
		!isRecord(a) ||
		!isRecord(f) ||
		Object.keys(f).some(
			(k) =>
				![
					'project',
					...(v.listensTo === 'notion'
						? ['database', 'property', 'status', 'assignee', 'filterProperty', 'value']
						: v.listensTo === 'github'
							? isIssueEvent(String(v.event))
								? ['repo', 'label', 'authors', 'authorMode']
								: ['repo', 'branch', 'authors', 'authorMode', 'fromTasks']
							: v.listensTo === 'slack'
								? ['channel', 'people', 'phrase', 'emoji']
								: ['startedBy', 'tag', 'list']),
				].includes(k) || !label(f[k], 512)
		)
	)
		return false;
	if (
		(f.project !== undefined &&
			!(v.listensTo === 'brigadir' && typeof f.project === 'string'
				? f.project.split(',').every((x) => isId(x))
				: isId(f.project))) ||
		(f.startedBy !== undefined && !isId(f.startedBy)) ||
		(f.list !== undefined && !label(f.list)) ||
		(f.tag !== undefined && !label(f.tag))
	)
		return false;
	if (v.watch !== undefined) {
		const w = v.watch;
		if (!v.runOnce || !isRecord(w)) return false;
		if ('chat' in w) {
			if (
				!isId(w.chat) ||
				!isRecord(w.task) ||
				!isId(w.task.projectId) ||
				!isId(w.task.id) ||
				!['ci', 'merged', 'done'].includes(String(w.kind))
			)
				return false;
		} else if (!isSlackWatch(w)) return false;
	}
	if (a.kind === 'post') {
		if (
			!label(a.instructions, 8000) ||
			(a.approval !== 'ask' && a.approval !== 'post') ||
			a.chat !== undefined
		)
			return false;
		if (a.target === 'thread') {
			if (v.listensTo !== 'slack' && !v.watch) return false;
		} else if (
			typeof a.channel !== 'string' ||
			!(a.target === 'dm'
				? /^[UW][A-Z0-9]+$/.test(a.channel)
				: a.target === 'channel' && /^(?:[CG][A-Z0-9]+|#[\w-]+)$/.test(a.channel))
		)
			return false;
	} else if (a.kind === 'reply') {
		if (
			!isId(a.chat) ||
			!label(a.instructions, 8000) ||
			Object.keys(a).some((k) => !['kind', 'chat', 'instructions'].includes(k))
		)
			return false;
	} else if (
		a.kind !== 'task' ||
		(a.review !== undefined &&
			(a.review !== true ||
				v.listensTo !== 'github' ||
				isIssueEvent(String(v.event)) ||
				a.approval !== 'start')) ||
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
	if (v.listensTo === 'notion' && v.event !== 'Template')
		return (
			notionEvents.some((x) => x === v.event) &&
			!f.project &&
			(isNotionId(f.database) || (!f.database && v.paused)) &&
			!!f.filterProperty === !!f.value &&
			(v.event !== 'Status changed to' || (!!f.status && !!f.property)) &&
			(v.event !== 'Property changed' || !!f.property) &&
			(v.event !== 'Assigned to me' || !!f.assignee)
		);
	if (v.listensTo === 'github' && v.event !== 'Template')
		return (
			githubEvents.some((x) => x === v.event) &&
			(!f.authorMode || ((f.authorMode === 'only' || f.authorMode === 'except') && !!f.authors)) &&
			(!f.fromTasks || f.fromTasks === 'yes')
		);
	if (v.listensTo === 'slack')
		return (
			slackTriggerEvents.some((x) => x === v.event) &&
			(v.event === 'Message contains') === !!f.phrase &&
			(!f.emoji || v.event === 'Reaction added')
		);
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
function isSubject(v: unknown): v is TriggerSubject {
	return (
		isRecord(v) &&
		label(v.repo, 512) &&
		Number.isSafeInteger(v.number) &&
		(v.title === undefined || label(v.title, 240)) &&
		typeof v.url === 'string' &&
		v.url.startsWith('https://')
	);
}
export function isHeardEvent(v: unknown): v is HeardEvent {
	return (
		isRecord(v) &&
		label(v.key, 600) &&
		date(v.at) &&
		(v.miss === undefined || triggerMisses.some((k) => k === v.miss)) &&
		(v.startedBy === undefined || label(v.startedBy, 200)) &&
		(v.list === undefined || label(v.list, 400)) &&
		(v.tags === undefined || (Array.isArray(v.tags) && v.tags.every((tag) => label(tag, 400)))) &&
		(v.fromTask === undefined || typeof v.fromTask === 'boolean') &&
		(v.project === undefined || isId(v.project)) &&
		(v.pr === undefined ||
			(isRecord(v.pr) &&
				label(v.pr.author, 512) &&
				label(v.pr.branch, 512) &&
				(v.pr.bot === undefined || typeof v.pr.bot === 'boolean') &&
				isSubject(v.pr))) &&
		(v.issue === undefined ||
			(isRecord(v.issue) &&
				label(v.issue.author, 512) &&
				Array.isArray(v.issue.labels) &&
				v.issue.labels.every((name) => label(name, 400)) &&
				(v.issue.bot === undefined || typeof v.issue.bot === 'boolean') &&
				isSubject(v.issue)))
	);
}
export function isTriggerRun(v: unknown): v is TriggerRun {
	return (
		isRecord(v) &&
		label(v.eventKey, 600) &&
		(v.sourceProject === undefined || isId(v.sourceProject)) &&
		date(v.at) &&
		triggerOutcomes.some((k) => k === v.outcome) &&
		(v.link === undefined ||
			(typeof v.link === 'string' && /^https:\/\/(?:[\w-]+\.)*slack\.com\//i.test(v.link))) &&
		(v.approved === undefined || typeof v.approved === 'boolean') &&
		(v.edited === undefined || typeof v.edited === 'boolean') &&
		(v.undone === undefined || date(v.undone)) &&
		(v.held === undefined || v.held === 'trust' || v.held === 'limit') &&
		(v.ended === undefined || v.ended === 'finished' || v.ended === 'failed') &&
		(v.again === undefined || typeof v.again === 'boolean') &&
		(v.summary === undefined || label(v.summary, 2000)) &&
		(v.event === undefined || isSubject(v.event)) &&
		(v.retry === undefined ||
			(isRecord(v.retry) &&
				label(v.retry.data, 300000) &&
				label(v.retry.channel) &&
				(v.retry.account === undefined || label(v.retry.account)) &&
				(v.retry.thread === undefined || label(v.retry.thread)))) &&
		(v.post === undefined ||
			(isRecord(v.post) &&
				label(v.post.channel) &&
				label(v.post.account) &&
				label(v.post.text, 40000) &&
				(v.post.thread === undefined || label(v.post.thread)))) &&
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
				v.value.watch === undefined &&
				(v.anyway === undefined || typeof v.anyway === 'boolean')
			);
		case 'runs':
			return isId(v.trigger) && label(v.before, 600);
		case 'past':
			return (
				(v.listensTo === 'github' || v.listensTo === 'brigadir') &&
				label(v.event, 100) &&
				isRecord(v.filters) &&
				Object.values(v.filters).every((x) => typeof x === 'string' && x.length <= 4000)
			);
		case 'dismissExisting':
		case 'pause':
		case 'resume':
		case 'delete':
		case 'decline':
		case 'run':
		case 'skip':
		case 'catchUp':
			return isId(v.trigger);
		case 'correct':
			return isId(v.trigger) && label(v.key, 600) && label(v.text, 2000);
		case 'rule':
		case 'dropRule':
			return isId(v.trigger) && label(v.text, triggerRuleLimits.length);
		case 'undo':
		case 'retryPost':
		case 'send':
		case 'another':
		case 'dismiss':
		case 'approve':
			return (
				isId(v.trigger) &&
				label(v.key, 600) &&
				(v.op !== 'send' || label(v.text, 12000)) &&
				(v.op !== 'approve' || v.text === undefined || label(v.text, 40000))
			);
		default:
			return false;
	}
}
/** The trigger listens to this kind of event, whatever its filters say. */
export function triggerHears(rule: Trigger, e: TriggerEvent) {
	return (
		!rule.watch &&
		!rule.paused &&
		!rule.draft &&
		rule.listensTo === 'brigadir' &&
		rule.event === e.event
	);
}
/** The first filter this event fails; null — it fits. */
export function triggerMiss(
	{ filters: f }: Pick<Trigger, 'filters'>,
	e: Pick<TriggerEvent, 'project' | 'startedBy' | 'list' | 'tags'>
): TriggerMiss | null {
	if (f.project && !f.project.split(',').includes(e.project ?? '')) return 'project';
	if (f.startedBy && f.startedBy !== e.startedBy) return 'startedBy';
	if (f.list && f.list !== e.list) return 'list';
	if (f.tag && !e.tags?.includes(f.tag.replace(/^#/, '').toLowerCase())) return 'tag';
	return null;
}
/** spec/bots#past-events: the same filters, over a recorded event. */
export function heardMiss(
	listensTo: 'github' | 'brigadir',
	filters: TriggerFilters,
	e: HeardEvent
): TriggerMiss | null {
	if (listensTo === 'github' && e.issue)
		return issueMiss(
			filters,
			e.issue.repo.toLowerCase(),
			{ author: e.issue.author, botAuthor: e.issue.bot === true },
			e.issue.labels
		);
	if (listensTo === 'github')
		return e.pr
			? githubMiss(
					filters,
					e.pr.repo.toLowerCase(),
					{
						author: e.pr.author,
						head: e.pr.branch,
						botAuthor: e.pr.bot === true || e.miss === 'bot',
					},
					e.fromTask === true
				)
			: 'repo';
	return triggerMiss({ filters }, e);
}
export const triggerMatches = (rule: Trigger, e: TriggerEvent) =>
	triggerHears(rule, e) && triggerMiss(rule, e) === null;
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
	return (
		['project', 'startedBy', 'list', 'tag', 'label', 'database', 'status', 'property'] as const
	).every((k) => {
		const left = a.filters[k],
			right = b.filters[k];
		if (!left || !right) return true;
		if (k === 'project') return left.split(',').some((id) => right.split(',').includes(id));
		return k === 'tag'
			? left.replace(/^#/, '').toLowerCase() === right.replace(/^#/, '').toLowerCase()
			: left === right;
	});
}
export function triggerWhen(locale: Locale, v: Trigger, bot?: string) {
	if (v.event === 'Assigned to {bot}')
		return t(locale, v.event).replace('{bot}', v.filters.assignee ?? bot ?? v.name);
	if (v.event === 'Status changed to' && v.filters.status)
		return t(locale, v.event).replace('…', ' ' + v.filters.status);
	if (v.watch?.kind === 'ci') return t(locale, 'CI passed or failed');
	return v.timing
		? describeRule(locale, v.timing.rule, v.timing.timeZone)
		: v.event === 'Template'
			? v.name
			: t(locale, v.event);
}
export function defaultTriggerTiming(action: TriggerAction['kind'] = 'reply'): TriggerTiming {
	return {
		rule: { kind: 'weekly', days: [1, 2, 3, 4, 5], times: ['09:00'] },
		timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
		missed: action === 'post' ? 'ask' : 'catch-up',
		inTasks: 'needs-you',
	};
}

/** spec/bots#trigger-ui: only editable fields cross the submission boundary. */
export function editableTrigger(v: Trigger): Trigger {
	const {
		id,
		name,
		listensTo,
		event,
		filters,
		action,
		rules,
		runOnce,
		paused,
		draft,
		createdAt,
		timing,
	} = v;
	return {
		schemaVersion: 1,
		id,
		name,
		listensTo,
		event,
		filters,
		action,
		...(rules?.length ? { rules } : {}),
		runOnce,
		paused,
		draft,
		createdAt,
		...(timing ? { timing } : {}),
	};
}
