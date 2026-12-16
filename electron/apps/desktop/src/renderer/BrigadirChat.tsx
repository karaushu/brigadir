import { useBotDirectory } from './bots-data';
import { agentFailure, installLabel } from './agent-install';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
	jointLabel,
	formatTime,
	jointMessageTokens,
	type JointChat,
	type Member,
	type JointCard,
	brigadirCards,
	brigadirBotId,
	mcpCall,
	mcpVerb,
	memoryNotices,
	type MemoryEntry,
	settingEdit,
	type ToolPatch,
	t,
	botTemplate,
	type Bot,
	type BrigadirCard,
	type BrigadirChatRow,
	type Locale,
	type MessageKey,
	type Project,
	type SettingsTab,
} from '@brigadir/core';
import { brigadirCardValueText, brigadirPlaceLabel, settingLocation } from '@brigadir/core';
import { Button, IconButton } from './ui/Controls';
import { Glyph, type GlyphName } from './ui/Glyph';
import { SetupSteps, SecretCard } from './ui/SetupCards';
import { TriggerCard } from './BotTriggers';
import { BotSlackSetup } from './BotSlackSetup';
import { ChatComposer, useChatSlash, type ChatMentions } from './ChatComposer';
import { PromptText } from './ui/PromptText';
import { QuestionReply } from './ui/BotRequestRow';
import { ChatCard } from './ui/ChatCard';
import { JointIcon, BotIcon, ProjectIcon } from './ui/ProjectIcon';

import { MarkdownStill, markdown } from './MarkdownBlock';
import { toastError } from './ui/Toast';
import { chatLogLinkClick, chatMenuMouseDown, openChatMenu } from './chat-menu';
import { useBrigadirChat, useBrigadirMemory } from './brigadir-data';
import { MemoryNotice } from './MemoryNotice';
import { useWorkspace } from './store';
import { ReminderChip } from './TodoReminder';
import n from './NoteChat.module.css';
import s from './BrigadirChat.module.css';

type Part =
	| { kind: 'text'; text: string; key: string }
	| { kind: 'tool'; title: string; status: string; key: string; tool: ToolPatch }
	| { kind: 'card'; id: string; key: string }
	| { kind: 'row'; row: BrigadirChatRow; key: string };
type Turn = { prompt: Extract<BrigadirChatRow, { kind: 'prompt' }> | null; parts: Part[] };
/** Rows into turns: the person's message, the agent's text and tool rows, each card once (at its first state), the end. */
function turns(rows: readonly BrigadirChatRow[]): Turn[] {
	const out: Turn[] = [];
	let turn: Turn | null = null;
	const tools = new Map<string, { title: string; status: string; key: string; tool: ToolPatch }>(),
		cards = new Set<string>();
	for (const row of rows) {
		if (row.kind === 'prompt') {
			turn = { prompt: row, parts: [] };
			out.push(turn);
			continue;
		}
		if (!turn) {
			turn = { prompt: null, parts: [] };
			out.push(turn);
		}
		if (row.kind === 'event') {
			const event = row.event;
			if (
				event.kind === 'message.delta' &&
				event.role === 'assistant' &&
				event.content.kind === 'text' &&
				!event.subagentId
			) {
				const last = turn.parts.at(-1);
				if (last?.kind === 'text') last.text += event.content.text;
				else turn.parts.push({ kind: 'text', text: event.content.text, key: `t${row.seq}` });
			} else if (event.kind === 'tool.changed' && !event.patch.parentId) {
				const known = tools.get(event.patch.id);
				if (known) {
					known.tool = { ...known.tool, ...event.patch };
					if (event.patch.title) known.title = event.patch.title;
					if (event.patch.status) known.status = event.patch.status;
				} else {
					// Claude's own loader of deferred tools says nothing to the person.
					if (event.patch.title === 'ToolSearch') continue;
					const part = {
						kind: 'tool' as const,
						title: event.patch.title ?? '',
						status: event.patch.status ?? '',
						key: `x${row.seq}`,
						tool: event.patch,
					};
					tools.set(event.patch.id, part);
					turn.parts.push(part);
				}
			}
		} else if (row.kind === 'card') {
			if (!cards.has(row.card.id)) {
				cards.add(row.card.id);
				turn.parts.push({ kind: 'card', id: row.card.id, key: `c${row.card.id}` });
			}
		} else turn.parts.push({ kind: 'row', row, key: `r${row.seq}` });
	}
	return out;
}
const seconds = (ms: number) => `${Math.max(1, Math.round(ms / 1000))}s`;
const valueText = brigadirCardValueText;
const placeLabel = brigadirPlaceLabel;

