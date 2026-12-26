import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
vi.mock('electron', () => ({
	app: { getLocale: () => 'en' },
	clipboard: { writeText: () => {} },
	Menu: { buildFromTemplate: () => ({ popup: () => {} }) },
	dialog: { showMessageBox: async () => ({ response: 1 }) },
	shell: { trashItem: async () => {}, showItemInFolder: () => {} },
}));
import { SessionStore } from '@brigadir/persistence';
import {
	isNativeMenuItem,
	presetTable,
	type AutonomyLevel,
	type AutonomySettings,
	type AutonomyTable,
	type Locale,
	type NativeMenuItem,
	type TaskKey,
	type TaskLaunch,
} from '@brigadir/core';
import { SidebarMenus } from './sidebar-menu';
import type { Client } from './clients';

const local: Client = {
	id: 'local',
	local: true,
	send: () => false,
	owns: () => false,
	window: () => ({}) as never,
};
const roots: string[] = [];
afterEach(async () => {
	for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});
const rootScope = { id: '0123456789abcdef', name: '.', selected: true };
const nestedScope = { id: 'fedcba9876543210', name: 'packages/app', selected: true };
const launch = (scopes: TaskLaunch['scopes']): TaskLaunch => ({
	isolation: 'in-place',
	branch: '',
	baseRef: 'main',
	setupCommand: '',
	scopes,
});

/** A task menu over a real store; the native menu is a fake that records its items and answers `answer`. */
async function setup({
	global = { level: 'off', custom: null } as Pick<
		AutonomySettings,
		'level' | 'custom' | 'projects'
	>,
	locale = 'en' as Locale,
} = {}) {
	const root = await mkdtemp(join(tmpdir(), 'brigadir-autonomy-menu-'));
	roots.push(root);
	const folder = join(root, 'project');
	await mkdir(folder);
	const store = await SessionStore.at(join(root, 'data')),
		project = await store.addProject(folder);
	const shown: NativeMenuItem[][] = [];
	let answer: string | null = null;
	const ui = {
		menu: async (_client: Client, items: NativeMenuItem[]) => {
			shown.push(items);
			return answer;
		},
	};
	const menus = new SidebarMenus(
		store.root,
		ui as never,
		{ activity: async () => ({ connected: false, started: true }) } as never,
		{} as never,
		{} as never,
		{ isQueued: () => false } as never,
		async () => {},
		() => locale
	);
	const set = vi.fn(
		async (_key: TaskKey | { projectId: string }, _level: AutonomyLevel | null) => {}
	);
	menus.autonomy = { settings: () => global, set };
	const task = async (
		patch: Record<string, unknown> = {},
		scopes: TaskLaunch['scopes'] = [rootScope],
		transport: 'gui' | 'terminal' = 'gui'
	) => {
		const created = await store.createTask(
			project.id,
			'Task',
			'claude',
			transport,
			'Task',
			'queued',
			launch(scopes)
		);
		if (Object.keys(patch).length) await store.updateTask(created, patch as never);
		return { projectId: project.id, id: created.id } as TaskKey;
	};
	/** Opens the task menu and answers it; returns the items shown and what the menu returned. */
	const open = async (key: TaskKey, pick: string | null = null) => {
		answer = pick;
		const result = await menus.task(key, local);
		return { items: shown.at(-1)!, result };
	};
	const openProject = async (pick: string | null = null) => {
		answer = pick;
		await menus.project(project.id, local);
		return shown.at(-1)!;
	};
	return { store, project, folder, menus, set, task, open, openProject };
}
const autonomyItem = (items: NativeMenuItem[]) => items.find((item) => item?.id === 'autonomy');
const submenu = (items: NativeMenuItem[]) => autonomyItem(items)!.submenu!;

