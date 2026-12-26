import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	autonomyInProject,
	autonomyAnswer,
	autonomyAnswererLabel,
	autonomyBrief,
	autonomyLevelLabel,
	autonomyLevelLine,
	autonomyGapsSentence,
	autonomyGapsText,
	autonomyLevelAllowed,
	autonomyLevels,
	autonomyModelError,
	autonomyNeedsWorktree,
	autonomyNotice,
	autonomyQuestionError,
	autonomyReturnReasons,
	isAutonomyReturnReason,
	autonomyPointTable,
	autonomyPoints,
	autonomyTable,
	autonomyView,
	decisionSummary,
	prCommentsAnswer,
	defaultAutonomySettings,
	defaultStopEntries,
	defaultStopList,
	isAutonomyParts,
	isAutonomyRef,
	isAutonomySettings,
	isStopEntry,
	presetTable,
	readStopList,
	sameAutonomyView,
	stopListEntryKey,
	stopListOffSentence,
	stopListSentence,
	taskAutonomyLevel,
	withAutonomyDefaults,
	type AutonomyAnswerer,
	type AutonomyLevel,
	type AutonomyPoint,
	type AutonomySettings,
	type AutonomyTable,
	type AutonomyTask,
	type AutonomyView,
	type StopEntry,
} from './autonomy';
import { isSessionEvent } from './event-validation';
import { ipcTable } from './ipc-channels';
import { mcpVerb } from './mcp-tools';
import { t, type MessageKey } from './messages';
import { isSessionCommand, isUserQuestion } from './session';
import { defaultAppSettings, isAppSettings } from './settings';
import { MAIN_TREE_ID, isAgentTask, type AgentTask } from './workspace';
import { noticeKind } from './notifications';
import type { SessionEvent } from './session';

// The spec is the source of truth: its tables are read from docs/spec/autonomy.md, not copied here.
const spec = readFileSync(resolve('../docs/spec/autonomy.md'), 'utf8');
const section = (id: string) => {
	const start = spec.indexOf(`<a id="${id}"></a>`);
	const end = spec.indexOf('<a id="', start + 1);
	expect(start).toBeGreaterThanOrEqual(0);
	return spec.slice(start, end < 0 ? undefined : end);
};
const rows = (id: string, pattern: RegExp) =>
	section(id)
		.split('\n')
		.flatMap((line) => {
			const match = pattern.exec(line.trim());
			return match ? [match] : [];
		});