export const brigadirExamples = (
	project: string | null
): { glyph: GlyphName; text: MessageKey; project?: string }[] => [
	{ glyph: 'slack', text: 'Set up a Slack bot for me' },
	{ glyph: 'font-larger', text: 'Make the code font one size bigger' },
	{ glyph: 'layout-three', text: 'Three columns instead of two' },
	...(project
		? [
				{
					glyph: 'agents' as const,
					text: 'What is up with my tasks in {project}?' as const,
					project,
				},
				{
					glyph: 'search' as const,
					text: 'How is the main flow built in {project}?' as const,
					project,
				},
			]
		: []),
	{ glyph: 'remote', text: 'Turn on access from my laptop' },
];
/** spec/settings-modules-and-onboarding#project-chat: a project chat's three tiles, all about that project. */
export const projectChatExamples = (
	project: string
): { glyph: GlyphName; text: MessageKey; project: string }[] => [
	{ glyph: 'search', text: 'How is the main flow built in {project}?', project },
	{ glyph: 'history', text: 'What changed in {project} this week?', project },
	{ glyph: 'agents', text: 'What is up with my tasks in {project}?', project },
];
/** spec/composer#chat-composer: the Brigadir chat's `@` — every project's tasks and the projects; no files. */
const brigadirMentions: ChatMentions = {
	tasksOf: null,
	projects: true,
	filesOf: null,
	taskWay: 'Goes to Brigadir as the task: its title, id and project.',
};
/**
 * spec/settings-modules-and-onboarding#brigadir-chat-entry: the Brigadir section's screen — the open chat with its cards, or the example tiles when
 * none is open; the composer under either. The log is the note chat's look (rule 17); the cards are `ui/ChatCard`.
 */
