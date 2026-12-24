import { useEffect, useState } from 'react';
import {
	t,
	type DecisionCard,
	type Locale,
	type QuestionAnswer,
	type SessionCommand,
	type TaskKey,
} from '@brigadir/core';
import { FoldedMarkdown } from './FoldedMarkdown';
import { MarkdownStill, markdown } from './MarkdownBlock';
import { Button } from './ui/Controls';
import { Glyph } from './ui/Glyph';
import { InputCard, Question } from './ui/SessionInputs';
import { toastError } from './ui/Toast';
import chat from './BrigadirChat.module.css';
import s from './DecisionCard.module.css';

/** spec/coordinator#coordinator-decisions: brings a task's waiting card into view and takes the keyboard to its first control. */
export function showDecision(card: string) {
	const element = document.querySelector<HTMLElement>(`[data-decision="${CSS.escape(card)}"]`);
	if (!element) return;
	element.scrollIntoView({
		block: 'center',
		behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
	});
	element
		.querySelector<HTMLElement>('input, textarea, footer button:not(:disabled)')
		?.focus({ preventScroll: true });
}
/**
 * spec/coordinator#coordinator-decisions: what a task asks, in its project's coordinator chat. The answer goes straight to the task's agent; the
 * card turns into a row when the task's journal says so, not when the button is pressed.
 */
export function DecisionCardView({
	card,
	locale,
	onOpenTask,
}: {
	card: DecisionCard;
	locale: Locale;
	onOpenTask(task: TaskKey): void;
}) {
	const [answer, setAnswer] = useState<QuestionAnswer>({ labels: [], text: '' }),
		[sending, setSending] = useState(false);
	// The answer was taken, but nothing came of it (the agent was not there): the card can be answered again.
	useEffect(() => {
		if (!sending) return;
		const timer = setTimeout(() => setSending(false), 10_000);
		return () => clearTimeout(timer);
	}, [sending]);
	const send = (command: SessionCommand) => {
		setSending(true);
		void window.brigadir.sendCommand(card.task, command).catch(() => {
			setSending(false);
			toastError(t(locale, 'Could not send the answer to the agent.'));
		});
	};
	const open = <Button onClick={() => onOpenTask(card.task)}>{t(locale, 'Open task')}</Button>;
	if (card.state !== 'waiting') {
		const withdrawn = card.state === 'withdrawn',
			outcome = withdrawn
				? t(
						locale,
						card.ask === 'plan' ? 'The agent withdrew the plan' : 'The agent withdrew the question'
					)
				: card.ask === 'plan'
					? t(locale, card.approved ? 'Plan approved' : 'Plan sent back')
					: (card.reply ?? t(locale, 'Skipped')),
			about = card.ask === 'question' ? `${card.title} · ${card.question.question}` : card.title;
		return (
			<div className={chat.link} data-decision={card.id} data-state={card.state} data-size="m">
				<Glyph name={withdrawn ? 'undo' : 'check-pass'} size={14} />
				<span>
					<b title={outcome}>{outcome}</b>
					<small title={about}>{about}</small>
				</span>
				{open}
			</div>
		);
	}
	return (
		<div className={s.card} data-decision={card.id} data-state="waiting">
			{card.ask === 'question' ? (
				<Question
					question={card.question}
					title={card.title}
					aside={open}
					locale={locale}
					disabled={sending}
					answer={answer}
					onChange={setAnswer}
					send={send}
					body={<MarkdownStill html={markdown.render(card.question.question)} />}
				/>
			) : (
				<InputCard
					glyph="plan-document"
					title={card.title}
					hint={t(locale, 'Plan for approval')}
					label={`${t(locale, 'Plan for approval')}: ${card.title}`}
					locale={locale}
					actions={
						<>
							{open}
							{card.approve && (
								<Button
									appearance="primary"
									disabled={sending}
									onClick={() =>
										send({
											kind: 'answerPermission',
											id: card.request,
											optionId: card.approve!.optionId,
											...(card.approve!.returnMode ? { returnMode: card.approve!.returnMode } : {}),
										})
									}>
									{t(locale, 'Approve plan')}
								</Button>
							)}
						</>
					}>
					<FoldedMarkdown text={card.plan} locale={locale} />
				</InputCard>
			)}
		</div>
	);
}
