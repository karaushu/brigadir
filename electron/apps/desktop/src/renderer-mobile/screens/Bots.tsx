/**
 * spec/remote-access-and-mobile#phone-bots: the machine's bots on the phone — what waits for the person, the bots, one bot with its chats and its pause.
 * Making, setting up and deleting a bot stay on the computer.
 */
import { useState } from 'react';
import { botRequests, relativeAge, t, type BotView, type Locale } from '@brigadir/core';
import { Button } from '../../renderer/ui/Controls';
import { BotIcon, JointIcon } from '../../renderer/ui/ProjectIcon';
import { botName } from '../../renderer/bots-data';
import { BackButton, NavBar, NavIcon } from '../ui/Nav';
import { Group, RowIcon, SectionHead, SheetRow } from '../ui/Sheet';
import { Empty, GlyphTile } from '../ui/Groups';
import { Loading } from '../ui/Loading';
import { BotRequestCard } from '../chat/BotCards';
import { back, navigate } from '../router';
import { useMobile, useOffline } from '../store';
import s from './Bots.module.css';
import screen from './Screen.module.css';
import lists from '../ui/Groups.module.css';

function Requests({ views, locale }: { views: readonly BotView[]; locale: Locale }) {
	const requests = botRequests(views);
	if (!requests.length) return null;
	return (
		<section aria-label={t(locale, 'Needs you')} data-bot-requests>
			<SectionHead count={new Intl.NumberFormat(locale).format(requests.length)}>
				{t(locale, 'Needs you')}
			</SectionHead>
			<div className={s.cards}>
				{requests.map((item) => (
					<BotRequestCard key={item.request.id} item={item} locale={locale} />
				))}
			</div>
		</section>
	);
}
export function BotsScreen({ locale }: { locale: Locale }) {
	const state = useMobile((value) => value.bots),
		offline = useOffline();
	const bots = state?.bots ?? [];
	return (
		<div className={screen.screen} data-screen="bots">
			<NavBar
				left={<BackButton label={t(locale, 'Projects')} locale={locale} onClick={back} />}
				title={t(locale, 'Bots')}
			/>
			<div className={screen.scroll}>
				<div className={offline ? `${lists.groups} ${screen.dim}` : lists.groups}>
					<Requests views={bots} locale={locale} />
					{bots.length > 0 && (
						<section className={s.list}>
							<Group>
								{bots.map((view, slot) => (
									<SheetRow
										key={view.bot.id}
										icon={
											<RowIcon>
												<BotIcon bot={view.bot} slot={slot} size={28} />
											</RowIcon>
										}
										title={botName(view.bot, locale)}
										sub={
											view.bot.paused
												? t(locale, 'Paused')
												: view.chats[0]
													? view.chats[0].title || t(locale, 'New chat')
													: t(locale, 'No chats yet')
										}
										chevron
										data={{ 'bot-row': view.bot.id }}
										onClick={() => navigate({ screen: 'bot', botId: view.bot.id })}
									/>
								))}
							</Group>
						</section>
					)}
					{state?.error && <Empty glyph="bots" title={t(locale, 'Could not load bots.')} />}
					{!state && !offline && <Loading locale={locale} />}
				</div>
			</div>
		</div>
	);
}
export function BotScreen({ botId, locale }: { botId: string; locale: Locale }) {
	const state = useMobile((value) => value.bots),
		offline = useOffline(),
		[busy, setBusy] = useState(false),
		[failed, setFailed] = useState(false);
	const view = state?.bots.find((item) => item.bot.id === botId);
	const nav = <BackButton label={t(locale, 'Bots')} locale={locale} onClick={back} />;
	if (!view)
		return (
			<div className={screen.screen} data-screen="bot">
				<NavBar left={nav} title={t(locale, 'Bots')} />
				{state ? (
					<Empty glyph="bots" title={t(locale, 'The bot was deleted')} />
				) : (
					!offline && <Loading locale={locale} />
				)}
			</div>
		);
	const { bot, chats } = view;
	const newChat = () => navigate({ screen: 'bot-chat', botId, chatId: null });
	return (
		<div className={screen.screen} data-screen="bot" data-bot={bot.id}>
			<NavBar
				left={nav}
				title={botName(bot, locale)}
				{...(bot.paused ? { sub: t(locale, 'Paused') } : {})}
				right={
					!bot.paused &&
					!offline && <NavIcon icon="plus" label={t(locale, 'New chat')} onClick={newChat} />
				}
			/>
			<div className={screen.scroll}>
				<div className={offline ? `${lists.groups} ${screen.dim}` : lists.groups}>
					<Requests views={[view]} locale={locale} />
					<div className={s.pause} data-size="l">
						<Button
							disabled={busy || offline}
							data-bot-pause
							onClick={() => {
								setBusy(true);
								setFailed(false);
								void window.brigadir
									.botAction({ kind: 'pause', id: bot.id, paused: !bot.paused })
									.catch(() => setFailed(true))
									.finally(() => setBusy(false));
							}}>
							{t(locale, bot.paused ? 'Resume bot' : 'Pause bot')}
						</Button>
						{failed && (
							<p className={s.error} role="alert">
								{t(locale, 'Could not change the bot.')}
							</p>
						)}
					</div>
					{chats.length ? (
						<section aria-label={t(locale, 'Chats')}>
							<SectionHead>{t(locale, 'Chats')}</SectionHead>
							<Group>
								{chats.map((chat) => (
									<SheetRow
										key={chat.id}
										icon={
											chat.joint ? (
												<RowIcon>
													<JointIcon members={chat.joint.members} bots={state!.bots} />
												</RowIcon>
											) : (
												<GlyphTile name="bubble" />
											)
										}
										title={chat.title || t(locale, 'New chat')}
										{...(chat.joint
											? { sub: chat.joint.members.map((member) => member.name).join(' + ') }
											: {})}
										tail={
											<time className={s.age} dateTime={chat.updatedAt}>
												{relativeAge(locale, chat.updatedAt)}
											</time>
										}
										chevron
										data={{ 'bot-chat-row': chat.id }}
										onClick={() => navigate({ screen: 'bot-chat', botId, chatId: chat.id })}
									/>
								))}
							</Group>
						</section>
					) : (
						<Empty glyph="bots" title={t(locale, 'No chats yet')}>
							{!bot.paused && !offline && (
								<Button size="xl" appearance="primary" onClick={newChat}>
									{t(locale, 'New chat')}
								</Button>
							)}
						</Empty>
					)}
				</div>
			</div>
		</div>
	);
}
