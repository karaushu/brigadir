import { useEffect, useMemo, useState } from 'react';
import { parsePlanBlock, planBlockTitle, t, type Locale, type PlanVisual } from '@brigadir/core';
import type { MarkdownTokens } from './markdown';
import { drawsMermaid, loadMermaid, mermaidReady, mermaidSource, mermaidSvg } from './mermaid';
import { planVisualHtml } from './plan-visual';

/** spec/chat#answer-drawings: a block of an answer that is drawn. `html` takes an id of its own, for the marks inside an SVG;
 *  `load` — what draws it is not loaded yet, and `html` is empty until then. */
export type Drawing = {
	title: string;
	source: string;
	html(id: string): string;
	load?: () => Promise<void>;
};
const names = {
	compare: 'Comparison (drawing)',
	flow: 'Flow (drawing)',
	map: 'Diagram (drawing)',
	screen: 'Screen (drawing)',
	steps: 'Steps (drawing)',
	decision: 'Choice (drawing)',
	risks: 'Risks (drawing)',
	rollout: 'Rollout (drawing)',
	chart: 'Chart (drawing)',
	tree: 'Files (drawing)',
} as const satisfies Record<PlanVisual['kind'], string>;
/** The fence has its closing line: while the agent still writes it, half a drawing would jump with every word. */
function closed(token: MarkdownTokens[number]) {
	if (!token.map) return false;
	const lines = token.content ? token.content.replace(/\n$/, '').split('\n').length : 0;
	return token.map[1] - token.map[0] === lines + 2;
}
/** The drawing of a top-level block; `null` for text, for other code and for a fence that is not finished or does not parse. */
export function answerDrawing(tokens: MarkdownTokens, locale: Locale): Drawing | null {
	const token = tokens[0];
	if (tokens.length !== 1 || token?.type !== 'fence' || !closed(token)) return null;
	const mermaid = /^mermaid(?:\s+(.*))?$/.exec(token.info.trim());
	if (mermaid) {
		const { content } = token;
		if (!drawsMermaid(content)) return null;
		const title =
				mermaid[1]?.trim().slice(0, 120) || mermaidSource(content).title || t(locale, names.map),
			drawing = { title, source: content };
		if (!mermaidReady()) return { ...drawing, html: () => '', load: loadMermaid };
		return mermaidSvg(content, 'm', title)
			? { ...drawing, html: (id) => mermaidSvg(content, id, title) ?? '' }
			: null;
	}
	const block = parsePlanBlock(token.info, token.content);
	return (
		block && {
			title: planBlockTitle(token.info) || t(locale, names[block.kind]),
			source: token.content,
			html: (id) => planVisualHtml(block, locale, id),
		}
	);
}
/** `answerDrawing` of a row, again once its library is there; a library that did not load leaves the block as code. */
export function useAnswerDrawing(tokens: MarkdownTokens, locale: Locale): Drawing | null {
	const [state, setState] = useState<'first' | 'loaded' | 'failed'>('first'),
		drawing = useMemo(() => answerDrawing(tokens, locale), [tokens, locale, state]),
		load = drawing?.load;
	useEffect(() => {
		if (!load) return;
		let active = true;
		load().then(
			() => active && setState('loaded'),
			() => active && setState('failed')
		);
		return () => {
			active = false;
		};
	}, [load]);
	return load && state === 'failed' ? null : drawing;
}
