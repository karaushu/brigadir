import { useEffect, useRef, useState } from 'react';
import {
	botPanelWidth,
	brigadirBotId,
	clampBotPanelWidth,
	t,
	type AgentTask,
	type BotPanel as BotPanelState,
	type BotPanelTab,
	type BotView,
	type BrigadirChatMeta,
	type Locale,
	type Project,
	type SettingsTab,
} from '@brigadir/core';
import { Button, IconButton } from './ui/Controls';
import { Glyph } from './ui/Glyph';
import { jointLabel } from '@brigadir/core';
import { JointIcon, BotIcon } from './ui/ProjectIcon';
import { ResizeHandle } from './ui/ResizeHandle';
import { ScreenHead } from './ui/ScreenHead';
import { TitlebarTools } from './ProjectBoard';

import { toastError } from './ui/Toast';
import { useCommandShortcut } from './ui/use-command-shortcut';
import { BrigadirChat } from './BrigadirChat';
import { FindSuggestions } from './ui/SuggestionRow';
import { TriggerProvider } from './BotTriggers';
import { BotPanel } from './BotPanel';
import { LayoutSwitch } from './LayoutSwitch';
import s from './BotWindow.module.css';
import { botName } from './bots-data';

/** spec/bots#main-area: the chat column hidden by the person, per bot, for this run of the app. */
const chatHidden = new Set<string>();
/**
 * spec/bots#main-area: a bot's window — the screen's head over the chat and the panel (the chat's title, the bot's icon and name under it, `New chat`,
 * `Open Settings` in Brigadir's, the layout control), the Brigadir chat's log and composer, and the bot panel with `ui/ResizeHandle` on its left
 * edge (320–500, `Home` = 320, `End` = 500). Width, visibility and tab are the bot's (`bot.json`).
 */