describe('the task menu’s Autonomy (spec/autonomy#task-level, spec/sidebar#task-menu)', () => {
	it('stands in the Board group after `Move to a worktree`, before `Stop`, with the gauge', async () => {
		const { task, open } = await setup();
		const { items } = await open(await task());
		const item = autonomyItem(items)!;
		expect(item.label).toBe('Autonomy');
		expect(item.icon).toBe('gauge');
		const ids = items.map((entry) => entry?.id ?? null);
		const at = ids.indexOf('autonomy');
		expect(ids.slice(0, at)).toContain('copy');
		// Nothing but Board items between `Copy task title` and Autonomy: no separator.
		expect(ids.slice(ids.indexOf('copy'), at)).not.toContain(null);
		const after = ids.slice(at + 1);
		expect(after.indexOf(null)).toBeGreaterThanOrEqual(0);
		if (after.includes('stop')) expect(after.indexOf('stop')).toBeLessThan(after.indexOf(null));
	});
	it('lists `As in Settings · <level>`, then the presets, as one radio group with no separator', async () => {
		const { task, open } = await setup({ global: { level: 'medium', custom: null } });
		const items = submenu((await open(await task())).items);
		// Electron makes each run of radio items between separators a group of its own and checks one in each.
		expect(items).not.toContain(null);
		expect(items.map((item) => item && item.label)).toEqual([
			'As in Settings · Medium',
			'Off',
			'Light',
			'Medium',
			'Full',
		]);
		expect(items.map((item) => item && item.id)).toEqual([
			'autonomy:settings',
			'autonomy:off',
			'autonomy:light',
			'autonomy:medium',
			'autonomy:full',
		]);
	});
	it('the levels are radio items: one of several choices, every item that can be checked (spec/autonomy#task-level)', async () => {
		const custom: AutonomyTable = { ...presetTable('off'), plan: 'host' };
		const { task, open } = await setup({ global: { level: 'custom', custom } });
		const { items } = await open(await task({ autonomy: 'full' }));
		const levels = submenu(items).filter((item) => item !== null);
		expect(levels).toHaveLength(6);
		for (const item of levels) {
			expect(item!.radio, item!.id).toBe(true);
			expect(typeof item!.checked).toBe('boolean');
		}
		// A radio menu passes the menu's own validation (a device draws the same menu).
		expect(isNativeMenuItem(autonomyItem(items))).toBe(true);
	});
	it('lists Custom once the table exists', async () => {
		const custom: AutonomyTable = { ...presetTable('off'), plan: 'host' };
		const { task, open } = await setup({ global: { level: 'custom', custom } });
		const items = submenu((await open(await task())).items);
		expect(items[0]!.label).toBe('As in Settings · Custom');
		expect(items.map((item) => item && item.id).at(-1)).toBe('autonomy:custom');
		expect(items.at(-1)!.label).toBe('Custom');
	});
	it('names Custom with no table as Off', async () => {
		const { task, open } = await setup({ global: { level: 'custom', custom: null } });
		const items = submenu((await open(await task())).items);
		expect(items[0]!.label).toBe('As in Settings · Off');
		expect(items.map((item) => item && item.id)).not.toContain('autonomy:custom');
	});
	it('checks the task’s own level, or `As in Settings` when it follows the global one', async () => {
		const { task, open } = await setup({ global: { level: 'light', custom: null } });
		const follows = submenu((await open(await task())).items);
		expect(follows.filter((item) => item?.checked).map((item) => item!.id)).toEqual([
			'autonomy:settings',
		]);
		const own = submenu((await open(await task({ autonomy: 'full' }))).items);
		expect(own.filter((item) => item?.checked).map((item) => item!.id)).toEqual(['autonomy:full']);
		// Light is both the global level and on offer: only the task's own choice is checked.
		const same = submenu((await open(await task({ autonomy: 'light' }))).items);
		expect(same.filter((item) => item?.checked).map((item) => item!.id)).toEqual([
			'autonomy:light',
		]);
	});
	it('in Ukrainian', async () => {
		const { task, open } = await setup({ global: { level: 'full', custom: null }, locale: 'uk' });
		const { items } = await open(await task());
		expect(autonomyItem(items)!.label).toBe('Автономність');
		expect(submenu(items).map((item) => item && item.label)).toEqual([
			'Як у налаштуваннях · Повний',
			'Вимкнено',
			'Легкий',
			'Середній',
			'Повний',
		]);
	});

	it('without a git repository Medium and Full are disabled with the reason (spec/autonomy#worktree)', async () => {
		const { task, open } = await setup();
		const items = submenu((await open(await task({}, [nestedScope]))).items);
		const byId = Object.fromEntries(items.filter(Boolean).map((item) => [item!.id, item!]));
		for (const id of ['autonomy:medium', 'autonomy:full']) {
			expect(byId[id]!.enabled).toBe(false);
			expect(byId[id]!.sublabel).toBe('Needs a Git repository.');
		}
		for (const id of ['autonomy:settings', 'autonomy:off', 'autonomy:light'])
			expect(byId[id]!.enabled ?? true).toBe(true);
	});
	it('without a git repository a Custom table whose pull request is the agent’s is disabled too', async () => {
		const agentPr: AutonomyTable = { ...presetTable('off'), pullRequest: 'agent' };
		const { task, open } = await setup({ global: { level: 'off', custom: agentPr } });
		const items = submenu((await open(await task({}, []))).items);
		const custom = items.find((item) => item?.id === 'autonomy:custom')!;
		expect(custom.enabled).toBe(false);
		expect(custom.sublabel).toBe('Needs a Git repository.');
		const personPr: AutonomyTable = { ...presetTable('off'), plan: 'host' };
		const other = await setup({ global: { level: 'off', custom: personPr } });
		const fine = submenu((await other.open(await other.task({}, []))).items).find(
			(item) => item?.id === 'autonomy:custom'
		)!;
		expect(fine.enabled ?? true).toBe(true);
	});
	it('with a git repository every level is enabled', async () => {
		const { task, open } = await setup();
		const items = submenu((await open(await task())).items);
		expect(items.filter(Boolean).every((item) => item!.enabled ?? true)).toBe(true);
	});

	it('a pick sets the task’s own level; `As in Settings` sets null', async () => {
		const { task, open, set } = await setup();
		const key = await task();
		expect((await open(key, 'autonomy:full')).result).toBeNull();
		expect(set).toHaveBeenLastCalledWith(key, 'full');
		await open(key, 'autonomy:settings');
		expect(set).toHaveBeenLastCalledWith(key, null);
		expect(set).toHaveBeenCalledTimes(2);
	});
	it('a CLI task and a crew member have no Autonomy item (spec/autonomy#levels)', async () => {
		const { task, open } = await setup();
		expect(
			autonomyItem((await open(await task({}, [rootScope], 'terminal'))).items)
		).toBeUndefined();
		const lead = await task();
		expect(
			autonomyItem(
				(
					await open(
						await task({ crewTaskId: lead.id, crewNodeId: 'node-1', parentTaskId: lead.id })
					)
				).items
			)
		).toBeUndefined();
	});
});

describe('the project menu’s Autonomy (spec/autonomy#project-level)', () => {
	it('names the global level first and checks the project’s own; without git Medium and Full are disabled', async () => {
		const { project, menus, openProject, set, task, open } = await setup();
		menus.autonomy = {
			settings: () => ({ level: 'off', custom: null, projects: { [project.id]: 'light' } }),
			set,
		};
		const items = submenu(await openProject('autonomy:settings'));
		expect(items[0]!.label).toBe('As for all projects · Off');
		expect(items.filter((item) => item?.checked).map((item) => item!.id)).toEqual([
			'autonomy:light',
		]);
		expect(items.filter((item) => item?.enabled === false).map((item) => item!.id)).toEqual([
			'autonomy:medium',
			'autonomy:full',
		]);
		expect(set).toHaveBeenCalledWith({ projectId: project.id }, null);
		// A task of the project names the level it gets from it.
		expect(submenu((await open(await task())).items)[0]!.label).toBe('As in Settings · Light');
	});
	it('a project with git takes any level', async () => {
		const { project, folder, openProject, set } = await setup();
		await mkdir(join(folder, '.git'));
		await openProject('autonomy:full');
		expect(set).toHaveBeenCalledWith({ projectId: project.id }, 'full');
	});
});
