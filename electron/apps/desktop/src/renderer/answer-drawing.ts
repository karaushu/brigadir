import { parsePlanBlock, planBlockTitle, t, type Locale, type PlanVisual } from '@brigadir/core';
import type { MarkdownTokens } from './markdown';
import { planVisualHtml } from './plan-visual';

/** spec/chat#answer-drawings: a block of an answer that is drawn. `html` takes an id of its own, for the marks inside an SVG. */
export type Drawing = { title: string; source: string; html(id: string): string };
const names = {
	compare: 'Comparison (drawing)',
	flow: 'Flow (drawing)',
	map: 'Diagram (drawing)',
	screen: 'Screen (drawing)',
	steps: 'Steps (drawing)',
	decision: 'Choice (drawing)',
	risks: 'Risks (drawing)',
	rollout: 'Rollout (drawing)',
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
	const block = parsePlanBlock(token.info, token.content);
	return (
		block && {
			title: planBlockTitle(token.info) || t(locale, names[block.kind]),
			source: token.content,
			html: (id) => planVisualHtml(block, locale, id),
		}
	);
}
