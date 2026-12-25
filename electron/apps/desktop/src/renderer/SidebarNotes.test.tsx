import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { NoteSummary, Project } from '@brigadir/core';

/** A server render cannot type into the filter: the test sets its text through `useState('')`. */
const hoisted = vi.hoisted(() => ({
	query: null as string | null,
	notes: null as NoteSummary[] | null,
}));
vi.mock('react', async (load) => {
	const actual = await load<typeof import('react')>();
	const useState = ((init: unknown) => {
		const value = typeof init === 'function' ? (init as () => unknown)() : init;
		if (value === '' && hoisted.query !== null) return [hoisted.query, () => {}];
		return actual.useState(init);
	}) as typeof actual.useState;
	return { ...actual, default: { ...actual, useState }, useState };
});
vi.mock('./NotesScreen', () => ({ useNotes: () => hoisted.notes }));
vi.stubGlobal('window', { brigadir: {} });
const { SidebarNotes } = await import('./SidebarNotes');

const project = (id: string, name: string): Project => ({ id, name, path: `/work/${id}` });
const note = (id: string, title: string, projectId: string | null): NoteSummary => ({
	id,
	title,
	project: projectId,
	updatedAt: '2026-12-17T10:00:00.000Z',
	tasks: 0,
	taskKeys: [],
});
const projects = [project('shop', 'Shop'), project('api', 'API'), project('docs', 'Docs')];
const render = () =>
	renderToStaticMarkup(
		<SidebarNotes
			locale="en"
			projects={projects}
			selected={null}
			onOpen={() => {}}
			onCreateTask={() => {}}
			onSplit={() => {}}
		/>
	);
/** Each group in order: its id, its notes and whether its header has the `+` for a new note in it. */
const groups = (html: string) =>
	html
		.split('<section')
		.slice(1)
		.map((part) => ({
			id: /data-notes-group="([^"]*)"/.exec(part)?.[1],
			notes: [...part.matchAll(/data-sidebar-note="([^"]*)"/g)].map((match) => match[1]),
			plus: /data-note-new="/.test(part),
		}));

beforeEach(() => {
	hoisted.query = null;
	hoisted.notes = [
		note('n1', 'Checkout totals', 'shop'),
		note('n2', 'Loose idea', null),
		note('n3', 'Rate limits', 'api'),
		note('n4', 'From a removed project', 'gone'),
	];
});

describe('spec/notifications-slack-notes-and-schedules#notes-entry the Notes sidebar', () => {
	it('lists every project without a filter, one without notes empty with its +', () => {
		const html = render();
		expect(groups(html)).toEqual([
			{ id: 'none', notes: ['n2', 'n4'], plus: false },
			{ id: 'shop', notes: ['n1'], plus: true },
			{ id: 'api', notes: ['n3'], plus: true },
			{ id: 'docs', notes: [], plus: true },
		]);
		const docs = html.split('<section').find((part) => part.includes('data-notes-group="docs"'))!;
		expect(docs).toMatch(/count[^"]*">0</);
		expect(docs).toContain('New note · Docs');
	});
	it('says how much of the checklist is done and one line of the note', () => {
		hoisted.notes = [
			{
				...note('n1', 'Checkout totals', 'shop'),
				checks: { done: 2, total: 4 },
				excerpt: 'Returns page',
			},
		];
		expect(render()).toMatch(/<b>2 of 4 done<\/b> · Returns page/);
	});
	it('shows No project only when it has notes', () => {
		hoisted.notes = [note('n1', 'Checkout totals', 'shop')];
		expect(groups(render()).map((group) => group.id)).toEqual(['shop', 'api', 'docs']);
	});
	it('keeps the project groups when there are no notes at all', () => {
		hoisted.notes = [];
		const html = render();
		expect(groups(html).map((group) => group.id)).toEqual(['shop', 'api', 'docs']);
		expect(html).not.toContain('No notes yet');
	});
	it('leaves only the groups with matches under a filter', () => {
		hoisted.query = 'rate';
		expect(groups(render())).toEqual([{ id: 'api', notes: ['n3'], plus: true }]);
		hoisted.query = 'idea';
		expect(groups(render())).toEqual([{ id: 'none', notes: ['n2'], plus: false }]);
		hoisted.query = 'nothing like it';
		const html = render();
		expect(groups(html)).toEqual([]);
		expect(html).toContain('No matches');
	});
});