export function BrigadirChat({
	locale,
	chat,
	ask,
	project,
	scope,
	projects,
	onOpenChat,
	onOpenSettings,
	onOpenTask,
	bot = null,
	slack,
	paused = false,
	bare = false,
	onBotSettings,
}: {
	locale: Locale;
	/** spec/bots#main-area: another bot's chat (null — Brigadir's): its examples, `Ask <bot>`, its chats. */
	bot?: Bot | null;
	slack?: import('@brigadir/core').BotSlackView | undefined;
	paused?: boolean;
	/** The bot window draws the title strip itself. */
	bare?: boolean;
	/** spec/bots#permissions: a `Can start tasks` card opens the bot's Settings. */
	onBotSettings?(): void;
	chat: string | null;
	/** A message to send in a new chat once the screen is up (Search Everywhere's `Ask Brigadir`). */
	ask: string | null;
	/** A project's name for the example tiles. */
	project: string | null;
	/** spec/settings-modules-and-onboarding#project-chat: the project a new chat is about (its id); an open chat's comes from its meta. */
	scope: string | null;
	projects: readonly Project[];
	onOpenChat(id: string | null, ask?: string): void;
	onOpenSettings(target: { tab: SettingsTab; setting?: string; module?: 'slack' }): void;
	onOpenTask(task: { projectId: string; id: string }): void;
}) {
	const { rows, busy, title, project: chatProject } = useBrigadirChat(chat),
		ownId = chat ? chatProject : scope,
		slot = ownId ? projects.findIndex((item) => item.id === ownId) : -1,
		// A removed project's chat goes on as a plain one.
		own = slot >= 0 ? projects[slot]! : null,
		[draft, setDraft] = useState(''),
		log = useRef<HTMLDivElement>(null);
	const directory = useBotDirectory();
	const meta = useMemo(
		() =>
			directory.bots
				.filter((v) => !bot || v.bot.id === bot.id)
				.flatMap((v) => [...v.chats, ...v.archived])
				.find((c) => c.id === chat),
		[directory.bots, chat, bot]
	);
	const joint = meta?.joint;
	const all = useMemo(() => turns(rows ?? []), [rows]);
	// spec/settings-modules-and-onboarding#memory-notices: the facts each turn left, from memory itself (not the chat's journal).
	const owner = joint?.members[0]?.id ?? bot?.id ?? brigadirBotId,
		memory = useBrigadirMemory(),
		privateMemory = useBrigadirMemory(true, owner),
		notices = useMemo(() => {
			const byTurn = new Map<number, MemoryEntry[]>();
			if (chat && memory)
				for (const entry of memoryNotices([...memory.entries, ...(privateMemory?.entries ?? [])], {
					chat,
				}))
					byTurn.set(entry.source.turn ?? 0, [
						...(byTurn.get(entry.source.turn ?? 0) ?? []),
						entry,
					]);
			return byTurn;
		}, [memory, privateMemory, chat]);
	const noticesOf = (turn: Turn) =>
		(notices.get(turn.prompt?.seq ?? -1) ?? []).map((entry) => (
			<MemoryNotice
				key={`memory-${entry.id}`}
				entry={entry}
				locale={locale}
				bot={privateMemory?.entries.includes(entry) ? owner : null}
				onOpen={(id) => useWorkspace.getState().openBot(owner, chat, 'memory', id)}
			/>
		));
	/** Brigadir's own tools read as what they did (`Changed a setting`); another tool keeps its title. */
	const toolTitle = (part: Extract<Part, { kind: 'tool' }>) => {
		const call = mcpCall(part.tool);
		return call
			? mcpVerb(
					locale,
					call,
					part.status === 'completed' ? 'done' : part.status === 'failed' ? 'failed' : 'running'
				)
			: part.title;
	};
	const cards = useMemo(
		() => new Map(brigadirCards(rows ?? []).map((card) => [card.id, card])),
		[rows]
	);
	useEffect(() => {
		log.current?.scrollTo({ top: log.current.scrollHeight });
	}, [rows?.length, bot?.slack.mode, bot?.slack.step, bot?.slack.deferred, slack?.replace]);
	// spec/composer#chat-composer: `/` lists the agent's commands (from disk until it announces them) and the chat's own tools; `@` every
	// project's tasks and the projects.
	const events = useMemo(
		() => (rows ?? []).flatMap((row) => (row.kind === 'event' ? [row] : [])),
		[rows]
	);
	const slash = useChatSlash(
		'brigadir',
		() => window.brigadir.readBrigadirSlashCatalog(bot?.id ?? null),
		events,
		locale
	);
	// A new chat is made for its first attachment, so the file has a folder to live in.
	const made = useRef<string | null>(null);
	const ensureChat = async () => {
		if (chat) return chat;
		if (made.current) return made.current;
		const id = bot
			? ((await window.brigadir.botAction({ kind: 'chat', id: bot.id })) as { id: string }).id
			: (await window.brigadir.createBrigadirChat(own?.id ?? null)).id;
		made.current = id;
		onOpenChat(id);
		return id;
	};
	useEffect(() => {
		if (chat !== made.current) made.current = null;
	}, [chat]);
	const start = async (text: string, attachments: string[] = []) => {
		const message = text.trim();
		if (!message) return;
		if (paused) {
			setDraft(message);
			return;
		}
		try {
			const id = await ensureChat();
			await window.brigadir.sendBrigadirChat(id, message, attachments);
		} catch {
			setDraft(message);
			toastError(t(locale, 'Could not send the message.'));
		}
	};
	// `Ask Brigadir: «…»` opens the section with the query: a new chat takes it as its first message.
	const asked = useRef<string | null>(null);
	useEffect(() => {
		if (!ask || asked.current === ask) return;
		asked.current = ask;
		void start(ask);
	}, [ask]);
	const send = (attachments: string[]) => {
		if (busy && !joint) return;
		const message = draft;
		setDraft('');
		void start(message, attachments);
	};
	const answer = (
		card: string,
		action: 'apply' | 'cancel' | 'secret' | 'start' | 'decline' | 'close' | 'reply' | 'joint',
		value: string | null = null
	) =>
		chat &&
		void window.brigadir
			.answerBrigadirCard(chat, card, action, value)
			.catch(() =>
				toastError(
					t(
						locale,
						action !== 'joint'
							? 'Could not change the setting.'
							: value === 'todo'
								? 'Could not add to Todo.'
								: value === 'task'
									? 'Could not start the task.'
									: 'Could not send the message.'
					)
				)
			);
	const setup =
		!joint && (!chat || meta) && bot?.slack.mode === 'own' && slack ? (
			<BotSlackSetup
				key={bot.id}
				bot={bot}
				locale={locale}
				view={slack}
				onSettings={() => onOpenSettings({ tab: 'modules', module: 'slack' })}
			/>
		) : null;
	const card = (item: BrigadirCard) => (
		<BrigadirCardView
			joint={joint}
			chatId={chat}
			title={meta?.title ?? title}
			key={item.id}
			card={item}
			locale={locale}
			onAnswer={answer}
			onUndo={(id) =>
				chat &&
				void window.brigadir
					.undoBrigadirCard(chat, id)
					.catch(() => toastError(t(locale, 'Could not undo the change.')))
			}
			onOpenLink={(id) => chat && void window.brigadir.openBrigadirLink(chat, id)}
			onOpenSettings={(key) => {
				const edit = settingEdit(key),
					place = edit && settingLocation(edit.id, locale);
				onOpenSettings(place && edit ? { tab: place.tab, setting: edit.id } : { tab: 'modules' });
			}}
			onOpenTask={onOpenTask}
			onBotSettings={
				joint ? () => useWorkspace.getState().openBot(owner, chat, 'settings') : onBotSettings
			}
		/>
	);
	return (
		<section
			className={s.screen}
			data-bot-chat={bare || undefined}
			aria-label={bot?.name ?? t(locale, 'Brigadir (section)')}
			data-brigadir-chat={chat ?? ''}>
			{!bare && (
				<header className={s.head} data-size="m">
					<Glyph name="helmet" size={16} />
					{chat || own ? (
						<span className={s.titles}>
							<strong>{(chat && title) || t(locale, 'New chat')}</strong>
							{own ? (
								<small className={s.scope} data-brigadir-project={own.id}>
									<ProjectIcon project={own} slot={slot} size={14} />
									{`${own.name} · ${t(locale, 'Brigadir (section)')}`}
								</small>
							) : (
								<small>{t(locale, 'Brigadir (section)')}</small>
							)}
						</span>
					) : (
						<strong>{t(locale, 'Brigadir (section)')}</strong>
					)}
					<span className={n.gap} />
					<Button size="m" variant="ghost" onClick={() => onOpenSettings({ tab: 'appearance' })}>
						<Glyph name="settings" size={13} />
						{t(locale, 'Open Settings')}
					</Button>
					<Button size="m" variant="ghost" onClick={() => onOpenChat(null)}>
						<Glyph name="plus" size={13} />
						{t(locale, 'New chat')}
					</Button>
				</header>
			)}
			{!chat && setup ? (
				<div ref={log} className={`${n.log} ${s.log}`} role="log">
					<div className={s.column}>{setup}</div>
				</div>
			) : !chat && bot ? (
				// spec/bots#main-area: a bot's first chat — its 48 px icon, its name and three examples from its template.
				<div className={s.empty} data-bot-first-chat={bot.id}>
					<BotIcon bot={bot} size={48} />
					<h2>{bot.name}</h2>
					<div className={s.examples}>
						{botTemplate(bot.template).examples.map((item) => {
							const text = t(locale, item.text)
								.replace('{project}', project ?? '')
								.replace('{bot}', bot.name);
							return (
								<button
									key={item.text}
									type="button"
									className={s.example}
									disabled={paused}
									onClick={() => void start(text)}>
									<Glyph name={item.glyph} size={15} />
									<span>{text}</span>
								</button>
							);
						})}
					</div>
				</div>
			) : !chat ? (
				<div className={s.empty}>
					<span className={s.mark}>
						<Glyph name="helmet-chat" size={26} />
					</span>
					{own ? (
						<h2 className={s.about}>
							{t(locale, 'Ask about')}
							<span>
								<ProjectIcon project={own} slot={slot} size={20} />
								{own.name}
							</span>
						</h2>
					) : (
						<h2>{t(locale, 'Brigadir (section)')}</h2>
					)}
					<div className={s.examples}>
						{(own ? projectChatExamples(own.name) : brigadirExamples(project)).map((item) => {
							const text = t(locale, item.text).replace('{project}', item.project ?? '');
							return (
								<button
									key={item.text}
									type="button"
									className={s.example}
									disabled={paused}
									onClick={() => void start(text)}>
									<Glyph name={item.glyph} size={15} />
									<span>{text}</span>
								</button>
							);
						})}
					</div>
				</div>
			) : (
				<div
					className={`${n.log} ${s.log}`}
					ref={log}
					role="log"
					onClick={chatLogLinkClick}
					onMouseDown={chatMenuMouseDown}
					onContextMenu={(event) =>
						void openChatMenu(
							event,
							null,
							() => null,
							() => toastError(t(locale, 'Could not run the menu action.'))
						)
					}>
					<div className={s.column}>
						{all.map((turn, index) => (
							<div key={turn.prompt?.seq ?? `p${index}`} className={n.turn}>
								{turn.prompt && (
									<div className={n.user}>
										<PromptText
											owner={{ chat: 'brigadir', id: chat }}
											locale={locale}
											text={turn.prompt.text}
											rowId={`brigadir/${chat}/${turn.prompt.seq}`}
											attachments={turn.prompt.attachments ?? []}
											commands={slash.commands}
										/>
									</div>
								)}
								{turn.parts.flatMap((part, index) => [
									// The notices stand after the answer, above its `Done` line.
									...(part.kind === 'row' && part.row.kind === 'done' ? noticesOf(turn) : []),
									part.kind === 'text' ? (
										<div key={part.key} className={n.text}>
											<MarkdownStill html={markdown.render(part.text)} />
										</div>
									) : part.kind === 'tool' && !toolTitle(part) ? null : part.kind === 'tool' ? (
										<div key={part.key} className={n.tool} data-status={part.status}>
											<Glyph
												name={
													part.status === 'completed'
														? 'tick'
														: part.status === 'failed'
															? 'agent-failed'
															: 'agent-run'
												}
												size={12}
											/>
											<span>{toolTitle(part)}</span>
										</div>
									) : part.kind === 'card' ? (
										cards.get(part.id) && card(cards.get(part.id)!)
									) : part.row.kind === 'done' ? (
										<div key={part.key} className={n.foot}>
											{t(locale, part.row.stopped ? 'Stopped' : 'Done')} ·{' '}
											{seconds(part.row.milliseconds)}
										</div>
									) : part.row.kind === 'failed' ? (
										<div key={part.key} className={n.failed} role="alert">
											<Glyph name="agent-failed" size={13} />
											<span>{agentFailure(locale, part.row.message)}</span>
										</div>
									) : null,
								])}
								{!turn.parts.some((part) => part.kind === 'row' && part.row.kind === 'done') &&
									noticesOf(turn)}
							</div>
						))}
						{setup}
						{busy && (
							<div className={n.tool} data-status="working">
								<Glyph name="agent-run" size={12} />
								<span role="status">
									{installLabel(locale, rows?.at(-1)) ?? t(locale, 'Working')}
								</span>
							</div>
						)}
					</div>
				</div>
			)}
			<div className={`${n.compose} ${s.compose}`}>
				{paused ? (
					<ChatCard
						glyph="bots"
						title={t(locale, 'Bot paused')}
						actions={
							<Button
								onClick={() =>
									void window.brigadir
										.botAction({ kind: 'pause', id: owner, paused: false })
										.catch(() => toastError(t(locale, 'Could not change the bot.')))
								}>
								{t(locale, 'Resume bot')}
							</Button>
						}>
						{t(locale, 'Resume the bot to send a message. Running tasks continue.')}
						{busy && chat && (
							<Button onClick={() => void window.brigadir.stopBrigadirChat(chat)}>
								{t(locale, 'Stop')}
							</Button>
						)}
					</ChatCard>
				) : (
					<ChatComposer
						locale={locale}
						value={draft}
						onChange={setDraft}
						interruptible={!!joint}
						placeholder={
							joint
								? t(locale, 'Ask {bot}').replace(
										'{bot}',
										new Intl.ListFormat(locale, { type: 'conjunction' }).format(
											joint.members.map((m) => m.name)
										)
									)
								: bot
									? t(locale, 'Ask {bot}').replace('{bot}', bot.name)
									: own
										? t(locale, 'Ask about {project}').replace('{project}', own.name)
										: t(locale, 'Ask about tasks, code or settings')
						}
						busy={busy && !!chat}
						onSend={send}
						onStop={() => chat && void window.brigadir.stopBrigadirChat(chat)}
						holder={chat ? { chat: 'brigadir', id: chat } : undefined}
						onNeedHolder={async () => ({ chat: 'brigadir' as const, id: await ensureChat() })}
						mentions={{ ...brigadirMentions, bot: owner }}
						slash={slash}
					/>
				)}
			</div>
		</section>
	);
}

