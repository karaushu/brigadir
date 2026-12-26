import type { MarkdownTokens } from './markdown';

/**
 * spec/chat#answer-tables: in a column of risks the words for low, medium and high carry their colour (`data-level` on the cell). Only such a
 * column and only a cell that is one of these words: elsewhere «high» may be good news.
 */
const heading = /^(risk|risks|severity|harm|ризик|ризики|серйозність|критичність|шкода)$/i,
	levels: Record<string, 'low' | 'medium' | 'high'> = {
		low: 'low',
		medium: 'medium',
		high: 'high',
		critical: 'high',
		низький: 'low',
		низька: 'low',
		середній: 'medium',
		середня: 'medium',
		високий: 'high',
		висока: 'high',
		критичний: 'high',
		критична: 'high',
	};
const word = (text: string) => text.replace(/[*_`]/g, '').trim();

export function markTableLevels(tokens: MarkdownTokens) {
	const columns = new Set<number>();
	let column = -1;
	tokens.forEach((token, index) => {
		if (token.type === 'tr_open') column = -1;
		if (token.type !== 'th_open' && token.type !== 'td_open') return;
		column++;
		const text = word(tokens[index + 1]?.content ?? '');
		if (token.type === 'th_open') {
			if (heading.test(text)) columns.add(column);
		} else if (columns.has(column)) {
			const level = levels[text.toLowerCase()];
			if (level) token.attrSet('data-level', level);
		}
	});
}
