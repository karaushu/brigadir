/**
 * spec/remote-access-and-mobile#phone-bots: a chat with Brigadir or another bot — the computer chat's journal as rows, its cards, the field with Send and
 * Stop. A new chat is made by its first message.
 */
import { useCallback, useMemo, useRef, useState } from 'react';
import {
	brigadirBotId,
	brigadirCards,
	promptDisplayText,
	t,
	type BrigadirCard,
	type Locale,
} from '@brigadir/core';
import { Button, StatusIcon } from '../../renderer/ui/Controls';
import { Glyph } from '../../renderer/ui/Glyph';
import { BotIcon } from '../../renderer/ui/ProjectIcon';
import { Rows } from '../../renderer/ui/Rows';
import { markdown } from '../../renderer/markdown';
import { agentFailure, installLabel } from '../../renderer/agent-install';
import { useBrigadirChat } from '../../renderer/brigadir-data';
import { toolTitle, turns, type Part } from '../../renderer/brigadir-turns';
import { botName } from '../../renderer/bots-data';
import { BackButton, NavBar } from '../ui/Nav';
import { Empty } from '../ui/Groups';
import { Loading } from '../ui/Loading';
import { BotCard } from '../chat/BotCards';
import { CommentBox } from '../chat/CommentBox';
import { openTextLink } from '../chat/links';
import { back, replaceRoute, useRouter } from '../router';
import { useMobile, useOffline } from '../store';
import s from './Bots.module.css';
import c from '../chat/Chat.module.css';
import screen from './Screen.module.css';

type Row =
	| { id: string; kind: 'prompt'; text: string }
	| { id: string; kind: 'part'; part: Exclude<Part, { kind: 'card' }> }
	| { id: string; kind: 'card'; card: BrigadirCard }
	| { id: string; kind: 'busy'; text: string };