/** spec/settings-modules-and-onboarding#brigadir-chat-cards: one card in its latest state. */
function BrigadirCardView({
	joint,
	chatId,
	title,
	card,
	locale,
	onAnswer,
	onUndo,
	onOpenLink,
	onOpenSettings,
	onOpenTask,
	onBotSettings,
}: {
	card: BrigadirCard;
	joint: JointChat | undefined;
	chatId: string | null;
	title: string;
	locale: Locale;
	onAnswer(
		card: string,
		action: 'apply' | 'cancel' | 'secret' | 'start' | 'decline' | 'close' | 'reply' | 'joint',
		value?: string | null
	): void;
	onUndo(card: string): void;
	onOpenLink(card: string): void;
	onOpenSettings(key: string): void;
	onOpenTask(task: { projectId: string; id: string }): void;
	onBotSettings?: (() => void) | undefined;
}) {
	const directory = useBotDirectory();
	if (
		card.type === 'joint-plan' ||
		card.type === 'joint-message' ||
		card.type === 'joint-summary' ||
		card.type === 'joint-limit' ||
		card.type === 'joint-choice'
	)
		return joint && chatId ? (
			<JointView
				card={card}
				joint={joint}
				locale={locale}
				title={title}
				chat={chatId}
				act={(action) => onAnswer(card.id, 'joint', action)}
			/>
		) : null;
	if (card.type === 'handoff') {
		const slot = directory.bots.findIndex((v) => v.bot.id === card.bot);
		const bot = directory.bots[slot]?.bot ?? { id: card.bot, name: card.name, icon: null };
		const icon = <BotIcon bot={bot} slot={Math.max(0, slot)} size={20} />;
		const open = (
			<Button onClick={() => useWorkspace.getState().openBot(card.bot, card.chat)}>
				{t(locale, 'Open {bot}’s chat').replace('{bot}', card.name)}
			</Button>
		);
		if (card.answer)
			return (
				<ChatCard
					glyph="bots"
					icon={icon}
					title={card.name}
					data-size="m"
					className={s.card}
					data-brigadir-card="handoff"
					actions={open}>
					<HandoffAnswer text={card.text} locale={locale} />
				</ChatCard>
			);
		const detail = card.result
			? t(
					locale,
					card.result === 'slack'
						? '{bot} · via Brigadir · in the thread'
						: '{bot} · via Brigadir · Chat'
				).replace('{bot}', card.name)
			: [`«${card.text}»`, card.responsibility].filter(Boolean).join(' · ');
		return (
			<div className={s.link} data-brigadir-card="handoff" data-size="m">
				<div>{icon}</div>
				<span>
					<b title={card.result ? card.text : undefined}>
						{card.result ? card.text : t(locale, 'Handed to {bot}').replace('{bot}', card.name)}
					</b>
					<small title={detail}>{detail}</small>
				</span>
				{open}
			</div>
		);
	}
	if (card.type === 'dispatch') {
		const pick = (id: string) => onAnswer(card.id, 'reply', id);
		return (
			<div className={s.link} data-brigadir-card="dispatch" data-size="m">
				<Glyph name="bots" size={14} />
				<span>
					<b>
						{card.candidates.length === 1
							? card.text
							: t(locale, card.candidates.length ? 'Who takes it?' : 'No bot handles this.')}
					</b>
					{card.candidates.length !== 1 && <small title={card.text}>{card.text}</small>}
				</span>
				{!card.closed &&
					(card.candidates.length ? (
						card.candidates.map((item) => {
							const bot = directory.bots.find((v) => v.bot.id === item.id)?.bot;
							const paused = bot?.paused ?? item.paused;
							return (
								<Button key={item.id} disabled={paused} onClick={() => pick(item.id)}>
									{bot && <BotIcon bot={bot} size={14} />}
									{item.name}
									{paused ? ' · ' + t(locale, 'Paused') : ''}
								</Button>
							);
						})
					) : (
						<>
							<Button
								onClick={() => {
									pick('create');
									directory.create();
								}}>
								{t(locale, 'Create a bot…')}
							</Button>
							<Button onClick={() => pick('myself')}>{t(locale, 'Do it myself')}</Button>
						</>
					))}
			</div>
		);
	}
	if (card.type === 'covered' || card.type === 'trigger') return <TriggerCard card={card} />;
	if (card.type === 'question')
		return (
			<ChatCard
				className={s.card}
				glyph="agent-question"
				title={card.bot?.name ?? t(locale, 'Question')}
				icon={
					card.bot && (
						<BotIcon
							bot={
								directory.bots.find((v) => v.bot.id === card.bot?.id)?.bot ?? {
									...card.bot,
									icon: null,
								}
							}
							size={16}
							slot={Math.max(
								0,
								directory.bots.findIndex((v) => v.bot.id === card.bot?.id)
							)}
						/>
					)
				}
				waiting={card.state === 'waiting'}
				data-brigadir-card="question"
				note={card.state === 'declined' ? t(locale, 'Declined') : null}>
				<b className={s.questionText}>{card.question}</b>
				{card.state === 'waiting' ? (
					<QuestionReply
						choices={card.choices}
						locale={locale}
						answer={(action, value) => onAnswer(card.id, action, value)}
					/>
				) : (
					card.reply
				)}
			</ChatCard>
		);
	// spec/bots#permissions: a `Read-only` bot asked to start a task says what it needs and where to give it.
	if (card.type === 'permission')
		return (
			<div className={s.link} data-brigadir-card="permission" data-size="m">
				<Glyph name="agent-permission" size={14} />
				<span>
					<b>{t(locale, 'Needs Can start tasks')}</b>
					<small>
						{t(locale, '{bot} is read-only: it answers questions and suggests work.').replace(
							'{bot}',
							card.name
						)}
					</small>
				</span>
				{onBotSettings && <Button onClick={onBotSettings}>{t(locale, 'Bot settings')}</Button>}
			</div>
		);
	if (card.type === 'setting') {
		const values = (
			<span className={s.values}>
				{card.state === 'undone' ? (
					<b>{valueText(locale, card.before)}</b>
				) : (
					<>
						<s>{valueText(locale, card.before)}</s> → <b>{valueText(locale, card.after)}</b>
					</>
				)}
			</span>
		);
		if (card.state === 'pending' || card.state === 'cancelled')
			return (
				<ChatCard
					className={s.card}
					glyph="settings"
					title={placeLabel(card.place)}
					hint={card.place.split(' ▸ ')[1]}
					waiting={card.state === 'pending'}
					noteWraps
					data-brigadir-card="setting"
					note={card.state === 'cancelled' ? t(locale, 'Cancelled') : card.fact}
					actions={
						card.state === 'pending' && (
							<>
								<Button size="s" onClick={() => onAnswer(card.id, 'cancel')}>
									{t(locale, 'Cancel')}
								</Button>
								<Button size="s" appearance="primary" onClick={() => onAnswer(card.id, 'apply')}>
									{t(locale, 'Apply')}
								</Button>
							</>
						)
					}>
					{values}
				</ChatCard>
			);
		return (
			<div className={s.setting} data-brigadir-card="setting" data-state={card.state} data-size="m">
				<Glyph name={card.state === 'undone' ? 'undo' : 'check-pass'} size={14} />
				<span className={s.settingName}>{placeLabel(card.place)}</span>
				{values}
				{card.state === 'undone' && <small>{t(locale, 'Undone')}</small>}
				<span className={n.gap} />
				{card.state === 'done' && (
					<Button onClick={() => onUndo(card.id)}>{t(locale, 'Undo')}</Button>
				)}
				<Button appearance="primary" variant="ghost" onClick={() => onOpenSettings(card.key)}>
					{t(locale, 'Open in Settings')}
				</Button>
			</div>
		);
	}
	if (card.type === 'steps')
		return (
			<SetupSteps
				locale={locale}
				glyph={card.setup === 'slack' ? 'slack' : 'remote'}
				title={t(locale, 'Slack setup')}
				steps={card.steps}
			/>
		);
	if (card.type === 'secret') return <SecretCard card={card} locale={locale} onAnswer={onAnswer} />;
	if (card.type === 'note')
		return (
			<div className={s.link} data-brigadir-card="note" data-size="m">
				<Glyph name="note" size={14} />
				<span>
					<b>{t(locale, 'Note saved')}</b>
					<small>{card.title}</small>
				</span>
				<Button onClick={() => useWorkspace.getState().openNotes(card.note)}>
					{t(locale, 'Open note')}
				</Button>
			</div>
		);
	// spec/todo-and-slack-inbox#todo-chat-tools: a to-do the agent added — its title, where it went, `Open list`.
	if (card.type === 'todo')
		return (
			<div className={s.link} data-brigadir-card="todo" data-size="m">
				<Glyph name="todo" size={14} />
				<span>
					<b>{card.title}</b>
					<small>
						{card.project ? `${card.project} › ` : ''}
						{card.listName || t(locale, 'Untitled list')}
					</small>
					{card.remind && (
						<span className={s.todoReminder}>
							<ReminderChip
								locale={locale}
								item={{ done: false, remind: card.remind }}
								hint="Open list"
								onOpen={() => useWorkspace.getState().openTodo(card.list, card.item)}
							/>
						</span>
					)}
				</span>
				<Button onClick={() => useWorkspace.getState().openTodo(card.list)}>
					{t(locale, 'Open list')}
				</Button>
			</div>
		);
	if (card.type === 'event')
		return (
			<div className={s.setting} data-brigadir-card="event" data-tone={card.tone} data-size="m">
				<span className={s.eventDot} data-tone={card.tone} aria-hidden="true" />
				<span className={s.settingName}>{card.text}</span>
				<span className={n.gap} />
				{card.link && (
					<a className={s.fix} href={card.link} target="_blank" rel="noreferrer">
						GitHub
					</a>
				)}
				{card.task && (
					<Button onClick={() => onOpenTask(card.task!)}>{t(locale, 'Open task')}</Button>
				)}
			</div>
		);
	if (card.type === 'link')
		return (
			<div className={s.link} data-brigadir-card="link" data-size="m">
				<span>
					<b>{card.title}</b>
					<small>{card.detail}</small>
				</span>
				<Button
					appearance={card.opened ? 'neutral' : 'primary'}
					onClick={() => onOpenLink(card.id)}>
					<Glyph name="external" size={12} />
					{card.opened ? t(locale, 'Open again') : card.label}
				</Button>
			</div>
		);
	return (
		<ChatCard
			className={s.card}
			glyph="task-new"
			title={t(locale, 'New task')}
			hint={`${card.project}${card.base ? ` · ${card.base}` : ''}`}
			waiting={card.state === 'proposed'}
			data-brigadir-card="task"
			note={
				card.state === 'declined'
					? t(locale, 'Declined')
					: card.state === 'started'
						? t(locale, 'Started')
						: null
			}
			actions={
				card.state === 'proposed' ? (
					<>
						<Button size="s" onClick={() => onAnswer(card.id, 'decline')}>
							{t(locale, 'Decline')}
						</Button>
						<Button size="s" appearance="primary" onClick={() => onAnswer(card.id, 'start')}>
							{t(locale, 'Start')}
						</Button>
					</>
				) : card.state === 'started' && card.task ? (
					<Button size="s" onClick={() => onOpenTask(card.task!)}>
						{t(locale, 'Open task')}
					</Button>
				) : null
			}>
			<b className={s.taskTitle}>{card.title}</b>
			<p className={s.taskPrompt}>{card.prompt}</p>
		</ChatCard>
	);
}

