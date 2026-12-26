import { isRecord, isMainTree } from './workspace';
import { t, type Locale, type MessageKey } from './messages';
import type { AgentProvider } from './agent';
/**
 * spec/autonomy: who answers each decision point of a task — the person, Brigadir (the host), the task's agent or an arbiter.
 * Pure types, validators and the one resolver (`autonomyAnswer`); the host, main and the window read them, nothing here acts.
 */

/** spec/autonomy#levels */
export const autonomyLevels = ['off', 'light', 'medium', 'full', 'custom'] as const;
export type AutonomyLevel = (typeof autonomyLevels)[number];
export const autonomyPresets = ['off', 'light', 'medium', 'full'] as const;
export type AutonomyPreset = (typeof autonomyPresets)[number];
export function isAutonomyLevel(value: unknown): value is AutonomyLevel {
	return autonomyLevels.includes(value as AutonomyLevel);
}
/** spec/autonomy#points: `you` the person, `host` Brigadir, `agent` the task's agent, `arbiter` the arbiter. */
export const autonomyAnswerers = ['you', 'host', 'agent', 'arbiter'] as const;
export type AutonomyAnswerer = (typeof autonomyAnswerers)[number];
export function isAutonomyAnswerer(value: unknown): value is AutonomyAnswerer {
	return autonomyAnswerers.includes(value as AutonomyAnswerer);
}
export const autonomyPoints = [
	'plan',
	'planDisputes',
	'gaps',
	'questions',
	'hire',
	'model',
	'codeDisputes',
	'workerQuestions',
	'pullRequest',
	'ci',
	'budget',
	'prComments',
] as const;
export type AutonomyPoint = (typeof autonomyPoints)[number];
export function isAutonomyPoint(value: unknown): value is AutonomyPoint {
	return autonomyPoints.includes(value as AutonomyPoint);
}
type PointRow = {
	/** The answers Custom offers: always `you`, then the one other. */
	choices: readonly [AutonomyAnswerer, AutonomyAnswerer];
} & Record<AutonomyPreset, AutonomyAnswerer>;
/** spec/autonomy#points: the table — each point's choices and each preset's column. */
export const autonomyPointTable: Record<AutonomyPoint, PointRow> = {
	plan: { choices: ['you', 'host'], off: 'you', light: 'you', medium: 'you', full: 'host' },
	planDisputes: {
		choices: ['you', 'arbiter'],
		off: 'you',
		light: 'arbiter',
		medium: 'you',
		full: 'arbiter',
	},
	gaps: { choices: ['you', 'agent'], off: 'you', light: 'you', medium: 'you', full: 'agent' },
	questions: { choices: ['you', 'agent'], off: 'you', light: 'you', medium: 'you', full: 'agent' },
	hire: { choices: ['you', 'host'], off: 'you', light: 'you', medium: 'host', full: 'host' },
	model: { choices: ['you', 'host'], off: 'you', light: 'you', medium: 'host', full: 'host' },
	codeDisputes: {
		choices: ['you', 'arbiter'],
		off: 'you',
		light: 'arbiter',
		medium: 'arbiter',
		full: 'arbiter',
	},
	workerQuestions: {
		choices: ['you', 'arbiter'],
		off: 'you',
		light: 'arbiter',
		medium: 'arbiter',
		full: 'arbiter',
	},
	pullRequest: {
		choices: ['you', 'agent'],
		off: 'you',
		light: 'you',
		medium: 'agent',
		full: 'agent',
	},
	ci: { choices: ['you', 'agent'], off: 'you', light: 'you', medium: 'agent', full: 'agent' },
	budget: { choices: ['you', 'host'], off: 'you', light: 'you', medium: 'you', full: 'host' },
	/** spec/autonomy#pr-comments: the PR's agent posts the comments it is sure of to the PR at once. */
	prComments: { choices: ['you', 'agent'], off: 'you', light: 'you', medium: 'you', full: 'agent' },
};
/** spec/autonomy#data: `autonomy.custom` — every point and its answer. */
export type AutonomyTable = Record<AutonomyPoint, AutonomyAnswerer>;
export function isAutonomyTable(value: unknown): value is AutonomyTable {
	return (
		isRecord(value) &&
		Object.keys(value).length === autonomyPoints.length &&
		autonomyPoints.every((point) => isAutonomyAnswerer(value[point]))
	);
}
/** A preset's column as a table. */
export function presetTable(level: AutonomyPreset): AutonomyTable {
	return Object.fromEntries(
		autonomyPoints.map((point) => [point, autonomyPointTable[point][level]])
	) as AutonomyTable;
}
/**
 * spec/autonomy#data: the table a level reads — a preset's column, or Custom's table. A Custom answer a point does not offer
 * (`arbiter` for `plan`) reads as `you`; Custom before the first edit (no table) reads as Off.
 */
