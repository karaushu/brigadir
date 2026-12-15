import { afterEach, describe, expect, it } from 'vitest';
import { menuCommands, menuCommandIcons } from './menu';
import {
	commandAccelerator,
	defaultKeymap,
	isKeymapSettings,
	migrateKeymap,
	setShortcutPlatform,
} from './keymap';
import { t } from './messages';

const command = (id: string) => menuCommands.find((item) => item.id === id);
afterEach(() => setShortcutPlatform('darwin'));

describe('the Bots section’s keys (spec/bots#section)', () => {
	it('is View ▸ Bots on ⌃⌘5, in place of the Brigadir section, always there', () => {
		const bots = command('section-bots')!;
		expect(bots).toMatchObject({
			group: 'View',
			label: 'Bots',
			accelerator: 'Ctrl+Command+5',
			when: 'always',
		});
		expect(command('section-brigadir')).toBeUndefined();
		expect(menuCommandIcons['section-bots']).toBe('bots');
		expect(t('uk', 'Bots')).toBe('Боти');
		const view = menuCommands.filter((item) => item.group === 'View').map((item) => item.id);
		expect(view.indexOf('section-bots')).toBe(view.indexOf('schedules') + 1);
	});
	it('is Alt+5 on Windows and Linux', () => {
		setShortcutPlatform('win32');
		expect(commandAccelerator(command('section-bots')!, defaultKeymap)).toBe('Alt+5');
		setShortcutPlatform('linux');
		expect(commandAccelerator(command('section-bots')!, defaultKeymap)).toBe('Alt+5');
	});
	it('has File ▸ New bot… without a key, always there', () => {
		expect(command('bot-new')).toMatchObject({
			group: 'File',
			label: 'New bot…',
			accelerator: undefined,
			when: 'always',
			channel: 'workspace',
		});
		expect(menuCommandIcons['bot-new']).toBe('plus');
		expect(t('uk', 'New bot…')).not.toBe('New bot…');
		const file = menuCommands.filter((item) => item.group === 'File').map((item) => item.id);
		expect(file.indexOf('bot-new')).toBe(file.indexOf('schedule-new') + 1);
	});
});

describe('migrateKeymap (spec/bots#section)', () => {
	it('moves a person’s key of the Brigadir section to the Bots section', () => {
		const old = {
			preset: 'brigadir',
			overrides: { 'section-brigadir': 'Ctrl+Alt+B', 'editor-save': null },
		};
		const next = migrateKeymap(old);
		expect(next).toEqual({
			preset: 'brigadir',
			overrides: { 'section-bots': 'Ctrl+Alt+B', 'editor-save': null },
		});
		expect(isKeymapSettings(old)).toBe(false);
		expect(isKeymapSettings(next)).toBe(true);
	});
	it('moves a removed key (null) as well', () => {
		expect(migrateKeymap({ preset: 'vscode', overrides: { 'section-brigadir': null } })).toEqual({
			preset: 'vscode',
			overrides: { 'section-bots': null },
		});
	});
	it('keeps a key already set for Bots and drops the old one', () => {
		expect(
			migrateKeymap({
				preset: 'brigadir',
				overrides: { 'section-brigadir': 'Ctrl+Alt+B', 'section-bots': 'Ctrl+Alt+N' },
			})
		).toEqual({ preset: 'brigadir', overrides: { 'section-bots': 'Ctrl+Alt+N' } });
	});
	it('leaves anything else as it is', () => {
		const plain = { preset: 'brigadir', overrides: { save: 'CmdOrCtrl+S' } };
		expect(migrateKeymap(plain)).toBe(plain);
		expect(migrateKeymap(defaultKeymap)).toBe(defaultKeymap);
		expect(migrateKeymap(null)).toBeNull();
		expect(migrateKeymap('x')).toBe('x');
		expect(migrateKeymap({ preset: 'brigadir', overrides: 'x' })).toEqual({
			preset: 'brigadir',
			overrides: 'x',
		});
	});
});
