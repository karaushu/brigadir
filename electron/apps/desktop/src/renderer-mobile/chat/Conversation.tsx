/**
 * spec/remote-access-and-mobile#phone-bots, spec/coordinator#coordinator-phone: a conversation with Brigadir, a bot or a coordinator — the
 * computer chat's journal as rows, its cards, and the field with Send and Stop.
 */
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import {
	coordinatorIntroShown,
	matterCards,
	type MatterCard,
	brigadirCards,
	chatSendError,
	t,
	withChatDays,
	type BrigadirCard,
	type ChatDayRow,
	type JointChat,
	type Locale,
	type MessageKey,
	type PromptContext,
} from '@brigadir/core';
import { Button, StatusIcon } from '../../renderer/ui/Controls';
import { Glyph } from '../../renderer/ui/Glyph';
import { DayLine, useToday } from '../../renderer/ui/DayLine';
import { MessageTime } from '../../renderer/ui/MessageTime';
import { Rows } from '../../renderer/ui/Rows';
import { markdown } from '../../renderer/markdown';
import { agentFailure, installLabel } from '../../renderer/agent-install';
import type { useBrigadirChat } from '../../renderer/brigadir-data';
import { toolTitle, turns, type Part, type Turn } from '../../renderer/brigadir-turns';
import { Loading } from '../ui/Loading';
import { useMobile, useOffline } from '../store';
import { limitGroup } from '../../renderer/matters-data';
import { BotCard } from './BotCards';
import { ContextRead } from '../../renderer/ui/ContextRead';
import { CommentBox, type BoxContext } from './CommentBox';
import { PromptPills } from './PromptPills';
import { openTextLink } from './links';
import s from '../screens/Bots.module.css';
import screen from '../screens/Screen.module.css';
import c from './Chat.module.css';

type Row =
	| { id: string; kind: 'prompt'; at: string; prompt: NonNullable<Turn['prompt']> }
	| { id: string; kind: 'read'; context: PromptContext[] }
	| { id: string; kind: 'part'; part: Exclude<Part, { kind: 'card' }> }
	| { id: string; kind: 'card'; at: string; card: BrigadirCard; group?: MatterCard[] | undefined }
	| ChatDayRow
	| { id: string; kind: 'busy'; text: string }
	| { id: string; kind: 'node'; node: ReactNode };
