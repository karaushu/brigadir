import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import {
	defaultAppSettings,
	t,
	type AgentTask,
	type AutonomyLevel,
	type AutonomyTable,
	type LaunchSettings,
	type Schedule,
	type TaskLaunch,
} from '@brigadir/core';
import { Popup, Segments } from './ui/Controls';
import { AutonomyPopup } from './AutonomyPopup';
import { ComposerIsland } from './ui/ComposerIsland';
import { NewTask } from './NewTask';
import { scheduleDraft } from './schedule-save';

/**
 * spec/autonomy#worktree, spec/autonomy#task-level: the New task page's `Autonomy` group and the `Isolation` it switches. NewTask is called
 * as a plain function with a small hooks harness in place of React's (the vitest environment has no DOM), as autonomy-components.test.tsx
 * does; the bridge answers the sheet's reads.
 */
const hooks = vi.hoisted(() => {
	type Slots = {
		state: unknown[];
		deps: (readonly unknown[] | undefined)[];
		cleanups: unknown[];
		refs: { current: unknown }[];
		s: number;
		e: number;
		r: number;
	};
	const fresh = (): Slots => ({ state: [], deps: [], cleanups: [], refs: [], s: 0, e: 0, r: 0 });
	return { fresh, current: fresh(), pending: [] as (() => void)[] };
});
vi.mock('react', async (load) => {
	const react = await load<typeof import('react')>();
	const useState = (initial: unknown) => {
		const slots = hooks.current,
			index = slots.s++;
		if (!(index in slots.state))
			slots.state[index] = typeof initial === 'function' ? (initial as () => unknown)() : initial;
		return [
			slots.state[index],
			(next: unknown) => {
				slots.state[index] =
					typeof next === 'function'
						? (next as (value: unknown) => unknown)(slots.state[index])
						: next;
			},
		];
	};
	const useEffect = (effect: () => unknown, deps?: readonly unknown[]) => {
		const slots = hooks.current,
			index = slots.e++,
			old = slots.deps[index];
		if (!old || !deps || deps.some((value, at) => !Object.is(value, old[at])))
			hooks.pending.push(() => {
				const cleanup = slots.cleanups[index];
				if (typeof cleanup === 'function') cleanup();
				slots.cleanups[index] = effect();
			});
		slots.deps[index] = deps;
	};
	const useRef = (initial: unknown) => {
		const slots = hooks.current,
			index = slots.r++;
		if (!(index in slots.refs)) slots.refs[index] = { current: initial };
		return slots.refs[index];
	};
	return { ...react, useState, useEffect, useRef, useLayoutEffect: useEffect };
});
/** The window's appearance: the global level and the Custom table. */
const workspace = vi.hoisted(() => ({
	appearance: {
		modules: { schedules: true },
		autonomy: { level: 'off', custom: null } as { level: string; custom: unknown },
	},
}));
vi.mock('./store', () => ({
	useWorkspace: (select: (state: typeof workspace) => unknown) => select(workspace),
}));

type Props = Record<string, unknown> & { children?: ReactNode };
type El = ReactElement<Props>;
function walk(node: ReactNode, out: El[] = []): El[] {
	if (Array.isArray(node)) node.forEach((item: ReactNode) => walk(item, out));
	else if (isValidElement(node)) {
		out.push(node as El);
		const props = node.props as Props;
		walk(props.children, out);
		// The card's button row takes the agent's chips as `options` (`ComposerBar`).
		if (isValidElement(props.options)) walk(props.options, out);
	}
	return out;
}
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

/** The project's remembered launch: a git root (`.`) or, without git, a plain folder. */
const scopes = (git: boolean): TaskLaunch['scopes'] =>
	git
		? [{ id: 'root', name: '.', selected: true }]
		: [{ id: 'docs', name: 'docs', selected: true }];
const launchSettings = (git: boolean): LaunchSettings => ({
	isolation: 'in-place',
	baseRef: '',
	setupCommand: '',
	scopes: scopes(git),
});
const taskWith = (autonomy: AutonomyLevel | null, git = true): AgentTask =>
	({
		id: 'task-1',
		projectId: 'p',
		title: 'Client details',
		prompt: 'Client details',
		status: 'backlog',
		provider: 'claude',
		transport: 'gui',
		autonomy,
		launch: {
			isolation: 'in-place',
			branch: '',
			baseRef: '',
			setupCommand: '',
			scopes: scopes(git),
		},
	}) as unknown as AgentTask;

