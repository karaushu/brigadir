import { describe, expect, it } from 'vitest';
import {
	botNameTaken,
	botRequests,
	botWork,
	botNameValid,
	botPromptIntro,
	botStartedTasks,
	brigadirBot,
	brigadirBotId,
	clampBotPanelWidth,
	defaultBotPanel,
	isBotAction,
	isBotsState,
	parseBotActivity,
	readBot,
	type Bot,
	type BotActivity,
	type BotDraft,
	botLeave,
	dailyLimit,
} from './bots';
import { ipcTable, type IpcRow } from './ipc-channels';

const id = 'scout-1';
const saved = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
	schemaVersion: 1,
	id,
	name: 'Scout',
	icon: { kind: 'lucide', name: 'eye', color: 'teal', by: 'agent' },
	instructions: 'Watch CI.',
	template: 'ciWatcher',
	projects: ['p1', 'p2'],
	agent: { provider: 'claude', model: 'opus', effort: null },
	permissions: 'tasks',
	slack: { mode: 'own', handle: '@scout' },
	access: { people: ['U1'] },
	paused: true,
	collapsed: true,
	panel: { width: 420, open: false, tab: 'memory' },
	scheduledChecks: true,
	createdAt: '2026-12-15T10:00:00.000Z',
	...extra,
});
const draft = (extra: Partial<BotDraft> = {}): BotDraft => ({
	name: 'Scout',
	template: 'blank',
	instructions: '',
	icon: null,
	projects: [],
	agent: null,
	permissions: 'read',
	slack: 'brigadir',
	...extra,
});

describe('readBot (spec/bots#storage)', () => {
	it('reads a full bot.json as it was written, without schemaVersion', () => {
		const bot = readBot(saved(), id)!;
		expect(bot).toMatchObject({
			id,
			name: 'Scout',
			template: 'ciWatcher',
			projects: ['p1', 'p2'],
			permissions: 'tasks',
			slack: { mode: 'own', handle: '@scout' },
			access: { people: ['U1'] },
			paused: true,
			collapsed: true,
			panel: { width: 420, open: false, tab: 'memory' },
			scheduledChecks: true,
		});
		expect('schemaVersion' in bot).toBe(false);
	});
	it('refuses a file of another id, an invalid id or a bot without a valid name', () => {
		expect(readBot(saved(), 'other')).toBeNull();
		expect(readBot(saved({ id: '../x' }), '../x')).toBeNull();
		expect(readBot(saved({ name: '   ' }), id)).toBeNull();
		expect(readBot(saved({ name: 'x'.repeat(41) }), id)).toBeNull();
		expect(readBot(saved({ name: 5 }), id)).toBeNull();
		expect(readBot(null, id)).toBeNull();
		expect(readBot([], id)).toBeNull();
	});
	it('trims the name', () => {
		expect(readBot(saved({ name: '  Scout  ' }), id)!.name).toBe('Scout');
	});
	it('falls back field by field so one bad field never hides the bot', () => {
		const bot = readBot(
			saved({
				icon: { kind: 'repo', path: 'icon.png', image: 'x', color: 'blue' },
				iconPick: 'nope',
				instructions: 7,
				template: 'nonsense',
				projects: ['ok', '../bad'],
				agent: { provider: 'gemini', model: 'x', effort: null },
				permissions: 'admin',
				slack: { mode: 'other' },
				access: { people: 'U1' },
				paused: 'yes',
				collapsed: 1,
				panel: { width: 400, open: true, tab: 'nope' },
				scheduledChecks: 'true',
				settings: 'x',
				createdAt: 5,
			}),
			id
		)!;
		expect(bot).toEqual({
			id,
			name: 'Scout',
			icon: null,
			instructions: '',
			template: 'blank',
			projects: [],
			agent: null,
			permissions: 'read',
			slack: { mode: 'brigadir' },
			access: { people: [] },
			paused: false,
			collapsed: false,
			panel: defaultBotPanel(),
			scheduledChecks: false,
			createdAt: new Date(0).toISOString(),
		});
	});
	it('clamps a stored panel width into 320–500', () => {
		expect(
			readBot(saved({ panel: { width: 9000, open: true, tab: 'overview' } }), id)!.panel.width
		).toBe(500);
		expect(
			readBot(saved({ panel: { width: 10, open: true, tab: 'overview' } }), id)!.panel.width
		).toBe(320);
		expect(
			readBot(saved({ panel: { width: Infinity, open: true, tab: 'overview' } }), id)!.panel
		).toEqual(defaultBotPanel());
	});
	it('drops instructions longer than the limit', () => {
		expect(readBot(saved({ instructions: 'a'.repeat(8001) }), id)!.instructions).toBe('');
		expect(readBot(saved({ instructions: 'a'.repeat(8000) }), id)!.instructions).toHaveLength(8000);
	});
});

