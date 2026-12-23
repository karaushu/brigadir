import { useRef, useState } from 'react';
import {
	jointLabel,
	brigadirBotId,
	botRequests,
	relativeAge,
	setupInProgress,
	t,
	type BotCase,
	type BotList,
	type BotView,
	type BotsState,
	type Project,
	type BrigadirChatMeta,
	type BrigadirSetupState,
	type Locale,
	type MessageKey,
} from '@brigadir/core';
import { SearchField } from './ui/PanelSearch';
import { AttentionPill } from './ui/AttentionPill';
import { Tag } from './ui/Tag';
import { Button, IconButton, Segments } from './ui/Controls';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { Glyph } from './ui/Glyph';
import { SkeletonRows } from './ui/Loading';
import { toastError } from './ui/Toast';
import { JointIcon, BotIcon, botToneStyle } from './ui/ProjectIcon';
import { RenameDialog } from './RenameTask';
import { useBrigadirList } from './brigadir-data';
import styles from './App.module.css';
import b from './SidebarBots.module.css';
import { botName } from './bots-data';
import { SidebarCases } from './SidebarCases';
import type { CaseGroups } from './bot-cases';

/** spec/bots#sidebar: the five most recent chats under an open bot, then `Show more`. */
const recentChats = 5;
const setupNames: Record<BrigadirSetupState['kind'], MessageKey> = {
	slack: 'Slack',
	remoteAccess: 'Remote access',
};
function setupStatus(locale: Locale, setup: BrigadirSetupState) {
	const step = /^(\d+) of (\d+) · (.+)$/.exec(setup.status);
	const status = step
		? t(locale, '{n} of {total} · {step}')
				.replace('{n}', step[1]!)
				.replace('{total}', step[2]!)
				.replace('{step}', step[3]!)
		: t(locale, setup.status as MessageKey);
	return `${t(locale, setupNames[setup.kind])} · ${status}`;
}
/**
 * spec/bots#sidebar: the Bots section's list — the filter row with `+` (`New bot…`), the segments `Cases · Bots`, `All bots` (with more than one bot), then a 52 px row
 * per bot (its icon, name and second line) with its chats under it when open: the five most recent, `Show more`, `In the archive`.
 * spec/bots#fold: the fold button lies over the bot's tile under the pointer or focus; ⌥-click folds or unfolds all bots.
 */
