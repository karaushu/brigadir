import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { noPlanNotes, parsePlanBlock } from '@brigadir/core';
import { markdown } from './markdown';
import { planSections, PlanView } from './PlanView';
import { planVisualHtml } from './plan-visual';

const fence = (kind: string, text: string) => `\`\`\`plan-${kind}\n${text}\n\`\`\``;
const plan = [
	'# Menu import',
	'One file instead of two hours.',
	'## Steps',
	fence('steps', 'Parser\n  + api/parse.ts +10\nScreen (after start)\n  + admin/Import.tsx +20'),
	'## Missing dishes',
	fence('decision', 'What about them?\n* Hide: one click back\n- Keep: stays on sale'),
	'## Notes',
	fence('chart', 'not a block'),
].join('\n\n');
const view = (props: Partial<Parameters<typeof PlanView>[0]> = {}) =>
	renderToStaticMarkup(
		<PlanView
			tokens={markdown.parse(plan, {})}
			locale="en"
			render={(html) => <div dangerouslySetInnerHTML={{ __html: html }} />}
			{...props}
		/>
	);
const names = (html: string) => [...html.matchAll(/data-plan-section="([^"]+)"/g)].map((m) => m[1]);

it('puts the numbers and the decision at the top, and keeps the text order when it does not lift (spec/chat-turns-plans-and-questions#plan-page)', () => {
	const html = view();
	expect(names(html)).toEqual(['Menu import', 'Missing dishes', 'Steps', 'Notes']);
	expect(names(view({ lift: false }))).toEqual(['Menu import', 'Steps', 'Missing dishes', 'Notes']);
	expect(
		[...html.matchAll(/data-total="(\w+)"><dd>(\d+)<\/dd>/g)].map((m) => [m[1], m[2]])
	).toEqual([
		['steps', '2'],
		['files', '2'],
		['decisions', '1'],
	]);
	// A block the app does not know stays code.
	expect(html).toContain('not a block');
});
it('takes answers and comments only while the plan waits (spec/chat-turns-plans-and-questions#plan-notes)', () => {
	expect(view()).not.toContain('Comment on');
	expect(view()).toMatch(/disabled=""[^>]*type="radio"/);
	const open = view({
		notes: { comments: { Steps: 'Screen first' }, picks: { 'What about them?': 'Keep' } },
		onNotes: () => {},
	});
	expect(open).toContain('Comment on “Steps”');
	expect(open).toContain('Screen first');
	expect(open).not.toMatch(/disabled=""[^>]*type="radio"/);
	expect(open).toMatch(/data-selected="true"(?:(?!<\/label>).)*Keep/);
	expect(view({ notes: noPlanNotes, onNotes: () => {} })).toMatch(
		/data-selected="true"(?:(?!<\/label>).)*Hide/
	);
});
it('draws every block without style attributes, which the phone refuses, and escapes the agent’s text (spec/chat-turns-plans-and-questions#plan-blocks)', () => {
	const blocks = {
		compare: 'Now: <b>2 h</b> | 120\nAfter: 3 min | 3',
		flow: '+ <img src=x>: a\nB',
		map: '[A]\n+ <script>: a\nB\n[C]\nD\nE\n<script> -> D: same words\n<script> -> E: same words\nB -> D: back',
		screen: 'Menu\n| <i>a</i> | b |\n[Go]',
		steps: 'A\n  + <x>/a.ts +1\nB (after start)\n  ~ y/b.ts +2 -1',
		decision: 'Q\n* <u>A</u>: a\n- B: b',
		risks: '[2, 3] <x>: y',
		rollout: '<x>: a | 10%\nAll | 100%',
		chart: 'line\n<x>: <b>1</b> | 1\nB: 2 | 2\nC: 0 | 0',
		tree: '<x>/\n  + <img>: a\n! b',
	};
	for (const [kind, text] of Object.entries(blocks)) {
		const block = parsePlanBlock(`plan-${kind}`, text);
		expect(block, kind).not.toBeNull();
		const html = planVisualHtml(block!, 'uk', 'p');
		expect(html, kind).not.toMatch(/ style=|<script|<img|<x>|<u>|\(plan\)|undefined|NaN/);
	}
});
it('keeps a section before the first heading', () => {
	expect(
		planSections(markdown.parse('Text\n\n## A', {}), 'en', 'p', true).map((s) => s.name)
	).toEqual([null, 'A']);
});