export function autonomyTable(level: AutonomyLevel, custom: AutonomyTable | null): AutonomyTable {
	if (level !== 'custom') return presetTable(level);
	if (!custom) return presetTable('off');
	return Object.fromEntries(
		autonomyPoints.map((point) => [
			point,
			autonomyPointTable[point].choices.includes(custom[point]) ? custom[point] : 'you',
		])
	) as AutonomyTable;
}

/** spec/autonomy#stop-list: the list starts with these (English; the window shows a default entry in its own language). */
export const defaultStopList = [
	'Merge a pull request',
	'Push to the default branch',
	'Delete branches, data, or files outside the task',
	'Run migrations on a shared or production database',
	'Read, change, or send secrets',
	'Post or reply in Slack',
	'Comment on or review pull requests and issues',
	'Send email or messages to other services',
	'Publish anything else outside the repository',
	'Deploy',
	'Release a version',
] as const satisfies readonly MessageKey[];
/** Default entries of earlier lists, still shown in the interface language where a settings file keeps them. */
const formerStopEntries = [
	'Publish anything outside the repository',
] as const satisfies readonly MessageKey[];
export const stopListLimits = { entries: 32, chars: 200 } as const;
/** spec/autonomy#stop-ask: an entry of the stop list — its text, and `ask`: off, the agent takes the action without asking. */
export type StopEntry = { text: string; ask: boolean };
/** The defaults, every switch on. */
export const defaultStopEntries = (): StopEntry[] =>
	defaultStopList.map((text) => ({ text, ask: true }));
/** An entry's text (also `ask_user`'s `stop`): one line of 1–200 characters. */
export function isStopListEntry(value: unknown): value is string {
	return (
		typeof value === 'string' &&
		value.trim().length > 0 &&
		value.length <= stopListLimits.chars &&
		!/[\r\n]/.test(value)
	);
}
export function isStopEntry(value: unknown): value is StopEntry {
	return (
		isRecord(value) &&
		Object.keys(value).length === 2 &&
		isStopListEntry(value.text) &&
		typeof value.ask === 'boolean'
	);
}
export function isStopList(value: unknown): value is StopEntry[] {
	return Array.isArray(value) && value.length <= stopListLimits.entries && value.every(isStopEntry);
}
/**
 * spec/autonomy#data: a stop list as read from a file the person may edit by hand — entries' text on one line each, trimmed, cut at 200
 * characters, the first 32; an entry written as a plain string, or without `ask`, reads as `ask: true`.
 */
export function readStopList(value: unknown): StopEntry[] {
	if (!Array.isArray(value)) return defaultStopEntries();
	return value
		.map((entry): StopEntry | null => {
			const text = typeof entry === 'string' ? entry : isRecord(entry) ? entry.text : null;
			if (typeof text !== 'string') return null;
			const line = text
				.replace(/\s*[\r\n]+\s*/g, ' ')
				.trim()
				.slice(0, stopListLimits.chars)
				.trimEnd();
			return line ? { text: line, ask: !(isRecord(entry) && entry.ask === false) } : null;
		})
		.filter((entry): entry is StopEntry => entry !== null)
		.slice(0, stopListLimits.entries);
}
/** spec/autonomy#stop-list: a default entry in the interface language; the person's own entries as written. */
export function stopListEntryKey(entry: string): MessageKey | null {
	return (defaultStopList as readonly string[]).includes(entry) ||
		(formerStopEntries as readonly string[]).includes(entry)
		? (entry as MessageKey)
		: null;
}
/** An entry as the person reads it. */
export function stopEntryText(locale: Locale, entry: string): string {
	const key = stopListEntryKey(entry);
	return key ? t(locale, key) : entry;
}

