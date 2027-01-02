import { describe, expect, it } from 'vitest';
import { ipcInvokeRows, ipcTable, type IpcMethod } from './ipc-channels';
import { defaultAppSettings } from './settings';
import {
	guardPhoneSettings,
	phoneCallRefusal,
	webCallRefusal,
	webChannels,
	webClientEvent,
	webClientRows,
	webEventAllowed,
	webSessionCommands,
	webTerminalCommands,
} from './web-channels';

const key = { projectId: 'p', id: 't' };
describe('the web class (spec/remote-access-and-mobile#phone-network)', () => {
	it('has an explicit decision for every row of the table, and none for a row that is not there', () => {
		expect(Object.keys(webChannels).sort()).toEqual(Object.keys(ipcTable).sort());
		for (const access of Object.values(webChannels))
			expect(['allow', 'deny', 'guarded', 'function']).toContain(
				typeof access === 'function' ? 'function' : access
			);
	});
	// spec/remote-access-and-mobile#phone-app: a menu or dialog of an allowed row's handler is the phone's to answer; remote access itself stays shut.
	const remoteUi = new Set(['remote:menu', 'remote:dialog', 'remote:ui-answer']);
	it('never lets a phone reach a forbidden row, a client-class one but the bots’, nor remote access itself', () => {
		for (const [method, row] of Object.entries(ipcTable) as [
			IpcMethod,
			(typeof ipcTable)[IpcMethod],
		][]) {
			const access = webChannels[method];
			if (
				(row.class === 'client' && !webClientRows.has(method)) ||
				('remote' in row && row.remote === 'forbidden') ||
				!('channel' in row)
			)
				expect([method, access]).toEqual([method, 'deny']);
			if ('channel' in row && row.channel.startsWith('remote:') && !remoteUi.has(row.channel))
				expect([method, access]).toEqual([method, 'deny']);
		}
	});
	it('lets the chat through and keeps the rest of the session commands', () => {
		for (const kind of webSessionCommands)
			expect(webCallRefusal('session:command', [key, { kind }])).toBeNull();
		expect(webSessionCommands.has('setOption')).toBe(true);
		for (const kind of ['shutdown', 'setScope', 'addScope', 'quickAsk', 'setMode'])
			expect(webCallRefusal('session:command', [key, { kind }])).toBe(
				'Not available from a phone.'
			);
	});
	it('reads the terminal, stops a command and never types or starts one', () => {
		for (const kind of webTerminalCommands)
			expect(webCallRefusal('terminal:command', [key, { kind, id: 'x' }])).toBeNull();
		for (const kind of [
			'input',
			'resize',
			'run',
			'create',
			// spec/remote-access-and-mobile#phone-task-tools: `list` starts a host on an idle task; the phone's tabs come from `commands:runs`.
			'list',
			'close',
			'clear',
			'close-consoles',
		])
			expect(webCallRefusal('terminal:command', [key, { kind, id: 'x' }])).toBe(
				'Not available from a phone.'
			);
	});
	it('lets a phone comment on lines, commit and push, not split commits', () => {
		for (const channel of [
			'review:read',
			'review:add',
			'review:edit',
			'review:resolve',
			'review:remove',
			'review:prepare',
			'commits:baskets',
			'forge:prepare-push',
			'forge:push',
		])
			expect([channel, webCallRefusal(channel, [])]).toEqual([channel, null]);
		for (const channel of ['commits:split', 'review:editor-add', 'review:remove-selection'])
			expect([channel, webCallRefusal(channel, [])]).toEqual([
				channel,
				'Not available from a phone.',
			]);
		const review = { kind: 'submitReview', text: 'x', review: { id: 'x', comments: [] } };
		expect(webCallRefusal('session:command', [key, review])).toBeNull();
		// A crew's batch is main's; a phone cannot pass for a reviewer.
		expect(webCallRefusal('session:command', [key, { ...review, crew: {} }])).toBe(
			'Not available from a phone.'
		);
		// The helper that writes the message is the machine's own choice.
		expect(webCallRefusal('commits:generate-basket', [key, 'r', 's', ['a']])).toBeNull();
		expect(webCallRefusal('commits:generate-basket', [key, 'r', 's', ['a'], {}])).toBe(
			'Not available from a phone.'
		);
	});
	it('allows what spec/remote-access-and-mobile#phone lists and refuses what it leaves out', () => {
		for (const channel of [
			'workspace:read',
			'session:read',
			'task:create',
			'changes:read',
			'prs:comment',
			'prs:submit',
			'prs:merge',
			'search:peek',
			'changes:file',
			'commands:runs',
			'archive:task',
			'quota:read',
			'tokens:spend',
			'settings:read',
			'attachment:upload',
		])
			expect([channel, webCallRefusal(channel, [])]).toEqual([channel, null]);
		for (const channel of [
			'files:save',
			'browser:command',
			'simulator:command',
			'code:complete',
			'templates:save-crew',
			'keep-awake:read',
			'settings:restart',
			'remote:enable',
			'remote:take-control',
			'commands:run',
			// spec/remote-access-and-mobile#phone-task-tools: the editor's lease is not the phone's; it reads with `search:peek`.
			'files:read',
		])
			expect([channel, webCallRefusal(channel, [])]).toEqual([
				channel,
				'Not available from a phone.',
			]);
		expect(webCallRefusal('no:such', [])).toBe('Invalid IPC request');
		expect(webEventAllowed('session:event')).toBe(true);
		expect(webEventAllowed('terminal:event')).toBe(true);
		expect(webEventAllowed('browser:screen')).toBe(false);
		expect(webEventAllowed('remote:status')).toBe(false);
		expect(webEventAllowed('remote:dialog')).toBe(true);
		expect(webEventAllowed('remote:menu')).toBe(true);
		expect(webEventAllowed('remote:files')).toBe(false);
		expect(webCallRefusal('remote:ui-answer', [1, null])).toBeNull();
		expect(webCallRefusal('board:move', [key, 'completed'])).toBeNull();
	});
	it('answers a proposed task on the phone: create or decline by its id, not the sheet (spec/tasks#agent-created-tasks)', () => {
		expect(webCallRefusal('proposal:create', [key, 'p1'])).toBeNull();
		expect(webCallRefusal('proposal:decline', [key, 'p1'])).toBeNull();
		expect(webCallRefusal('proposal:decline', [key, ''])).toBe('Not available from a phone.');
		expect(webCallRefusal('proposal:adopt', [key, 'p1', key])).toBe('Not available from a phone.');
		expect(webCallRefusal('proposal:draft', [key, 'p1', { projectId: 'p', draft: true }])).toBe(
			'Not available from a phone.'
		);
	});
	// spec/remote-access-and-mobile#phone-bots, spec/remote-access-and-mobile#phone-client-rows
	it('answers the bots and writes in their chats, and sets nothing up', () => {
		const ok: [string, unknown[]][] = [
			['bots:read', []],
			['bots:action', [{ kind: 'chat', id: 'scout' }]],
			['bots:action', [{ kind: 'pause', id: 'scout', paused: true }]],
			...['approve', 'dismiss', 'skip', 'catchUp'].map((op): [string, unknown[]] => [
				'bots:action',
				[{ kind: 'trigger', id: 'scout', trigger: 't', op, key: 'k' }],
			]),
			['brigadir:read', ['chat']],
			['brigadir:create', [null]],
			['brigadir:send', ['chat', 'Hello', []]],
			['brigadir:send', ['chat', 'Hello', ['0b1c2d3e-0000-4000-8000-000000000009']]],
			['brigadir:stop', ['chat']],
			['brigadir:coordinator', ['*']],
			['coordinator:look', ['*', []]],
			['coordinator:work', ['project']],
			['coordinator:last', []],
			['coordinator:summary', [[]]],
			...['reply', 'decline', 'start', 'cancel', 'joint'].map((action): [string, unknown[]] => [
				'brigadir:answer',
				['chat', 'card', action, 'x'],
			]),
		];
		for (const [channel, args] of ok)
			expect([channel, args, webCallRefusal(channel, args)]).toEqual([channel, args, null]);
		const no: [string, unknown[]][] = [
			...[
				{ kind: 'create', draft: {} },
				{ kind: 'update', id: 'scout', patch: {} },
				{ kind: 'delete', id: 'scout' },
				{ kind: 'notion', token: 'x' },
				{ kind: 'slack', id: 'scout', action: 'bot' },
				{ kind: 'trigger', id: 'scout', op: 'create', value: {} },
				{ kind: 'trigger', id: 'scout', trigger: 't', op: 'run' },
			].map((action): [string, unknown[]] => ['bots:action', [action]]),
			['brigadir:create', ['project']],
			['brigadir:answer', ['chat', 'card', 'apply', null]],
			['brigadir:answer', ['chat', 'card', 'secret', 'xoxb']],
		];
		for (const [channel, args] of no)
			expect([channel, args, webCallRefusal(channel, args)]).toEqual([
				channel,
				args,
				'Not available from a phone.',
			]);
		for (const channel of ['brigadir:undo', 'brigadir:open-link', 'brigadir:delete', 'memory:read'])
			expect(phoneCallRefusal(channel, [])).toMatch(/runs on the device/);
		expect(phoneCallRefusal('bots:read', [])).toBeNull();
		expect(phoneCallRefusal('remote:enable', [true])).toBe('Not available from a remote device.');
		expect(webClientEvent('brigadir:event')).toBe(true);
		expect(webClientEvent('bots:changed')).toBe(true);
		expect(webClientEvent('memory:changed')).toBe(false);
		for (const method of webClientRows) expect(ipcTable[method].class).toBe('client');
	});
	// spec/remote-access-and-mobile#phone-pr-list: the board moves a card to any column; main keeps `boardMove`'s rules.
	it('moves a board card to every column', () => {
		for (const column of ['backlog', 'progress', 'completed'])
			expect(webCallRefusal('board:move', [key, column])).toBeNull();
	});
	it('opens the main tree for a PR without a task and resolves a conflict only by the agent (spec/remote-access-and-mobile#phone-pr-list)', () => {
		const ref = { scopeId: 'scope', number: 7 };
		expect(webCallRefusal('main-tree:open', ['p'])).toBeNull();
		expect(webCallRefusal('prs:resolve-conflicts', [key, ref])).toBe('Not available from a phone.');
	});
	it('approves the workflows waiting on a PR from the phone, by the PR alone (spec/pull-requests-and-ci#approve-workflows)', () => {
		const ref = { scopeId: 'scope', number: 7 };
		expect(webCallRefusal('prs:approve-runs', [key, ref])).toBeNull();
		const row = ipcTable.approvePullRequestRuns;
		expect(row.validate([key, ref])).toBe(true);
		expect(row.validate([key, ref, 1])).toBe(false);
		expect(row.validate([key, { scopeId: 'scope' }])).toBe(false);
	});
	it('writes to the PR’s agent, asks it for a review or hands it the fixes, with no choice of its own (spec/remote-access-and-mobile#phone-pr-list)', () => {
		const ref = { scopeId: 'scope', number: 7 },
			opus = { provider: 'claude', model: 'opus', effort: null };
		for (const args of [
			['fix', true],
			['review', false],
			['ask', false, null, false, null, 'Is the queue right?'],
		])
			expect(webCallRefusal('prs:agent-task', [key, ref, ...args])).toBeNull();
		for (const args of [
			['review', true],
			['review', false, opus],
			['review', false, null, false, 'review'],
			['ask', false, opus, false, null, 'Is the queue right?'],
		])
			expect(webCallRefusal('prs:agent-task', [key, ref, ...args])).toBe(
				'Not available from a phone.'
			);
	});
	// Security review W2 (spec/remote-access-and-mobile#phone-task-tools): the rows a phone reaches take only what its screens send.
	it('keeps a review patch to its three fields: no drafts or other keys written into the PR draft file', () => {
		const ref = { scopeId: 'scope', number: 7 },
			row = ipcInvokeRows.get('prs:review-set')!;
		expect(row.validate([key, ref, { body: 'ok', event: 'APPROVE', sendComments: true }])).toBe(
			true
		);
		const draft = {
			path: '../../x',
			line: 1,
			side: 'RIGHT',
			body: 'b',
			replyTo: null,
			startLine: null,
		};
		expect(row.validate([key, ref, { body: 'ok', drafts: [draft] }])).toBe(false);
		expect(row.validate([key, ref, { last: { event: 'APPROVE', at: 'x' } }])).toBe(false);
	});
	it('lists and finds only the files the phone shows: no ignored ones, no link lookup', () => {
		expect(webCallRefusal('files:list', [key, null, false])).toBeNull();
		expect(webCallRefusal('files:list', [key, null, true])).toBe('Not available from a phone.');
		expect(webCallRefusal('files:search', [key, 'env', false])).toBeNull();
		expect(webCallRefusal('files:search', [key, 'env', false, true])).toBeNull();
		expect(webCallRefusal('files:search', [key, 'env', true])).toBe('Not available from a phone.');
		expect(webCallRefusal('files:links', [key, [{ text: '.env', literal: true }]])).toBe(
			'Not available from a phone.'
		);
	});
	it('changes only the notifications in a save', () => {
		const incoming = {
			...defaultAppSettings,
			accent: 'pink' as const,
			modules: { ...defaultAppSettings.modules, remoteAccess: false },
			notifications: { ...defaultAppSettings.notifications, mode: 'off' as const },
		};
		const saved = guardPhoneSettings(incoming, defaultAppSettings);
		expect(saved.notifications.mode).toBe('off');
		expect(saved.accent).toBe(defaultAppSettings.accent);
		expect(saved.modules).toEqual(defaultAppSettings.modules);
	});
});

