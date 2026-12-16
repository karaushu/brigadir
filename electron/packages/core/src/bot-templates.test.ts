import { describe, expect, it } from 'vitest';
import { botTemplate, botTemplates } from './bot-templates';
import { botPermissionLevels, botTemplateIds } from './bots';
import { isProjectIconColor } from './project-icon';
import { t, type MessageKey } from './messages';

const keysOf = (template: (typeof botTemplates)[number]): MessageKey[] => [
	template.name,
	template.purpose,
	...(template.instructions ? [template.instructions] : []),
	...template.triggers.flatMap((trigger) => [trigger.name, trigger.line]),
	...template.examples.map((example) => example.text),
];
const placeholders = (text: string) => [...text.matchAll(/\{[a-z]+\}/g)].map((m) => m[0]).sort();

describe('bot templates (spec/bots#templates)', () => {
	it('are the seven of the spec, in the popup’s order, matching botTemplateIds', () => {
		expect(botTemplates.map((item) => item.id)).toEqual([...botTemplateIds]);
		expect(botTemplates.map((item) => t('en', item.name))).toEqual([
			'Blank',
			'PR reviewer',
			'CI watcher',
			'Daily standup',
			'Release notes',
			'Docs upkeep',
			'Notion triage',
		]);
	});
	it('bring the triggers the spec lists', () => {
		const triggers = Object.fromEntries(
			botTemplates.map((item) => [item.id, item.triggers.map((trigger) => trigger.name)])
		);
		expect(triggers).toEqual({
			blank: [],
			prReviewer: ['Review requested', 'PR opened', 'PR ready for review'],
			ciWatcher: ['CI failed', 'CI digest', 'Slack mentions'],
			dailyStandup: ['Morning summary'],
			releaseNotes: ['PR merged (event)', 'Release notes draft'],
			docsUpkeep: ['PR merged (event)', 'Weekly docs check'],
			notionTriage: ['New page', 'Assigned to {bot}'],
		});
	});
	it('never default to posting, and Blank starts read-only with no instructions', () => {
		for (const item of botTemplates) {
			expect(botPermissionLevels).toContain(item.permissions);
			expect(item.permissions).not.toBe('post');
		}
		expect(botTemplate('blank')).toMatchObject({ permissions: 'read', instructions: null });
		expect(botTemplate('prReviewer').permissions).toBe('tasks');
	});
	it('have three example prompts and a picked icon among its suggestions', () => {
		for (const item of botTemplates) {
			expect(item.examples, item.id).toHaveLength(3);
			expect(isProjectIconColor(item.icon.color), item.id).toBe(true);
			expect(item.icon.suggested, item.id).toContain(item.icon.name);
			expect(new Set(item.icon.suggested).size, item.id).toBe(item.icon.suggested.length);
		}
	});
	it('have every text in the catalog in English and Ukrainian, with the same placeholders', () => {
		for (const item of botTemplates)
			for (const key of keysOf(item)) {
				const en = t('en', key),
					uk = t('uk', key);
				expect(en.trim(), key).not.toBe('');
				expect(uk.trim(), key).not.toBe('');
				// The Ukrainian text is a translation, not the English key left in place.
				expect(uk, key).not.toBe(key);
				expect(uk, key).toMatch(/[А-яЇїІіЄєҐґ]/);
				expect(placeholders(uk), key).toEqual(placeholders(en));
			}
	});
	it('spell the instructions out in English rather than showing their key', () => {
		for (const item of botTemplates) {
			if (!item.instructions) continue;
			const en = t('en', item.instructions);
			expect(en, item.id).not.toBe(item.instructions);
			expect(en.length, item.id).toBeGreaterThan(80);
			expect(en.length, item.id).toBeLessThanOrEqual(8000);
			expect(t('uk', item.instructions).length, item.id).toBeLessThanOrEqual(8000);
		}
	});
	it('fall back to Blank for an unknown id', () => {
		expect(botTemplate('nonsense' as never).id).toBe('blank');
		for (const id of botTemplateIds) expect(botTemplate(id).id).toBe(id);
	});
});
