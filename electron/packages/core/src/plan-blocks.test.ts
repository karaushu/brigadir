import { describe, expect, it } from 'vitest';
import {
	parsePlanBlock,
	planBlockTitle,
	planNoteLines,
	planSize,
	planStepColumns,
	planTotals,
	type PlanVisual,
} from './plan-blocks';

const stepsText = `Parse the file: CSV and XLSX become rows
  + api/menu/import.ts +180
Check the rows: prices and duplicates
  + api/menu/validate.ts +140
Show the preview (after 1)
  + admin/Preview.tsx +220
Save in one request (after 2, 3)
  ~ api/menu/api.ts +70 -20`;
const steps = parsePlanBlock('plan-steps', stepsText) as Extract<PlanVisual, { kind: 'steps' }>;

describe('plan blocks (spec/chat-turns-plans-and-questions#plan-blocks)', () => {
	it('reads every kind', () => {
		expect(parsePlanBlock('plan-compare', 'Now: 2 h | 120\nThen: 1 min | 1')).toEqual({
			kind: 'compare',
			rows: [
				{ label: 'Now', value: '2 h', amount: 120 },
				{ label: 'Then', value: '1 min', amount: 1 },
			],
		});
		expect(parsePlanBlock('plan-flow', 'File: CSV\n+ Parse: rows\n~ Save')).toEqual({
			kind: 'flow',
			nodes: [
				{ name: 'File', note: 'CSV', mark: null },
				{ name: 'Parse', note: 'rows', mark: 'new' },
				{ name: 'Save', note: '', mark: 'changed' },
			],
		});
		expect(
			parsePlanBlock(
				'plan-map',
				'[admin]\n+ Upload\n[api]\n~ Save: one request\nUpload -> Save: rows'
			)
		).toEqual({
			kind: 'map',
			lanes: ['admin', 'api'],
			nodes: [
				{ name: 'Upload', note: '', mark: 'new', lane: 0 },
				{ name: 'Save', note: 'one request', mark: 'changed', lane: 1 },
			],
			edges: [{ from: 0, to: 1, label: 'rows' }],
		});
		expect(
			parsePlanBlock('plan-screen', 'Import\n| Soup | 185 |\n! | Pie | no price |\n[Add]')
		).toEqual({
			kind: 'screen',
			title: 'Import',
			items: [
				{ type: 'row', cells: ['Soup', '185'], warn: false },
				{ type: 'row', cells: ['Pie', 'no price'], warn: true },
				{ type: 'button', label: 'Add' },
			],
		});
		expect(parsePlanBlock('plan-decision', 'Duplicates?\n* Ask: safe\n- Skip')).toEqual({
			kind: 'decision',
			question: 'Duplicates?',
			options: [
				{ label: 'Ask', note: 'safe', recommended: true },
				{ label: 'Skip', note: '', recommended: false },
			],
		});
		expect(parsePlanBlock('plan-risks', '[3, 1] Unknown columns: the venue maps them')).toEqual({
			kind: 'risks',
			risks: [{ title: 'Unknown columns', note: 'the venue maps them', chance: 3, harm: 1 }],
		});
		expect(parsePlanBlock('plan-rollout', '5 venues: week 1 | 10%\nAll | 100%')).toEqual({
			kind: 'rollout',
			stages: [
				{ label: '5 venues', note: 'week 1', percent: 10 },
				{ label: 'All', note: '', percent: 100 },
			],
		});
	});
	it('leaves a block it cannot read to Markdown', () => {
		for (const [info, text] of [
			['ts', 'const a = 1;'],
			['plan-chart', 'a: 1'],
			['plan-flow', 'Only one'],
			['plan-map', '[a]\nX\nX -> Missing: y'],
			['plan-map', 'X\nX -> Y'],
			['plan-decision', 'Q?\n- A\n- B'],
			['plan-risks', '[4, 1] Too likely'],
			['plan-rollout', 'All | 120%\nX | 1%'],
			['plan-steps', 'One (after 2)\nTwo'],
			['plan-steps', '  + a.ts +1'],
			['plan-steps', ''],
		] as const)
			expect(parsePlanBlock(info, text), `${info}: ${text}`).toBeNull();
	});
	it('reads steps with their files and puts the ones that run at once in one column', () => {
		expect(steps.steps.map((step) => step.after)).toEqual([[], [1], [1], [2, 3]]);
		expect(steps.steps[3]!.files).toEqual([
			{ path: 'api/menu/api.ts', mark: 'changed', additions: 70, deletions: 20 },
		]);
		expect(planStepColumns(steps.steps)).toEqual([[0], [1, 2], [3]]);
		expect(planSize(steps.steps)).toEqual([
			{ name: 'api', additions: 390 },
			{ name: 'admin', additions: 220 },
		]);
		expect(planTotals([steps])).toEqual({ steps: 4, files: 4, risks: 0, decisions: 0 });
	});
	it('sends comments and only the answers that differ from the advice (spec/chat-turns-plans-and-questions#plan-notes)', () => {
		const block = parsePlanBlock('plan-decision', 'Duplicates?\n* Ask\n- Skip')!;
		expect(
			planNoteLines({ comments: { Steps: ' add tests ' }, picks: { 'Duplicates?': 'Skip' } }, [
				block,
			])
		).toEqual(['Answer to "Duplicates?": Skip', 'On "Steps": add tests']);
		expect(
			planNoteLines({ comments: { Steps: '' }, picks: { 'Duplicates?': 'Ask' } }, [block])
		).toEqual([]);
	});
});
it('lets a step start at once beside the first (spec/chat-turns-plans-and-questions#plan-blocks)', () => {
	const block = parsePlanBlock('plan-steps', 'Server\nApp (after start)\nCheck (after 1, 2)\nShip');
	expect(block?.kind === 'steps' && planStepColumns(block.steps)).toEqual([[0, 1], [2], [3]]);
});