describe('voice (spec/voice#voice-session: the phone has no voice)', () => {
	it('denies every voice row to the phone', () => {
		const voice = (Object.keys(ipcTable) as IpcMethod[]).filter((method) => {
			const row = ipcTable[method];
			return 'channel' in row && row.channel.startsWith('voice:');
		});
		expect(voice).toEqual(
			expect.arrayContaining([
				'onVoiceLevel',
				'onVoiceOpenNote',
				'onVoiceState',
				'readVoice',
				'onVoicePanelLayout',
				'onVoiceSample',
				'readVoiceOptions',
				'setVoicePlace',
				'voiceCard',
				'voiceCommand',
				'voicePanelDrag',
				'voicePanelPopover',
				'voiceSample',
			])
		);
		for (const method of voice) expect([method, webChannels[method]]).toEqual([method, 'deny']);
		for (const channel of [
			'voice:state',
			'voice:level',
			'voice:open-note',
			'voice:sample-state',
			'voice:panel-layout',
		])
			expect(webEventAllowed(channel)).toBe(false);
	});
});

describe('notes on the phone (spec/remote-access-and-mobile#phone-notes)', () => {
	const noteMethods = [
		'listNotes',
		'readNote',
		'searchNotes',
		'createNote',
		'writeNote',
		'setNoteProject',
		'deleteNote',
		'onNotesChanged',
	] as const;
	it('lets a phone read, search, create, write, move and delete notes, and follow their changes', () => {
		for (const method of noteMethods)
			expect([method, webChannels[method]]).toEqual([method, 'allow']);
		for (const channel of [
			'notes:list',
			'notes:read',
			'notes:search',
			'notes:create',
			'notes:write',
			'notes:set-project',
			'notes:delete',
		])
			expect([channel, webCallRefusal(channel, [])]).toEqual([channel, null]);
		expect(webEventAllowed('notes:changed')).toBe(true);
	});
	it('keeps the note chat, the note menus and tasks from a note on the computer', () => {
		for (const method of [
			'noteMenu',
			'readNoteChat',
			'sendNoteChat',
			'readNoteChatSlashCatalog',
			'attachNoteChatFile',
			'stopNoteChat',
			'undoNoteEdit',
			'onNoteChatEvent',
			'onVoiceOpenNote',
			'noteCopyMenu',
			'noteProjectMenu',
			'noteTaskProjectMenu',
			'attachNote',
			'linkNoteTask',
			'splitNote',
			'createNoteTasks',
		] as const satisfies readonly IpcMethod[])
			expect([method, webChannels[method]]).toEqual([method, 'deny']);
		for (const channel of [
			'notes:chat-read',
			'notes:chat-send',
			'notes:chat-stop',
			'notes:chat-undo',
			'notes:chat-slash',
			'notes:chat-attach-file',
			'notes:menu',
			'notes:task-project-menu',
			'notes:attach',
			'notes:link-task',
			'notes:split',
			'notes:create-tasks',
			'notes:copy-menu',
			'notes:project-menu',
		])
			expect([channel, webCallRefusal(channel, [])]).toEqual([
				channel,
				'Not available from a phone.',
			]);
		expect(webEventAllowed('notes:chat-event')).toBe(false);
	});
	it('still validates what a phone sends to the note rows', () => {
		const rows = (channel: string) => ipcInvokeRows.get(channel)!;
		expect(rows('notes:read').validate(['note-abc'])).toBe(true);
		expect(rows('notes:read').validate(['../x'])).toBe(false);
		expect(rows('notes:set-project').validate(['note-abc', null])).toBe(true);
		expect(rows('notes:set-project').validate(['note-abc', 'a b'])).toBe(false);
		expect(rows('notes:search').validate(['x'.repeat(257)])).toBe(false);
		expect(rows('notes:delete').validate(['settings'])).toBe(false);
	});
});