/** spec/autonomy#data: Settings ▸ Autonomy. */
export type AutonomySettings = {
	level: AutonomyLevel;
	custom: AutonomyTable | null;
	stopList: StopEntry[];
	/** spec/autonomy#project-level: the levels of projects by id; a project without one follows `level`. */
	projects?: Record<string, AutonomyLevel>;
};
export const defaultAutonomySettings: AutonomySettings = {
	level: 'off',
	custom: null,
	stopList: defaultStopEntries(),
};
export function isAutonomySettings(value: unknown): value is AutonomySettings {
	return (
		isRecord(value) &&
		Object.keys(value).length === (value.projects === undefined ? 3 : 4) &&
		(value.projects === undefined ||
			(isRecord(value.projects) && Object.values(value.projects).every(isAutonomyLevel))) &&
		isAutonomyLevel(value.level) &&
		(value.custom === null || isAutonomyTable(value.custom)) &&
		isStopList(value.stopList)
	);
}
/**
 * spec/autonomy#data: `settings.json`'s `autonomy` as read — a missing field reads as its default. The stop list is JSON the person may
 * edit by hand, so the read keeps what it can of it: text entries, one line each, trimmed, at most 200 characters, the first 32.
 */
export function withAutonomyDefaults(value: unknown): AutonomySettings {
	if (!isRecord(value)) return { ...defaultAutonomySettings, stopList: defaultStopEntries() };
	const stopList = readStopList(value.stopList);
	// A hand-edited table keeps every row it can: an answer that is not one of the point's choices reads as `you`.
	const custom = isRecord(value.custom)
		? (Object.fromEntries(
				autonomyPoints.map((point) => {
					const answer = (value.custom as Record<string, unknown>)[point];
					return [
						point,
						isAutonomyAnswerer(answer) && autonomyPointTable[point].choices.includes(answer)
							? answer
							: 'you',
					];
				})
			) as AutonomyTable)
		: null;
	const projects = isRecord(value.projects)
		? Object.entries(value.projects).filter((entry): entry is [string, AutonomyLevel] =>
				isAutonomyLevel(entry[1])
			)
		: [];
	return {
		level: isAutonomyLevel(value.level) ? value.level : defaultAutonomySettings.level,
		custom,
		stopList,
		...(projects.length ? { projects: Object.fromEntries(projects) } : {}),
	};
}
/**
 * spec/autonomy#project-level: the settings as the tasks of one project read them — `level` is the project's own when it has one. Whatever
 * asks for the global level of a task asks through this.
 */
export function autonomyInProject<T extends Pick<AutonomySettings, 'level' | 'projects'>>(
	settings: T,
	projectId: string
): T {
	const own =
		settings.projects && Object.hasOwn(settings.projects, projectId)
			? settings.projects[projectId]
			: undefined;
	return own ? { ...settings, level: own } : settings;
}
/** The host's read of `settings.json`'s `settings` object; a missing or broken one reads as the defaults. */
export function autonomyOf(settings: unknown): AutonomySettings {
	return withAutonomyDefaults(isRecord(settings) ? settings.autonomy : undefined);
}

/**
 * What the resolver needs of a task. For a crew worker or a reviewer pass its root task: a crew runs at its root task's level, and a
 * worker, a reviewer and an arbiter have no level of their own (spec/autonomy#levels).
 */
export type AutonomyTask = {
	id: string;
	transport?: 'gui' | 'terminal';
	autonomy?: AutonomyLevel | null;
};
/** spec/autonomy#levels: the task's own level when set, else its project's or the global one (`autonomyInProject`); a CLI task and a main-tree task run at Off, and so does
 *  Custom before its table exists (spec/autonomy#data). */
