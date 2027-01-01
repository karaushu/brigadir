import { useState } from 'react';
import {
	formatTime,
	moreCases,
	matterAskAction,
	matterAskTitle,
	matterOutcomeText,
	matterWaits,
	t,
	type Locale,
	type Matter,
	type MatterCard as Card,
	type TaskKey,
} from '@brigadir/core';
import { useBotDirectory } from './bots-data';
import { limitGroup } from './matters-data';
import { FoldedMarkdown } from './FoldedMarkdown';
import { useWorkspace } from './store';
import { ChatCard } from './ui/ChatCard';
import { Button } from './ui/Controls';
import { BotIcon } from './ui/ProjectIcon';
import { TextLink } from './ui/TextLink';
import { toastError } from './ui/Toast';
import chat from './BrigadirChat.module.css';
import s from './MatterCard.module.css';

/** The bot of a case; one that is gone keeps the name it had. */
export function MatterBot({
	bot: id,
	name,
	size,
}: {
	bot: string;
	name: string;
	size: 16 | 20 | 28;
}) {
	const { bots } = useBotDirectory(),
		slot = bots.findIndex((view) => view.bot.id === id);
	return (
		<BotIcon
			bot={bots[slot]?.bot ?? { id, name, icon: null }}
			slot={Math.max(0, slot)}
			size={size}
		/>
	);
}
/** spec/coordinator#bot-matters: a case from a bot in the coordinator's chat — the case, what the coordinator asks, or the row of its outcome. */
export function MatterCardView({
	card,
	cards,
	chatId,
	projectName,
	locale,
	onOpenTask,
}: {
	card: Card;
	/** Every case of this chat. */ cards: readonly Card[];
	chatId: string;
	projectName(id: string): string;
	locale: Locale;
	onOpenTask(task: TaskKey): void;
}) {
	const [busy, setBusy] = useState(false),
		group = card.hold === 'limit' ? limitGroup(cards, card) : null;
	const answer = async (action: 'start' | 'decline', ids = [card.id]) => {
		setBusy(true);
		try {
			for (const id of ids)
				if (!(await window.brigadir.answerBrigadirCard(chatId, id, action, null)))
					throw new Error('Not taken');
		} catch {
			toastError(t(locale, 'Could not answer the request.'));
		} finally {
			setBusy(false);
		}
	};
	const from = t(locale, 'From {bot}').replace('{bot}', () => card.name),
		data = { 'data-brigadir-card': 'matter', 'data-matter': card.id, 'data-size': 'm' } as const;
	const waitingButtons = (ids?: string[]) => (
		<>
			<Button size="s" disabled={busy} onClick={() => void answer('decline', ids)}>
				{t(locale, 'Close')}
			</Button>
			<Button size="s" disabled={busy} onClick={() => void answer('start', ids)}>
				{t(locale, 'Sort out now')}
			</Button>
		</>
	);
	if (group) {
		if (group[0] !== card) return null;
		return (
			<ChatCard
				{...data}
				className={chat.card}
				glyph="bots"
				icon={<MatterBot bot={card.bot} name={card.name} size={28} />}
				title={moreCases(locale, group.length, card.name)}
				hint={matterWaits(locale, card)}
				actions={waitingButtons(group.map((item) => item.id))}>
				<ul className={s.titles}>
					{group.map((item) => (
						<li key={item.id}>{item.title}</li>
					))}
				</ul>
			</ChatCard>
		);
	}
	if (card.state === 'done') {
		const { outcome } = card,
			line = [`${from}: ${card.title}`, formatTime(card.decided ?? card.at)].join(' · ');
		return (
			<div {...data} className={chat.link}>
				<div>
					<MatterBot bot={card.bot} name={card.name} size={20} />
				</div>
				<span>
					<b title={card.note}>{matterOutcomeText(locale, card)}</b>
					<small title={card.note ? `${line}\n${card.note}` : line}>{line}</small>
				</span>
				{outcome && 'task' in outcome && (
					<Button onClick={() => onOpenTask(outcome.task)}>{t(locale, 'Open task')}</Button>
				)}
				{outcome?.kind === 'bot' && (
					<Button onClick={() => useWorkspace.getState().openBot(outcome.bot, outcome.chat)}>
						{t(locale, 'Open chat')}
					</Button>
				)}
			</div>
		);
	}
	const { ask } = card;
	return (
		<div className={s.case} data-matter={card.id}>
			<ChatCard
				className={chat.card}
				glyph="bots"
				data-brigadir-card="matter"
				data-size="m"
				icon={<MatterBot bot={card.bot} name={card.name} size={28} />}
				title={card.title}
				hint={[from, card.source, formatTime(card.at)].filter(Boolean).join(' · ')}
				note={matterWaits(locale, card)}
				actions={card.hold && waitingButtons()}>
				<p className={s.text}>{card.text}</p>
				<p className={s.why}>{card.why}</p>
				{card.link && (
					<TextLink onClick={() => void window.brigadir.openWebLink(card.link!)}>
						{card.link.replace(/^https:\/\//, '')}
					</TextLink>
				)}
				{card.also?.map((item) => (
					<div key={item.bot} className={s.also}>
						<MatterBot bot={item.bot} name={item.name} size={16} />
						<span>
							{t(locale, 'The same from {bot}, {time}')
								.replace('{bot}', () => item.name)
								.replace('{time}', formatTime(item.at))}
							: {item.text}
						</span>
					</div>
				))}
			</ChatCard>
			{ask && (
				<ChatCard
					className={chat.card}
					glyph={ask.kind === 'task' ? 'task-new' : ask.kind === 'send' ? 'comment' : 'bots'}
					waiting
					title={matterAskTitle(locale, ask)}
					hint={
						ask.kind === 'task'
							? [ask.projects.map(projectName).join(' + '), t(locale, 'Starts now')].join(' · ')
							: ask.kind === 'send'
								? projectName(ask.task.projectId)
								: undefined
					}
					data-matter-ask
					actions={
						<>
							<Button size="s" disabled={busy} onClick={() => void answer('decline')}>
								{t(locale, 'Decline')}
							</Button>
							<Button
								size="s"
								appearance="primary"
								disabled={busy}
								onClick={() => void answer('start')}>
								{matterAskAction(locale, ask)}
							</Button>
						</>
					}>
					{card.note && <p className={s.text}>{card.note}</p>}
					<FoldedMarkdown text={ask.kind === 'task' ? ask.prompt : ask.text} locale={locale} />
				</ChatCard>
			)}
		</div>
	);
}
/** Brings a case's card into view and takes the keyboard to its first control; false — it is not drawn yet. */
export function showMatter(id: string): boolean {
	const element = document.querySelector<HTMLElement>(`[data-matter="${CSS.escape(id)}"]`);
	if (!element) return false;
	element.scrollIntoView({
		block: 'center',
		behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
	});
	element
		.querySelector<HTMLElement>('[data-matter-ask] footer button, footer button')
		?.focus({ preventScroll: true });
	return true;
}
/** Opens the coordinator at the case's card. */
export const openMatter = ({ card }: Matter) =>
	useWorkspace.getState().openCoordinator(card.scope, { matter: card.id });