it('reads a chart as bars or, after `line`, as a trend (spec/chat-turns-plans-and-questions#plan-blocks)', () => {
	expect(parsePlanBlock('plan-chart Load', 'Mon: 1 s | 1\nTue: 0 | 0')).toEqual({
		kind: 'chart',
		line: false,
		points: [
			{ label: 'Mon', value: '1 s', amount: 1 },
			{ label: 'Tue', value: '0', amount: 0 },
		],
	});
	expect(parsePlanBlock('plan-chart', 'line\nA: 1 | 1\nB: 2 | 2\nC: 3 | 3')).toMatchObject({
		line: true,
	});
	expect(parsePlanBlock('plan-chart', 'line\nA: 1 | 1\nB: 2 | 2')).toBeNull();
	expect(parsePlanBlock('plan-chart', 'A: 0 | 0\nB: 0 | 0')).toBeNull();
});
it('reads a file tree by indentation, also with the bars of `tree` output', () => {
	const node = (name: string, mark: string | null, children: unknown[] = [], note = '') => ({
		name,
		note,
		mark,
		folder: children.length > 0,
		children,
	});
	const nodes = [
		node('src/', null, [
			node('cart.ts', 'new', [], 'totals'),
			node('ui', null, [node('a.ts', null)]),
		]),
		node('README.md', 'changed'),
	];
	expect(
		parsePlanBlock('plan-tree', 'src/\n  + cart.ts: totals\n  ui\n    a.ts\n~ README.md')
	).toEqual({ kind: 'tree', nodes });
	expect(
		parsePlanBlock('plan-tree', 'src/\n├── + cart.ts: totals\n└── ui\n    └── a.ts\n~ README.md')
	).toEqual({ kind: 'tree', nodes });
	expect(parsePlanBlock('plan-tree', 'one.ts')).toBeNull();
});
it('reads the title after the name', () => {
	expect(planBlockTitle('plan-map Payment path')).toBe('Payment path');
	expect(planBlockTitle('plan-map')).toBe('');
});