export function taskAutonomyLevel(task: AutonomyTask, settings: AutonomySettings): AutonomyLevel {
	if (task.transport === 'terminal' || isMainTree(task)) return 'off';
	const level = task.autonomy ?? settings.level;
	return level === 'custom' && !settings.custom ? 'off' : level;
}
/** spec/autonomy#points: the one answer to «who answers point X for task Y». */
export function autonomyAnswer(
	point: AutonomyPoint,
	task: AutonomyTask,
	settings: AutonomySettings
): AutonomyAnswerer {
	return autonomyTable(taskAutonomyLevel(task, settings), settings.custom)[point];
}
/**
 * spec/autonomy#pr-comments: who decides the comments of a PR's agent — `prComments` of its project's level (`autonomyInProject`); that agent has no level of its own
 * and runs at Off for every other point, in the main tree too.
 */
export function prCommentsAnswer(settings: AutonomySettings): AutonomyAnswerer {
	const level = settings.level === 'custom' && !settings.custom ? 'off' : settings.level;
	return autonomyTable(level, settings.custom).prComments;
}
/** spec/autonomy#tile: the share of points the table gives away from the person (Custom's needle). */
export function autonomyShare(table: AutonomyTable): number {
	return autonomyPoints.filter((point) => table[point] !== 'you').length / autonomyPoints.length;
}

/** spec/autonomy#change: who changed a level — the person, or the host (a failed move into a worktree). */
export type AutonomyLevelBy = 'person' | 'host';
export type AutonomyLevelScope = 'task' | 'global';
/** spec/autonomy#worktree: why the host changed the level. */
export type AutonomyLevelReason = 'no-worktree';
/** spec/autonomy#decisions: who answered instead of the person. */
export type AutonomyDecider = 'host' | 'arbiter' | 'agent';
/**
 * spec/autonomy#decisions: what was decided. `decision` — the agent's own record (`record_decision`); the others name the thing the
 * point decided by its id: a plan presentation, a review (with its findings), a hire, a model request, a question, a worker's
 * question, a pull request (its number as text), a CI run, a budget question. A pull request and a CI run carry the parts of their row
 * (spec/autonomy#rows): the repo, the link, and for a run its pull request, the fix's number of the two and the workflow.
 */
export type AutonomyRef =
	| {
			kind: 'plan' | 'review' | 'hire' | 'model' | 'question' | 'workerQuestion' | 'budget';
			id: string;
			findings?: string[];
	  }
	| { kind: 'pullRequest'; id: string; scopeId?: string; url?: string }
	| {
			kind: 'run';
			id: string;
			scopeId?: string;
			pr?: number;
			attempt?: number;
			workflow?: string;
			sha?: string;
			url?: string;
	  }
	| { kind: 'decision'; topic: string; decision: string; reason: string };
/** spec/autonomy#ci: the fixes the agent gets per pull request before a failure goes to the person. */
export const autonomyCIFixes = 2;
/**
 * spec/autonomy#rows: why a point autonomy gives away went to the person — no arbiter is available, the arbiter failed, there is no
 * plan review, the action is on the stop list, two CI fixes failed, or the budget's draft pull request could not be opened.
 */
export const autonomyReturnReasons = [
	'no-arbiter',
	'arbiter-failed',
	'no-plan-review',
	'stop-list',
	'ci-failed',
	'no-pull-request',
] as const;
export type AutonomyReturnReason = (typeof autonomyReturnReasons)[number];
export function isAutonomyReturnReason(value: unknown): value is AutonomyReturnReason {
	return autonomyReturnReasons.includes(value as AutonomyReturnReason);
}
/** spec/autonomy#decisions: `record_decision`'s limits. */
export const autonomyDecisionLimits = { topic: 200, decision: 2000, reason: 1000 } as const;
export const autonomySummaryLimit = 500;
const refId = (value: unknown) =>
	typeof value === 'string' && value.length > 0 && value.length <= 200;
const bounded = (value: unknown, limit: number) =>
	typeof value === 'string' && value.trim().length > 0 && value.length <= limit;