describe('brigadirBot (spec/bots#brigadir)', () => {
	it('is Brigadir with every project, the helmet and Can start tasks when nothing is saved', () => {
		const bot = brigadirBot(null);
		expect(bot).toMatchObject({
			id: brigadirBotId,
			name: 'Brigadir',
			icon: null,
			template: 'blank',
			projects: [],
			permissions: 'tasks',
			paused: false,
			collapsed: false,
			panel: defaultBotPanel(),
		});
		expect(brigadirBotId).toBe('brigadir');
	});
	it('keeps only its panel and fold state from disk; identity is always its own', () => {
		const disk = readBot(
			saved({
				id: 'brigadir',
				name: 'Renamed',
				icon: { kind: 'lucide', name: 'eye', color: 'teal', by: 'person' },
				projects: ['p1'],
				permissions: 'post',
				template: 'prReviewer',
			}),
			'brigadir'
		)!;
		const bot = brigadirBot(disk);
		expect(bot).toMatchObject({
			id: 'brigadir',
			name: 'Brigadir',
			icon: null,
			projects: [],
			permissions: 'tasks',
			template: 'blank',
			collapsed: true,
			paused: true,
			panel: { width: 420, open: false, tab: 'memory' },
		});
	});
});

describe('bot names (spec/bots#bot-settings)', () => {
	it('are required, trimmed and at most 40 characters', () => {
		expect(botNameValid('Scout')).toBe(true);
		expect(botNameValid('  Scout  ')).toBe(true);
		expect(botNameValid('')).toBe(false);
		expect(botNameValid('   ')).toBe(false);
		expect(botNameValid('x'.repeat(40))).toBe(true);
		expect(botNameValid('x'.repeat(41))).toBe(false);
		expect(botNameValid(`  ${'x'.repeat(40)}  `)).toBe(true);
	});
	it('are unique without regard to case or surrounding spaces, in both scripts', () => {
		const bots = [
			{ id: 'brigadir', name: 'Brigadir' },
			{ id: 'b', name: 'Бригадир' },
			{ id: 's', name: 'Scout' },
		];
		expect(botNameTaken('scout', bots)).toBe(true);
		expect(botNameTaken('  SCOUT ', bots)).toBe(true);
		expect(botNameTaken('BRIGADIR', bots)).toBe(true);
		expect(botNameTaken('бригадир', bots)).toBe(true);
		expect(botNameTaken('Scout 2', bots)).toBe(false);
		// A bot keeps its own name in another case.
		expect(botNameTaken('SCOUT', bots, 's')).toBe(false);
		expect(botNameTaken('Scout', bots, 'other')).toBe(true);
	});
});

describe('clampBotPanelWidth (spec/bots#main-area)', () => {
	it('keeps the panel within 320–500 and rounds to whole pixels', () => {
		expect(clampBotPanelWidth(100)).toBe(320);
		expect(clampBotPanelWidth(320)).toBe(320);
		expect(clampBotPanelWidth(400.6)).toBe(401);
		expect(clampBotPanelWidth(500)).toBe(500);
		expect(clampBotPanelWidth(10_000)).toBe(500);
		expect(defaultBotPanel()).toEqual({ width: 400, open: true, tab: 'overview' });
	});
});

