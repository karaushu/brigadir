import { useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import { t, type AgentTask, type Locale } from '@brigadir/core';
import { useAnswerDrawing, type Drawing } from './answer-drawing';
import type { MarkdownTokens } from './markdown';
import { FileLinkedMarkup } from './FileLinks';
import { IconButton } from './ui/Controls';
import { DrawingCard } from './ui/DrawingCard';
import { Glyph } from './ui/Glyph';
import { ModalDialog } from './ui/ModalDialog';
import { toastError } from './ui/Toast';
import styles from './Conversation.module.css';
import s from './AnswerDrawing.module.css';

type Place = { message: string; locale: Locale; task: AgentTask; revision: number };
/** spec/chat#answer-drawings: a block of the agent's answer in the chat, drawn when it is a drawing and otherwise as `children`. */
export function AnswerBlock({
	tokens,
	children,
	...place
}: Place & { tokens: MarkdownTokens; children: ReactNode }) {
	const drawing = useAnswerDrawing(tokens, place.locale);
	return drawing ? <DrawnAnswer drawing={drawing} {...place} /> : children;
}
function DrawnAnswer({ drawing, message, locale, task, revision }: Place & { drawing: Drawing }) {
	const id = useId(),
		[copied, setCopied] = useState(false),
		[large, setLarge] = useState(false),
		// The row re-renders with the log; the markup depends only on the block.
		html = useMemo(() => drawing.html(id), [drawing, id]);
	useEffect(() => {
		if (!copied) return;
		const timer = setTimeout(() => setCopied(false), 2000);
		return () => clearTimeout(timer);
	}, [copied]);
	const copy = () =>
		void window.brigadir.copyText(drawing.source).then(
			() => setCopied(true),
			() => toastError(t(locale, 'The text could not be copied.'))
		);
	return (
		<div className={styles.reply} data-chat-message={message}>
			<DrawingCard
				data-answer-drawing
				title={drawing.title}
				actions={
					<>
						<IconButton label={t(locale, copied ? 'Copied' : 'Copy as text')} onClick={copy}>
							<Glyph name={copied ? 'tick' : 'copy'} size={14} />
						</IconButton>
						<IconButton label={t(locale, 'Open large')} onClick={() => setLarge(true)}>
							<Glyph name="fullscreen" size={14} />
						</IconButton>
					</>
				}>
				{drawing.load ? (
					<div className={s.waiting} aria-busy="true" />
				) : (
					<FileLinkedMarkup html={html} task={task} locale={locale} revision={revision} />
				)}
			</DrawingCard>
			{large && (
				<ModalDialog
					large
					title={drawing.title}
					locale={locale}
					headerExtra={<span className={s.spacer} />}
					close={() => setLarge(false)}>
					<div
						className={s.large}
						data-large-drawing
						dangerouslySetInnerHTML={{ __html: drawing.html(`${id}-large`) }}
					/>
				</ModalDialog>
			)}
		</div>
	);
}
