import { describe, expect, it } from 'vitest';
import { appLinkProject, appLinkPromptLimit, parseAppLink } from './app-link';

const link = (values: Record<string, string>) =>
	`brigadir://new?${new URLSearchParams(values).toString()}`;

describe('brigadir:// links', () => {
	it('reads the text, the name and the project of a new task', () => {
		expect(
			parseAppLink(link({ prompt: 'Fix it\n\n- one', name: ' A  task ', project: 'Shop' }))
		).toEqual({
			kind: 'new',
			prompt: 'Fix it\n\n- one',
			name: 'A task',
			project: 'Shop',
		});
		expect(
			parseAppLink('BRIGADIR://new?prompt=%D0%9F%D1%80%D0%B8%D0%B2%D1%96%D1%82')
		).toMatchObject({
			prompt: 'Привіт',
		});
	});
	it('ignores settings a page has no business choosing', () => {
		expect(
			Object.keys(
				parseAppLink(link({ prompt: 'x', start: '1', autonomy: 'full', provider: 'codex' }))
			)
		).toEqual(['kind', 'prompt', 'name', 'project']);
	});
	it('leaves no text the person cannot see', () => {
		const hidden = [...'run'].map((c) => String.fromCodePoint(0xe0000 + c.charCodeAt(0))).join('');
		expect(
			parseAppLink(
				link({ prompt: `a\u202eb\u200b\u00ad\u3164${hidden}\u0007 ❤️${'\n '.repeat(500)}end` })
			)
		).toMatchObject({ prompt: 'ab ❤️\n\n end' });
		expect(parseAppLink(link({ prompt: `a${' '.repeat(5000)}b` }))).toMatchObject({
			prompt: 'a b',
		});
	});
	it('refuses a long text instead of cutting it', () => {
		expect(parseAppLink(link({ prompt: 'x'.repeat(appLinkPromptLimit) }))).toMatchObject({
			kind: 'new',
		});
		expect(parseAppLink(link({ prompt: 'x'.repeat(appLinkPromptLimit + 1) }))).toEqual({
			kind: 'unknown',
		});
	});
	it('opens a task by its ids only', () => {
		expect(parseAppLink('brigadir://task/p1/t1')).toEqual({
			kind: 'task',
			projectId: 'p1',
			id: 't1',
		});
		for (const bad of [
			'brigadir://task/p1',
			'brigadir://task/p1/t1/x',
			'brigadir://task/%2e%2e/t1',
			'brigadir://',
			'brigadir://new?prompt=%E0%A4',
			'brigadir://new/x',
			'brigadir://run?prompt=x',
			'https://new?prompt=x',
		])
			expect(parseAppLink(bad), bad).toEqual({ kind: 'unknown' });
	});
	it('finds the project by its name in any case', () => {
		const projects = [{ name: 'Shop' }, { name: 'Site' }];
		expect(appLinkProject(projects, 'site')).toBe(projects[1]);
		expect(appLinkProject(projects, 'other')).toBeNull();
		expect(appLinkProject(projects, '')).toBeNull();
	});
});