const refLink = (value: unknown) =>
	typeof value === 'string' && value.length <= 2000 && /^https:\/\/[^\s]+$/.test(value);
const refScope = (value: unknown) => typeof value === 'string' && /^[a-f0-9]{16}$/.test(value);
/** The optional parts each kind of ref may carry, and their checks. */
const refParts: Record<string, Record<string, (value: unknown) => boolean>> = {
	review: {
		findings: (value) => Array.isArray(value) && value.length <= 200 && value.every(refId),
	},
	pullRequest: { scopeId: refScope, url: refLink },
	run: {
		scopeId: refScope,
		url: refLink,
		pr: (value) => Number.isSafeInteger(value) && Number(value) >= 1,
		attempt: (value) => Number.isSafeInteger(value) && Number(value) >= 1 && Number(value) <= 100,
		workflow: (value) => bounded(value, 200) && !/[\r\n]/.test(value as string),
		sha: (value) => typeof value === 'string' && /^[0-9a-f]{7,64}$/.test(value),
	},
};
export function isAutonomyRef(value: unknown): value is AutonomyRef {
	if (!isRecord(value) || typeof value.kind !== 'string') return false;
	if (value.kind === 'decision')
		return (
			Object.keys(value).length === 4 &&
			bounded(value.topic, autonomyDecisionLimits.topic) &&
			bounded(value.decision, autonomyDecisionLimits.decision) &&
			bounded(value.reason, autonomyDecisionLimits.reason)
		);
	const parts = refParts[value.kind] ?? {};
	return (
		[
			'plan',
			'review',
			'hire',
			'model',
			'question',
			'workerQuestion',
			'pullRequest',
			'run',
			'budget',
		].includes(value.kind) &&
		refId(value.id) &&
		Object.entries(value).every(
			([key, part]) =>
				key === 'kind' || key === 'id' || (key in parts && part !== undefined && parts[key]!(part))
		)
	);
}
/**
 * spec/autonomy#decisions: the parts a decision's row is drawn from in the interface language (rule 8); `summary` stays the host's English
 * line for the pull request's description. `count` — the gaps sent to the agent or the workers hired; `name` — the model chosen or the
 * worker the arbiter answered; `provider`, `fix`, `accept` — the arbiter's provider and the counts of its ruling.
 */
export type AutonomyParts = {
	count?: number;
	name?: string;
	provider?: AgentProvider;
	fix?: number;
	accept?: number;
};
const partCount = (value: unknown) =>
	Number.isSafeInteger(value) && Number(value) >= 0 && Number(value) <= 10_000;
const partChecks: Record<keyof AutonomyParts, (value: unknown) => boolean> = {
	count: partCount,
	name: (value) => bounded(value, 200) && !/[\r\n]/.test(value as string),
	provider: (value) => value === 'claude' || value === 'codex',
	fix: partCount,
	accept: partCount,
};
/** `parts` with a name (a model, a worker): one line of at most 200 characters; none for an empty name. */
export function autonomyNameParts(name: string | null | undefined): { parts?: AutonomyParts } {
	const line = (name ?? '').replace(/\s+/g, ' ').trim().slice(0, 200).trimEnd();
	return line ? { parts: { name: line } } : {};
}
export function isAutonomyParts(value: unknown): value is AutonomyParts {
	return (
		isRecord(value) &&
		Object.keys(value).length > 0 &&
		Object.entries(value).every(
			([key, part]) => key in partChecks && partChecks[key as keyof AutonomyParts](part)
		)
	);
}
/** spec/autonomy#decisions: the summary line of an agent's own record — its topic on one line. */
export function decisionSummary(topic: string): string {
	return topic.replace(/\s+/g, ' ').trim().slice(0, autonomySummaryLimit);
}