function bridge(git: boolean, more: Record<string, (...args: never[]) => Promise<unknown>> = {}) {
	const answers: Record<string, () => Promise<unknown>> = {
		readSettings: async () => ({ settings: defaultAppSettings }),
		readLaunchSettings: async () => launchSettings(git),
		readTemplates: async () => ({ agents: [], crews: [] }),
		readBaseRefs: async () => [],
		readProviderCatalog: async () => null,
		readSlashCatalog: async () => ({ commands: [], skills: [] }),
		...(more as Record<string, () => Promise<unknown>>),
	};
	// Any other call of the sheet waits: nothing in these cases needs its answer.
	return new Proxy(
		{},
		{
			get: (_target, name: string) => answers[name] ?? (() => new Promise(() => {})),
		}
	);
}

/** One sheet: renders run their effects; `settle` lets the bridge answer and renders again. */
function sheet(
	props: {
		editing?: AgentTask;
		duplicateSource?: AgentTask;
		schedule?: Schedule;
		git?: boolean;
		bridge?: Parameters<typeof bridge>[1];
	} = {}
) {
	hooks.current = hooks.fresh();
	vi.stubGlobal('window', {
		brigadir: bridge(props.git ?? true, props.bridge),
		setTimeout,
		clearTimeout,
		addEventListener: () => {},
		removeEventListener: () => {},
	});
	vi.stubGlobal('document', { activeElement: null });
	vi.stubGlobal('requestAnimationFrame', () => 0);
	vi.stubGlobal('cancelAnimationFrame', () => {});
	const render = () => {
		hooks.current.s = 0;
		hooks.current.e = 0;
		hooks.current.r = 0;
		hooks.pending = [];
		const tree = NewTask({
			projectId: 'p',
			projectName: 'Shop',
			locale: 'en',
			close: () => {},
			created: async () => {},
			...(props.editing ? { editing: props.editing } : {}),
			...(props.duplicateSource ? { duplicateSource: props.duplicateSource } : {}),
			...(props.schedule
				? {
						when: 'repeat' as const,
						rescheduling: { schedule: props.schedule, draft: scheduleDraft(props.schedule) },
					}
				: {}),
		});
		hooks.pending.splice(0).forEach((run) => run());
		return walk(tree);
	};
	let elements = render();
	const view = {
		get elements() {
			return elements;
		},
		render() {
			elements = render();
			return view;
		},
		async settle() {
			for (let i = 0; i < 4; i++) {
				await tick();
				elements = render();
			}
			return view;
		},
		autonomy: () =>
			elements
				.filter((el) => el.type === AutonomyPopup)
				.flatMap((el) => walk(AutonomyPopup(el.props as Parameters<typeof AutonomyPopup>[0])))
				.find((el) => el.type === Popup),
		isolation: () =>
			elements.find((el) => el.type === Segments && el.props.label === t('en', 'Isolation')),
		options: () =>
			view.autonomy()!.props.options as { value: string; label: string; disabled?: boolean }[],
	};
	return view;
}

beforeEach(() => {
	workspace.appearance.autonomy = { level: 'off', custom: null };
});

