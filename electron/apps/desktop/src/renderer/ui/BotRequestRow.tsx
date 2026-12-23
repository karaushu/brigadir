import { ReviewerRow } from './ReviewerRow';
import { t, type Locale, type BotRequest, type Bot } from '@brigadir/core';
import { Button } from './Controls';
import { Glyph } from './Glyph';
import { BotIcon } from './ProjectIcon';
import { QuestionReply } from './QuestionReply';
import { toastError } from './Toast';
import s from './BotRequestRow.module.css';

/** spec/bots#attention: the answers of a request, for its row and its case. `text` — the message as the person changed it. */
export function requestAnswers(request: BotRequest, locale: Locale) {
	const failed = () => toastError(t(locale, 'Could not answer the request.'));
	return {
		resolve: async (op: 'approve' | 'dismiss' | 'skip' | 'catchUp', text?: string) => {
			if (request.kind !== 'trigger') return;
			const { bot: id, trigger, key } = request;
			await window.brigadir
				.botAction(
					op === 'approve' || op === 'dismiss'
						? { kind: 'trigger', id, trigger, op, key, ...(text ? { text } : {}) }
						: { kind: 'trigger', id, trigger, op }
				)
				.catch(failed);
		},
		answer: async (action: 'start' | 'decline' | 'reply', value?: string) => {
			if (!('chat' in request)) return;
			await window.brigadir
				.answerBrigadirCard(request.chat, request.id, action, value ?? null)
				.then((ok) => {
					if (!ok) failed();
				}, failed);
		},
	};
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
	const { resolve, answer } = requestAnswers(request, locale);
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
				<QuestionReply
					choices={request.choices}
					locale={locale}
					answer={(...value) => void answer(...value)}
				/>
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
							<Button
								onClick={() => void resolve(request.reason === 'missed' ? 'skip' : 'dismiss')}>
								{t(locale, request.reason === 'missed' ? 'Skip' : 'Decline')}
							</Button>
							<Button
								appearance="primary"
								disabled={!!request.blocked}
								onClick={() => void resolve(request.reason === 'missed' ? 'catchUp' : 'approve')}>
								{t(
									locale,
									request.reason === 'missed' ? 'Run once' : request.message ? 'Send' : 'Start'
								)}
							</Button>
						</>
					)}
					{request.kind === 'proposal' && (
						<>
							<Button onClick={() => void answer('decline')}>{t(locale, 'Decline')}</Button>
							<Button appearance="primary" onClick={() => void answer('start')}>
								{t(locale, 'Start')}
							</Button>
						</>
					)}
				</div>
			)}
		</div>
	);
}
