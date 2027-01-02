/**
 * spec/remote-access-and-mobile#phone-bots: a chat with Brigadir or another bot (`chat/Conversation`). A new chat is made by its first message.
 */
import { useEffect, useRef, useState } from 'react';
import {
	brigadirBotId,
	isAllCoordinatorChat,
	isCoordinatorChat,
	t,
	type Locale,
} from '@brigadir/core';
import { BotIcon } from '../../renderer/ui/ProjectIcon';
import { useBrigadirChat } from '../../renderer/brigadir-data';
import { botName } from '../../renderer/bots-data';
import { BackButton, NavBar } from '../ui/Nav';
import { Empty } from '../ui/Groups';
import { Conversation } from '../chat/Conversation';
import { useAskedContext } from '../chat/message-context';
import { back, replaceRoute, useRouter } from '../router';
import { useMobile, useOffline } from '../store';
import s from './Bots.module.css';
import screen from './Screen.module.css';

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
		links = useMobile((value) => value.links),
		offline = useOffline(),
		{ under } = useRouter();
	const slot = state?.bots.findIndex((item) => item.bot.id === botId) ?? -1,
		view = state?.bots[slot];
	const chat = useBrigadirChat(chatId, links),
		meta = [...(view?.chats ?? []), ...(view?.archived ?? [])].find((item) => item.id === chatId),
		joint = meta?.joint;
	const title = meta?.title || chat.title || t(locale, 'New chat');
	// spec/coordinator#coordinator-phone: a coordinator's chat lives on its own screen, wherever it was asked for.
	const coordinates = isCoordinatorChat(chatId);
	useEffect(() => {
		if (!coordinates) return;
		if (isAllCoordinatorChat(chatId!)) replaceRoute({ screen: 'coordinator' });
		else if (chat.project)
			replaceRoute({ screen: 'project', projectId: chat.project, tab: 'coordinator' });
	}, [coordinates, chatId, chat.project]);
	/** The chat a first message made; it stays the same one when the message has to be sent again. */
	const made = useRef<string | null>(null);
	const ensure = async () =>
		chatId ??
		(made.current ??=
			botId === brigadirBotId
				? (await window.brigadir.createBrigadirChat(null)).id
				: ((await window.brigadir.botAction({ kind: 'chat', id: botId })) as { id: string }).id);
	const send = async (text: string, attachments: string[]) => {
		const id = await ensure();
		await window.brigadir.sendBrigadirChat(id, text, attachments);
		if (!chatId) replaceRoute({ screen: 'bot-chat', botId, chatId: id });
	};
	// spec/bots#ask-bot: the task «Ask a bot» came from is already in the new chat's message.
	const [start] = useState(() => (chatId ? [] : useAskedContext.getState().items));
	useEffect(() => useAskedContext.setState({ items: [] }), []);
	const owner = joint?.members[0]?.id ?? botId;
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
				<Conversation
					chatId={chatId}
					chat={chat}
					// A joint chat belongs to the bot it was begun with; its pause is the one that counts.
					owner={owner}
					context={{
						holder: async () => ({ chat: 'brigadir', id: await ensure() }),
						only:
							owner === brigadirBotId
								? null
								: (state?.bots.find((item) => item.bot.id === owner)?.bot.projects ?? []),
						projects: true,
						start,
					}}
					joint={joint}
					title={title}
					disabled={!view}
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
					first={
						view && (
							<div className={s.first}>
								<BotIcon bot={view.bot} slot={slot} size={48} />
								{name}
							</div>
						)
					}
					locale={locale}
					send={send}
				/>
			)}
		</div>
	);
}