describe('the sheet’s Autonomy (spec/autonomy#task-level, spec/autonomy#worktree)', () => {
	it('the popup has the header `Autonomy` with Esc, and `As in Settings · <level>` first', async () => {
		workspace.appearance.autonomy = { level: 'full', custom: null };
		const view = await sheet().settle();
		const popup = view.autonomy()!;
		expect(popup).toBeDefined();
		expect(popup.props.header).toMatchObject({ title: 'Autonomy' });
		expect(view.options()[0]!.label).toBe('As in Settings · Full');
		expect(
			view
				.options()
				.map((option) => option.value)
				.slice(1)
		).toEqual(['off', 'light', 'medium', 'full']);
	});
	it('`As in Settings` names the level the task gets: Light where the global level needs a worktree and the project has no git', async () => {
		workspace.appearance.autonomy = { level: 'medium', custom: null };
		const view = await sheet({ git: false }).settle();
		expect(view.options()[0]!.label).toBe('As in Settings · Light');
		const blocked = view.options().filter((option) => option.disabled);
		expect(blocked.map((option) => option.value)).toEqual(['medium', 'full']);
	});
	it('`As in Settings` names Custom with no table as Off', async () => {
		workspace.appearance.autonomy = { level: 'custom', custom: null };
		const view = await sheet().settle();
		expect(view.options()[0]!.label).toBe('As in Settings · Off');
	});
	it('a Custom table whose pull request is the agent’s names Light without git', async () => {
		const custom = {
			plan: 'you',
			planDisputes: 'you',
			gaps: 'you',
			questions: 'you',
			hire: 'you',
			model: 'you',
			codeDisputes: 'you',
			workerQuestions: 'you',
			pullRequest: 'agent',
			ci: 'you',
			budget: 'you',
			prComments: 'you',
		} satisfies AutonomyTable;
		workspace.appearance.autonomy = { level: 'custom', custom };
		const view = await sheet({ git: false }).settle();
		expect(view.options()[0]!.label).toBe('As in Settings · Light');
	});
	it('with git, `As in Settings` names the global level as it is', async () => {
		workspace.appearance.autonomy = { level: 'medium', custom: null };
		const view = await sheet().settle();
		expect(view.options()[0]!.label).toBe('As in Settings · Medium');
		expect(view.options().some((option) => option.disabled)).toBe(false);
	});
	it('picking Medium or Full switches Isolation to Worktree', async () => {
		for (const level of ['medium', 'full'] as const) {
			const view = await sheet().settle();
			// A new Auto task in the GUI starts in a worktree (spec/tasks#isolation): the person chose No isolation first.
			(view.isolation()!.props.onChange as (value: string) => void)('in-place');
			expect(view.render().isolation()!.props.value).toBe('in-place');
			(view.autonomy()!.props.onChange as (value: string) => void)(level);
			expect(view.render().isolation()!.props.value).toBe('worktree');
		}
	});
	it('picking Light keeps No isolation', async () => {
		const view = await sheet().settle();
		(view.isolation()!.props.onChange as (value: string) => void)('in-place');
		view.render();
		(view.autonomy()!.props.onChange as (value: string) => void)('light');
		expect(view.render().isolation()!.props.value).toBe('in-place');
	});
	it('an edit at Medium or Full with No isolation opens in a worktree — once: the person may switch it back', async () => {
		for (const level of ['medium', 'full'] as const) {
			const view = await sheet({ editing: taskWith(level) }).settle();
			expect(view.autonomy()!.props.value).toBe(level);
			expect(view.isolation()!.props.value).toBe('worktree');
			(view.isolation()!.props.onChange as (value: string) => void)('in-place');
			await view.settle();
			expect(view.isolation()!.props.value).toBe('in-place');
		}
	});
	it('a duplicate at Medium or Full with No isolation opens in a worktree — once', async () => {
		for (const level of ['medium', 'full'] as const) {
			const view = await sheet({ duplicateSource: taskWith(level) }).settle();
			expect(view.autonomy()!.props.value).toBe(level);
			expect(view.isolation()!.props.value).toBe('worktree');
			(view.isolation()!.props.onChange as (value: string) => void)('in-place');
			await view.settle();
			expect(view.isolation()!.props.value).toBe('in-place');
		}
	});
	it('an edit or a duplicate at Light or Off keeps No isolation', async () => {
		for (const level of ['off', 'light', null] as const) {
			expect((await sheet({ editing: taskWith(level) }).settle()).isolation()!.props.value).toBe(
				'in-place'
			);
			expect(
				(await sheet({ duplicateSource: taskWith(level) }).settle()).isolation()!.props.value
			).toBe('in-place');
		}
	});
	it('an edit or a duplicate following a global level that needs a worktree opens in one', async () => {
		workspace.appearance.autonomy = { level: 'full', custom: null };
		expect((await sheet({ editing: taskWith(null) }).settle()).isolation()!.props.value).toBe(
			'worktree'
		);
	});
	it('without git, a duplicate that carried Medium or Full opens at Light', async () => {
		for (const level of ['medium', 'full'] as const) {
			const view = await sheet({ duplicateSource: taskWith(level, false), git: false }).settle();
			expect(view.autonomy()!.props.value).toBe('light');
			expect(view.isolation()!.props.value).toBe('in-place');
		}
	});

	it('a locked edit never switches Isolation: the host’s move covers its level at run time (spec/autonomy#worktree)', async () => {
		for (const level of ['medium', 'full'] as const) {
			// spec/tasks#backlog-edit: a prepared task's launch settings are locked.
			const locked = {
				...taskWith(level),
				preparation: { state: 'ready', step: 'Ready' },
			} as AgentTask;
			const view = await sheet({ editing: locked }).settle();
			expect(view.autonomy()!.props.value).toBe(level);
			expect(view.isolation()!.props.value).toBe('in-place');
			// A pick of a level that needs a worktree does not switch it either.
			(view.autonomy()!.props.onChange as (value: string) => void)(
				level === 'medium' ? 'full' : 'medium'
			);
			expect(view.render().isolation()!.props.value).toBe('in-place');
		}
	});
	it('git is read from the project’s current launch settings: a duplicate whose saved scopes had git opens at Light when the project has none now', async () => {
		const view = await sheet({ duplicateSource: taskWith('full', true), git: false }).settle();
		expect(view.autonomy()!.props.value).toBe('light');
		expect(view.isolation()!.props.value).toBe('in-place');
		expect(view.options()[0]!.label).toBe('As in Settings · Off');
		expect(
			view
				.options()
				.filter((option) => option.disabled)
				.map((option) => option.value)
		).toEqual(['medium', 'full']);
	});
	it('without git now, a worktree the duplicate or edit carried falls back to No isolation', async () => {
		const carried = (level: AutonomyLevel | null) => {
			const task = taskWith(level, true);
			return { ...task, launch: { ...task.launch!, isolation: 'worktree' as const } } as AgentTask;
		};
		for (const props of [{ duplicateSource: carried('full') }, { editing: carried(null) }]) {
			const view = await sheet({ ...props, git: false }).settle();
			expect(view.isolation()!.props.value).toBe('in-place');
		}
	});
	it('with git now, a duplicate whose saved scopes had none is not held at Light', async () => {
		const view = await sheet({ duplicateSource: taskWith('full', false), git: true }).settle();
		expect(view.autonomy()!.props.value).toBe('full');
		expect(view.options().some((option) => option.disabled)).toBe(false);
	});
});