export function SidebarBots({
	locale,
	state,
	bot: selectedBot,
	chat: selectedChat,
	all,
	list,
	groups,
	projects,
	selectedCase,
	onList,
	onCase,
	onOpen,
	onAllBots,
	onRequests,
	onNewBot,
	onIcon,
	onSettings,
}: {
	locale: Locale;
	state: BotsState | null;
	bot: string | null;
	chat: string | null;
	all: boolean;
	list: BotList;
	groups: CaseGroups;
	projects: readonly Project[];
	selectedCase: string | null;
	onList(list: BotList): void;
	onCase(item: BotCase): void;
	onOpen(bot: string, chat: string | null): void;
	onAllBots(): void;
	onRequests?(bot: string, chat: string | null): void;
	onNewBot(): void;
	/** `Bot icon…`: the picker over the row's tile. */
	onIcon(bot: string, anchor: HTMLElement | null): void;
	onSettings(bot: string): void;
}) {
	const brigadir = useBrigadirList(),
		setups = (brigadir?.setups ?? []).filter(setupInProgress),
		[query, setQuery] = useState(''),
		[more, setMore] = useState<string[]>([]),
		[archives, setArchives] = useState<string[]>([]),
		[renaming, setRenaming] = useState<BrigadirChatMeta | null>(null),
		[archiving, setArchiving] = useState<{ id: string; bot: string } | null>(null),
		[deleting, setDeleting] = useState<BrigadirChatMeta | null>(null),
		[deletingBot, setDeletingBot] = useState<BotView | null>(null),
		tiles = useRef(new Map<string, HTMLElement>());
	const needle = query.trim().toLowerCase();
	const bots = state?.bots ?? [];
	const chatMatches = (chat: BrigadirChatMeta) =>
		!needle || (chat.title || t(locale, 'New chat')).toLowerCase().includes(needle);
	const botMatches = (view: BotView) =>
		!needle ||
		botName(view.bot, locale).toLowerCase().includes(needle) ||
		view.chats.some(chatMatches) ||
		view.archived.some(chatMatches);
	const shown = bots.filter(botMatches);
	const jointNotice = t(locale, 'Applies to the joint chat for all its bots.');
	const archive = async (id: string, bot: string) => {
		await window.brigadir.archiveBrigadirChat(id);
		if (id === selectedChat) onOpen(bot, null);
	};
	const chatMenu = async (view: BotView, chat: BrigadirChatMeta) => {
		const action = await window.brigadir.brigadirChatMenu(chat.id);
		if (action === 'rename') setRenaming(chat);
		else if (action === 'delete') setDeleting(chat);
		else if (action === 'restore')
			await window.brigadir
				.unarchiveBrigadirChat(chat.id)
				.catch(() => toastError(t(locale, 'Could not archive the chat.')));
		else if (action === 'archive') {
			if (chat.joint) setArchiving({ id: chat.id, bot: view.bot.id });
			else
				await archive(chat.id, view.bot.id).catch(() =>
					toastError(t(locale, 'Could not archive the chat.'))
				);
		}
	};
	const botMenu = async (view: BotView) => {
		const action = await window.brigadir.botMenu(view.bot.id);
		if (action === 'chat') onOpen(view.bot.id, null);
		else if (action === 'icon') onIcon(view.bot.id, tiles.current.get(view.bot.id) ?? null);
		else if (action === 'settings') onSettings(view.bot.id);
		else if (action === 'pause' || action === 'resume')
			await window.brigadir
				.botAction({ kind: 'pause', id: view.bot.id, paused: action === 'pause' })
				.catch(() => toastError(t(locale, 'Could not change the bot.')));
		else if (action === 'delete') setDeletingBot(view);
	};
	const fold = (view: BotView, all: boolean) =>
		void window.brigadir
			.botAction({ kind: 'collapse', id: all ? null : view.bot.id, collapsed: !view.bot.collapsed })
			.catch(() => toastError(t(locale, 'Could not change the bot.')));
	const chatRow = (view: BotView, chat: BrigadirChatMeta) => {
		const setup =
			view.bot.id === brigadirBotId ? setups.find((item) => item.chat === chat.id) : undefined;
		return (
			<button
				key={chat.id}
				className={`${styles.task} ${b.chat}`}
				data-brigadir-row={chat.id}
				aria-pressed={chat.id === selectedChat && view.bot.id === selectedBot}
				title={chat.title || t(locale, 'New chat')}
				onClick={() => onOpen(view.bot.id, chat.id)}
				onContextMenu={(event) => {
					event.preventDefault();
					void chatMenu(view, chat);
				}}>
				<span className={b.chatGlyph}>
					{chat.joint ? (
						<JointIcon members={chat.joint.members} bots={state?.bots ?? []} />
					) : (
						<Glyph name="bubble" size={14} />
					)}
				</span>
				<span className={b.chatTitle}>
					{chat.title || t(locale, 'New chat')}
					{chat.joint ? (
						<small className={b.from}>{jointLabel(chat.joint)}</small>
					) : (
						chat.fromBrigadir && (
							<small className={b.from}>
								{t(
									locale,
									chat.fromBrigadir === 'slack' ? 'From Brigadir · Slack' : 'From Brigadir · Chat'
								)}
							</small>
						)
					)}
				</span>
				<small className={b.age}>
					{setup ? (
						setupStatus(locale, setup)
					) : (
						<time dateTime={chat.updatedAt}>{relativeAge(locale, chat.updatedAt)}</time>
					)}
				</small>
			</button>
		);
	};
	const botRow = (view: BotView, index: number) => {
		const { bot } = view;
		// A match in a folded bot unfolds it while the filter holds.
		const open = !bot.collapsed || !!needle;
		const chats = view.chats.filter(chatMatches),
			archived = view.archived.filter(chatMatches);
		const expanded = more.includes(bot.id) || !!needle;
		const head = chats.slice(0, recentChats),
			// A selected chat stays visible even when it is older than the five.
			extra =
				!expanded && bot.id === selectedBot
					? chats.slice(recentChats).filter((chat) => chat.id === selectedChat)
					: [];
		const visible = expanded ? chats : [...head, ...extra];
		const archiveOpen = archives.includes(bot.id);
		const setup = bot.id === brigadirBotId ? setups[0] : undefined;
		const requests = botRequests([view]);
		const newest = requests[0]?.request;
		const second =
			bot.slack.mode === 'own' && bot.slack.deferred
				? t(locale, 'Slack setup unfinished')
				: newest
					? [
							t(
								locale,
								newest.kind === 'proposal'
									? 'Task proposal'
									: newest.kind === 'question'
										? 'Question'
										: 'Needs you'
							),
							newest.title,
						].join(' · ')
					: view.chats[0]
						? view.chats[0].title || t(locale, 'New chat')
						: setup
							? setupStatus(locale, setup)
							: t(locale, 'No chats yet');
		const lit =
			bot.id === selectedBot &&
			!all &&
			!selectedCase &&
			(selectedChat === null ||
				!open ||
				!view.chats.concat(view.archived).some((c) => c.id === selectedChat));
		return (
			<section
				key={bot.id}
				className={`${styles.project} ${b.bot}`}
				data-open={open}
				data-bot-row={bot.id}
				data-paused={bot.paused || undefined}>
				<div
					className={`${styles.projectHeader} ${b.head}`}
					style={botToneStyle(bot, index)}
					data-selected={lit}>
					<button
						className={`${styles.projectCollapse} ${b.fold}`}
						aria-label={`${t(locale, open ? 'Collapse bot' : 'Expand bot')} · ${botName(bot, locale)}`}
						title={t(locale, open ? 'Collapse bot' : 'Expand bot')}
						aria-expanded={open}
						onClick={(event) => fold(view, event.altKey)}>
						<Glyph name="sidebar-chevron" size={10} />
					</button>
					<span
						className={`${styles.projectIconButton} ${b.tile}`}
						aria-hidden="true"
						ref={(node) => {
							if (node) tiles.current.set(bot.id, node);
							else tiles.current.delete(bot.id);
						}}>
						<BotIcon bot={bot} size={22} slot={index} />
					</span>
					<h3 className={b.copy}>
						<button
							className={styles.projectSelect}
							aria-current={lit || undefined}
							onClick={() => onOpen(bot.id, view.chats[0]?.id ?? null)}
							onContextMenu={(event) => {
								event.preventDefault();
								void botMenu(view);
							}}>
							<span className={b.name}>{botName(bot, locale)}</span>
							<small
								className={b.second}
								data-empty={(!newest && !view.chats.length && !setup) || undefined}
								data-request={!!newest || undefined}>
								{second}
							</small>
						</button>
					</h3>
					{bot.paused && (
						<span className={b.paused}>
							<Tag>{t(locale, 'Paused')}</Tag>
						</span>
					)}
					{newest && (
						<span className={b.attention} data-size="s">
							<Button
								variant="ghost"
								aria-label={t(locale, 'Needs you') + ' · ' + requests.length}
								onClick={() => onRequests?.(bot.id, 'chat' in newest ? newest.chat : null)}>
								<AttentionPill label={t(locale, 'Needs you')} count={requests.length} />
							</Button>
						</span>
					)}
				</div>
				<div
					className={styles.projectDisclosure}
					data-open={open}
					inert={!open}
					aria-hidden={!open}>
					<div>
						{visible.map((chat) => chatRow(view, chat))}
						{!expanded && chats.length > recentChats && (
							<button
								className={`${styles.task} ${b.more}`}
								data-bot-more={bot.id}
								onClick={() => setMore((list) => [...list, bot.id])}>
								{t(locale, 'Show more')}
							</button>
						)}
						{archived.length > 0 && (
							<>
								<button
									className={`${styles.task} ${b.chat}`}
									data-bot-archive={bot.id}
									aria-expanded={archiveOpen || !!needle}
									onClick={() =>
										setArchives((list) =>
											archiveOpen ? list.filter((id) => id !== bot.id) : [...list, bot.id]
										)
									}>
									<span className={b.chatGlyph}>
										<Glyph name="archive-box" size={14} />
									</span>
									<span className={`${b.chatTitle} ${b.quiet}`}>{t(locale, 'In the archive')}</span>
									<small className={b.age}>
										{new Intl.NumberFormat(locale).format(archived.length)}
									</small>
								</button>
								{(archiveOpen || !!needle) && archived.map((chat) => chatRow(view, chat))}
							</>
						)}
					</div>
				</div>
			</section>
		);
	};
	return (
		<>
			<div className={styles.taskFilter} data-size="m">
				<SearchField
					className={styles.taskFilterField}
					locale={locale}
					label={t(locale, list === 'cases' ? 'Filter cases' : 'Filter bots and chats')}
					value={query}
					onChange={setQuery}
					onKeyDown={(event) => {
						if (event.key === 'Escape' && query) {
							event.preventDefault();
							setQuery('');
						}
					}}
				/>
				<IconButton label={t(locale, 'New bot…')} onClick={onNewBot}>
					<Glyph name="plus" size={14} />
				</IconButton>
			</div>
			<div className={b.lists} data-size="m">
				<Segments
					label={t(locale, 'Show in the list')}
					stretch
					optionAttribute="bot-list"
					options={[
						{ value: 'cases', label: t(locale, 'Cases') },
						{ value: 'bots', label: t(locale, 'Bots') },
					]}
					value={list}
					onChange={(value) => onList(value === 'bots' ? 'bots' : 'cases')}
				/>
			</div>
			<div data-sidebar-list data-sidebar-bots className={styles.projectList}>
				{state?.error ? (
					<p className={styles.muted}>{t(locale, 'Could not load bots.')}</p>
				) : !state ? (
					<SkeletonRows count={3} height={52} />
				) : (
					<>
						{bots.length > 1 && !needle && (
							<button
								className={`${styles.task} ${b.all}`}
								data-bots-all
								aria-pressed={all}
								onClick={onAllBots}>
								<span className={b.allTile}>
									<Glyph name="bots" size={16} />
								</span>
								<span className={b.chatTitle}>{t(locale, 'All bots')}</span>
								{list === 'bots' && (
									<AttentionPill label={t(locale, 'Needs you')} count={botRequests(bots).length} />
								)}
							</button>
						)}
						{list === 'cases' ? (
							<SidebarCases
								locale={locale}
								bots={bots}
								groups={groups}
								projects={projects}
								needle={needle}
								selected={selectedCase}
								open={onCase}
							/>
						) : (
							<>
								{shown.map((view) => botRow(view, bots.indexOf(view)))}
								{needle && !shown.length && (
									<p className={styles.muted}>{t(locale, 'No matches')}</p>
								)}
							</>
						)}
					</>
				)}
			</div>
			{archiving && (
				<ConfirmDialog
					title={t(locale, 'Archive the chat?')}
					locale={locale}
					action={t(locale, 'Archive')}
					error={t(locale, 'Could not archive the chat.')}
					cancel={() => setArchiving(null)}
					confirm={async () => {
						await archive(archiving.id, archiving.bot);
						setArchiving(null);
					}}>
					{jointNotice}
				</ConfirmDialog>
			)}
			{renaming && (
				<RenameDialog
					locale={locale}
					initial={renaming.title}
					note={renaming.joint ? jointNotice : undefined}
					title={t(locale, 'Rename the chat')}
					label={t(locale, 'Title')}
					error={t(locale, 'Could not rename the chat.')}
					close={() => setRenaming(null)}
					save={(title) => window.brigadir.renameBrigadirChat(renaming.id, title)}
				/>
			)}
			{deleting && (
				<ConfirmDialog
					title={t(locale, 'Delete the chat?')}
					locale={locale}
					action={t(locale, 'Delete')}
					danger
					error={t(locale, 'Could not delete the chat.')}
					cancel={() => setDeleting(null)}
					confirm={async () => {
						await window.brigadir.deleteBrigadirChat(deleting.id);
						if (deleting.id === selectedChat && selectedBot) onOpen(selectedBot, null);
						setDeleting(null);
					}}>
					{t(locale, 'The chat and its history are deleted. Settings it changed stay.')}
					{deleting.joint && ' ' + jointNotice}
				</ConfirmDialog>
			)}
			{deletingBot && (
				<DeleteBotDialog
					locale={locale}
					view={deletingBot}
					close={() => setDeletingBot(null)}
					deleted={() => {
						if (deletingBot.bot.id === selectedBot) onOpen(brigadirBotId, null);
					}}
				/>
			)}
		</>
	);
}
/** spec/bots#lifecycle: `Delete Scout?` with what goes and what stays · `Cancel` · `Delete bot`. */
export function DeleteBotDialog({
	locale,
	view,
	close,
	deleted,
}: {
	locale: Locale;
	view: BotView;
	close(): void;
	deleted(): void;
}) {
	const name = view.bot.name;
	return (
		<ConfirmDialog
			icon={<BotIcon bot={view.bot} size={16} />}
			title={t(locale, 'Delete {bot}?').replace('{bot}', name)}
			locale={locale}
			action={t(locale, 'Delete bot')}
			danger
			error={t(locale, 'Could not delete the bot.')}
			cancel={close}
			confirm={async () => {
				await window.brigadir.botAction({ kind: 'delete', id: view.bot.id });
				deleted();
				close();
			}}>
			{t(
				locale,
				'{bot}’s chats, private memory and triggers will be deleted. Existing tasks and shared memory will stay. The Slack app will remain in your workspace.'
			).replace('{bot}', name)}
		</ConfirmDialog>
	);
}