function HandoffAnswer({ text, locale }: { text: string; locale: Locale }) {
	const ref = useRef<HTMLDivElement>(null);
	const [expanded, setExpanded] = useState(false);
	const [long, setLong] = useState(false);
	useEffect(() => {
		const node = ref.current;
		if (!node) return;
		// Markdown paragraphs and list items add spacing. Fold at a line boundary.
		const measure = () => {
			const height = 6 * parseFloat(getComputedStyle(node).lineHeight);
			const long = node.scrollHeight > height + 1;
			setLong(long);
			if (!long) {
				node.style.removeProperty('--fold-height');
				return;
			}
			const top = node.getBoundingClientRect().top;
			const range = document.createRange();
			range.selectNodeContents(node);
			const crossing = Array.from(range.getClientRects()).find(
				(rect) => rect.top < top + height && rect.bottom > top + height && rect.height < height / 2
			);
			node.style.setProperty('--fold-height', (crossing ? crossing.top - top : height) + 'px');
		};
		const observer = new ResizeObserver(measure);
		observer.observe(node);
		measure();
		return () => observer.disconnect();
	}, [text]);
	return (
		<>
			<div ref={ref} className={n.text + ' ' + s.handoffAnswer} data-folded={!expanded}>
				<MarkdownStill html={markdown.render(text)} />
			</div>
			{long && (
				<Button
					appearance="primary"
					variant="ghost"
					aria-expanded={expanded}
					onClick={() => setExpanded(!expanded)}>
					{t(locale, expanded ? 'Show less' : 'Show more')}
				</Button>
			)}
		</>
	);
}

