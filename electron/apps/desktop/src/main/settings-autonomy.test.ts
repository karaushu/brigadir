import { describe, expect, it } from 'vitest';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	defaultAppSettings,
	defaultAutonomySettings,
	defaultStopEntries,
	defaultStopList,
} from '@brigadir/core';
import { Settings } from './settings';

async function withRoot(run: (root: string) => Promise<void>) {
	const root = await mkdtemp(join(tmpdir(), 'brigadir-settings-autonomy-'));
	try {
		await run(root);
	} finally {
		await rm(root, { recursive: true, force: true });
	}
}
/** A legacy settings file (as in settings.test.ts: appearance and language only) plus the given fields. */
const write = (root: string, settings: Record<string, unknown>) =>
	writeFile(
		join(root, 'settings.json'),
		JSON.stringify({
			schemaVersion: 1,
			settings: { appearance: 'dark', language: 'en', ...settings },
		})
	);
const table = (answer: string) => ({
	plan: answer,
	planDisputes: answer,
	gaps: answer,
	questions: answer,
	hire: answer,
	model: answer,
	codeDisputes: answer,
	workerQuestions: answer,
	pullRequest: answer,
	ci: answer,
	budget: answer,
	prComments: answer,
});

describe("main's read of Settings ▸ Autonomy (spec/autonomy#data)", () => {
	it('no settings file: autonomy reads as its defaults', () =>
		withRoot(async (root) => {
			expect((await new Settings(root).read()).autonomy).toEqual(defaultAutonomySettings);
		}));
	it('a file from before autonomy reads it as its defaults', () =>
		withRoot(async (root) => {
			await write(root, { appearance: 'dark' });
			const read = await new Settings(root).read();
			expect(read.autonomy).toEqual({
				level: 'off',
				custom: null,
				stopList: defaultStopEntries(),
			});
			expect(read.autonomy.stopList).toHaveLength(11);
			expect(read.appearance).toBe('dark');
		}));
	it('a missing field reads as its default, the others are kept', () =>
		withRoot(async (root) => {
			await write(root, { autonomy: { level: 'full' } });
			expect((await new Settings(root).read()).autonomy).toEqual({
				level: 'full',
				custom: null,
				stopList: defaultStopEntries(),
			});
			await write(root, { autonomy: { stopList: [{ text: 'Deploy', ask: false }] } });
			expect((await new Settings(root).read()).autonomy).toEqual({
				level: 'off',
				custom: null,
				stopList: [{ text: 'Deploy', ask: false }],
			});
		}));
	it('a hand-edited stop list is read: one line each, trimmed, cut at 200 characters, the first 32', () =>
		withRoot(async (root) => {
			await write(root, {
				autonomy: {
					level: 'light',
					custom: null,
					stopList: [
						'  Не чіпати продакшн ',
						'Two\nlines',
						'z'.repeat(300),
						...Array.from({ length: 40 }, (_, i) => `Entry ${i}`),
					],
				},
			});
			const { stopList } = (await new Settings(root).read()).autonomy;
			expect(stopList[0]).toEqual({ text: 'Не чіпати продакшн', ask: true });
			expect(stopList[1]!.text).not.toMatch(/[\r\n]/);
			expect(stopList[2]).toEqual({ text: 'z'.repeat(200), ask: true });
			expect(stopList).toHaveLength(32);
		}));
	it('a stop list of plain strings, or entries without ask, reads as ask: true (spec/autonomy#data)', () =>
		withRoot(async (root) => {
			await write(root, {
				autonomy: {
					level: 'light',
					custom: null,
					stopList: [
						...defaultStopList.slice(0, 2),
						{ text: 'Deploy' },
						{ text: 'Post or reply in Slack', ask: false },
					],
				},
			});
			expect((await new Settings(root).read()).autonomy.stopList).toEqual([
				{ text: defaultStopList[0], ask: true },
				{ text: defaultStopList[1], ask: true },
				{ text: 'Deploy', ask: true },
				{ text: 'Post or reply in Slack', ask: false },
			]);
		}));
	it('saves and reads back the level, the Custom table and the stop list (sorted keys, schema version)', () =>
		withRoot(async (root) => {
			const settings = new Settings(root);
			const autonomy = {
				level: 'custom' as const,
				custom: table('you'),
				stopList: [
					{ text: 'Deploy', ask: true },
					{ text: 'Post or reply in Slack', ask: false },
				],
			};
			autonomy.custom.pullRequest = 'agent';
			await settings.save({ ...defaultAppSettings, autonomy } as never);
			expect((await new Settings(root).read()).autonomy).toEqual(autonomy);
			const text = await readFile(join(root, 'settings.json'), 'utf8');
			const doc = JSON.parse(text) as { schemaVersion: number; settings: { autonomy: unknown } };
			expect(doc.schemaVersion).toBe(1);
			expect(Object.keys(doc.settings.autonomy as object)).toEqual(['custom', 'level', 'stopList']);
			// rule 10: sorted keys inside each entry too.
			expect(
				(doc.settings.autonomy as { stopList: object[] }).stopList.map((entry) =>
					Object.keys(entry)
				)
			).toEqual([
				['ask', 'text'],
				['ask', 'text'],
			]);
		}));
	it('save refuses a stop list over 32 entries', () =>
		withRoot(async (root) => {
			const stopList = Array.from({ length: 33 }, (_, i) => ({ text: `Entry ${i}`, ask: true }));
			expect(() =>
				new Settings(root).save({
					...defaultAppSettings,
					autonomy: { ...defaultAutonomySettings, stopList },
				})
			).toThrow();
		}));
});
