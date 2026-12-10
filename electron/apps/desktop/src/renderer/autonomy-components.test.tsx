import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import {
	defaultAppSettings,
	defaultStopList,
	presetTable,
	t,
	type AppSettings,
	type AutonomyLevel,
	type AutonomyTable,
	type Locale,
} from '@brigadir/core';
import { ChoiceList } from './ui/ChoiceList';
import { Button, IconButton, Popup, Segments } from './ui/Controls';
import { TextInput } from './ui/Input';
import { GaugeGlyph, Glyph } from './ui/Glyph';
import { Popover } from './ui/Popover';
import { AutonomyTile } from './AutonomyTile';
import { AutonomySettings } from './AutonomySettings';

/**
 * The components are called as plain functions with a small hooks harness in place of React's (the vitest environment has no DOM), as
 * VoiceSettings.test.tsx does. Each component instance keeps its own hook slots.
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
	return {
		fresh,
		instances: new Map<string, Slots>(),
		current: fresh(),
		pending: [] as (() => void)[],
	};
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
/** The window's appearance: the global level and the Custom table (spec/autonomy#tile). */
const workspace = vi.hoisted(() => ({
	appearance: {} as { autonomy?: { level: string; custom: unknown } },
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
		walk((node.props as Props).children, out);
	}
	return out;
}
/** Calls a component as one render of the instance `key`, runs its effects, and returns the elements of its tree. */
function call<P>(key: string, component: (props: P) => ReactNode, props: P): El[] {
	if (!hooks.instances.has(key)) hooks.instances.set(key, hooks.fresh());
	hooks.current = hooks.instances.get(key)!;
	hooks.current.s = 0;
	hooks.current.e = 0;
	hooks.current.r = 0;
	hooks.pending = [];
	const tree = component(props);
	hooks.pending.splice(0).forEach((run) => run());
	return walk(tree);
}
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const textOf = (node: ReactNode): string =>
	Array.isArray(node)
		? node.map(textOf).join('')
		: isValidElement(node)
			? textOf((node.props as Props).children)
			: typeof node === 'string' || typeof node === 'number'
				? String(node)
				: '';

beforeEach(() => {
	hooks.instances.clear();
	workspace.appearance = {};
});

describe('ChoiceList (spec/autonomy#tile)', () => {
	const items = [
		{ value: 'off', label: 'Off', description: 'Agents ask you at every decision.' },
		{ value: 'light', label: 'Light' },
		{ value: 'medium', label: 'Medium' },
		{ value: 'full', label: 'Full' },
	];
	const list = (value = 'medium', onChoose = vi.fn()) =>
		call('list', ChoiceList, { label: 'Autonomy', items, value, onChoose });
	const rows = (elements: El[]) => elements.filter((el) => el.props.role === 'menuitemradio');

	it('is a menu of radio items with the chosen one checked', () => {
		const elements = list();
		const menu = elements.find((el) => el.props.role === 'menu')!;
		expect(menu.props['aria-label']).toBe('Autonomy');
		expect(rows(elements).map((row) => row.props['aria-checked'])).toEqual([
			false,
			false,
			true,
			false,
		]);
		expect(rows(elements).map((row) => textOf(row.props.children))).toEqual([
			'OffAgents ask you at every decision.',
			'Light',
			'Medium',
			'Full',
		]);
	});
	it('ticks the chosen row only', () => {
		const ticks = rows(list('full')).map((row) =>
			walk(row.props.children).some((el) => el.type === Glyph && el.props.name === 'tick')
		);
		expect(ticks).toEqual([false, false, false, true]);
	});
	it('puts only the chosen row in the tab order', () => {
		expect(rows(list('light')).map((row) => row.props.tabIndex)).toEqual([-1, 0, -1, -1]);
	});
	it('a click on a row picks it', () => {
		const onChoose = vi.fn();
		const elements = list('medium', onChoose);
		(rows(elements)[3]!.props.onClick as () => void)();
		expect(onChoose).toHaveBeenCalledTimes(1);
		expect(onChoose).toHaveBeenCalledWith('full');
	});
	it('rows are buttons, so Enter and Space pick the focused one', () => {
		for (const row of rows(list())) {
			expect(row.type).toBe('button');
			expect(row.props.type).toBe('button');
		}
	});

	/** A keyboard event over four fake rows, focus on `at`; returns the row that took focus. */
	function key(name: string, at: number) {
		const focused: number[] = [];
		const fake = [0, 1, 2, 3].map((index) => ({
			focus: () => focused.push(index),
		}));
		vi.stubGlobal('document', { activeElement: fake[at] });
		const elements = list();
		const menu = elements.find((el) => el.props.role === 'menu')!;
		const event = {
			key: name,
			currentTarget: { querySelectorAll: () => fake },
			preventDefault: vi.fn(),
		};
		(menu.props.onKeyDown as (e: typeof event) => void)(event);
		vi.unstubAllGlobals();
		return { to: focused.at(-1), prevented: event.preventDefault.mock.calls.length > 0 };
	}
	it('Down and Up move, and wrap at the ends', () => {
		expect(key('ArrowDown', 1).to).toBe(2);
		expect(key('ArrowDown', 3).to).toBe(0);
		expect(key('ArrowUp', 2).to).toBe(1);
		expect(key('ArrowUp', 0).to).toBe(3);
		expect(key('ArrowDown', 1).prevented).toBe(true);
	});
	it('Home and End go to the first and the last row', () => {
		expect(key('Home', 2).to).toBe(0);
		expect(key('End', 0).to).toBe(3);
	});
	it('other keys are left alone', () => {
		expect(key('a', 1)).toEqual({ to: undefined, prevented: false });
	});
});

describe('the rail tile (spec/autonomy#tile)', () => {
	const bridge = { setAutonomy: vi.fn(async (_level: AutonomyLevel) => {}) };
	beforeEach(() => {
		bridge.setAutonomy.mockReset().mockImplementation(async () => {});
		vi.stubGlobal('window', { brigadir: bridge });
	});
	const custom: AutonomyTable = { ...presetTable('light'), plan: 'host' };
	function tile(locale: Locale = 'en', onCustomize = vi.fn()) {
		const elements = call('tile', AutonomyTile, { locale, onCustomize });
		const button = elements.find((el) => el.type === IconButton)!,
			popover = elements.find((el) => el.type === Popover)!,
			choices = elements.find((el) => el.type === ChoiceList)!;
		return {
			elements,
			button,
			popover,
			choices,
			open: () => (button.props.onClick as () => void)(),
			pick: (value: string) => (choices.props.onChoose as (value: string) => void)(value),
			items: () => choices.props.items as { value: string; label: string; description?: string }[],
			alert: () => elements.find((el) => el.props.role === 'alert'),
			customize: () =>
				elements.find(
					(el) => el.type === Button && textOf(el.props.children) === t(locale, 'Customize…')
				)!,
			onCustomize,
		};
	}

	it('hints `Autonomy · <level>`', () => {
		expect(tile().button.props.hint).toBe('Autonomy · Off');
		workspace.appearance = { autonomy: { level: 'full', custom: null } };
		hooks.instances.clear();
		expect(tile().button.props.hint).toBe('Autonomy · Full');
		hooks.instances.clear();
		expect(tile('uk').button.props.hint).toBe('Автономність · Повний');
	});
	it('reads Custom with no table as Off', () => {
		workspace.appearance = { autonomy: { level: 'custom', custom: null } };
		expect(tile().button.props.hint).toBe('Autonomy · Off');
	});
	it('the popover lists the presets with their lines, the chosen one checked; Custom only with a table', () => {
		workspace.appearance = { autonomy: { level: 'medium', custom: null } };
		let view = tile();
		expect(view.popover.props.open).toBe(false);
		view.open();
		view = tile();
		expect(view.popover.props.open).toBe(true);
		expect(view.popover.props.side).toBe('right');
		expect(view.items().map((item) => item.value)).toEqual(['off', 'light', 'medium', 'full']);
		expect(view.items().map((item) => item.description)).toEqual([
			'Agents ask you at every decision.',
			'An arbiter settles review disputes; the rest asks you.',
			'You approve the plan. Agents take it to the pull request.',
			'Agents bring you a reviewed pull request.',
		]);
		expect(view.choices.props.value).toBe('medium');
		// A 16 px gauge at each level's needle.
		const icons = view.items().map((item) => (item as unknown as { icon: El }).icon);
		expect(icons.every((icon) => icon.type === GaugeGlyph && icon.props.size === 16)).toBe(true);
		expect(icons.map((icon) => icon.props.share)).toEqual([0, 0.2, 0.6, 1]);
		workspace.appearance = { autonomy: { level: 'custom', custom } };
		view = tile();
		expect(view.items().map((item) => item.value)).toEqual([
			'off',
			'light',
			'medium',
			'full',
			'custom',
		]);
		expect(view.items().at(-1)!.description).toBe('Your own choices in Settings.');
		expect(view.choices.props.value).toBe('custom');
	});
	it('a pick applies at once, once, and closes the popover', async () => {
		workspace.appearance = { autonomy: { level: 'off', custom: null } };
		tile().open();
		const view = tile();
		view.pick('full');
		expect(bridge.setAutonomy).toHaveBeenCalledTimes(1);
		expect(bridge.setAutonomy).toHaveBeenCalledWith('full');
		await tick();
		expect(tile().popover.props.open).toBe(false);
	});
	// A level shown may still be on its way from an earlier pick: the tile sends every pick, main's serialized command leaves an equal one as it is.
	it('picking the level shown sends it once and closes', async () => {
		workspace.appearance = { autonomy: { level: 'light', custom: null } };
		tile().open();
		tile().pick('light');
		await tick();
		expect(bridge.setAutonomy).toHaveBeenCalledTimes(1);
		expect(bridge.setAutonomy).toHaveBeenCalledWith('light');
		expect(tile().popover.props.open).toBe(false);
	});
	it('a refused change opens the popover again with its reason', async () => {
		bridge.setAutonomy.mockImplementation(async () => {
			throw new Error('refused');
		});
		tile().open();
		tile().pick('medium');
		expect(tile().popover.props.open).toBe(false);
		await tick();
		const view = tile();
		expect(view.popover.props.open).toBe(true);
		expect(textOf(view.alert()?.props.children)).toBe('The level could not be changed.');
	});
	it('the footer says it applies to running tasks; `Customize…` opens Settings ▸ Autonomy', () => {
		const onCustomize = vi.fn();
		tile('en', onCustomize).open();
		const view = tile('en', onCustomize);
		expect(
			view.elements.some((el) => textOf(el.props.children) === 'Applies to running tasks too.')
		).toBe(true);
		(view.customize().props.onClick as () => void)();
		expect(onCustomize).toHaveBeenCalledTimes(1);
		expect(tile('en', onCustomize).popover.props.open).toBe(false);
	});
});

describe('Settings ▸ Autonomy (spec/autonomy#settings)', () => {
	const settingsWith = (autonomy: Partial<AppSettings['autonomy']> = {}): AppSettings => ({
		...defaultAppSettings,
		autonomy: { ...defaultAppSettings.autonomy, ...autonomy },
	});
	function screen(settings: AppSettings = settingsWith(), locale: Locale = 'en') {
		const update = vi.fn(async (_patch: Partial<AppSettings>) => {}),
			setLevel = vi.fn(async (_level: AutonomyLevel) => {});
		const elements = call('settings', AutonomySettings, {
			settings,
			locale,
			busy: false,
			update,
			setLevel,
		});
		const segments = elements.find((el) => el.type === Segments)!,
			popup = (label: string) =>
				elements.find((el) => el.type === Popup && el.props.label === label)!;
		return { elements, segments, popup, update, setLevel };
	}

	it('Level: the presets as segments, Custom only once the table exists', () => {
		const plain = screen();
		expect((plain.segments.props.options as { value: string }[]).map((o) => o.value)).toEqual([
			'off',
			'light',
			'medium',
			'full',
		]);
		expect(plain.segments.props.value).toBe('off');
		const edited = screen(settingsWith({ level: 'custom', custom: presetTable('light') }));
		expect((edited.segments.props.options as { value: string }[]).map((o) => o.value)).toEqual([
			'off',
			'light',
			'medium',
			'full',
			'custom',
		]);
		expect(edited.segments.props.value).toBe('custom');
	});
	it('a segment goes through the one command that changes a level (spec/autonomy#change)', () => {
		const view = screen();
		(view.segments.props.onChange as (value: string) => void)('full');
		expect(view.setLevel).toHaveBeenCalledWith('full');
		expect(view.update).not.toHaveBeenCalled();
	});
	it('Decision points: one popup per point showing the chosen level’s answer', () => {
		const view = screen(settingsWith({ level: 'medium' }));
		const popups = view.elements.filter((el) => el.type === Popup);
		expect(popups).toHaveLength(11);
		expect(view.popup('Plan approval').props.value).toBe('you');
		expect(view.popup('Hiring workers').props.value).toBe('host');
		expect(view.popup('Opening the pull request').props.value).toBe('agent');
		expect(view.popup('Open findings of a code review').props.value).toBe('arbiter');
		expect(
			(view.popup('Plan approval').props.options as { label: string }[]).map((o) => o.label)
		).toEqual(['You', 'Brigadir']);
		expect(
			(view.popup('A failed CI check').props.options as { label: string }[]).map((o) => o.label)
		).toEqual(['You', 'Agent']);
	});
	it('a popup changed away from the level’s column saves the table as it stands, as Custom', () => {
		const view = screen(settingsWith({ level: 'medium' }));
		(view.popup('Plan approval').props.onChange as (value: string) => void)('host');
		expect(view.update).toHaveBeenCalledTimes(1);
		expect(view.update).toHaveBeenCalledWith({
			autonomy: {
				level: 'custom',
				custom: { ...presetTable('medium'), plan: 'host' },
				stopList: [...defaultStopList],
			},
		});
	});
	it('a popup set to the answer it already shows saves nothing', () => {
		const view = screen(settingsWith({ level: 'medium' }));
		(view.popup('Hiring workers').props.onChange as (value: string) => void)('host');
		expect(view.update).not.toHaveBeenCalled();
	});
	it('a preset picked again keeps the Custom table, and the popups show the preset’s column', () => {
		const custom: AutonomyTable = { ...presetTable('off'), plan: 'host', ci: 'agent' };
		const view = screen(settingsWith({ level: 'light', custom }));
		expect(view.popup('Plan approval').props.value).toBe('you');
		expect(view.popup('A failed CI check').props.value).toBe('you');
		expect(view.popup('Open findings of a code review').props.value).toBe('arbiter');
		expect((view.segments.props.options as { value: string }[]).at(-1)!.value).toBe('custom');
		const own = screen(settingsWith({ level: 'custom', custom }));
		expect(own.popup('Plan approval').props.value).toBe('host');
		expect(own.popup('A failed CI check').props.value).toBe('agent');
	});
	it('in Ukrainian', () => {
		const view = screen(settingsWith(), 'uk');
		expect(view.popup(t('uk', 'Plan approval'))).toBeDefined();
		expect((view.segments.props.options as { label: string }[]).map((o) => o.label)).toEqual([
			'Вимкнено',
			'Легкий',
			'Середній',
			'Повний',
		]);
	});

	describe('the stop list (spec/autonomy#stop-list)', () => {
		/** The StopList child of the screen, rendered as its own instance. */
		function stopList(list: string[] = [...defaultStopList], locale: Locale = 'en') {
			const outer = screen(settingsWith({ stopList: list }), locale);
			const child = outer.elements.find(
				(el) => typeof el.type === 'function' && 'list' in el.props && 'save' in el.props
			)!;
			const render = () => {
				const elements = call('stop-list', child.type as (props: Props) => ReactNode, child.props);
				// The section's footnote holds `Add entry` and `Restore defaults`.
				const section = elements[0]!;
				return [...elements, ...walk(section.props.footnote as ReactNode)];
			};
			let elements = render();
			const view = {
				update: outer.update,
				get elements() {
					return elements;
				},
				rerender() {
					elements = render();
					return view;
				},
				entries: () =>
					elements
						.filter((el) => el.props['data-stop-entry'])
						.map((el) =>
							textOf(walk(el.props.children).find((c) => c.type === 'button')!.props.children)
						),
				entry: (index: number) =>
					walk(elements.filter((el) => el.props['data-stop-entry'])[index]!.props.children),
				field: () => elements.find((el) => el.type === TextInput),
				button: (label: string) =>
					elements.find((el) => el.type === Button && textOf(el.props.children) === label)!,
				saved: () =>
					outer.update.mock.calls.map(
						(call) => (call[0] as Partial<AppSettings>).autonomy!.stopList
					),
				edit(index: number) {
					(view.entry(index).find((c) => c.type === 'button')!.props.onClick as () => void)();
					return view.rerender();
				},
				type(value: string) {
					(view.field()!.props.onChange as (e: { target: { value: string } }) => void)({
						target: { value },
					});
					return view.rerender();
				},
				press(key: string) {
					const event = { key, preventDefault: vi.fn(), stopPropagation: vi.fn() };
					(view.field()!.props.onKeyDown as (e: typeof event) => void)(event);
					return event;
				},
				blur() {
					(view.field()!.props.onBlur as () => void)();
				},
			};
			return view;
		}

		it('lists the entries; the defaults in the interface language', () => {
			expect(stopList().entries()).toEqual([...defaultStopList]);
			expect(stopList([...defaultStopList], 'uk').entries()).toEqual([
				'Злити pull request',
				'Пушити в основну branch',
				'Видаляти branch, дані або файли поза задачею',
				'Запускати міграції на спільній чи робочій базі',
				'Читати, змінювати чи надсилати секрети',
				'Публікувати будь-що поза репозиторієм',
				'Деплоїти',
				'Випускати версію',
			]);
		});
		it('edits an entry in place: Enter saves', () => {
			const view = stopList(['Deploy', 'Drop tables']);
			view.edit(1);
			expect(view.field()!.props.value).toBe('Drop tables');
			view.type('Drop any table');
			const enter = view.press('Enter');
			expect(enter.preventDefault).toHaveBeenCalled();
			expect(view.saved()).toEqual([['Deploy', 'Drop any table']]);
			expect(view.rerender().field()).toBeUndefined();
		});
		it('Esc cancels the edit and keeps Settings open', () => {
			const view = stopList(['Deploy', 'Drop tables']);
			view.edit(1);
			view.type('Something else');
			const escape = view.press('Escape');
			expect(escape.stopPropagation).toHaveBeenCalled();
			view.blur();
			expect(view.saved()).toEqual([]);
			expect(view.rerender().field()).toBeUndefined();
		});
		it('an unchanged default entry keeps its English text', () => {
			const view = stopList([...defaultStopList], 'uk');
			view.edit(0);
			expect(view.field()!.props.value).toBe('Злити pull request');
			view.press('Enter');
			expect(view.saved()).toEqual([]);
		});
		it('Delete removes the entry', () => {
			const view = stopList(['Deploy', 'Drop tables', 'Release a version']);
			const remove = view.entry(1).find((c) => c.type === IconButton)!;
			expect(remove.props.label).toBe('Delete');
			(remove.props.onClick as () => void)();
			expect(view.saved()).toEqual([['Deploy', 'Release a version']]);
		});
		it('`Add entry` puts an empty field at the end; Enter adds it', () => {
			const view = stopList(['Deploy']);
			(view.button('Add entry').props.onClick as () => void)();
			view.rerender();
			expect(view.field()!.props.value).toBe('');
			view.type('Rotate keys');
			view.press('Enter');
			expect(view.saved()).toEqual([['Deploy', 'Rotate keys']]);
		});
		it('an empty edit is dropped', () => {
			const added = stopList(['Deploy']);
			(added.button('Add entry').props.onClick as () => void)();
			added.rerender().type('   ');
			added.press('Enter');
			expect(added.saved()).toEqual([]);
			const cleared = stopList(['Deploy', 'Drop tables']);
			cleared.edit(1).type('');
			cleared.press('Enter');
			expect(cleared.saved()).toEqual([]);
		});
		it('an entry is one line, trimmed, cut at 200 characters', () => {
			const view = stopList(['Deploy']);
			(view.button('Add entry').props.onClick as () => void)();
			view.rerender().type(`  ${'x'.repeat(250)}  `);
			view.press('Enter');
			expect(view.saved()[0]![1]).toBe('x'.repeat(200));
			const lines = stopList(['Deploy']);
			lines.edit(0).type('Deploy\nto prod');
			lines.press('Enter');
			expect(lines.saved()).toEqual([['Deploy to prod']]);
		});
		it('`Add entry` is disabled at 32 entries', () => {
			const full = Array.from({ length: 32 }, (_, i) => `Entry ${i + 1}`);
			expect(stopList(full).button('Add entry').props.disabled).toBe(true);
			expect(stopList(full.slice(1)).button('Add entry').props.disabled).toBe(false);
		});
		it('`Restore defaults` is disabled while the list is the defaults, and brings the eight back', () => {
			expect(stopList().button('Restore defaults').props.disabled).toBe(true);
			const view = stopList(['Deploy']);
			expect(view.button('Restore defaults').props.disabled).toBe(false);
			(view.button('Restore defaults').props.onClick as () => void)();
			expect(view.saved()).toEqual([[...defaultStopList]]);
			// The defaults in another order are not the defaults.
			expect(
				stopList([...defaultStopList].reverse()).button('Restore defaults').props.disabled
			).toBe(false);
		});
		it('keeps the level and the table when the list changes', () => {
			const custom: AutonomyTable = { ...presetTable('off'), plan: 'host' };
			const outer = screen(settingsWith({ level: 'custom', custom, stopList: ['Deploy'] }));
			const child = outer.elements.find(
				(el) => typeof el.type === 'function' && 'save' in el.props
			)!;
			void (child.props.save as (list: string[]) => Promise<void>)(['Deploy', 'Release']);
			expect(outer.update).toHaveBeenCalledWith({
				autonomy: { level: 'custom', custom, stopList: ['Deploy', 'Release'] },
			});
		});
	});
});
