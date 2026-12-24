import { useEffect, useRef, useState } from 'react';
import { t, type Locale } from '@brigadir/core';
import { MarkdownStill, markdown } from './MarkdownBlock';
import { Button } from './ui/Controls';
import n from './NoteChat.module.css';
import s from './FoldedMarkdown.module.css';

/** A long text on a card of a chat: Markdown folded to six lines, with `Show more` under it. */
export function FoldedMarkdown({ text, locale }: { text: string; locale: Locale }) {
	const ref = useRef<HTMLDivElement>(null);
	const [expanded, setExpanded] = useState(false);
	const [long, setLong] = useState(false);
	useEffect(() => {
		const node = ref.current;
		if (!node) return;
		// Markdown paragraphs and list items add spacing. Fold at a line boundary.
		const measure = () => {
			const height = 6 * parseFloat(getComputedStyle(node).lineHeight);
			const long = node.scrollHeight > height + 1;
			setLong(long);
			if (!long) {
				node.style.removeProperty('--fold-height');
				return;
			}
			const top = node.getBoundingClientRect().top;
			const range = document.createRange();
			range.selectNodeContents(node);
			const crossing = Array.from(range.getClientRects()).find(
				(rect) => rect.top < top + height && rect.bottom > top + height && rect.height < height / 2
			);
			node.style.setProperty('--fold-height', (crossing ? crossing.top - top : height) + 'px');
		};
		const observer = new ResizeObserver(measure);
		observer.observe(node);
		measure();
		return () => observer.disconnect();
	}, [text]);
	return (
		<>
			<div ref={ref} className={n.text + ' ' + s.text} data-folded={!expanded}>
				<MarkdownStill html={markdown.render(text)} />
			</div>
			{long && (
				<Button
					appearance="primary"
					variant="ghost"
					aria-expanded={expanded}
					onClick={() => setExpanded(!expanded)}>
					{t(locale, expanded ? 'Show less' : 'Show more')}
				</Button>
			)}
		</>
	);
}