describe('isBotAction (spec/bots#storage, the bots:action validator)', () => {
	const png = new Uint8Array([1, 2, 3]);
	it('accepts each kind with its fields', () => {
		for (const action of [
			{ kind: 'create', draft: draft() },
			{
				kind: 'create',
				draft: draft({
					icon: { kind: 'lucide', name: 'eye', color: 'teal', by: 'agent' },
					projects: ['p1'],
					agent: { provider: 'codex', model: 'gpt', effort: 'high' },
					permissions: 'post',
					slack: 'own',
					template: 'prReviewer',
				}),
			},
			{ kind: 'update', id, patch: {} },
			{
				kind: 'update',
				id,
				patch: { name: 'Other', permissions: 'tasks', slack: 'own', icon: null },
			},
			{ kind: 'duplicate', id },
			{ kind: 'delete', id },
			{ kind: 'chat', id },
			{ kind: 'iconPick', id },
			{ kind: 'iconReadImage', id },
			{ kind: 'pause', id, paused: true },
			{ kind: 'collapse', id, collapsed: false },
			{ kind: 'collapse', id: null, collapsed: true },
			{ kind: 'panel', id, panel: {} },
			{ kind: 'panel', id, panel: { width: 450, open: false, tab: 'settings' } },
			{ kind: 'move', id, index: 0 },
			{ kind: 'move', id, index: 3 },
			{ kind: 'iconImage', id, png },
			{ kind: 'iconGenerate', id, hint: 'a lighthouse' },
			{ kind: 'iconImage', id, png, by: 'agent' },
			{ kind: 'iconImage', id, png, by: 'person' },
			{ kind: 'iconDraw', name: 'Scout', instructions: 'Watch CI.', hint: 'a lighthouse' },
			{ kind: 'iconDraw', name: '', instructions: '', hint: '' },
			{
				kind: 'iconDraw',
				name: 'x'.repeat(40),
				instructions: 'a'.repeat(8000),
				hint: 'x'.repeat(400),
			},
		])
			expect([action, isBotAction(action)]).toEqual([action, true]);
	});
	it('refuses malformed actions', () => {
		for (const action of [
			null,
			'create',
			{ kind: 'nonsense', id },
			{ kind: 'create', draft: draft({ name: '   ' }) },
			{ kind: 'create', draft: draft({ name: 'x'.repeat(41) }) },
			{ kind: 'create', draft: draft({ template: 'nope' as never }) },
			{ kind: 'create', draft: draft({ permissions: 'admin' as never }) },
			{ kind: 'create', draft: draft({ slack: 'both' as never }) },
			{ kind: 'create', draft: draft({ projects: ['../x'] }) },
			{
				kind: 'create',
				draft: draft({ icon: { kind: 'repo', path: 'a.png', image: 'x', color: 'blue' } as never }),
			},
			{ kind: 'create', draft: draft({ instructions: 'a'.repeat(8001) }) },
			{ kind: 'update', id: '../x', patch: {} },
			{ kind: 'update', id, patch: { paused: true } },
			{ kind: 'update', id, patch: { name: '  ' } },
			{ kind: 'update', id, patch: { permissions: 'root' } },
			{ kind: 'update', id, patch: null },
			{ kind: 'delete' },
			{ kind: 'delete', id: '' },
			{ kind: 'pause', id, paused: 'yes' },
			{ kind: 'collapse', id: undefined, collapsed: true },
			{ kind: 'collapse', id, collapsed: 1 },
			{ kind: 'panel', id, panel: { width: Number.NaN } },
			{ kind: 'panel', id, panel: { width: '400' } },
			{ kind: 'panel', id, panel: { tab: 'history' } },
			{ kind: 'panel', id, panel: { open: 'no' } },
			{ kind: 'move', id, index: -1 },
			{ kind: 'move', id, index: 1.5 },
			{ kind: 'iconImage', id, png: [1, 2, 3] },
			{ kind: 'iconImage', id, png: new Uint8Array(8 * 1024 * 1024 + 1) },
			{ kind: 'iconGenerate', id, hint: 'x'.repeat(401) },
			{ kind: 'iconGenerate', id, hint: 'a\0b' },
			{ kind: 'iconImage', id, png, by: 'robot' },
			{ kind: 'iconImage', id, png, by: null },
			{ kind: 'iconDraw', instructions: 'Watch CI.', hint: '' },
			{ kind: 'iconDraw', name: 'Scout', hint: '' },
			{ kind: 'iconDraw', name: 'Scout', instructions: 'Watch CI.' },
			{ kind: 'iconDraw', name: 'x'.repeat(41), instructions: '', hint: '' },
			{ kind: 'iconDraw', name: 'Scout', instructions: 'a'.repeat(8001), hint: '' },
			{ kind: 'iconDraw', name: 'Scout', instructions: '', hint: 'x'.repeat(401) },
			{ kind: 'iconDraw', name: 'Sc\0out', instructions: '', hint: '' },
			{ kind: 'iconDraw', name: 'Scout', instructions: 'a\0b', hint: '' },
			{ kind: 'iconDraw', name: 'Scout', instructions: '', hint: 'a\0b' },
			{ kind: 'iconDraw', name: 1, instructions: '', hint: '' },
		])
			expect([action, isBotAction(action)]).toEqual([action, false]);
	});
});