function JointView({
	card,
	joint,
	locale,
	title,
	chat,
	act,
}: {
	card: JointCard;
	joint: JointChat;
	locale: Locale;
	title: string;
	chat: string;
	act(action: string): void;
}) {
	const { bots } = useBotDirectory();
	const icon = <JointIcon members={joint.members} bots={bots} />;
	const tile = (m: Member) => {
		const slot = bots.findIndex((v) => v.bot.id === m.id);
		return (
			<BotIcon bot={bots[slot]?.bot ?? { ...m, icon: null }} slot={Math.max(slot, 0)} size={16} />
		);
	};
	const common = { 'data-brigadir-card': card.type, 'data-size': 'm', className: s.card };
	if (card.type === 'joint-plan')
		return (
			<ChatCard
				{...common}
				glyph="bots"
				icon={icon}
				title={t(locale, 'Plan')}
				hint={t(locale, '{bot} leads · up to 12 messages between bots').replace(
					'{bot}',
					joint.members[0]!.name
				)}>
				<div className={s.plan}>
					{card.lines.map((line) => (
						<div key={line.id} className={s.assignment}>
							{tile(line)}
							<b>{line.name}</b>
							<span>{line.paused ? t(locale, 'Paused') : line.work}</span>
						</div>
					))}
				</div>
			</ChatCard>
		);
	if (card.type === 'joint-message') {
		const text = jointMessageTokens(card.text, joint.members);
		return (
			<div data-brigadir-card={card.type}>
				<div className={s.signature}>
					{tile(card.speaker)}
					<b>{card.speaker.name}</b>
					<time dateTime={card.at}>{formatTime(card.at)}</time>
				</div>
				<div className={s.message}>
					<PromptText
						owner={{ chat: 'brigadir', id: chat }}
						locale={locale}
						text={text}
						rowId={card.id}
					/>
				</div>
			</div>
		);
	}
	if (card.type === 'joint-summary')
		return (
			<ChatCard
				{...common}
				glyph="bots"
				icon={icon}
				title={title}
				hint={[jointLabel(joint, false), card.summary.dateRange].filter(Boolean).join(' · ')}
				note={t(
					locale,
					joint.origin && !joint.origin.closed
						? 'Summary for the Slack thread'
						: 'Summary in this chat'
				)}
				actions={
					<>
						<Button onClick={() => act('task')}>{t(locale, 'Start task…')}</Button>
						<Button onClick={() => act('todo')}>{t(locale, 'Add to Todo')}</Button>
					</>
				}>
				<div className={s.summary}>
					<h4>{t(locale, 'What changed')}</h4>
					<MarkdownStill html={markdown.render(card.summary.changed)} />
					<h4>{t(locale, 'Risks')}</h4>
					<MarkdownStill html={markdown.render(card.summary.risks)} />
					<h4>{t(locale, 'Open findings')}</h4>
					<MarkdownStill html={markdown.render(card.summary.findings)} />
				</div>
			</ChatCard>
		);
	const limit = card.type === 'joint-limit';
	return (
		<ChatCard
			{...common}
			glyph={limit ? 'agent-hourglass' : 'agent-question'}
			waiting={!card.closed}
			title={t(locale, limit ? 'Turn limit reached · 12 of 12 messages' : 'Your call')}
			hint={limit ? jointLabel(joint, false) : t(locale, 'The same question came up twice')}
			note={
				!card.closed && t(locale, limit ? 'Continue gives 12 more messages.' : 'Reply in the chat.')
			}
			actions={
				limit &&
				!card.closed && (
					<>
						<Button onClick={() => act('stop')}>{t(locale, 'Stop')}</Button>
						<Button appearance="primary" onClick={() => act('continue')}>
							{t(locale, 'Continue')}
						</Button>
					</>
				)
			}>
			{card.type === 'joint-choice' ? <MarkdownStill html={markdown.render(card.text)} /> : null}
		</ChatCard>
	);
}