export function BotWindow({
	bots,
	onOpenBot,
	locale,
	view,
	slot,
	chat: chatId,
	ask,
	draft,
	onDraft,
	request,
	project,
	projects,
	tasks,
	brigadirChats,
	onOpenChat,
	onOpenSettings,
	onOpenTask,
	onIcon,
	onSearch,
}: {
	locale: Locale;
	bots: readonly BotView[];
	onOpenBot(id: string, chat: string | null): void;
	view: BotView;
	slot: number;
	chat: string | null;
	ask: string | null;
	/** spec/bots#ask-bot: a task or a PR from its menu, for the composer of a new chat; `onDraft` — it is there. */ draft:
		string | null;
	onDraft(): void;
	/** A tab the panel opens on once (`Bot settings`, `Brigadir memory`). */
	request: { tab: BotPanelTab; lit?: string | null; at: number } | null;
	project: string | null;
	projects: readonly Project[];
	tasks: readonly AgentTask[];
	brigadirChats: readonly BrigadirChatMeta[];
	onOpenChat(chat: string | null, ask?: string): void;
	onOpenSettings(target: { tab: SettingsTab; setting?: string; module?: 'slack' }): void;
	onOpenTask(task: { projectId: string; id: string }): void;
	onIcon(anchor: HTMLElement | null): void;
	onSearch(): void;
}) {
	const { bot } = view,
		shortcut = useCommandShortcut();
	const [panel, setPanel] = useState<BotPanelState>(bot.panel),
		[chatOff, setChatOff] = useState(chatHidden.has(bot.id)),
		[lit, setLit] = useState<string | null>(null);
	useEffect(() => setPanel(bot.panel), [bot.id, bot.panel.width, bot.panel.open, bot.panel.tab]);
	useEffect(() => setChatOff(chatHidden.has(bot.id)), [bot.id]);
	useEffect(() => {
		if (bot.slack.mode === 'own' && bot.slack.step !== 'done' && !bot.slack.deferred) {
			chatHidden.delete(bot.id);
			setChatOff(false);
		}
	}, [bot.id, bot.slack.mode, bot.slack.deferred]);
	const save = (next: Partial<BotPanelState>) => {
		setPanel((current) => ({ ...current, ...next }));
		void window.brigadir
			.botAction({ kind: 'panel', id: bot.id, panel: next })
			.catch(() => toastError(t(locale, 'Could not change the bot.')));
	};
	// `Bot settings` and `Brigadir memory` open the panel on their tab once.
	useEffect(() => {
		if (!request) return;
		setLit(request.lit ?? null);
		if (request.tab === 'overview') {
			chatHidden.delete(bot.id);
			setChatOff(false);
			void window.brigadir
				.botAction({ kind: 'fold', id: bot.id, section: 'needs', requests: null })
				.catch(() => toastError(t(locale, 'Could not change the bot.')));
		}
		save({ tab: request.tab, open: true });
	}, [request?.at]);
	// spec/bots#main-area: a question sent here (Ask Brigadir from search) needs the chat that sends it.
	useEffect(() => {
		if ((!ask && !chatId && !draft) || !chatOff) return;
		chatHidden.delete(bot.id);
		setChatOff(false);
	}, [ask, chatId, draft]);
	// The keyboard changes and commits in one event: the commit reads the width just set, not the last render's.
	const width = useRef(panel.width);
	width.current = panel.width;
	const meta = chatId
		? [...view.chats, ...view.archived].find((item) => item.id === chatId)
		: undefined;
	const ownProject = meta?.project ? projects.find((item) => item.id === meta.project) : undefined;
	const showChat = !chatOff || !panel.open,
		showPanel = panel.open;
	const toggle = (column: 'chat' | 'panel') => {
		if (column === 'panel') {
			if (panel.open && chatOff) {
				chatHidden.delete(bot.id);
				setChatOff(false);
			}
			save({ open: !panel.open });
		} else {
			const off = showChat;
			if (off) chatHidden.add(bot.id);
			else chatHidden.delete(bot.id);
			setChatOff(off);
			if (off && !panel.open) save({ open: true });
		}
	};
	const name = botName(bot, locale);
	const title = chatId ? meta?.title || t(locale, 'New chat') : name;
	const second = meta?.joint
		? jointLabel(meta.joint)
		: meta?.fromBrigadir
			? t(locale, meta.fromBrigadir === 'slack' ? 'From Brigadir · Slack' : 'From Brigadir · Chat')
			: chatId
				? ownProject
					? `${ownProject.name} · ${name}`
					: name
				: null;
	// The bot's first project names the examples that mention one.
	const exampleProject =
		bot.id === brigadirBotId
			? project
			: (projects.find((item) => bot.projects.includes(item.id))?.name ?? project);
	return (
		<TriggerProvider
			view={view}
			bots={bots}
			projects={projects}
			chat={chatId}
			locale={locale}
			lit={request?.tab === 'triggers' ? lit : null}
			panel={() => save({ tab: 'triggers', open: true })}
			settings={() => save({ tab: 'trust', open: true })}
			setupSlack={() => onOpenSettings({ tab: 'modules', module: 'slack' })}
			startup={() => onOpenSettings({ tab: 'language' })}
			onOpenChat={(id) => {
				chatHidden.delete(bot.id);
				setChatOff(false);
				onOpenChat(id);
			}}
			onOpenTask={onOpenTask}>
			<section className={s.window} aria-label={name} data-bot-window={bot.id}>
				<ScreenHead
					title={title}
					facts={
						<>
							{meta?.joint ? (
								<JointIcon members={meta.joint.members} bots={bots} />
							) : (
								<BotIcon bot={bot} size={16} slot={slot} />
							)}
							<span>{second ?? t(locale, 'Bots')}</span>
						</>
					}
					tools={<TitlebarTools locale={locale} onSearch={onSearch} plain />}>
					{!meta?.joint && showChat && (
						<FindSuggestions
							locale={locale}
							view={view}
							open={() => save({ open: true, tab: 'overview' })}
						/>
					)}
					{(chatId || bot.id === brigadirBotId) && (
						<Button onClick={() => onOpenChat(null)}>
							<Glyph name="plus" size={13} />
							<span data-head-label>{t(locale, 'New chat')}</span>
						</Button>
					)}
					{bot.id === brigadirBotId && (
						<IconButton
							label={t(locale, 'Open Settings')}
							onClick={() => onOpenSettings({ tab: 'appearance' })}>
							<Glyph name="settings" size={16} />
						</IconButton>
					)}
					<LayoutSwitch
						locale={locale}
						layout={{ chat: showChat, work: false, panel: showPanel }}
						columns={['chat', 'panel']}
						taskColumns={null}
						tabs={0}
						chatDot={null}
						agentLine={null}
						onAgentLine={() => {}}
						kbd={(command) => shortcut(command)}
						onToggle={(column) => column !== 'work' && toggle(column)}
						onShowAll={() => {
							chatHidden.delete(bot.id);
							setChatOff(false);
							save({ open: true });
						}}
						onReset={() => save({ width: botPanelWidth.default })}
						onColumns={() => {}}
					/>
				</ScreenHead>
				<div className={s.body} data-bot-split={(showChat && showPanel) || undefined}>
					{showChat && (
						<BrigadirChat
							bare
							paused={
								meta?.joint
									? !!bots.find((v) => v.bot.id === meta.joint?.members[0]?.id)?.bot.paused
									: bot.paused
							}
							slack={view.slack}
							bot={bot.id === brigadirBotId ? null : bot}
							locale={locale}
							chat={chatId}
							ask={ask}
							startDraft={draft}
							onAsked={onDraft}
							project={exampleProject}
							projects={projects}
							onOpenChat={onOpenChat}
							onOpenSettings={onOpenSettings}
							onOpenTask={onOpenTask}
							onBotSettings={() => save({ tab: 'trust', open: true })}
						/>
					)}
					{showPanel && (
						<aside
							className={s.panel}
							style={showChat ? { width: panel.width } : undefined}
							data-wide={!showChat || undefined}>
							{showChat && (
								<ResizeHandle
									label={t(locale, 'Panel width')}
									value={panel.width}
									min={botPanelWidth.min}
									max={botPanelWidth.max}
									onChange={(value) => {
										width.current = clampBotPanelWidth(value);
										setPanel((current) => ({ ...current, width: width.current }));
									}}
									onCommit={() => save({ width: width.current })}
								/>
							)}
							<BotPanel
								onAutonomy={() => onOpenSettings({ tab: 'autonomy' })}
								bots={bots}
								onOpenBot={onOpenBot}
								locale={locale}
								view={view}
								tab={panel.tab}
								wide={!showChat}
								lit={lit}
								projects={projects}
								tasks={tasks}
								brigadirChats={brigadirChats}
								onTab={(tab) => save({ tab })}
								onOpenChat={(id) => {
									chatHidden.delete(bot.id);
									setChatOff(false);
									onOpenChat(id);
								}}
								onOpenTask={onOpenTask}
								onIcon={onIcon}
								onOpenSettings={() => onOpenSettings({ tab: 'agents' })}
								onShowSetup={() => {
									chatHidden.delete(bot.id);
									setChatOff(false);
								}}
								onOpenSlack={() => onOpenSettings({ tab: 'modules', module: 'slack' })}
							/>
						</aside>
					)}
				</div>
			</section>
		</TriggerProvider>
	);
}