describe('a schedule on the page (spec/notifications-slack-notes-and-schedules#schedule-launch)', () => {
	const schedule = (task: Partial<Schedule['task']> = {}): Schedule => ({
		id: 'nightly',
		projectId: 'p',
		name: 'Nightly check',
		createdAt: '2026-12-01T00:00:00.000Z',
		paused: false,
		timeZone: 'Europe/Kyiv',
		rule: { kind: 'weekly', days: [1, 2, 3, 4, 5, 6, 7], times: ['02:00'] },
		missed: 'skip',
		inTasks: 'always',
		checkedUntil: '2026-12-01T00:00:00.000Z',
		task: {
			prompt: 'Run the tests',
			provider: 'codex',
			transport: 'gui',
			crew: { auto: true },
			autonomy: 'light',
			launch: {
				isolation: 'in-place',
				branch: '',
				baseRef: 'main',
				setupCommand: '',
				scopes: [{ id: 'web', name: 'web', selected: true }],
			},
			...task,
		},
	});
	const saved = async (item: Schedule, change: (view: ReturnType<typeof sheet>) => void) => {
		const editSchedule = vi.fn(async (_project: string, _id: string, draft: unknown) => draft);
		const view = await sheet({ schedule: item, bridge: { editSchedule } }).settle();
		change(view);
		view.render();
		const form = view.elements.find((el) => el.type === ComposerIsland)!;
		(form.props.onSubmit as (event: { preventDefault(): void }) => void)({
			preventDefault: () => {},
		});
		await tick();
		expect(editSchedule).toHaveBeenCalledOnce();
		expect(editSchedule.mock.calls[0]!.slice(0, 2)).toEqual(['p', 'nightly']);
		return editSchedule.mock.calls[0]![2] as Schedule;
	};
	it('opens with what the schedule holds and saves only what changed', async () => {
		const item = schedule(),
			draft = await saved(item, (view) =>
				(view.isolation()!.props.onChange as (value: string) => void)('worktree')
			);
		expect(draft).toEqual({
			...scheduleDraft(item),
			task: {
				...item.task,
				launch: {
					...item.task.launch,
					isolation: 'worktree',
					// The project's other repo is offered, not chosen.
					scopes: [
						{ id: 'web', name: 'web', selected: true },
						{ id: 'root', name: '.', selected: false },
					],
				},
			},
		});
	});
	it('keeps the one agent of a schedule that has no crew', async () => {
		const { crew: _crew, ...one } = schedule().task;
		const draft = await saved({ ...schedule(), task: one }, () => {});
		expect(draft.task).not.toHaveProperty('crew');
	});
});