describe('the bots IPC rows (spec/bots#storage)', () => {
	const check = (method: keyof typeof ipcTable, args: unknown[]) => {
		const row = ipcTable[method] as IpcRow;
		return row.kind === 'invoke' ? row.validate(args) : false;
	};
	it('are client rows on bots: channels', () => {
		const rows = {
			readBots: ['invoke', 'bots:read'],
			botAction: ['invoke', 'bots:action'],
			botMenu: ['invoke', 'bots:menu'],
			onBotsChanged: ['subscribe', 'bots:changed'],
		} as const;
		for (const [method, [kind, channel]] of Object.entries(rows)) {
			const row = ipcTable[method as keyof typeof ipcTable] as IpcRow;
			expect([method, row.kind, row.class, 'channel' in row ? row.channel : null]).toEqual([
				method,
				kind,
				'client',
				channel,
			]);
		}
	});
	it('validate their arguments', () => {
		expect(check('readBots', [])).toBe(true);
		expect(check('botAction', [{ kind: 'visit', id, at: Date.now() }])).toBe(true);
		expect(check('botAction', [{ kind: 'visit', id, count: 10 }])).toBe(false);
		expect(check('botAction', [{ kind: 'activity', id, before: Date.now() }])).toBe(true);
		expect(check('botAction', [{ kind: 'activity', id, before: Infinity }])).toBe(false);
		expect(check('readBots', [1])).toBe(false);
		expect(check('botAction', [{ kind: 'delete', id }])).toBe(true);
		expect(check('botAction', [{ kind: 'delete', id }, 1])).toBe(false);
		expect(check('botAction', [{ kind: 'delete', id: '../x' }])).toBe(false);
		expect(check('botMenu', [id])).toBe(true);
		expect(check('botMenu', ['../x'])).toBe(false);
		expect(check('botMenu', [])).toBe(false);
	});
});

