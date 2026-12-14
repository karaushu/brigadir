import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
	autonomyPoints,
	isMessageKey,
	presetTable,
	t,
	type AutonomyTable,
	type MessageKey,
} from '@brigadir/core';
import {
	autonomyChoices,
	autonomyGaugeShare,
	autonomyLevelName,
	autonomyPointLabel,
} from './autonomy-ui';

const table = (patch: Partial<AutonomyTable> = {}): AutonomyTable => ({
	...presetTable('off'),
	...patch,
});

describe('the gauge needle (spec/autonomy#tile)', () => {
	it('stands at 0, 20 %, 60 % and 100 % of the arc for the presets', () => {
		expect(autonomyGaugeShare('off', null)).toBe(0);
		expect(autonomyGaugeShare('light', null)).toBe(0.2);
		expect(autonomyGaugeShare('medium', null)).toBe(0.6);
		expect(autonomyGaugeShare('full', null)).toBe(1);
		// A Custom table elsewhere does not move a preset's needle.
		expect(autonomyGaugeShare('medium', table({ plan: 'host' }))).toBe(0.6);
	});
	it('stands at the share of points the Custom table gives away from the person', () => {
		expect(autonomyGaugeShare('custom', table())).toBe(0);
		expect(autonomyGaugeShare('custom', table({ plan: 'host' }))).toBeCloseTo(1 / 12);
		expect(
			autonomyGaugeShare('custom', table({ plan: 'host', ci: 'agent', codeDisputes: 'arbiter' }))
		).toBeCloseTo(3 / 12);
		expect(autonomyGaugeShare('custom', presetTable('full'))).toBe(1);
	});
	it('reads Custom with no table as Off (spec/autonomy#data)', () => {
		expect(autonomyGaugeShare('custom', null)).toBe(0);
	});
	it('counts an answer a point does not offer as the person (spec/autonomy#data)', () => {
		// `arbiter` is not one of `plan`'s choices: it reads as `you`.
		expect(autonomyGaugeShare('custom', table({ plan: 'arbiter' }))).toBe(0);
	});
});

describe('the lists of levels (spec/autonomy#tile, spec/autonomy#task-level)', () => {
	it('offers the four presets, and Custom only once the table exists', () => {
		expect(autonomyChoices(null)).toEqual(['off', 'light', 'medium', 'full']);
		expect(autonomyChoices(table())).toEqual(['off', 'light', 'medium', 'full', 'custom']);
	});
	it('names the levels as the spec does, in both languages', () => {
		expect(
			(['off', 'light', 'medium', 'full', 'custom'] as const).map((level) =>
				autonomyLevelName('en', level)
			)
		).toEqual(['Off', 'Light', 'Medium', 'Full', 'Custom']);
		expect(
			(['off', 'light', 'medium', 'full', 'custom'] as const).map((level) =>
				autonomyLevelName('uk', level)
			)
		).toEqual(['Вимкнено', 'Легкий', 'Середній', 'Повний', 'Власний']);
	});
	it('names every decision point as the spec table does', () => {
		expect(Object.keys(autonomyPointLabel).sort()).toEqual([...autonomyPoints].sort());
		expect(autonomyPoints.map((point) => autonomyPointLabel[point])).toEqual([
			'Plan approval',
			'Open findings of the plan review',
			'Gaps in the ticket',
			"The agent's question",
			'Hiring workers',
			'A model outside the roles',
			'Open findings of a code review',
			"A worker's question nobody answered",
			'Opening the pull request',
			'A failed CI check',
			'The task budget',
			'PR review comments',
		]);
	});
});

describe('the catalog has Ukrainian for the slice (rule 8, spec/appearance#i18n)', () => {
	const here = dirname(fileURLToPath(import.meta.url));
	const files = [
		'autonomy-ui.ts',
		'AutonomyTile.tsx',
		'AutonomySettings.tsx',
		'AutonomyRow.tsx',
		'ui/ChoiceList.tsx',
	].map((file) => readFileSync(join(here, file), 'utf8'));
	const domKeys = new Set(['Home', 'End', 'Enter', 'Escape', 'ArrowUp', 'ArrowDown', 'Tab']);
	/** Every quoted literal of the slice's files that is a catalog key. */
	const keys = [
		...new Set(
			files.flatMap((source) =>
				[...source.matchAll(/'((?:[^'\\\n]|\\.)+)'|"([^"\n]+)"/g)]
					.map((match) => (match[1] ?? match[2]!).replace(/\\'/g, "'"))
					// DOM key names (`event.key === 'Home'`) are not text.
					.filter((text) => isMessageKey(text) && !domKeys.has(text))
			)
		),
	] as MessageKey[];
	it('finds the slice’s keys', () => {
		for (const key of [
			'Applies to running tasks too.',
			'Decision points',
			'Add entry',
			'Restore defaults',
			'from now on',
			'goes to you',
		] as const)
			expect(keys).toContain(key);
	});
	it.each([
		'Applies to running tasks too.',
		'The level could not be changed.',
		'Level',
		'Decision points',
		'Add entry',
		'Restore defaults',
		'A new action',
		'As in Settings · {level}',
		'Needs a Git repository.',
		'autonomy',
		'from now on',
		'as in Settings',
		'the move into a worktree failed',
		'plan approved by Brigadir',
		'decided by Brigadir',
		'decided by {agent}',
		'decided by the arbiter',
		'arbiter',
		'hired by Brigadir',
		'model {model} · chosen by Brigadir',
		'arbiter answered',
		'opened by {agent}',
		'CI fix',
		'stopped at the budget',
		'goes to you',
		'no arbiter is available',
		'no plan review',
		'the stop list',
		'two CI fixes failed',
		'Stop list · {entry}',
		'Autonomy',
		'Customize…',
		'Stop list',
		...Object.values(autonomyPointLabel),
	] as MessageKey[])('%s has its own Ukrainian text', (key) => {
		expect(t('uk', key)).toBeTruthy();
		expect(t('uk', key)).not.toBe(t('en', key));
		expect(t('uk', key)).toMatch(/[а-яєіїґʼ]/i);
	});
	it('the model row is one sentence with the model inside it, in both languages (spec/autonomy#rows)', () => {
		expect(t('en', 'model {model} · chosen by Brigadir')).toBe(
			'model {model} · chosen by Brigadir'
		);
		expect(t('uk', 'model {model} · chosen by Brigadir')).toBe('модель {model} · вибрав Бригадир');
		// The old key is gone from the catalog.
		expect(t('uk', 'model chosen by Brigadir' as MessageKey)).toBeUndefined();
	});
	it('every catalog key the new files use has Ukrainian text', () => {
		// `pull request` stays English in Ukrainian (docs/glossary.md), so `pull request #{n}` reads the same in both.
		const english = keys.filter(
			(key) => key !== 'pull request #{n}' && !/[а-яєіїґ]/i.test(t('uk', key))
		);
		expect(english).toEqual([]);
	});
	it('keeps placeholders in the Ukrainian text', () => {
		expect(t('uk', 'As in Settings · {level}')).toContain('{level}');
		expect(t('uk', 'Stop list · {entry}')).toContain('{entry}');
	});
});
