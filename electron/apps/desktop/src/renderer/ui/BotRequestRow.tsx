import { ReviewerRow } from './ReviewerRow';
import { useState } from 'react';
import { t, type Locale, type BotRequest, type Bot } from '@brigadir/core';
import { Button } from './Controls';
import { Glyph } from './Glyph';
import { TextInput } from './Input';
import { BotIcon } from './ProjectIcon';
import { toastError } from './Toast';
import s from './BotRequestRow.module.css';

export function QuestionReply({
	choices,
	locale,
	answer,
}: {
	locale: Locale;
	choices?: { id: string; name: string }[] | undefined;
	answer(action: 'reply' | 'decline', value?: string): void;
}) {
	const [reply, setReply] = useState('');
	if (choices)
		return (
			<div className={s.actions} data-size="s">
				{choices.map((item) => (
					<Button key={item.id} onClick={() => answer('reply', item.id)}>
						{item.name}
					</Button>
				))}
				<Button variant="ghost" onClick={() => answer('decline')}>
					{t(locale, 'Decline')}
				</Button>
			</div>
		);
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
	if (request.kind === 'review')
		return <ReviewerRow row={request.row} locale={locale} owner={owner?.name} />;
	const title =
		request.kind === 'trigger' && request.blocked
			? t(locale, request.blocked)
			: request.kind === 'proposal'
				? t(locale, 'Task proposal')
				: request.kind === 'question'
					? t(locale, 'Question')
					: t(locale, 'Needs you');
	const resolve = (op: 'approve' | 'dismiss' | 'skip' | 'catchUp') => {
		if (request.kind !== 'trigger') return;
		void window.brigadir
			.botAction({
				kind: 'trigger',
				id: request.bot,
				trigger: request.trigger,
				op,
				key: request.key,
			})
			.catch(() => toastError(t(locale, 'Could not answer the request.')));
	};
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
					{request.kind === 'trigger' && request.message && (
						<span className={s.message}>{request.message}</span>
					)}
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
				<QuestionReply choices={request.choices} locale={locale} answer={answer} />
			) : (
				<div className={s.actions} data-size="s">
					<Button variant="ghost" onClick={open}>
						{t(
							locale,
							request.kind === 'trigger'
								? request.reason === 'access' && request.key !== 'notion'
									? 'Open settings'
									: 'Open trigger'
								: 'Open chat'
						)}
					</Button>
					{request.kind === 'trigger' && request.reason !== 'access' && (
						<>
							<Button onClick={() => resolve(request.reason === 'missed' ? 'skip' : 'dismiss')}>
								{t(locale, request.reason === 'missed' ? 'Skip' : 'Decline')}
							</Button>
							<Button
								appearance="primary"
								disabled={!!request.blocked}
								onClick={() => resolve(request.reason === 'missed' ? 'catchUp' : 'approve')}>
								{t(
									locale,
									request.reason === 'missed' ? 'Run once' : request.message ? 'Send' : 'Start'
								)}
							</Button>
						</>
					)}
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