describe('isBotsState', () => {
	const meta = {
		id: 'chat-0001',
		title: 'Release',
		createdAt: '2026-12-15T10:00:00Z',
		updatedAt: '2026-12-15T10:00:00Z',
		archived: false,
	};
	const view = (extra: Record<string, unknown> = {}) => ({
		bot: brigadirBot(null),
		chats: [meta],
		archived: [],
		activity: [],
		...extra,
	});
	it('accepts the views main sends', () => {
		expect(isBotsState({ bots: [] })).toBe(true);
		expect(isBotsState({ bots: [view(), view({ bot: readBot(saved(), id) })] })).toBe(true);
	});
	it('refuses a view with a broken bot or chat', () => {
		expect(isBotsState(null)).toBe(false);
		expect(isBotsState({ bots: 'x' })).toBe(false);
		expect(isBotsState({ bots: [view({ bot: { ...brigadirBot(null), name: '' } })] })).toBe(false);
		expect(isBotsState({ bots: [view({ bot: null })] })).toBe(false);
		expect(isBotsState({ bots: [view({ chats: [{ ...meta, id: 'X' }] })] })).toBe(false);
		expect(isBotsState({ bots: [view({ chats: null })] })).toBe(false);
	});
});

describe('bot activity (spec/bots#activity)', () => {
	const entry = (at: string, extra: Partial<BotActivity> = {}): BotActivity => ({
		at,
		kind: 'replied',
		source: 'chat',
		outcome: `Replied at ${at}`,
		...extra,
	});
	it('reads activity.jsonl newest first and skips broken or foreign lines', () => {
		const lines = [
			JSON.stringify(entry('1')),
			'{"torn',
			JSON.stringify({ ...entry('2'), kind: 'exploded' }),
			JSON.stringify({ ...entry('3'), source: 5 }),
			'',
			JSON.stringify(entry('4', { kind: 'started-task', task: { projectId: 'p1', id: 't1' } })),
			JSON.stringify({ ...entry('5'), task: { projectId: '../x', id: 't1' } }),
			JSON.stringify(entry('6', { destination: '#ci', trigger: 'tr-1', chat: 'chat-1' })),
			'{"at":"7"',
		];
		expect(parseBotActivity(lines.join('\n')).map((item) => item.at)).toEqual(['6', '4', '1']);
		expect(parseBotActivity('')).toEqual([]);
	});
	it('accepts every kind of the spec', () => {
		for (const kind of [
			'posted',
			'started-task',
			'replied',
			'handed-over',
			'checked',
			'skipped',
			'failed',
			'remembered',
		] as const)
			expect(parseBotActivity(JSON.stringify(entry('1', { kind }))).length).toBe(1);
	});
	it('lists the tasks a bot started, newest first, each once', () => {
		const task = (taskId: string) => ({ projectId: 'p1', id: taskId });
		const activity = [
			entry('5', { kind: 'started-task', task: task('t3') }),
			entry('4', { kind: 'replied', task: task('t9') }),
			entry('3', { kind: 'started-task', task: task('t1') }),
			entry('2', { kind: 'started-task' }),
			entry('1', { kind: 'started-task', task: task('t3') }),
		];
		expect(botStartedTasks(activity)).toEqual([task('t3'), task('t1')]);
		expect(botStartedTasks([])).toEqual([]);
	});
});

describe('botPromptIntro (spec/bots#agent, rule 12)', () => {
	const bot = (extra: Partial<Pick<Bot, 'name' | 'instructions' | 'permissions'>> = {}) =>
		botPromptIntro({ name: 'Scout', instructions: '', permissions: 'read', ...extra });
	it('names the bot and says it never edits code or changes Brigadir', () => {
		const text = bot();
		expect(text.startsWith('You are Scout, a bot in Brigadir')).toBe(true);
		expect(text).toContain('You never edit code yourself');
		expect(text).toContain("You cannot change Brigadir's settings.");
	});
	it('quotes the instructions trimmed, or says there are none', () => {
		expect(bot({ instructions: '  Review every PR.\n' })).toContain(
			"Your instructions, in the person's words:\nReview every PR."
		);
		expect(bot({ instructions: '   ' })).toContain('You have no instructions yet');
		expect(bot({ instructions: 'Review' })).not.toContain('You have no instructions yet');
	});
	it('words what each permission level allows', () => {
		const read = bot({ permissions: 'read' });
		expect(read).toContain('create_task is not allowed');
		expect(read).toContain('change what you may do on your Trust tab');
		const tasks = bot({ permissions: 'tasks' });
		expect(tasks).toContain('You may start tasks in your projects with create_task');
		expect(tasks).toContain('Ask before posting to Slack.');
		expect(tasks).not.toContain('not allowed');
		const post = bot({ permissions: 'post' });
		expect(post).toContain('post to your Slack channels');
		expect(post).not.toContain('Ask before posting');
		expect(post).not.toContain('not allowed');
	});
	it('is English whatever the instructions are written in, apart from the quoted words', () => {
		const text = bot({ instructions: 'Перевіряй PR.' });
		expect(text.replace('Перевіряй PR.', '')).not.toMatch(/[А-яЇїІіЄєҐґ]/);
	});
});

