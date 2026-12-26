/**
 * spec/chat-turns-plans-and-questions#plan-blocks: the visual blocks of a plan and of an answer (spec/chat#answer-drawings). A block is a fenced code
 * block whose language is `plan-<kind>`, with an optional title after it; its lines follow the small syntax below. A block that does not parse is `null` and stays an ordinary code block, so the
 * plan always reads as Markdown.
 */
export type PlanMark = 'new' | 'changed' | 'weak' | null;
export type PlanStep = {
	title: string;
	note: string;
	/** Step numbers (from 1) this one waits for; the step before it when the plan does not say. */
	after: number[];
	files: { path: string; mark: PlanMark; additions: number; deletions: number }[];
};
export type PlanMapNode = { name: string; note: string; mark: PlanMark; lane: number };
export type PlanMapEdge = { from: number; to: number; label: string };
export type PlanVisual =
	| { kind: 'compare'; rows: { label: string; value: string; amount: number }[] }
	| { kind: 'flow'; nodes: { name: string; note: string; mark: PlanMark }[] }
	| { kind: 'map'; lanes: string[]; nodes: PlanMapNode[]; edges: PlanMapEdge[] }
	| {
			kind: 'screen';
			title: string;
			items: (
				| { type: 'row'; cells: string[]; warn: boolean }
				| { type: 'text'; text: string }
				| { type: 'button'; label: string }
			)[];
	  }
	| { kind: 'steps'; steps: PlanStep[] }
	| {
			kind: 'decision';
			question: string;
			options: { label: string; note: string; recommended: boolean }[];
	  }
	| { kind: 'risks'; risks: { title: string; note: string; chance: Level; harm: Level }[] }
	| { kind: 'rollout'; stages: { label: string; note: string; percent: number }[] }
	| { kind: 'chart'; line: boolean; points: { label: string; value: string; amount: number }[] }
	| { kind: 'tree'; nodes: PlanTreeNode[] };
export type PlanTreeNode = {
	name: string;
	note: string;
	mark: PlanMark;
	folder: boolean;
	children: PlanTreeNode[];
};
type Level = 1 | 2 | 3;
export const planBlockKinds = [
	'compare',
	'flow',
	'map',
	'screen',
	'steps',
	'decision',
	'risks',
	'rollout',
	'chart',
	'tree',
] as const satisfies readonly PlanVisual['kind'][];

const limit = 400,
	maxRows = 40;
/** `Name: note`; the first colon followed by a space splits, so `api/menu.ts:12` stays whole. */
function named(text: string): { name: string; note: string } {
	const at = text.search(/:(?=\s|$)/);
	return at < 0
		? { name: text.trim(), note: '' }
		: { name: text.slice(0, at).trim(), note: text.slice(at + 1).trim() };
}
function marked(line: string): { mark: PlanMark; text: string } {
	const match = /^([+~!])\s+(.*)$/.exec(line);
	return match
		? {
				mark: match[1] === '+' ? 'new' : match[1] === '~' ? 'changed' : 'weak',
				text: match[2]!,
			}
		: { mark: null, text: line };
}