const specLevels = rows(
	'levels',
	/^\| (\w+)\s+\| `(\w+)`\s+\| `([^`]+)`\s+\| `([^`]+)` · `([^`]+)`\s+\|$/
).map(([, name, level, line, ukName, ukLine]) => ({
	name: name!,
	level: level as AutonomyLevel,
	line: line!,
	ukName: ukName!,
	ukLine: ukLine!,
}));
const answerer: Record<string, AutonomyAnswerer> = {
	You: 'you',
	Brigadir: 'host',
	Agent: 'agent',
	Arbiter: 'arbiter',
};
const specPoints = rows(
	'points',
	/^\| \[[^\]]+\]\(#[\w-]+\)[^|]*\| `(\w+)`\s*\| (\w+)\s*\| (\w+)\s*\| (\w+)\s*\| (\w+)\s*\| (\w+) · (\w+)\s*\|$/
).map(([, point, off, light, medium, full, first, second]) => ({
	point: point as AutonomyPoint,
	off: answerer[off!]!,
	light: answerer[light!]!,
	medium: answerer[medium!]!,
	full: answerer[full!]!,
	choices: [answerer[first!]!, answerer[second!]!],
}));
const specStopList = rows('stop-list', /^\| `([^`]+)`\s*\| `([^`]+)`\s*\|$/).map(([, en, uk]) => ({
	en: en!,
	uk: uk!,
}));

const settings = (patch: Partial<AutonomySettings> = {}): AutonomySettings => ({
	level: 'off',
	custom: null,
	stopList: defaultStopEntries(),
	...patch,
});
/** A stop list in the tests' shorthand: a plain string is an entry with its `Ask` on. */
const entries = (list: readonly (string | StopEntry)[]): StopEntry[] =>
	list.map((entry) => (typeof entry === 'string' ? { text: entry, ask: true } : { ...entry }));
const gui = (patch: Partial<AutonomyTask> = {}): AutonomyTask => ({
	id: 'task-1',
	transport: 'gui',
	...patch,
});
const table = (answer: (point: AutonomyPoint) => AutonomyAnswerer) =>
	Object.fromEntries(autonomyPoints.map((point) => [point, answer(point)])) as AutonomyTable;
const view = (
	level: AutonomyLevel,
	stopList: readonly (string | StopEntry)[] = defaultStopList,
	custom?: AutonomyTable
) => autonomyView(gui(), settings({ level, stopList: entries(stopList), custom: custom ?? null }));

describe('the spec tables are read (guard for this file)', () => {
	it('finds five levels, twelve points and eleven stop list entries', () => {
		expect(specLevels).toHaveLength(5);
		expect(specPoints).toHaveLength(12);
		expect(specStopList).toHaveLength(11);
	});
});

describe('levels (spec/autonomy#levels)', () => {
	it('has exactly the levels of the spec, and the default is Off', () => {
		expect([...autonomyLevels].sort()).toEqual(specLevels.map((row) => row.level).sort());
		expect(defaultAutonomySettings.level).toBe('off');
	});
	it('a task reads its own level when set, else the global one', () => {
		const global = settings({ level: 'medium' });
		expect(taskAutonomyLevel(gui(), global)).toBe('medium');
		expect(taskAutonomyLevel(gui({ autonomy: null }), global)).toBe('medium');
		expect(taskAutonomyLevel(gui({ autonomy: 'full' }), global)).toBe('full');
		expect(taskAutonomyLevel(gui({ autonomy: 'off' }), settings({ level: 'full' }))).toBe('off');
	});
	it('a CLI task runs at Off whatever its own or the global level', () => {
		for (const level of autonomyLevels) {
			expect(taskAutonomyLevel(gui({ transport: 'terminal', autonomy: level }), settings())).toBe(
				'off'
			);
			expect(taskAutonomyLevel(gui({ transport: 'terminal' }), settings({ level }))).toBe('off');
		}
	});
	it('a main-tree task runs at Off whatever its own or the global level', () => {
		const main = gui({ id: MAIN_TREE_ID });
		expect(taskAutonomyLevel(main, settings({ level: 'full' }))).toBe('off');
		expect(taskAutonomyLevel({ ...main, autonomy: 'full' }, settings())).toBe('off');
		expect(autonomyAnswer('pullRequest', main, settings({ level: 'full' }))).toBe('you');
	});
});

describe('decision points (spec/autonomy#points)', () => {
	it('has exactly the points of the spec', () => {
		expect([...autonomyPoints].sort()).toEqual(specPoints.map((row) => row.point).sort());
	});
	it.each(specPoints.map((row) => [row.point, row] as const))(
		'%s: each preset column and the Custom choices are as in the table',
		(point, row) => {
			const own = autonomyPointTable[point];
			expect({ off: own.off, light: own.light, medium: own.medium, full: own.full }).toEqual({
				off: row.off,
				light: row.light,
				medium: row.medium,
				full: row.full,
			});
			expect([...own.choices].sort()).toEqual([...row.choices].sort());
		}
	);
	it('a preset reads its column, whatever the Custom table holds', () => {
		const custom = table(() => 'you');
		for (const level of ['off', 'light', 'medium', 'full'] as const)
			for (const row of specPoints) {
				expect(autonomyTable(level, custom)[row.point]).toBe(row[level]);
				expect(autonomyAnswer(row.point, gui(), settings({ level, custom }))).toBe(row[level]);
			}
	});
	it('Custom reads settings.autonomy.custom', () => {
		const custom = table((point) => (point === 'pullRequest' || point === 'hire' ? 'host' : 'you'));
		custom.pullRequest = 'agent';
		custom.planDisputes = 'arbiter';
		const global = settings({ level: 'custom', custom });
		expect(autonomyAnswer('pullRequest', gui(), global)).toBe('agent');
		expect(autonomyAnswer('hire', gui(), global)).toBe('host');
		expect(autonomyAnswer('planDisputes', gui(), global)).toBe('arbiter');
		expect(autonomyAnswer('plan', gui(), global)).toBe('you');
	});
	it('a task set to Custom reads the global table (no table per task)', () => {
		const custom = table((point) => (point === 'ci' ? 'agent' : 'you'));
		const global = settings({ level: 'off', custom });
		expect(autonomyAnswer('ci', gui({ autonomy: 'custom' }), global)).toBe('agent');
		expect(autonomyAnswer('ci', gui(), global)).toBe('you');
	});
	it('a Custom answer a point does not offer reads as you (spec/autonomy#data)', () => {
		// Every point gets every answerer in turn: an answer outside its choices reads as `you`.
		for (const given of ['you', 'host', 'agent', 'arbiter'] as const) {
			const resolved = autonomyTable(
				'custom',
				table(() => given)
			);
			for (const row of specPoints)
				expect(resolved[row.point]).toBe(row.choices.includes(given) ? given : 'you');
		}
		const custom = table(() => 'you');
		custom.plan = 'arbiter';
		expect(autonomyAnswer('plan', gui(), settings({ level: 'custom', custom }))).toBe('you');
	});
	it('Custom with no table yet reads as Off (spec/autonomy#data)', () => {
		expect(autonomyTable('custom', null)).toEqual(presetTable('off'));
		expect(taskAutonomyLevel(gui(), settings({ level: 'custom', custom: null }))).toBe('off');
		expect(taskAutonomyLevel(gui({ autonomy: 'custom' }), settings())).toBe('off');
		expect(
			taskAutonomyLevel(gui({ autonomy: 'custom' }), settings({ custom: table(() => 'you') }))
		).toBe('custom');
		for (const row of specPoints) {
			expect(autonomyAnswer(row.point, gui(), settings({ level: 'custom', custom: null }))).toBe(
				'you'
			);
			expect(autonomyAnswer(row.point, gui({ autonomy: 'custom' }), settings())).toBe('you');
		}
	});
});

describe('PR review comments (spec/autonomy#pr-comments)', () => {
	it('the point is the agent’s only at Full among the presets', () => {
		expect(prCommentsAnswer(settings({ level: 'off' }))).toBe('you');
		expect(prCommentsAnswer(settings({ level: 'light' }))).toBe('you');
		expect(prCommentsAnswer(settings({ level: 'medium' }))).toBe('you');
		expect(prCommentsAnswer(settings({ level: 'full' }))).toBe('agent');
	});
	it('reads the global level only: a review task has no level of its own', () => {
		// The function takes no task: whatever a task holds, the global level decides.
		expect(prCommentsAnswer(settings({ level: 'full', custom: table(() => 'you') }))).toBe('agent');
		expect(prCommentsAnswer(settings({ level: 'off', custom: table(() => 'agent') }))).toBe('you');
	});
	it('Custom reads its table; Custom with no table reads as Off', () => {
		const custom = table(() => 'you');
		expect(prCommentsAnswer(settings({ level: 'custom', custom }))).toBe('you');
		custom.prComments = 'agent';
		expect(prCommentsAnswer(settings({ level: 'custom', custom }))).toBe('agent');
		expect(prCommentsAnswer(settings({ level: 'custom', custom: null }))).toBe('you');
	});
	it('a Custom answer the point does not offer reads as you', () => {
		expect(prCommentsAnswer(settings({ level: 'custom', custom: table(() => 'host') }))).toBe(
			'you'
		);
		expect(prCommentsAnswer(settings({ level: 'custom', custom: table(() => 'arbiter') }))).toBe(
			'you'
		);
	});
	it('a change of prComments alone tells the code-writing agent nothing', () => {
		const before = table(() => 'you'),
			after = { ...before, prComments: 'agent' as const };
		expect(
			sameAutonomyView(view('custom', undefined, before), view('custom', undefined, after))
		).toBe(true);
		expect(
			autonomyNotice(view('custom', undefined, before), view('custom', undefined, after))
		).toBe('');
		// Another point still counts.
		const other = { ...before, ci: 'agent' as const };
		expect(
			sameAutonomyView(view('custom', undefined, before), view('custom', undefined, other))
		).toBe(false);
	});
});

describe('settings (spec/autonomy#data)', () => {
	it('the defaults: Off, no table, the eleven entries of the spec in order, every Ask on', () => {
		expect(defaultAutonomySettings).toEqual({
			level: 'off',
			custom: null,
			stopList: specStopList.map((row) => ({ text: row.en, ask: true })),
		});
		expect(defaultStopEntries()).toEqual(defaultAutonomySettings.stopList);
		expect([...defaultStopList]).toEqual(specStopList.map((row) => row.en));
		expect(isAutonomySettings(defaultAutonomySettings)).toBe(true);
	});
	it('the defaults are a fresh list each time: a switch changed on one does not reach the defaults', () => {
		const list = defaultStopEntries();
		list[0]!.ask = false;
		expect(defaultStopEntries()[0]!.ask).toBe(true);
		expect(defaultAutonomySettings.stopList[0]!.ask).toBe(true);
	});
	it('the stop list holds 0–32 entries {text, ask}: text 1–200 characters on one line, ask a boolean', () => {
		const ok = (stopList: unknown) => isAutonomySettings({ ...settings(), stopList });
		const entry = (text: unknown, ask: unknown = true) => ({ text, ask });
		expect(ok([])).toBe(true);
		expect(ok(Array.from({ length: 32 }, (_, i) => entry(`Entry ${i}`)))).toBe(true);
		expect(ok(Array.from({ length: 33 }, (_, i) => entry(`Entry ${i}`)))).toBe(false);
		expect(ok([entry('x'.repeat(200))])).toBe(true);
		expect(ok([entry('x'.repeat(201))])).toBe(false);
		expect(ok([entry('a')])).toBe(true);
		expect(ok([entry('a', false)])).toBe(true);
		expect(ok([entry('')])).toBe(false);
		expect(ok([entry('two\nlines')])).toBe(false);
		expect(ok([entry(5)])).toBe(false);
		expect(ok([entry('a', 'yes')])).toBe(false);
		expect(ok([{ text: 'a' }])).toBe(false);
		expect(ok([{ text: 'a', ask: true, extra: 1 }])).toBe(false);
		expect(ok(['Deploy'])).toBe(false);
		expect(ok('Deploy')).toBe(false);
		expect(isStopEntry({ text: 'Deploy', ask: false })).toBe(true);
		expect(isStopEntry('Deploy')).toBe(false);
	});
	it('the level is one of the five, and custom is null or a full table', () => {
		const full = table(() => 'you');
		expect(isAutonomySettings(settings({ level: 'custom', custom: full }))).toBe(true);
		expect(isAutonomySettings({ ...settings(), level: 'max' })).toBe(false);
		expect(isAutonomySettings({ ...settings(), level: null })).toBe(false);
		const { plan: _plan, ...partial } = full;
		expect(isAutonomySettings({ ...settings(), custom: partial })).toBe(false);
		expect(isAutonomySettings({ ...settings(), custom: { ...full, plan: 'boss' } })).toBe(false);
		// An answer the point does not offer is kept by the validator; the read turns it into `you`.
		expect(isAutonomySettings({ ...settings(), custom: { ...full, plan: 'arbiter' } })).toBe(true);
	});
	it('a missing field reads as its default', () => {
		expect(withAutonomyDefaults(undefined)).toEqual(defaultAutonomySettings);
		expect(withAutonomyDefaults({})).toEqual(defaultAutonomySettings);
		expect(withAutonomyDefaults({ level: 'full' })).toEqual({
			...defaultAutonomySettings,
			level: 'full',
		});
		const custom = table(() => 'you');
		expect(withAutonomyDefaults({ custom })).toEqual({ ...defaultAutonomySettings, custom });
		expect(withAutonomyDefaults({ stopList: [{ text: 'Deploy', ask: false }] })).toEqual({
			level: 'off',
			custom: null,
			stopList: [{ text: 'Deploy', ask: false }],
		});
	});
	it('a hand-edited Custom table keeps every row it can: a missing row or an answer the point does not offer reads as you', () => {
		const read = withAutonomyDefaults({
			level: 'custom',
			custom: { plan: 'arbiter', pullRequest: 'agent', hire: 'host', ci: 'boss', extra: 'agent' },
		});
		expect(read.level).toBe('custom');
		expect(read.custom).toEqual({
			...table(() => 'you'),
			pullRequest: 'agent',
			hire: 'host',
		});
		expect(isAutonomySettings(read)).toBe(true);
	});
	it('an empty stop list stays empty: it is not a missing field', () => {
		expect(withAutonomyDefaults({ stopList: [] }).stopList).toEqual([]);
	});
	it('a hand-edited stop list keeps its text entries on one line each, trimmed, cut at 200 characters, the first 32', () => {
		const read = withAutonomyDefaults({
			level: 'light',
			stopList: [
				'  Deploy  ',
				'Touch\nproduction',
				7,
				null,
				'   ',
				'y'.repeat(250),
				...Array.from({ length: 40 }, (_, i) => `Extra ${i}`),
			],
		});
		expect(read.stopList[0]).toEqual({ text: 'Deploy', ask: true });
		expect(read.stopList[1]!.text).not.toMatch(/[\r\n]/);
		expect(read.stopList[1]!.text).toContain('Touch');
		expect(read.stopList[1]!.text).toContain('production');
		expect(read.stopList[2]!.text).toBe('y'.repeat(200));
		expect(read.stopList).toHaveLength(32);
		expect(
			read.stopList.every(
				(entry) => typeof entry.text === 'string' && entry.text === entry.text.trim()
			)
		).toBe(true);
		expect(isAutonomySettings(read)).toBe(true);
	});
	it('an entry written as a plain string, or without ask, reads as ask: true (spec/autonomy#data)', () => {
		const read = withAutonomyDefaults({
			level: 'light',
			stopList: [
				'Merge a pull request',
				{ text: 'Deploy' },
				{ text: 'Post or reply in Slack', ask: false },
				{ text: 'Release a version', ask: true },
			],
		});
		expect(read.stopList).toEqual([
			{ text: 'Merge a pull request', ask: true },
			{ text: 'Deploy', ask: true },
			{ text: 'Post or reply in Slack', ask: false },
			{ text: 'Release a version', ask: true },
		]);
		expect(isAutonomySettings(read)).toBe(true);
	});
	it('an object entry is read as a string entry is: one line, trimmed, cut at 200 characters, its switch kept', () => {
		const read = readStopList([
			{ text: '  Touch\nproduction  ', ask: false },
			{ text: 'z'.repeat(250), ask: false },
			{ text: '   ', ask: false },
			{ ask: false },
			{ text: 7 },
		]);
		expect(read).toHaveLength(2);
		expect(read[0]!.text).not.toMatch(/[\r\n]/);
		expect(read[0]!.text).toMatch(/^Touch\s+production$/);
		expect(read[0]!.ask).toBe(false);
		expect(read[1]).toEqual({ text: 'z'.repeat(200), ask: false });
	});
	it('an old list of plain strings reads with every switch on', () => {
		expect(readStopList([...defaultStopList])).toEqual(defaultStopEntries());
	});
	it('the defaults are kept also for anything that is not an autonomy object', () => {
		for (const value of [null, 'full', 3, []])
			expect(isAutonomySettings(withAutonomyDefaults(value))).toBe(true);
		expect(withAutonomyDefaults({ level: 'max', custom: 'all' })).toEqual(defaultAutonomySettings);
	});
	it('the app settings hold autonomy with its defaults', () => {
		expect(defaultAppSettings.autonomy).toEqual(defaultAutonomySettings);
		expect(isAppSettings(defaultAppSettings)).toBe(true);
		expect(
			isAppSettings({ ...defaultAppSettings, autonomy: { ...settings(), level: 'max' } })
		).toBe(false);
		const { autonomy: _autonomy, ...without } = defaultAppSettings;
		expect(isAppSettings(without)).toBe(false);
	});
});

describe('the task field and the commands (spec/autonomy#data, spec/autonomy#change)', () => {
	const task = (patch: Record<string, unknown> = {}) =>
		({ id: 'a', projectId: 'p', title: 'a', status: 'done', ...patch }) as AgentTask;
	it('task.autonomy is a level or null; absent follows the global one', () => {
		expect(isAgentTask(task())).toBe(true);
		expect(isAgentTask(task({ autonomy: null }))).toBe(true);
		for (const level of autonomyLevels) expect(isAgentTask(task({ autonomy: level }))).toBe(true);
		expect(isAgentTask(task({ autonomy: 'max' }))).toBe(false);
		expect(isAgentTask(task({ autonomy: 2 }))).toBe(false);
	});
	it('the setAutonomy session command carries a level or null', () => {
		for (const level of [...autonomyLevels, null])
			expect(isSessionCommand({ kind: 'setAutonomy', level })).toBe(true);
		expect(isSessionCommand({ kind: 'setAutonomy' })).toBe(false);
		expect(isSessionCommand({ kind: 'setAutonomy', level: 'max' })).toBe(false);
	});
	it('setAutonomy of the bridge: a task with its own level or null, a project, or the global level without either', () => {
		const validate = ipcTable.setAutonomy.validate;
		const key = { projectId: 'p', id: 't' };
		expect(validate(['full'])).toBe(true);
		expect(validate(['custom'])).toBe(true);
		expect(validate(['full', undefined])).toBe(true);
		// The global level does not follow another.
		expect(validate([null])).toBe(false);
		expect(validate(['max'])).toBe(false);
		expect(validate(['light', key])).toBe(true);
		expect(validate([null, key])).toBe(true);
		expect(validate(['max', key])).toBe(false);
		// spec/autonomy#project-level: a project's level, or null to follow the global one.
		expect(validate(['light', { projectId: 'p' }])).toBe(true);
		expect(validate([null, { projectId: 'p' }])).toBe(true);
		expect(validate(['light', { projectId: 'p', extra: 1 }])).toBe(false);
		// A main-tree task runs at Off: it has no level to change.
		expect(validate(['full', { projectId: 'p', id: MAIN_TREE_ID }])).toBe(false);
	});
	it('one command changes a level: the generic session command channel refuses setAutonomy', () => {
		const key = { projectId: 'p', id: 't' };
		expect(ipcTable.sendCommand.validate([key, { kind: 'setAutonomy', level: 'full' }])).toBe(
			false
		);
	});
	it("the New task page carries the task's own level (spec/autonomy#task-level)", () => {
		const args = (sheet: unknown) => [
			'p',
			'Do it',
			'claude',
			'gui',
			false,
			undefined,
			undefined,
			sheet,
		];
		expect(ipcTable.createTask.validate(args({ autonomy: 'medium' }))).toBe(true);
		expect(ipcTable.createTask.validate(args({ autonomy: null }))).toBe(true);
		expect(ipcTable.createTask.validate(args({}))).toBe(true);
		expect(ipcTable.createTask.validate(args({ autonomy: 'max' }))).toBe(false);
	});
});

describe('journal kinds (spec/autonomy#change, spec/autonomy#decisions, spec/autonomy#data)', () => {
	it('autonomy.level: {level | null, by: person | host, scope: task | global}', () => {
		for (const event of [
			{ level: 'full', by: 'person', scope: 'task' },
			{ level: null, by: 'person', scope: 'task' },
			{ level: 'custom', by: 'person', scope: 'global' },
			{ level: 'light', by: 'host', scope: 'task', reason: 'no-worktree' },
			// spec/autonomy#task-level: the level a task with its own level was created with.
			{ level: 'medium', by: 'person', scope: 'task', start: true },
		])
			expect(isSessionEvent({ kind: 'autonomy.level', ...event })).toBe(true);
		for (const event of [
			{ level: 'max', by: 'person', scope: 'task' },
			{ level: 'full', by: 'agent', scope: 'task' },
			{ level: 'full', by: 'person', scope: 'project' },
			{ level: 'full', by: 'person' },
			{ level: 'light', by: 'host', scope: 'task', reason: 'tired' },
			{ level: 'medium', by: 'person', scope: 'task', start: false },
			{ level: 'medium', by: 'person', scope: 'task', start: 'yes' },
		])
			expect(isSessionEvent({ kind: 'autonomy.level', ...event })).toBe(false);
	});
	it('autonomy.decided carries the optional parts its row is drawn from: count, name, provider, fix, accept', () => {
		const hire = {
			kind: 'autonomy.decided',
			point: 'hire',
			by: 'host',
			level: 'full',
			summary: 'hired by Brigadir · 2 workers',
			ref: { kind: 'hire', id: 'h1' },
		};
		expect(isSessionEvent(hire)).toBe(true);
		expect(isSessionEvent({ ...hire, parts: { count: 2 } })).toBe(true);
		expect(
			isSessionEvent({
				...hire,
				point: 'codeDisputes',
				by: 'arbiter',
				summary: 'arbiter · codex · fix 2 · accept 1',
				ref: { kind: 'review', id: 'r1', findings: ['f1', 'f2', 'f3'] },
				parts: { provider: 'codex', fix: 2, accept: 1 },
			})
		).toBe(true);
		expect(
			isSessionEvent({
				...hire,
				point: 'model',
				summary: 'model gpt-5 · chosen by Brigadir',
				ref: { kind: 'model', id: 'm1' },
				parts: { name: 'gpt-5' },
			})
		).toBe(true);
		for (const parts of [
			{},
			{ count: -1 },
			{ count: 1.5 },
			{ count: '2' },
			{ provider: 'gemini' },
			{ name: '' },
			{ name: 'two\nlines' },
			{ name: 'x'.repeat(201) },
			{ workers: 2 },
			null,
		])
			expect(isSessionEvent({ ...hire, parts }), JSON.stringify(parts)).toBe(false);
		expect(isAutonomyParts({ count: 0 })).toBe(true);
	});
	const decided = {
		kind: 'autonomy.decided',
		point: null,
		by: 'agent',
		level: 'full',
		summary: 'Date format of the export',
		ref: {
			kind: 'decision',
			topic: 'Date format of the export',
			decision: 'ISO 8601',
			reason: 'The importer reads it',
		},
	};
	it('autonomy.decided: {point, by: host | arbiter | agent, level, summary, ref}', () => {
		expect(isSessionEvent(decided)).toBe(true);
		expect(
			isSessionEvent({
				...decided,
				point: 'codeDisputes',
				by: 'arbiter',
				summary: 'fix 2 · accept 1',
				ref: { kind: 'review', id: 'r1', findings: ['f1', 'f2', 'f3'] },
			})
		).toBe(true);
		expect(
			isSessionEvent({ ...decided, point: 'plan', by: 'host', ref: { kind: 'plan', id: 'p1' } })
		).toBe(true);
		for (const patch of [
			{ point: 'nowhere' },
			{ by: 'person' },
			{ level: null },
			{ level: 'max' },
			{ summary: '' },
			{ summary: 'two\nlines' },
			{ ref: { kind: 'decision', topic: 'x' } },
			{ ref: null },
		])
			expect(isSessionEvent({ ...decided, ...patch })).toBe(false);
	});
	it("a null point is the agent's own record, and only that: point null ⇔ ref decision ⇔ by agent", () => {
		expect(isSessionEvent({ ...decided, by: 'host' })).toBe(false);
		expect(isSessionEvent({ ...decided, by: 'arbiter' })).toBe(false);
		expect(isSessionEvent({ ...decided, ref: { kind: 'question', id: 'q1' } })).toBe(false);
		expect(isSessionEvent({ ...decided, point: 'questions' })).toBe(false);
		expect(
			isSessionEvent({
				...decided,
				point: 'questions',
				by: 'agent',
				ref: { kind: 'question', id: 'q1' },
			})
		).toBe(true);
	});
	it('nothing new is required elsewhere: older question events stay valid', () => {
		expect(isSessionEvent({ kind: 'question.resolved', id: 'q', answer: null })).toBe(true);
	});
	const question = {
		id: 'q',
		header: 'Deploy',
		question: 'May I deploy?',
		options: [
			{ label: 'Yes', description: '' },
			{ label: 'No', description: '' },
		],
		allowsMultiple: false,
		allowsFreeText: false,
	};
	it('a question of ask_user carries its optional stop: one line, 1–200 characters', () => {
		expect(isUserQuestion(question)).toBe(true);
		expect(isUserQuestion({ ...question, stop: 'Deploy' })).toBe(true);
		expect(isUserQuestion({ ...question, stop: 'x'.repeat(200) })).toBe(true);
		expect(isUserQuestion({ ...question, stop: 'x'.repeat(201) })).toBe(false);
		expect(isUserQuestion({ ...question, stop: '' })).toBe(false);
		expect(isUserQuestion({ ...question, stop: 'Deploy\nnow' })).toBe(false);
		expect(isUserQuestion({ ...question, stop: 5 })).toBe(false);
		expect(
			isSessionEvent({ kind: 'question.requested', question: { ...question, stop: 'Deploy' } })
		).toBe(true);
	});
});

describe('refs and summaries of decisions (spec/autonomy#decisions)', () => {
	const record = { kind: 'decision', topic: 't', decision: 'd', reason: 'r' };
	it("the agent's own record: {kind: decision, topic ≤ 200, decision ≤ 2000, reason ≤ 1000}", () => {
		expect(isAutonomyRef(record)).toBe(true);
		expect(isAutonomyRef({ ...record, topic: 'x'.repeat(200) })).toBe(true);
		expect(isAutonomyRef({ ...record, topic: 'x'.repeat(201) })).toBe(false);
		expect(isAutonomyRef({ ...record, decision: 'x'.repeat(2000) })).toBe(true);
		expect(isAutonomyRef({ ...record, decision: 'x'.repeat(2001) })).toBe(false);
		expect(isAutonomyRef({ ...record, reason: 'x'.repeat(1000) })).toBe(true);
		expect(isAutonomyRef({ ...record, reason: 'x'.repeat(1001) })).toBe(false);
		expect(isAutonomyRef({ ...record, reason: '' })).toBe(false);
		expect(isAutonomyRef({ kind: 'decision', topic: 't', decision: 'd' })).toBe(false);
	});
	it('{kind, id} for a plan, a review (with its findings), a hire, a model, a question, a worker question, a pull request, a CI run or the budget', () => {
		for (const kind of [
			'plan',
			'review',
			'hire',
			'model',
			'question',
			'workerQuestion',
			'pullRequest',
			'run',
			'budget',
		])
			expect(isAutonomyRef({ kind, id: 'x1' })).toBe(true);
		expect(isAutonomyRef({ kind: 'review', id: 'r1', findings: ['f1', 'f2'] })).toBe(true);
		expect(isAutonomyRef({ kind: 'review', id: 'r1', findings: 'f1' })).toBe(false);
		expect(isAutonomyRef({ kind: 'plan' })).toBe(false);
		expect(isAutonomyRef({ kind: 'plan', id: '' })).toBe(false);
		expect(isAutonomyRef({ kind: 'secret', id: 'x' })).toBe(false);
		expect(isAutonomyRef(null)).toBe(false);
	});
	it('the summary of a record is its topic, on one line', () => {
		expect(decisionSummary('Date format of the export')).toBe('Date format of the export');
		const summary = decisionSummary('  Date format\nof the\texport  ');
		expect(summary).not.toMatch(/[\r\n]/);
		expect(summary).toBe('Date format of the export');
	});
});

describe('what the agent is told (spec/autonomy#change, spec/autonomy#stop-list)', () => {
	const levelNames: Record<AutonomyLevel, string> = Object.fromEntries(
		specLevels.map((row) => [row.level, row.name])
	) as Record<AutonomyLevel, string>;
	it('the brief states the level the session starts with', () => {
		for (const level of ['off', 'light', 'medium', 'full'] as const)
			expect(autonomyBrief(view(level))).toContain(levelNames[level]);
		expect(
			autonomyBrief(
				view(
					'custom',
					undefined,
					table(() => 'you')
				)
			)
		).toContain('Custom');
	});
	it('above Off the brief lists the stop list and says the stop sentence', () => {
		expect(stopListSentence).toBe(
			quoted('stop-ask', /lists the entries whose `Ask` is on .*? and says: `([^`]+)`/)
		);
		expect(stopListSentence).toBe(
			'Before any of these actions, ask the person with ask_user and pass the entry in stop, whatever the autonomy level. ' +
				"An action the person asked for in their own words — in their message to you or in a reply in this task's Slack thread — is already their answer: take it without ask_user. " +
				'Ask when you would go beyond what they asked: another target, another branch, or an action they did not name. ' +
				'Brigadir itself holds the plain commands it recognizes as one of these actions (gh pr merge, a git push to the default branch, a deploy) until the person allows them on a card, also when they asked for the action. A denied command is their answer: do not reach the same result another way.'
		);
		for (const level of ['light', 'medium', 'full'] as const) {
			const brief = autonomyBrief(view(level));
			for (const entry of defaultStopList) expect(brief).toContain(entry);
			expect(brief).toContain(stopListSentence);
		}
	});
	it('above Off the brief says an action the person asked for in their own words needs no stop-list question (spec/autonomy#stop-ask)', () => {
		for (const level of ['light', 'medium', 'full'] as const) {
			const brief = autonomyBrief(view(level));
			expect(brief).toContain(
				"An action the person asked for in their own words — in their message to you or in a reply in this task's Slack thread — is already their answer: take it without ask_user."
			);
		}
	});
	it('at Off the brief does not list the stop list', () => {
		const brief = autonomyBrief(view('off'));
		expect(brief).not.toContain(stopListSentence);
		for (const entry of defaultStopList) expect(brief).not.toContain(entry);
	});
	it('Custom with no table reads as Off: its brief states Off and lists no stop list (spec/autonomy#data, #stop-list)', () => {
		const brief = autonomyBrief(view('custom'));
		expect(brief).toContain('Off');
		expect(brief).not.toContain(stopListSentence);
		for (const entry of defaultStopList) expect(brief).not.toContain(entry);
	});
	it('the brief lists only the entries with Ask on, then `No need to ask before:` with the entries switched off (spec/autonomy#stop-ask)', () => {
		expect(stopListOffSentence).toBe(quoted('stop-ask', /follow under `([^`]+)`/));
		expect(stopListOffSentence).toBe('No need to ask before:');
		for (const level of ['light', 'medium', 'full'] as const) {
			const brief = autonomyBrief(
				view(level, [
					'Merge a pull request',
					{ text: 'Post or reply in Slack', ask: false },
					'Publish anything else outside the repository',
					{ text: 'Comment on or review pull requests and issues', ask: false },
				])
			);
			const lines = brief.split('\n');
			const sentence = lines.indexOf(stopListSentence),
				off = lines.indexOf(stopListOffSentence);
			expect(sentence).toBeGreaterThan(0);
			expect(off).toBeGreaterThan(sentence);
			const asked = lines.slice(0, sentence).filter((line) => line.startsWith('- '));
			const free = lines.slice(off + 1).filter((line) => line.startsWith('- '));
			expect(asked).toEqual([
				'- Merge a pull request',
				'- Publish anything else outside the repository',
			]);
			expect(free).toEqual([
				'- Post or reply in Slack',
				'- Comment on or review pull requests and issues',
			]);
		}
	});
	it('with every entry switched off the brief has no stop sentence, only the entries under `No need to ask before:`', () => {
		const brief = autonomyBrief(
			view(
				'full',
				defaultStopList.map((text) => ({ text, ask: false }))
			)
		);
		expect(brief).not.toContain(stopListSentence);
		expect(brief).toContain(stopListOffSentence);
		for (const entry of defaultStopList) expect(brief).toContain(`- ${entry}`);
	});
	it('with every entry on the brief has no `No need to ask before:`', () => {
		expect(autonomyBrief(view('full'))).not.toContain(stopListOffSentence);
	});
	it('at Off the entries switched off are not told either', () => {
		const brief = autonomyBrief(view('off', [{ text: 'Post or reply in Slack', ask: false }]));
		expect(brief).not.toContain(stopListOffSentence);
		expect(brief).not.toContain('Post or reply in Slack');
	});
	it('an entry the person wrote in Ukrainian is sent as is', () => {
		const brief = autonomyBrief(view('full', ['Не чіпати продакшн', 'Deploy']));
		expect(brief).toContain('Не чіпати продакшн');
		expect(brief).toContain('Deploy');
	});
	it('at Full the agent decides questions itself with record_decision and opens the pull request', () => {
		const brief = autonomyBrief(view('full'));
		expect(brief).toContain('record_decision');
		expect(brief).toContain('review_before_pr');
		expect(brief).toMatch(/[Nn]ever merge/);
	});
	it('at Medium the agent opens the pull request itself but asks its questions', () => {
		const brief = autonomyBrief(view('medium'));
		expect(brief).toContain('review_before_pr');
		expect(brief).not.toMatch(/Do not ask the person/);
	});
	it('nothing changed → no notice', () => {
		expect(autonomyNotice(view('full'), view('full'))).toBe('');
		expect(autonomyNotice(view('off'), view('off'))).toBe('');
	});
	it('a change of the level puts `Autonomy is now <level>:` at the head', () => {
		for (const [from, to] of [
			['off', 'full'],
			['light', 'medium'],
			['full', 'off'],
			['medium', 'light'],
		] as const)
			expect(
				autonomyNotice(view(from), view(to)).startsWith(`Autonomy is now ${levelNames[to]}:`)
			).toBe(true);
	});
	it('the notice says what changes for the agent: the pull request and the questions', () => {
		const up = autonomyNotice(view('light'), view('full'));
		expect(up).toContain('record_decision');
		expect(up).toContain('review_before_pr');
		const down = autonomyNotice(view('full'), view('light'));
		expect(down).toContain('ask_user');
		expect(down).toContain('propose_review');
	});
	it('a rise from Off lists the stop list with it', () => {
		const notice = autonomyNotice(view('off'), view('light'));
		for (const entry of defaultStopList) expect(notice).toContain(entry);
		expect(notice).toContain(stopListSentence);
	});
	it('a change of the Custom table counts as a change of the level', () => {
		const before = table(() => 'you'),
			after = { ...before, pullRequest: 'agent' as const };
		const notice = autonomyNotice(
			view('custom', undefined, before),
			view('custom', undefined, after)
		);
		expect(notice.startsWith('Autonomy is now Custom:')).toBe(true);
		expect(notice).toContain('review_before_pr');
	});
	it('a change of the stop list above Off reaches the agent with the list and the sentence', () => {
		const notice = autonomyNotice(view('light'), view('light', ['Deploy', 'Drop tables']));
		expect(notice).not.toContain('Autonomy is now');
		expect(notice).toContain('Drop tables');
		expect(notice).toContain(stopListSentence);
	});
	it('at Off the stop list is not told, so its change is no notice', () => {
		expect(autonomyNotice(view('off'), view('off', ['Deploy']))).toBe('');
	});
	it('a switch change counts as a change of the list: the next prompt carries the list with both parts (spec/autonomy#stop-ask)', () => {
		const before = view('light', ['Deploy', 'Post or reply in Slack']),
			after = view('light', ['Deploy', { text: 'Post or reply in Slack', ask: false }]);
		expect(sameAutonomyView(before, after)).toBe(false);
		const notice = autonomyNotice(before, after);
		expect(notice).not.toBe('');
		expect(notice).not.toContain('Autonomy is now');
		expect(notice).toContain(stopListSentence);
		expect(notice).toContain(stopListOffSentence);
		expect(notice.indexOf('- Post or reply in Slack')).toBeGreaterThan(
			notice.indexOf(stopListOffSentence)
		);
		expect(notice.indexOf('- Deploy')).toBeLessThan(notice.indexOf(stopListSentence));
		// Back on: a change again.
		expect(autonomyNotice(after, before)).not.toBe('');
		expect(autonomyNotice(after, before)).not.toContain(stopListOffSentence);
	});
	it('the same entries with the same switches are no change', () => {
		const list = ['Deploy', { text: 'Post or reply in Slack', ask: false }];
		expect(sameAutonomyView(view('light', list), view('light', list))).toBe(true);
		expect(autonomyNotice(view('light', list), view('light', list))).toBe('');
	});
});

describe('messages (spec/autonomy#levels, spec/autonomy#stop-list, docs/glossary ▸ Autonomy)', () => {
	it('each level has its name and line in English and Ukrainian as the spec table says', () => {
		for (const row of specLevels) {
			expect(t('en', autonomyLevelLabel[row.level])).toBe(row.name);
			expect(t('uk', autonomyLevelLabel[row.level])).toBe(row.ukName);
			expect(t('en', autonomyLevelLine[row.level])).toBe(row.line);
			expect(t('uk', autonomyLevelLine[row.level])).toBe(row.ukLine);
		}
	});
	it('the glossary terms: Autonomy, Arbiter, Stop list, and who answers a point', () => {
		expect(t('uk', 'Autonomy')).toBe('Автономність');
		expect(t('uk', 'Arbiter')).toBe('Арбітр');
		expect(t('uk', 'Stop list')).toBe('Стоп-список');
		const who: [AutonomyAnswerer, string, string][] = [
			['you', 'You', 'Ти'],
			['host', 'Brigadir', 'Бригадир'],
			['agent', 'Agent', 'Агент'],
			['arbiter', 'Arbiter', 'Арбітр'],
		];
		for (const [value, en, uk] of who) {
			expect(t('en', autonomyAnswererLabel[value])).toBe(en);
			expect(t('uk', autonomyAnswererLabel[value])).toBe(uk);
		}
	});
	it('the eleven default entries read in Ukrainian exactly as the spec table', () => {
		for (const row of specStopList) {
			const key = stopListEntryKey(row.en);
			expect(key).toBe(row.en);
			expect(t('uk', key as MessageKey)).toBe(row.uk);
		}
		expect(stopListEntryKey('Не чіпати продакшн')).toBeNull();
	});
	it('the Ask switch has its name in both languages', () => {
		expect(t('en', 'Ask (stop list)')).toBe('Ask');
		expect(t('uk', 'Ask (stop list)')).not.toBe('Ask');
	});
	it('record_decision has its verbs in both languages', () => {
		const call = { server: 'brigadir', tool: 'record_decision', args: {} };
		for (const state of ['running', 'done', 'failed'] as const) {
			const en = mcpVerb('en', call, state),
				uk = mcpVerb('uk', call, state);
			expect(en).toMatch(/decision/);
			expect(uk).not.toBe(en);
			expect(uk).toMatch(/рішення/);
		}
	});
});

// ── slice B: the host's answers, the return to the person, the worktree rule ──

/** A spec section on one line: the spec wraps sentences inside backticks. */
const flat = (id: string) => section(id).replace(/\s+/g, ' ');
const quoted = (id: string, pattern: RegExp) => {
	const match = pattern.exec(flat(id));
	expect(match, `${pattern} in #${id}`).not.toBeNull();
	return match![1]!;
};

describe('back to the person (spec/autonomy#decisions, spec/autonomy#rows)', () => {
	const specReasons = [
		...quoted('decisions', /`reason` one of ((?:`[a-z-]+`(?:, | or )?)+)/).matchAll(/`([a-z-]+)`/g),
	].map((match) => match[1]);
	it('the reasons are exactly those of the spec', () => {
		expect(specReasons).toHaveLength(6);
		expect([...autonomyReturnReasons]).toEqual(specReasons);
		for (const reason of specReasons) expect(isAutonomyReturnReason(reason)).toBe(true);
		expect(isAutonomyReturnReason('tired')).toBe(false);
		expect(isAutonomyReturnReason(undefined)).toBe(false);
	});
	const returned = {
		kind: 'autonomy.returned',
		point: 'plan',
		reason: 'no-plan-review',
		level: 'full',
	};
	it('autonomy.returned: {point, reason, level, ref?}; ref names what waits, never an agent record', () => {
		expect(isSessionEvent(returned)).toBe(true);
		expect(isSessionEvent({ ...returned, ref: { kind: 'plan', id: 'p1' } })).toBe(true);
		for (const reason of autonomyReturnReasons)
			expect(isSessionEvent({ ...returned, reason })).toBe(true);
		for (const patch of [
			{ point: null },
			{ point: 'nowhere' },
			{ reason: 'tired' },
			{ reason: undefined },
			{ level: undefined },
			{ level: 'max' },
			{ ref: { kind: 'decision', topic: 't', decision: 'd', reason: 'r' } },
			{ ref: { kind: 'plan' } },
			{ ref: null },
		])
			expect(isSessionEvent({ ...returned, ...patch }), JSON.stringify(patch)).toBe(false);
	});
	it('autonomy.decided gains an optional handover: true, never on the agent’s own record', () => {
		const decided = {
			kind: 'autonomy.decided',
			point: 'hire',
			by: 'host',
			level: 'full',
			summary: 'hired by Brigadir · 2 workers',
			ref: { kind: 'hire', id: 'h1' },
		};
		expect(isSessionEvent(decided)).toBe(true);
		expect(isSessionEvent({ ...decided, handover: true })).toBe(true);
		expect(isSessionEvent({ ...decided, handover: false })).toBe(false);
		expect(isSessionEvent({ ...decided, handover: 'yes' })).toBe(false);
		expect(
			isSessionEvent({
				...decided,
				point: null,
				by: 'agent',
				summary: 't',
				ref: { kind: 'decision', topic: 't', decision: 'd', reason: 'r' },
				handover: true,
			})
		).toBe(false);
	});
	it('question.resolved gains by: autonomy, and only that', () => {
		expect(
			isSessionEvent({ kind: 'question.resolved', id: 'q', answer: null, by: 'autonomy' })
		).toBe(true);
		expect(isSessionEvent({ kind: 'question.resolved', id: 'q', answer: null, by: 'person' })).toBe(
			false
		);
		expect(isSessionEvent({ kind: 'question.resolved', id: 'q', answer: null, by: 'agent' })).toBe(
			false
		);
	});
	it('workspace.move gains by: autonomy, like the person’s move with no hireId', () => {
		const move = { kind: 'workspace.move', id: 'm1', state: 'moving', repos: ['repo'] };
		expect(isSessionEvent({ ...move, by: 'person' })).toBe(true);
		expect(isSessionEvent({ ...move, by: 'autonomy' })).toBe(true);
		expect(isSessionEvent({ ...move, by: 'autonomy', hireId: 'h1' })).toBe(false);
		expect(isSessionEvent({ ...move, by: 'agent' })).toBe(false);
		expect(isSessionEvent({ ...move, hireId: 'h1' })).toBe(true);
	});
});

describe('the worktree rule (spec/autonomy#worktree)', () => {
	const custom = (pullRequest: AutonomyAnswerer) =>
		table((point) => (point === 'pullRequest' ? pullRequest : 'you'));
	it('Medium, Full, or a Custom table where pullRequest is Agent', () => {
		expect(autonomyNeedsWorktree('off', null)).toBe(false);
		expect(autonomyNeedsWorktree('light', null)).toBe(false);
		expect(autonomyNeedsWorktree('medium', null)).toBe(true);
		expect(autonomyNeedsWorktree('full', null)).toBe(true);
		expect(autonomyNeedsWorktree('custom', custom('agent'))).toBe(true);
		expect(autonomyNeedsWorktree('custom', custom('you'))).toBe(false);
		// Custom with no table yet runs as Off (spec/autonomy#data).
		expect(autonomyNeedsWorktree('custom', null)).toBe(false);
		// A preset reads its column whatever the Custom table holds.
		expect(autonomyNeedsWorktree('light', custom('agent'))).toBe(false);
		expect(autonomyNeedsWorktree('medium', custom('you'))).toBe(true);
	});
	it('the rule is the spec table’s pullRequest column: every preset that gives the pull request to the agent needs a worktree', () => {
		for (const row of specPoints.filter((item) => item.point === 'pullRequest'))
			for (const level of ['off', 'light', 'medium', 'full'] as const)
				expect(autonomyNeedsWorktree(level, null)).toBe(row[level] === 'agent');
	});
	it('a project without a Git repository has no Medium or Full', () => {
		for (const level of autonomyLevels) expect(autonomyLevelAllowed(level, null, true)).toBe(true);
		expect(autonomyLevelAllowed('off', null, false)).toBe(true);
		expect(autonomyLevelAllowed('light', null, false)).toBe(true);
		expect(autonomyLevelAllowed('medium', null, false)).toBe(false);
		expect(autonomyLevelAllowed('full', null, false)).toBe(false);
		expect(autonomyLevelAllowed('custom', custom('agent'), false)).toBe(false);
		expect(autonomyLevelAllowed('custom', custom('you'), false)).toBe(true);
	});
	it('the notice of a failed move, in English and Ukrainian', () => {
		const notice = quoted('worktree', /notice \(`([^`]+)`\)/);
		expect(notice).toBe('The task could not move into a worktree and runs at Light autonomy.');
		expect(t('en', notice as MessageKey)).toBe(notice);
		expect(t('uk', notice as MessageKey)).not.toBe(notice);
		expect(t('uk', notice as MessageKey)).toMatch(/worktree/);
	});
});

describe('what the host and the agent read (spec/autonomy#questions, #model, #gaps, #budget)', () => {
	it('ask_user at Full answers with the error of the spec', () => {
		const error = quoted('questions', /with the error `([^`]+)`/);
		expect(autonomyQuestionError('full')).toBe(error);
	});
	it('request_model without a model name answers with the error of the spec, naming the level', () => {
		const error = quoted('model', /returns `([^`]+)`/);
		expect(error).toContain('<level>');
		expect(autonomyModelError('medium')).toBe(error.replace('<level>', 'Medium'));
		expect(autonomyModelError('full')).toBe(error.replace('<level>', 'Full'));
	});
	it('the gaps go to the author under the decide-yourself sentence of the spec', () => {
		expect(autonomyGapsSentence).toBe(quoted('gaps', /instead of to the person: `([^`]+)`/));
		const text = autonomyGapsText([
			{ id: 'g1', text: 'No empty state for a client without orders', where: 'CRM-412 · Orders' },
			{ id: 'g2', text: 'No phone format for non-UA numbers' },
		]);
		expect(text.startsWith(autonomyGapsSentence)).toBe(true);
		const lines = text.split('\n');
		expect(lines.filter((line) => line.startsWith('- '))).toHaveLength(2);
		expect(text).toContain('g1');
		expect(text).toContain('CRM-412 · Orders');
		expect(text).toContain('No empty state for a client without orders');
		expect(text).toContain('g2');
		expect(text).toContain('No phone format for non-UA numbers');
	});
	it('the budget notice, in English and Ukrainian', () => {
		const notice = quoted('budget', /the `needs-you` notice `([^`]+)`/);
		expect(notice).toBe('The task stopped at its budget.');
		expect(t('en', notice as MessageKey)).toBe(notice);
		expect(t('uk', notice as MessageKey)).not.toBe(notice);
	});
});

describe('notices (spec/autonomy#worktree, spec/autonomy#budget)', () => {
	const kind = (event: Record<string, unknown>) => noticeKind(event as SessionEvent);
	it('the host lowering the level to Light needs the person; the person’s own change does not', () => {
		expect(
			kind({
				kind: 'autonomy.level',
				level: 'light',
				by: 'host',
				scope: 'task',
				reason: 'no-worktree',
			})
		).toBe('needs-you');
		expect(kind({ kind: 'autonomy.level', level: 'full', by: 'person', scope: 'task' })).toBeNull();
		expect(
			kind({ kind: 'autonomy.level', level: 'full', by: 'person', scope: 'global' })
		).toBeNull();
	});
	it('the task stopped at its budget, with a draft pull request or without one, needs the person', () => {
		const base = { kind: 'autonomy.decided', point: 'budget', by: 'host', level: 'full' };
		expect(
			kind({
				...base,
				summary: 'stopped at the budget · draft pull request #7',
				ref: { kind: 'pullRequest', id: '7' },
			})
		).toBe('needs-you');
		expect(
			kind({
				kind: 'autonomy.returned',
				point: 'budget',
				reason: 'no-pull-request',
				level: 'full',
				ref: { kind: 'budget', id: 'b1' },
			})
		).toBe('needs-you');
		// The answer `Finish turns, then stop` alone: the turns still run, nothing is published yet.
		expect(
			kind({ ...base, summary: 'Finish turns, then stop', ref: { kind: 'budget', id: 'b1' } })
		).toBeNull();
	});
	it('other decisions without the person do not call the person', () => {
		expect(
			kind({
				kind: 'autonomy.decided',
				point: 'plan',
				by: 'host',
				level: 'full',
				summary: 'plan approved by Brigadir · after the plan review',
				ref: { kind: 'plan', id: 'p1' },
			})
		).toBeNull();
		expect(
			kind({
				kind: 'autonomy.decided',
				point: 'hire',
				by: 'host',
				level: 'medium',
				summary: 'hired by Brigadir · 2 workers',
				ref: { kind: 'hire', id: 'h1' },
			})
		).toBeNull();
	});
});

describe('spec/autonomy#project-level', () => {
	const settings = withAutonomyDefaults({
		level: 'light',
		projects: { shop: 'full', broken: 'max' },
	});
	it('keeps the levels it knows and drops the rest', () => {
		expect(settings.projects).toEqual({ shop: 'full' });
		expect(isAutonomySettings(settings)).toBe(true);
		expect(withAutonomyDefaults({ level: 'light', projects: {} })).not.toHaveProperty('projects');
	});
	it('the task’s own level wins, then its project’s, then the global one', () => {
		const level = (projectId: string, autonomy: 'off' | null) =>
			taskAutonomyLevel({ id: 't', autonomy }, autonomyInProject(settings, projectId));
		expect(level('shop', null)).toBe('full');
		expect(level('shop', 'off')).toBe('off');
		expect(level('other', null)).toBe('light');
		expect(level('toString', null)).toBe('light');
	});
});