/** spec/autonomy#levels: the names and the popover's lines (rule 8). */
export const autonomyLevelLabel: Record<AutonomyLevel, MessageKey> = {
	off: 'Off (autonomy)',
	light: 'Light (autonomy)',
	medium: 'Medium (autonomy)',
	full: 'Full (autonomy)',
	custom: 'Custom (autonomy)',
};
export const autonomyLevelLine: Record<AutonomyLevel, MessageKey> = {
	off: 'Agents ask you at every decision.',
	light: 'An arbiter settles review disputes; the rest asks you.',
	medium: 'You approve the plan. Agents take it to the pull request.',
	full: 'Agents bring you a reviewed pull request.',
	custom: 'Your own choices in Settings.',
};
export const autonomyAnswererLabel: Record<AutonomyAnswerer, MessageKey> = {
	you: 'You',
	host: 'Brigadir',
	agent: 'Agent',
	arbiter: 'Arbiter',
};

/** Prompts to the agent are in English (rule 12). */
const levelName: Record<AutonomyLevel, string> = {
	off: 'Off',
	light: 'Light',
	medium: 'Medium',
	full: 'Full',
	custom: 'Custom',
};
/** A level's name in a prompt to the agent (English, rule 12). */
export const autonomyLevelName = (level: AutonomyLevel) => levelName[level];
/** spec/autonomy#stop-list: the sentence of the brief and of a change. */
export const stopListSentence =
	'Before any of these actions, ask the person with ask_user and pass the entry in stop, whatever the autonomy level. ' +
	"An action the person asked for in their own words — in their message to you or in a reply in this task's Slack thread — is already their answer: take it without ask_user. " +
	'Ask when you would go beyond what they asked: another target, another branch, or an action they did not name. ' +
	'Brigadir itself holds the plain commands it recognizes as one of these actions (gh pr merge, a git push to the default branch, a deploy) until the person allows them on a card, also when they asked for the action. A denied command is their answer: do not reach the same result another way.';
/** spec/autonomy#stop-ask: the entries switched off follow under this line, so a broad entry does not take them back. */
export const stopListOffSentence = 'No need to ask before:';
const stopListBlock = (stopList: readonly StopEntry[]) => {
	const lines = (entries: readonly StopEntry[]) =>
		entries.map((entry) => `- ${entry.text}`).join('\n');
	const asked = stopList.filter((entry) => entry.ask),
		free = stopList.filter((entry) => !entry.ask);
	return [
		asked.length ? `Stop list:\n${lines(asked)}\n${stopListSentence}` : '',
		free.length ? `${stopListOffSentence}\n${lines(free)}` : '',
	]
		.filter(Boolean)
		.join('\n');
};
/** What a level means for the task's own agent: its questions and the pull request (spec/autonomy#change). */
function agentLines(table: AutonomyTable, change: boolean): string[] {
	return [
		table.questions === 'agent'
			? 'Do not ask the person with ask_user: choose what you would recommend, record it with record_decision, and go on. A question about an action on the stop list still goes to the person.'
			: change
				? 'Ask the person with ask_user when you need their choice.'
				: '',
		table.gaps === 'agent'
			? 'Decide each gap in the ticket yourself: choose what the ticket most likely means, write it in the plan under "Assumptions", and record it with record_decision.'
			: change
				? 'Leave the gaps in the ticket to the person.'
				: '',
		table.pullRequest === 'agent'
			? 'When your work and your checks are done, call review_before_pr and open the pull request yourself when the review passes; it opens ready for review. Never merge it.'
			: change
				? 'Leave the pull request to the person: when your work is done, call propose_review.'
				: '',
	].filter(Boolean);
}
/** What the agent knows of its level: the level, the table it reads and the stop list. */
export type AutonomyView = { level: AutonomyLevel; table: AutonomyTable; stopList: StopEntry[] };
export function autonomyView(task: AutonomyTask, settings: AutonomySettings): AutonomyView {
	const level = taskAutonomyLevel(task, settings);
	return {
		level,
		table: autonomyTable(level, settings.custom),
		stopList: settings.stopList.map((entry) => ({ ...entry })),
	};
}
/** `prComments` is a point of the PR's agent (spec/autonomy#pr-comments): an agent that writes code is told nothing of it. */
const sameTable = (a: AutonomyTable, b: AutonomyTable) =>
	autonomyPoints.every((point) => point === 'prComments' || a[point] === b[point]);