it('counts distinct live requests newest first across bots', () => {
	const question = {
		kind: 'question' as const,
		id: 'q',
		chat: 'c',
		at: '2026-01-01',
		title: 'Where?',
	};
	const view = {
		bot: brigadirBot(null),
		chats: [],
		archived: [],
		activity: [],
		requests: [question],
	};
	const next = { ...question, id: 'p', at: '2026-01-02' };
	expect(
		botRequests([view, { ...view, requests: [question, next] }]).map((row) => row.request.id)
	).toEqual(['p', 'q']);
	expect(botRequests([{ ...view, requests: [] }])).toEqual([]);
});
it('separates active tasks from waiting and drops closed and person-blocked tasks', () => {
	const tasks = (
		['working', 'queued', 'rate-limited', 'done', 'completed', 'needs-you', 'failed'] as const
	).map((status) => ({
		id: status,
		projectId: 'p',
		status,
		title: status,
		startedBy: { bot: 'brigadir' },
	})) as import('./workspace').AgentTask[];
	const view = {
		bot: brigadirBot(null),
		chats: [],
		archived: [],
		activity: tasks.map((task) => ({
			kind: 'started-task' as const,
			at: '2026-01-01',
			task,
			source: 'chat',
			outcome: task.title,
		})),
	};
	expect(botWork([view, view], tasks).map((row) => [row.task.status, row.waiting])).toEqual([
		['working', false],
		['queued', true],
		['rate-limited', true],
	]);
});

describe('trust (spec/bots#trust)', () => {
	const scout = { ...brigadirBot(null), id: 'scout', name: 'Scout' };
	it('takes the level’s leave unless the action has its own', () => {
		expect(botLeave({ permissions: 'tasks' }, 'dms')).toBe('ask');
		expect(botLeave({ permissions: 'read' }, 'tasks')).toBe('never');
		expect(botLeave({ permissions: 'post', trust: { posts: 'ask' } }, 'posts')).toBe('ask');
	});
	it('drops a broken trust or limit instead of the bot, and never reads it as wider', () => {
		const read = (extra: object) => readBot({ ...scout, ...extra }, 'scout')!;
		expect(read({ trust: { posts: 'always' } }).trust).toBeUndefined();
		expect(read({ trust: { steer: 'ask' } }).trust).toBeUndefined();
		expect(dailyLimit(read({ limits: { posts: -1 } }), 'posts')).toBe(50);
		expect(dailyLimit(read({ limits: { posts: null } }), 'posts')).toBeNull();
		expect(read({ trust: { posts: 'auto' }, limits: { tasks: 0 } })).toMatchObject({
			trust: { posts: 'auto' },
			limits: { tasks: 0 },
		});
	});
	it('validates the actions of the tab', () => {
		const patch = (value: object) => isBotAction({ kind: 'update', id: 'scout', patch: value });
		expect(patch({ trust: { dms: 'never' }, limits: { posts: 5 } })).toBe(true);
		expect(patch({ trust: { merge: 'auto' } })).toBe(false);
		expect(patch({ limits: { posts: 1.5 } })).toBe(false);
		expect(isBotAction({ kind: 'stopAll', stop: true })).toBe(true);
		expect(isBotAction({ kind: 'stopAll' })).toBe(false);
	});
});
