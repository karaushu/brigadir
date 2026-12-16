import { useState } from 'react';
import { t, type Locale, type BotRequest, type Bot } from '@brigadir/core';
import { Button } from './Controls';
import { Glyph } from './Glyph';
import { TextInput } from './Input';
import { BotIcon } from './ProjectIcon';
import { toastError } from './Toast';
import s from './BotRequestRow.module.css';

export function QuestionReply({
	locale,
	answer,
}: {
	locale: Locale;
	answer(action: 'reply' | 'decline', value?: string): void;
}) {
	const [reply, setReply] = useState('');
	return (
		<form
			className={s.actions}
			data-size="s"
			onSubmit={(event) => {
				event.preventDefault();
				if (reply.trim()) answer('reply', reply.trim());
			}}>
			<TextInput
				className={s.field}
				aria-label={t(locale, 'Answer')}
				placeholder={t(locale, 'Answer')}
				maxLength={500}
				value={reply}
				onChange={(event) => setReply(event.target.value)}
			/>
			<Button type="button" variant="ghost" onClick={() => answer('decline')}>
				{t(locale, 'Decline')}
			</Button>
			<Button type="submit" appearance="primary" disabled={!reply.trim()}>
				{t(locale, 'Reply')}
			</Button>
		</form>
	);
}

// spec/bots#attention: each surface answers the same card. Main accepts only its first live answer.
export function BotRequestRow({
	request,
	locale,
	owner,
	open,
}: {
	request: BotRequest;
	locale: Locale;
	owner?: { bot: Bot; slot: number; name: string };
	open(): void;
}) {
	const title =
		request.kind === 'proposal'
			? t(locale, 'Task proposal')
			: request.kind === 'question'
				? t(locale, 'Question')
				: t(locale, 'Needs you');
	const answer = (action: 'start' | 'decline' | 'reply', value?: string) => {
		if (!('chat' in request)) return;
		const failed = () => toastError(t(locale, 'Could not answer the request.'));
		void window.brigadir
			.answerBrigadirCard(request.chat, request.id, action, value ?? null)
			.then((ok) => {
				if (!ok) failed();
			}, failed);
	};
	return (
		<div className={s.row} data-bot-request={request.id}>
			<button
				type="button"
				data-notice-main
				data-notice-live
				className={s.main}
				onClick={open}
				title={request.kind === 'proposal' ? request.prompt : request.title}>
				<Glyph name={request.kind === 'question' ? 'question' : 'base-task'} size={16} />
				<span>
					<b>{request.title}</b>
					<small>
						{owner && (
							<>
								<BotIcon bot={owner.bot} slot={owner.slot} size={14} /> {owner.name} ·{' '}
							</>
						)}
						{[request.project, 'destination' in request ? request.destination : null, title]
							.filter(Boolean)
							.join(' · ')}
					</small>
				</span>
			</button>
			{request.kind === 'question' ? (
				<QuestionReply locale={locale} answer={answer} />
			) : (
				<div className={s.actions} data-size="s">
					<Button variant="ghost" onClick={open}>
						{t(locale, 'Open chat')}
					</Button>
					{request.kind === 'proposal' && (
						<>
							<Button onClick={() => answer('decline')}>{t(locale, 'Decline')}</Button>
							<Button appearance="primary" onClick={() => answer('start')}>
								{t(locale, 'Start')}
							</Button>
						</>
					)}
				</div>
			)}
		</div>
	);
}