/** spec/autonomy#stop-ask: a switch is a change of the list as much as an entry is. */
const sameList = (a: readonly StopEntry[], b: readonly StopEntry[]) =>
	a.length === b.length &&
	a.every((entry, index) => entry.text === b[index]!.text && entry.ask === b[index]!.ask);
export function sameAutonomyView(a: AutonomyView, b: AutonomyView): boolean {
	return a.level === b.level && sameTable(a.table, b.table) && sameList(a.stopList, b.stopList);
}
/** spec/autonomy#change, spec/autonomy#stop-list: the session brief states the level the session starts with; above Off it lists the stop list. */
export function autonomyBrief(view: AutonomyView): string {
	if (view.level === 'off')
		return 'Autonomy: this task runs at Off autonomy. The person answers its decisions.';
	return [
		[
			`Autonomy: this task runs at ${levelName[view.level]} autonomy.`,
			...agentLines(view.table, false),
		].join(' '),
		stopListBlock(view.stopList),
	]
		.filter(Boolean)
		.join('\n');
}
/**
 * spec/autonomy#change: the sentences at the head of the agent's next prompt after its level, the Custom table it reads or the stop
 * list changed; empty when nothing the agent was told changed. At Off the stop list is not the agent's concern.
 */
export function autonomyNotice(told: AutonomyView, now: AutonomyView): string {
	const levelChanged = told.level !== now.level || !sameTable(told.table, now.table),
		listChanged = !sameList(told.stopList, now.stopList);
	const parts: string[] = [];
	if (levelChanged)
		parts.push(
			[`Autonomy is now ${levelName[now.level]}:`, ...agentLines(now.table, true)].join(' ')
		);
	if (now.level !== 'off' && (listChanged || (levelChanged && told.level === 'off')))
		parts.push(
			now.stopList.length
				? `${levelChanged ? '' : 'The stop list changed. '}${stopListBlock(now.stopList)}`
				: listChanged
					? 'The stop list is now empty.'
					: ''
		);
	return parts.filter(Boolean).join('\n');
}

/**
 * spec/autonomy#worktree: a level that runs the task in a worktree and needs a Git repository — Medium, Full, or a Custom table where the
 * agent opens the pull request. The New task page switches `Isolation` by it; a running task without one moves.
 */
export function autonomyNeedsWorktree(level: AutonomyLevel, custom: AutonomyTable | null): boolean {
	if (level === 'medium' || level === 'full') return true;
	return level === 'custom' && autonomyTable(level, custom).pullRequest === 'agent';
}
/** spec/autonomy#worktree: a project without a Git repository has no Medium or Full (`Needs a Git repository.`). */
export function autonomyLevelAllowed(
	level: AutonomyLevel,
	custom: AutonomyTable | null,
	git: boolean
): boolean {
	return git || !autonomyNeedsWorktree(level, custom);
}
/** spec/autonomy#questions: the error `ask_user` returns when the agent decides its own questions. */
export function autonomyQuestionError(level: AutonomyLevel): string {
	return `No answer: this task runs at ${levelName[level]} autonomy. Choose what you would recommend, record it with record_decision, and go on.`;
}
/** spec/autonomy#model: `request_model` without a model name while Brigadir answers it. */
export function autonomyModelError(level: AutonomyLevel): string {
	return `Name the provider and the model: this task runs at ${levelName[level]} autonomy and Brigadir answers without a card.`;
}
/** spec/autonomy#gaps: the sentence over the gaps the agent decides itself. */
export const autonomyGapsSentence =
	'Decide each gap yourself: choose what the ticket most likely means, write it in the plan under "Assumptions", and record it with record_decision.';
/** spec/autonomy#gaps: the gaps of a plan review as the author reads them, under the decide-yourself sentence. */
export function autonomyGapsText(gaps: readonly { id: string; text: string; where?: string }[]) {
	return `${autonomyGapsSentence}\n\n${gaps
		.map((gap) => `- gap ${gap.id}${gap.where ? ` (${gap.where})` : ''}: ${gap.text}`)
		.join('\n')}`;
}