const seconds = (ms: number) => `${Math.max(1, Math.round(ms / 1000))}s`;
function Answer({ text }: { text: string }) {
	const html = useMemo(() => markdown.render(text), [text]);
	return <div className={c.answer} dangerouslySetInnerHTML={{ __html: html }} />;
}
export function Conversation({
	chatId,
	chat,
	owner,
	joint,
	title,
	placeholder,
	disabled = false,
	first,
	intro,
	footer,
	show = null,
	draft,
	tabbed = false,
	context,
	locale,
	send: post,
}: {
	/** null — a chat its first message makes. */ chatId: string | null;
	chat: ReturnType<typeof useBrigadirChat>;
	/** The bot whose pause counts. */ owner: string;
	joint?: JointChat | undefined;
	/** The chat's title, for a joint chat's summary. */ title: string;
	placeholder: string;
	disabled?: boolean;
	/** In place of the log while there is no chat. */ first?: ReactNode;
	/** Over the log until the person writes. */ intro?: ReactNode;
	/** After the last turn. */ footer?: ReactNode;
	/** The card to bring into view; a new object each time. */ show?: { card: string } | null;
	draft?: { text: string } | null;
	/** The tab bar stands under it. */ tabbed?: boolean;
	/** What a message here can carry. */ context: BoxContext;
	locale: Locale;
	/** Sends the message; a refused one stays in the field. */ send(
		text: string,
		attachments: string[]
	): Promise<void>;
}) {
	const state = useMobile((value) => value.bots),
		offline = useOffline(),
		paused = state?.bots.find((item) => item.bot.id === owner)?.bot.paused ?? false;
	const [error, setError] = useState<MessageKey | null>(null);
	const today = useToday();
	const rows = useMemo((): Row[] => {
		if (!chat.rows) return [];
		const cards = new Map(brigadirCards(chat.rows).map((card) => [card.id, card]));
		const matters = matterCards(chat.rows);
		const answers: Row[] = turns(chat.rows).flatMap((turn): Row[] => [
			...(turn.prompt
				? [
						{
							id: `p${turn.prompt.seq}`,
							kind: 'prompt' as const,
							at: turn.prompt.at,
							prompt: turn.prompt,
						},
						...(turn.prompt.context
							? [
									{
										id: `c${turn.prompt.seq}`,
										kind: 'read' as const,
										context: turn.prompt.context,
									},
								]
							: []),
					]
				: []),
			...turn.parts.flatMap((part): Row[] => {
				if (part.kind === 'card') {
					const card = cards.get(part.id);
					if (!card) return [];
					// spec/coordinator#bot-matters: the cases over the bot's limit are one card, at the first of them.
					const group =
						card.type === 'matter' && card.hold === 'limit' ? limitGroup(matters, card) : undefined;
					if (group && group[0] !== card) return [];
					return [{ id: `card-${card.id}`, kind: 'card', at: part.at, card, group }];
				}
				if (part.kind === 'tool' && !toolTitle(locale, part)) return [];
				if (part.kind === 'row' && part.row.kind !== 'done' && part.row.kind !== 'failed')
					return [];
				return [{ id: part.key, kind: 'part', part }];
			}),
		]);
		// The first words stand until the person writes or a bot hands a case over, over the cards that already wait.
		const out: Row[] = [
			...(intro && coordinatorIntroShown(chat.rows)
				? [{ id: 'intro', kind: 'node' as const, node: intro }]
				: []),
			...withChatDays(
				answers,
				(row) =>
					row.kind === 'part'
						? row.part.at
						: row.kind === 'prompt' || row.kind === 'card'
							? row.at
							: undefined,
				today
			),
		];
		if (chat.busy)
			out.push({
				id: 'busy',
				kind: 'busy',
				text: installLabel(locale, chat.rows.at(-1)) ?? t(locale, 'Working'),
			});
		if (footer) out.push({ id: 'footer', kind: 'node', node: footer });
		return out;
	}, [chat.rows, chat.busy, today, locale, intro, footer]);
	const render = useCallback(
		(row: Row) => (
			<div className={c.row}>
				{row.kind === 'day' ? (
					<DayLine day={row.day} locale={locale} className={c.day} />
				) : row.kind === 'prompt' ? (
					<div className={c.user} data-user-message>
						<MessageTime at={row.at} />
						<PromptPills
							text={row.prompt.text}
							attachments={row.prompt.attachments}
							context={row.prompt.context}
							holder={{ chat: 'brigadir', id: chatId! }}
							locale={locale}
						/>
					</div>
				) : row.kind === 'read' ? (
					<div className={s.foot} data-chat-context>
						<ContextRead context={row.context} locale={locale} size={14} />
					</div>
				) : row.kind === 'card' ? (
					<BotCard
						card={row.card}
						group={row.group}
						chat={chatId!}
						joint={joint}
						title={title}
						locale={locale}
					/>
				) : row.kind === 'node' ? (
					row.node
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
	const send = async (text: string, attachments: string[]) => {
		setError(null);
		try {
			await post(text, attachments);
			return true;
		} catch (reason) {
			setError(chatSendError(reason));
			return false;
		}
	};
	const [shows, setShows] = useState(0),
		[shown, setShown] = useState(show);
	if (show !== shown) {
		setShown(show);
		setShows(shows + 1);
	}
	return (
		<>
			{/* A link never navigates the app away: that would end the signed-in page. */}
			<div className={c.log} data-chat onClick={openTextLink}>
				{!chatId ? (
					first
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
						{...(show ? { targetId: `card-${show.card}`, targetKey: shows } : {})}
					/>
				) : (
					!offline && <Loading locale={locale} />
				)}
			</div>
			{error && (
				<p className={s.composeError} role="alert">
					{t(locale, error)}
				</p>
			)}
			<div className={screen.bottom} data-clear data-tabbed={tabbed || undefined}>
				{paused ? (
					<div className={screen.bottomAction} data-size="xl">
						<Button
							disabled={offline}
							onClick={() => {
								setError(null);
								void window.brigadir
									.botAction({ kind: 'pause', id: owner, paused: false })
									.catch(() => setError('Could not change the bot.'));
							}}>
							{t(locale, 'Resume bot')}
						</Button>
					</div>
				) : (
					<CommentBox
						locale={locale}
						disabled={offline || disabled}
						label="Send"
						placeholder={placeholder}
						stop={
							chat.busy && chatId
								? {
										steers: !!joint,
										run: () => void window.brigadir.stopBrigadirChat(chatId).catch(() => {}),
									}
								: undefined
						}
						draft={draft ?? null}
						context={context}
						replyTo={null}
						cancelReply={() => {}}
						send={send}
					/>
				)}
			</div>
		</>
	);
}