const seconds = (ms: number) => `${Math.max(1, Math.round(ms / 1000))}s`;
function Answer({ text }: { text: string }) {
	const html = useMemo(() => markdown.render(text), [text]);
	return <div className={c.answer} dangerouslySetInnerHTML={{ __html: html }} />;
}
export function BotChatScreen({
	botId,
	chatId,
	locale,
}: {
	botId: string;
	chatId: string | null;
	locale: Locale;
}) {
	const state = useMobile((value) => value.bots),
		workspace = useMobile((value) => value.workspace),
		links = useMobile((value) => value.links),
		offline = useOffline(),
		{ under } = useRouter();
	const slot = state?.bots.findIndex((item) => item.bot.id === botId) ?? -1,
		view = state?.bots[slot];
	const chat = useBrigadirChat(chatId, links),
		meta = [...(view?.chats ?? []), ...(view?.archived ?? [])].find((item) => item.id === chatId),
		joint = meta?.joint,
		// A joint chat belongs to the bot it was begun with; its pause is the one that counts.
		owner = joint?.members[0]?.id ?? botId,
		paused = state?.bots.find((item) => item.bot.id === owner)?.bot.paused ?? false;
	const [error, setError] = useState<'send' | 'bot' | null>(null);
	const title = meta?.title || chat.title || t(locale, 'New chat');
	const rows = useMemo((): Row[] => {
		if (!chat.rows) return [];
		const cards = new Map(brigadirCards(chat.rows).map((card) => [card.id, card]));
		const { tasks = [], projects = [] } = workspace ?? {},
			bots = (state?.bots ?? []).map((item) => item.bot);
		const out: Row[] = turns(chat.rows).flatMap((turn): Row[] => [
			...(turn.prompt
				? [
						{
							id: `p${turn.prompt.seq}`,
							kind: 'prompt' as const,
							text: promptDisplayText(
								turn.prompt.text,
								turn.prompt.attachments ?? [],
								tasks,
								[],
								projects,
								bots
							),
						},
					]
				: []),
			...turn.parts.flatMap((part): Row[] => {
				if (part.kind === 'card') {
					const card = cards.get(part.id);
					return card ? [{ id: part.key, kind: 'card', card }] : [];
				}
				if (part.kind === 'tool' && !toolTitle(locale, part)) return [];
				if (part.kind === 'row' && part.row.kind !== 'done' && part.row.kind !== 'failed')
					return [];
				return [{ id: part.key, kind: 'part', part }];
			}),
		]);
		if (chat.busy)
			out.push({
				id: 'busy',
				kind: 'busy',
				text: installLabel(locale, chat.rows.at(-1)) ?? t(locale, 'Working'),
			});
		return out;
	}, [chat.rows, chat.busy, workspace, state, locale]);
	const render = useCallback(
		(row: Row) => (
			<div className={c.row}>
				{row.kind === 'prompt' ? (
					<div className={c.user} data-user-message>
						{row.text}
					</div>
				) : row.kind === 'card' ? (
					<BotCard card={row.card} chat={chatId!} joint={joint} title={title} locale={locale} />
				) : row.kind === 'busy' ? (
					<div className={s.foot} role="status">
						<StatusIcon status="working" label={t(locale, 'Working')} size={16} />
						{row.text}
					</div>
				) : row.part.kind === 'text' ? (
					<Answer text={row.part.text} />
				) : row.part.kind === 'tool' ? (
					<div className={s.foot} data-bot-tool={row.part.status}>
						<Glyph
							name={
								row.part.status === 'completed'
									? 'tick'
									: row.part.status === 'failed'
										? 'agent-failed'
										: 'agent-run'
							}
							size={14}
						/>
						{toolTitle(locale, row.part)}
					</div>
				) : row.part.kind === 'row' && row.part.row.kind === 'done' ? (
					<div className={s.foot} data-bot-done>
						{t(locale, row.part.row.stopped ? 'Stopped' : 'Done')} ·{' '}
						{seconds(row.part.row.milliseconds)}
					</div>
				) : row.part.kind === 'row' && row.part.row.kind === 'failed' ? (
					<div className={s.foot} data-failed role="alert">
						<Glyph name="agent-failed" size={14} />
						{agentFailure(locale, row.part.row.message)}
					</div>
				) : null}
			</div>
		),
		[locale, chatId, joint, title]
	);
	/** The chat a first message made; it stays the same one when the message has to be sent again. */
	const made = useRef<string | null>(null);
	const send = async (text: string) => {
		setError(null);
		try {
			const id =
				chatId ??
				(made.current ??=
					botId === brigadirBotId
						? (await window.brigadir.createBrigadirChat(null)).id
						: ((await window.brigadir.botAction({ kind: 'chat', id: botId })) as { id: string })
								.id);
			await window.brigadir.sendBrigadirChat(id, text, []);
			if (!chatId) replaceRoute({ screen: 'bot-chat', botId, chatId: id });
			return true;
		} catch {
			setError('send');
			return false;
		}
	};
	const name = view ? botName(view.bot, locale) : '';
	const gone = state && (!view || (chatId && !meta && chat.failed && !offline));
	return (
		<div className={screen.screen} data-screen="bot-chat" data-bot-chat={chatId ?? 'new'}>
			<NavBar
				left={
					<BackButton
						label={under?.screen === 'bot' && name ? name : t(locale, 'Bots')}
						locale={locale}
						onClick={back}
					/>
				}
				title={gone ? t(locale, 'Bots') : title}
				{...(gone || !name ? {} : { sub: name })}
			/>
			{gone ? (
				<Empty
					glyph="bots"
					title={t(locale, view ? 'The chat was deleted' : 'The bot was deleted')}
				/>
			) : (
				<>
					{/* A link never navigates the app away: that would end the signed-in page. */}
					<div className={c.log} data-chat onClick={openTextLink}>
						{!chatId ? (
							view && (
								<div className={s.first}>
									<BotIcon bot={view.bot} slot={slot} size={48} />
									{name}
								</div>
							)
						) : chat.rows ? (
							<Rows
								rows={rows}
								render={render}
								label={t(locale, 'Chat')}
								alignBottom
								followOutput
								estimatedHeight={54}
								bottomInset={7}
								locale={locale}
							/>
						) : (
							!offline && <Loading locale={locale} />
						)}
					</div>
					{error && (
						<p className={s.composeError} role="alert">
							{t(
								locale,
								error === 'send' ? 'Could not send the message.' : 'Could not change the bot.'
							)}
						</p>
					)}
					<div className={screen.bottom} data-clear>
						{paused ? (
							<div className={screen.bottomAction} data-size="xl">
								<Button
									disabled={offline}
									onClick={() => {
										setError(null);
										void window.brigadir
											.botAction({ kind: 'pause', id: owner, paused: false })
											.catch(() => setError('bot'));
									}}>
									{t(locale, 'Resume bot')}
								</Button>
							</div>
						) : (
							<CommentBox
								locale={locale}
								disabled={offline || !view}
								label="Send"
								placeholder={
									botId === brigadirBotId && !joint
										? t(locale, 'Ask about tasks, code or settings')
										: t(locale, 'Ask {bot}').replace(
												'{bot}',
												joint
													? new Intl.ListFormat(locale, { type: 'conjunction' }).format(
															joint.members.map((member) => member.name)
														)
													: name
											)
								}
								stop={
									chat.busy && chatId
										? {
												steers: !!joint,
												run: () => void window.brigadir.stopBrigadirChat(chatId).catch(() => {}),
											}
										: undefined
								}
								replyTo={null}
								cancelReply={() => {}}
								send={send}
							/>
						)}
					</div>
				</>
			)}
		</div>
	);
}