/** `Now, by hand: 2 h | 120`: the number after `|` sets the bar's length. */
function measured(line: string) {
	const match = /^(.*?):\s+(.+?)\s*\|\s*(\d+(?:\.\d+)?)$/.exec(line);
	return match && { label: match[1]!.trim(), value: match[2]!.trim(), amount: Number(match[3]) };
}
function compare(lines: string[]): PlanVisual | null {
	const rows = lines.map(measured);
	return rows.length >= 2 && rows.length <= 6 && rows.every((row) => row !== null && row.label)
		? rows.some((row) => row!.amount > 0)
			? { kind: 'compare', rows: rows.map((row) => row!) }
			: null
		: null;
}
/** One node a line, in order: `+ Parse: dish rows`. */
function flow(lines: string[]): PlanVisual | null {
	const nodes = lines.map((line) => {
		const { mark, text } = marked(line);
		return { ...named(text), mark };
	});
	return nodes.length >= 2 && nodes.length <= 8 && nodes.every((node) => node.name)
		? { kind: 'flow', nodes }
		: null;
}
/** `[lane]`, its nodes, and the links `A -> B: what goes over it` anywhere. */
function map(lines: string[]): PlanVisual | null {
	const lanes: string[] = [],
		nodes: PlanMapNode[] = [],
		links: { from: string; to: string; label: string }[] = [];
	for (const line of lines) {
		const lane = /^\[(.+)\]$/.exec(line),
			link = /^(.+?)\s+->\s+(.+)$/.exec(line);
		if (lane) lanes.push(lane[1]!.trim());
		else if (link) {
			const target = named(link[2]!);
			links.push({ from: link[1]!.trim(), to: target.name, label: target.note });
		} else {
			if (!lanes.length) return null;
			const { mark, text } = marked(line),
				node = named(text);
			if (!node.name || nodes.some((other) => other.name === node.name)) return null;
			nodes.push({ ...node, mark, lane: lanes.length - 1 });
		}
	}
	const at = (name: string) => nodes.findIndex((node) => node.name === name),
		edges = links.map((link) => ({ from: at(link.from), to: at(link.to), label: link.label }));
	return lanes.length <= 5 &&
		nodes.length >= 2 &&
		nodes.length <= 16 &&
		edges.length >= 1 &&
		edges.length <= 30 &&
		edges.every((edge) => edge.from >= 0 && edge.to >= 0 && edge.from !== edge.to)
		? { kind: 'map', lanes, nodes, edges }
		: null;
}
/** A title line, then `| a | b |` rows (`! | a | b |` needs attention), `[Button]` and plain text. */
function screen(lines: string[]): PlanVisual | null {
	const [title, ...rest] = lines;
	if (!title || !rest.length || /^[|[!]/.test(title)) return null;
	const items = rest.map((line) => {
		const row = /^(!\s*)?\|(.+)\|$/.exec(line),
			button = /^\[(.+)\]$/.exec(line);
		if (row)
			return {
				type: 'row' as const,
				cells: row[2]!.split('|').map((cell) => cell.trim()),
				warn: !!row[1],
			};
		if (button) return { type: 'button' as const, label: button[1]!.trim() };
		return { type: 'text' as const, text: line };
	});
	return items.every((item) => item.type !== 'row' || item.cells.length <= 5)
		? { kind: 'screen', title, items }
		: null;
}
/** `Title: note (after 1, 2)`, or `(after start)` for one that waits for nothing, then its files indented: `+ api/import.ts +180 -20`. */
function steps(source: string[]): PlanVisual | null {
	const out: PlanStep[] = [];
	for (const raw of source) {
		const line = raw.trim(),
			file = /^([+~])\s+(\S+)((?:\s+[+\-−]\d+)*)$/.exec(line);
		if (/^\s/.test(raw) && file) {
			const count = (sign: RegExp) => Number(sign.exec(file[3]!)?.[1] ?? 0);
			out.at(-1)?.files.push({
				path: file[2]!,
				mark: file[1] === '+' ? 'new' : 'changed',
				additions: count(/\+(\d+)/),
				deletions: count(/[-−](\d+)/),
			});
			if (!out.length) return null;
			continue;
		}
		if (/^\s/.test(raw)) return null;
		const waits = /\s*\(after\s+(start|\d+(?:\s*,\s*\d+)*)\)$/.exec(line),
			{ name, note } = named(
				(waits ? line.slice(0, waits.index) : line).replace(/^\d+[.)]\s+/, '')
			),
			number = out.length + 1,
			after = waits
				? waits[1] === 'start'
					? []
					: waits[1]!.split(',').map(Number)
				: number > 1
					? [number - 1]
					: [];
		if (!name || after.some((step) => step < 1 || step >= number)) return null;
		out.push({ title: name, note, after, files: [] });
	}
	return out.length && out.length <= 20 ? { kind: 'steps', steps: out } : null;
}
/** The question, then `* Option: what it means` for the one the agent advises and `- Option: …` for the others. */
function decision(lines: string[]): PlanVisual | null {
	const [question, ...rest] = lines,
		options = rest.map((line) => {
			const match = /^([*-])\s+(.*)$/.exec(line);
			if (!match) return null;
			const { name, note } = named(match[2]!);
			return name ? { label: name, note, recommended: match[1] === '*' } : null;
		});
	return question &&
		!/^[*-]\s/.test(question) &&
		options.length >= 2 &&
		options.length <= 5 &&
		options.every((option) => option !== null) &&
		options.filter((option) => option!.recommended).length === 1 &&
		new Set(options.map((option) => option!.label)).size === options.length
		? { kind: 'decision', question, options: options.map((option) => option!) }
		: null;
}
/** `[chance 1-3, harm 1-3] Risk: what the plan does about it`. */
function risks(lines: string[]): PlanVisual | null {
	const out = lines.map((line) => {
		const match = /^\[([1-3])\s*,\s*([1-3])\]\s+(.+)$/.exec(line);
		if (!match) return null;
		const { name, note } = named(match[3]!);
		return {
			title: name,
			note,
			chance: Number(match[1]) as Level,
			harm: Number(match[2]) as Level,
		};
	});
	return out.length && out.length <= 9 && out.every((risk) => risk?.title)
		? { kind: 'risks', risks: out.map((risk) => risk!) }
		: null;
}
/** `5 venues: week 1 | 10%`. */
function rollout(lines: string[]): PlanVisual | null {
	const stages = lines.map((line) => {
		const match = /^(.+?)\s*\|\s*(\d{1,3})\s*%$/.exec(line);
		if (!match || Number(match[2]) > 100) return null;
		const { name, note } = named(match[1]!);
		return { label: name, note, percent: Number(match[2]) };
	});
	return stages.length >= 2 && stages.length <= 6 && stages.every((stage) => stage?.label)
		? { kind: 'rollout', stages: stages.map((stage) => stage!) }
		: null;
}
/** The rows of `compare`, more of them; a first line `line` joins the points of a trend, otherwise they are bars. */
function chart(lines: string[]): PlanVisual | null {
	const line = lines[0] === 'line',
		points = (line ? lines.slice(1) : lines).map(measured);
	return points.length >= (line ? 3 : 2) &&
		points.length <= (line ? 40 : 15) &&
		points.every((point) => point?.label) &&
		points.some((point) => point!.amount > 0)
		? { kind: 'chart', line, points: points.map((point) => point!) }
		: null;
}
/** Folders and files by indentation: `src/`, under it `+ cart.ts: totals`. The bars of `tree` output are read as indentation. */
function tree(source: string[]): PlanVisual | null {
	const nodes: PlanTreeNode[] = [],
		open: { indent: number; node: PlanTreeNode }[] = [];
	for (const raw of source) {
		const [, lead, rest] = /^([\s│├└─|`]*)(.*)$/.exec(raw.replace(/\t/g, '  '))!,
			{ mark, text } = marked(rest!),
			{ name, note } = named(text),
			indent = lead!.length;
		if (!name) return null;
		while (open.length && open.at(-1)!.indent >= indent) open.pop();
		const node: PlanTreeNode = { name, note, mark, folder: name.endsWith('/'), children: [] },
			parent = open.at(-1)?.node;
		if (parent) parent.folder = true;
		(parent?.children ?? nodes).push(node);
		open.push({ indent, node });
	}
	return source.length >= 2 && source.length <= 60 && open.length <= 8
		? { kind: 'tree', nodes }
		: null;
}
const parsers: Record<PlanVisual['kind'], (lines: string[], raw: string[]) => PlanVisual | null> = {
	compare,
	flow,
	map,
	screen,
	steps: (_lines, raw) => steps(raw),
	decision,
	risks,
	rollout,
	chart,
	tree: (_lines, raw) => tree(raw),
};
const fenceName = /^plan-([a-z]+)(?:\s+(.*))?$/;
/** The title after the block's name (` ```plan-map Payment path `); empty when there is none. */
export const planBlockTitle = (info: string) =>
	fenceName.exec(info.trim())?.[2]?.trim().slice(0, 120) ?? '';
/** A fence's language and text as a visual block; `null` for another language or a block that does not parse. */
export function parsePlanBlock(info: string, text: string): PlanVisual | null {
	const kind = fenceName.exec(info.trim())?.[1] as PlanVisual['kind'] | undefined;
	if (!kind || !(planBlockKinds as readonly string[]).includes(kind)) return null;
	const raw = text
		.replace(/\r\n?/g, '\n')
		.split('\n')
		.map((line) => line.trimEnd())
		.filter((line) => line.trim());
	if (!raw.length || raw.length > maxRows * 3 || raw.some((line) => line.length > limit))
		return null;
	return parsers[kind](
		raw.map((line) => line.trim()),
		raw
	);
}

/** The steps side by side in time: each column runs at once and waits for the columns before it. */
export function planStepColumns(steps: readonly PlanStep[]): number[][] {
	const level: number[] = [];
	steps.forEach((step, index) => {
		level[index] = Math.max(-1, ...step.after.map((number) => level[number - 1] ?? -1)) + 1;
	});
	const columns: number[][] = [];
	level.forEach((column, index) => (columns[column] ??= []).push(index));
	return columns;
}
/** New lines by the first folder of a path, the largest first. */
export function planSize(steps: readonly PlanStep[]): { name: string; additions: number }[] {
	const sizes = new Map<string, number>();
	for (const file of steps.flatMap((step) => step.files))
		if (file.additions) {
			const name = file.path.split('/')[0]!;
			sizes.set(name, (sizes.get(name) ?? 0) + file.additions);
		}
	return [...sizes]
		.map(([name, additions]) => ({ name, additions }))
		.sort((a, b) => b.additions - a.additions);
}
export type PlanTotals = { steps: number; files: number; risks: number; decisions: number };
/** The numbers at the top of a plan, counted from its blocks. */
export function planTotals(blocks: readonly PlanVisual[]): PlanTotals {
	const files = new Set<string>(),
		totals = { steps: 0, files: 0, risks: 0, decisions: 0 };
	for (const block of blocks) {
		if (block.kind === 'steps') {
			totals.steps += block.steps.length;
			for (const step of block.steps) for (const file of step.files) files.add(file.path);
		} else if (block.kind === 'risks') totals.risks += block.risks.length;
		else if (block.kind === 'decision') totals.decisions++;
	}
	return { ...totals, files: files.size };
}

/** spec/chat-turns-plans-and-questions#plan-notes: what the person marked on a plan that waits — comments by section and answers by question. */
export type PlanNotes = {
	comments: Readonly<Record<string, string>>;
	picks: Readonly<Record<string, string>>;
};
export const noPlanNotes: PlanNotes = { comments: {}, picks: {} };
/** Comments and the answers that differ from what the agent advises: approving takes the advised ones. */
export function planNoteLines(notes: PlanNotes, blocks: readonly PlanVisual[]): string[] {
	const picked = blocks.flatMap((block) => {
		if (block.kind !== 'decision') return [];
		const pick = block.options.find((option) => option.label === notes.picks[block.question]);
		return pick && !pick.recommended ? [`Answer to "${block.question}": ${pick.label}`] : [];
	});
	return [
		...picked,
		...Object.entries(notes.comments).flatMap(([section, text]) =>
			text.trim() ? [`On "${section}": ${text.trim()}`] : []
		),
	];
}