describe('to-dos and schedules on the phone (spec/remote-access-and-mobile#phone-todo, spec/remote-access-and-mobile#phone-schedules)', () => {
	const access = (methods: readonly IpcMethod[]) =>
		Object.fromEntries(methods.map((method) => [method, webChannels[method]]));
	const all = (methods: readonly IpcMethod[], value: 'allow' | 'deny') =>
		Object.fromEntries(methods.map((method) => [method, value]));
	it('lets a phone read, add, check, move and delete to-dos and their lists', () => {
		const methods = [
			'todoLists',
			'createTodoList',
			'renameTodoList',
			'setTodoListProject',
			'deleteTodoList',
			'addTodoItem',
			'updateTodoItem',
			'removeTodoItem',
			'restoreTodoItem',
			'moveTodoItemToList',
			'onTodoChanged',
		] as const satisfies readonly IpcMethod[];
		expect(access(methods)).toEqual(all(methods, 'allow'));
		expect(webCallRefusal('todo:update-item', [])).toBeNull();
		expect(webEventAllowed('todo:changed')).toBe(true);
	});
	it('keeps the order, the menus and the jump to a reminder on the computer', () => {
		const methods = [
			'placeTodoItem',
			'stepTodoItem',
			'onTodoOpen',
			'todoListMenu',
			'todoItemMenu',
			'todoProjectMenu',
			'todoListPickMenu',
		] as const satisfies readonly IpcMethod[];
		expect(access(methods)).toEqual(all(methods, 'deny'));
		expect(webEventAllowed('todo:open')).toBe(false);
	});
	it('lets a phone follow, run, pause and answer schedules, never make, edit or delete one', () => {
		const open = [
			'listSchedules',
			'readScheduleRuns',
			'setSchedulePaused',
			'runScheduleNow',
			'resolveScheduleMissed',
			'onSchedulesChanged',
		] as const satisfies readonly IpcMethod[];
		const shut = [
			'createSchedule',
			'editSchedule',
			'deleteSchedule',
		] as const satisfies readonly IpcMethod[];
		expect(access(open)).toEqual(all(open, 'allow'));
		expect(access(shut)).toEqual(all(shut, 'deny'));
		for (const channel of ['schedules:create', 'schedules:edit', 'schedules:delete'])
			expect([channel, webCallRefusal(channel, [])]).toEqual([
				channel,
				'Not available from a phone.',
			]);
		expect(webEventAllowed('schedules:changed')).toBe(true);
	});
	it('still validates what a phone sends', () => {
		const rows = (channel: string) => ipcInvokeRows.get(channel)!;
		expect(rows('todo:update-item').validate(['todo-abcd', 'item-abcd', { done: true }])).toBe(
			true
		);
		expect(rows('todo:update-item').validate(['../x', 'item-abcd', { done: true }])).toBe(false);
		expect(rows('todo:update-item').validate(['todo-abcd', 'item-abcd', { source: null }])).toBe(
			false
		);
	});
});
