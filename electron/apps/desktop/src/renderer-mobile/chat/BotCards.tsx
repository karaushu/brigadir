/**
 * spec/remote-access-and-mobile#phone-bots: what a bot shows and asks on the phone — the cards of its chat and the requests that wait for the person. A
 * person's answer acts here; a setting to confirm, a token and a setup are finished on the computer.
 */
import { useState, type ReactNode } from 'react';
import {
	botRequests,
	brigadirCardValueText,
	brigadirPlaceLabel,
	formatTime,
	jointLabel,
	promptDisplayText,
	t,
	triggerAnswers,
	type BotView,
	type BrigadirCard,
	type JointChat,
	type Locale,
	type MessageKey,
	type TaskKey,
} from '@brigadir/core';
import { Button } from '../../renderer/ui/Controls';
import { Glyph, type GlyphName } from '../../renderer/ui/Glyph';
import { BotIcon, JointIcon } from '../../renderer/ui/ProjectIcon';
import { QuestionReply } from '../../renderer/ui/QuestionReply';
import { botName } from '../../renderer/bots-data';
import { markdown } from '../../renderer/markdown';
import { reviewReason } from '../../renderer/review-reason';
import { ReminderChip } from '../../renderer/TodoChips';
import { navigate } from '../router';
import { useMobile, useOffline } from '../store';
import s from './Cards.module.css';
import b from './BotCards.module.css';

const noBots: BotView[] = [];
const useBotViews = () => useMobile((state) => state.bots?.bots ?? noBots);
const openTask = (task: TaskKey) =>
	navigate({ screen: 'task', projectId: task.projectId, taskId: task.id });

/** A bot by its id with its place in the list, which gives it a color; one that is gone keeps the name it had. */
function BotTile({ id, name, size = 20 }: { id: string; name: string; size?: 16 | 20 }) {
	const bots = useBotViews(),
		slot = bots.findIndex((view) => view.bot.id === id);
	return (
		<BotIcon
			bot={bots[slot]?.bot ?? { id, name, icon: null }}
			slot={Math.max(0, slot)}
			size={size}
		/>
	);
}
/** An answer on its way: the card's buttons wait, and a refused one says so in the card. */
function useAnswer() {
	const [busy, setBusy] = useState(false),
		[failed, setFailed] = useState(false),
		offline = useOffline();
	const run = (work: () => Promise<unknown>) => {
		setBusy(true);
		setFailed(false);
		void work()
			.then(
				(ok) => setFailed(ok === false),
				() => setFailed(true)
			)
			.finally(() => setBusy(false));
	};
	return { blocked: busy || offline, failed, run };
}
function Card({
	icon,
	title,
	hint,
	kind,
	children,
	note,
	failed = false,
	actions,
	locale,
}: {
	icon: ReactNode;
	title: ReactNode;
	hint?: ReactNode;
	kind: string;
	children?: ReactNode;
	note?: ReactNode;
	failed?: boolean;
	actions?: ReactNode;
	locale: Locale;
}) {
	const line = failed ? t(locale, 'Could not answer the request.') : note;
	return (
		<section className={s.plan} data-bot-card={kind}>
			<header className={`${s.planHead} ${b.head}`}>
				{icon}
				<span className={b.title}>{title}</span>
				{hint && <small className={s.headNote}>{hint}</small>}
			</header>
			{children && <div className={s.lead}>{children}</div>}
			{(line || actions) && (
				<footer className={s.planFoot}>
					{line && (
						<small role={failed ? 'alert' : undefined} data-error={failed ? '' : undefined}>
							{line}
						</small>
					)}
					{actions && (
						<div className={b.actions} data-size="l">
							{actions}
						</div>
					)}
				</footer>
			)}
		</section>
	);
}
const Mark = ({ name, tone }: { name: GlyphName; tone?: string }) => (
	<span className={b.mark} style={tone ? { color: tone } : undefined}>
		<Glyph name={name} size={16} />
	</span>
);
function Markdown({ text }: { text: string }) {
	return <div className={s.planText} dangerouslySetInnerHTML={{ __html: markdown.render(text) }} />;
}
const long = (text: string) => text.length > 260 || text.split('\n').length > 6;
function Prompt({ text, locale }: { text: string; locale: Locale }) {
	const [whole, setWhole] = useState(false);
	return (
		<>
			<p className={s.prompt} data-folded={(!whole && long(text)) || undefined}>
				{text}
			</p>
			{long(text) && (
				<button
					type="button"
					className={s.whole}
					aria-expanded={whole}
					onClick={() => setWhole((value) => !value)}>
					{t(locale, whole ? 'Collapse prompt' : 'Whole prompt')}
				</button>
			)}
		</>
	);
}

/** spec/remote-access-and-mobile#phone-bots: one card of a chat in its latest state. */
export function BotCard({
	card,
	chat,
	joint,
	title,
	locale,
}: {
	card: BrigadirCard;
	chat: string;
	joint: JointChat | undefined;
	/** The chat's title, for a joint chat's summary. */ title: string;
	locale: Locale;
}) {
	const l = (key: MessageKey) => t(locale, key);
	const bots = useBotViews(),
		modules = useMobile((state) => state.modules),
		{ blocked, failed, run } = useAnswer();
	const answer = (
		action: 'reply' | 'decline' | 'start' | 'cancel' | 'joint',
		value: string | null = null
	) => run(() => window.brigadir.answerBrigadirCard(chat, card.id, action, value));
	const common = { kind: card.type, locale, failed };
	const taskButton = (task: TaskKey) => (
		<Button onClick={() => openTask(task)}>{l('Open task')}</Button>
	);
	switch (card.type) {
		// spec/coordinator#later: coordinators are not on the phone; what a task asks is answered in the task.
		case 'decision':
			return null;
		case 'question':
			return (
				<Card
					{...common}
					icon={
						card.bot ? (
							<BotTile id={card.bot.id} name={card.bot.name} />
						) : (
							<Mark name="agent-question" />
						)
					}
					title={card.bot?.name ?? l('Question')}
					note={
						card.state === 'declined'
							? l('Declined')
							: card.state === 'expired'
								? l('No answer in time')
								: undefined
					}
					actions={
						card.state === 'waiting' && (
							<fieldset className={b.reply} disabled={blocked}>
								<QuestionReply
									size="l"
									choices={card.choices}
									locale={locale}
									answer={(action, value) => answer(action, value ?? null)}
								/>
							</fieldset>
						)
					}>
					<b className={s.proposalTitle}>{card.question}</b>
					{card.state === 'answered' && <p>{card.reply}</p>}
				</Card>
			);
		case 'task':
			return (
				<Card
					{...common}
					icon={<Mark name="task-new" />}
					title={l('New task')}
					hint={[card.project, card.base].filter(Boolean).join(' · ')}
					note={
						card.state === 'declined'
							? l('Declined')
							: card.state === 'started'
								? l('Started')
								: undefined
					}
					actions={
						card.state === 'proposed' ? (
							<>
								<Button disabled={blocked} onClick={() => answer('decline')}>
									{l('Decline')}
								</Button>
								<Button
									appearance="primary"
									disabled={blocked}
									data-bot-start
									onClick={() => answer('start')}>
									{l('Start')}
								</Button>
							</>
						) : card.state === 'started' && card.task ? (
							taskButton(card.task)
						) : undefined
					}>
					<b className={s.proposalTitle}>{card.title}</b>
					<Prompt text={card.prompt} locale={locale} />
				</Card>
			);
		case 'dispatch':
			return (
				<Card
					{...common}
					icon={<Mark name="bots" />}
					title={l(card.candidates.length ? 'Who takes it?' : 'No bot handles this.')}
					actions={
						!card.closed &&
						(card.candidates.length ? (
							card.candidates.map((item) => {
								const paused =
									bots.find((view) => view.bot.id === item.id)?.bot.paused ?? item.paused;
								return (
									<Button
										key={item.id}
										disabled={blocked || paused}
										onClick={() => answer('reply', item.id)}>
										<BotTile id={item.id} name={item.name} size={16} />
										{item.name}
										{paused && ` · ${l('Paused')}`}
									</Button>
								);
							})
						) : (
							<Button disabled={blocked} onClick={() => answer('reply', 'myself')}>
								{l('Do it myself')}
							</Button>
						))
					}>
					<p className={s.prompt}>{card.text}</p>
				</Card>
			);
		case 'handoff':
			return (
				<Card
					{...common}
					icon={<BotTile id={card.bot} name={card.name} />}
					title={
						card.answer || card.result
							? card.name
							: l('Handed to {bot}').replace('{bot}', card.name)
					}
					actions={
						<Button
							onClick={() => navigate({ screen: 'bot-chat', botId: card.bot, chatId: card.chat })}>
							{l('Open {bot}’s chat').replace('{bot}', card.name)}
						</Button>
					}>
					{card.answer ? <Markdown text={card.text} /> : <p className={s.prompt}>{card.text}</p>}
				</Card>
			);
		case 'covered':
			return (
				<Card
					{...common}
					icon={<Mark name="base-task" />}
					title={l('A task already covers this.')}
					actions={taskButton(card.task)}>
					{card.title}
				</Card>
			);
		case 'trigger': {
			const saved = bots.flatMap((view) => view.triggers ?? []).find((item) => item.id === card.id);
			return (
				<Card
					{...common}
					icon={<Mark name="schedule" />}
					title={l(
						!saved || saved.declined
							? 'Trigger not created'
							: saved.draft
								? 'New trigger'
								: 'Trigger created'
					)}
					note={saved?.draft && !saved.declined ? l('Continue on the computer.') : undefined}>
					{saved && !saved.declined && saved.name}
				</Card>
			);
		}
		case 'permission':
			return (
				<Card
					{...common}
					icon={<Mark name="agent-permission" />}
					title={l('Needs Can start tasks')}
					note={l('Continue on the computer.')}>
					{l('{bot} is read-only: it answers questions and suggests work.').replace(
						'{bot}',
						card.name
					)}
				</Card>
			);
		case 'setting': {
			const waits = card.state === 'pending';
			return (
				<Card
					{...common}
					icon={
						<Mark
							name={
								card.state === 'done' ? 'check-pass' : card.state === 'undone' ? 'undo' : 'settings'
							}
						/>
					}
					title={brigadirPlaceLabel(card.place)}
					note={
						waits
							? [card.fact, l('Continue on the computer.')].filter(Boolean).join(' ')
							: card.state === 'cancelled'
								? l('Cancelled')
								: card.state === 'undone'
									? l('Undone')
									: undefined
					}
					actions={
						waits && (
							<Button disabled={blocked} onClick={() => answer('cancel')}>
								{l('Cancel')}
							</Button>
						)
					}>
					{card.state === 'undone' ? (
						<b>{brigadirCardValueText(locale, card.before)}</b>
					) : (
						<>
							<s className={b.before}>{brigadirCardValueText(locale, card.before)}</s> →{' '}
							<b>{brigadirCardValueText(locale, card.after)}</b>
						</>
					)}
				</Card>
			);
		}
		case 'steps':
		case 'secret':
		case 'link': {
			const done =
				card.type === 'steps'
					? card.steps.every((step) => step.done)
					: card.type === 'secret'
						? card.state === 'connected' || card.state === 'closed'
						: card.opened;
			return (
				<Card
					{...common}
					icon={<Mark name={card.type === 'link' ? 'external' : 'slack'} />}
					title={card.type === 'link' ? card.title : l('Slack setup')}
					hint={
						card.type === 'steps' &&
						l('{n} of {total}')
							.replace('{n}', String(card.steps.filter((step) => step.done).length))
							.replace('{total}', String(card.steps.length))
					}
					note={done ? undefined : l('Continue on the computer.')}>
					{card.type === 'link'
						? card.detail
						: card.type === 'steps'
							? card.steps.find((step) => !step.done)?.name
							: card.result}
				</Card>
			);
		}
		case 'note':
			return (
				<Card
					{...common}
					icon={<Mark name="note" />}
					title={l('Note saved')}
					actions={
						modules.notes && (
							<Button onClick={() => navigate({ screen: 'note', noteId: card.note })}>
								{l('Open note')}
							</Button>
						)
					}>
					{card.title}
				</Card>
			);
		case 'todo':
			return (
				<Card
					{...common}
					icon={<Mark name="todo" />}
					title={card.title}
					actions={
						modules.todo && (
							<Button onClick={() => navigate({ screen: 'todo-list', listId: card.list })}>
								{l('Open list')}
							</Button>
						)
					}>
					<span className={b.line}>
						{card.project ? `${card.project} › ` : ''}
						{card.listName || l('Untitled list')}
						{card.remind && (
							<ReminderChip locale={locale} item={{ done: false, remind: card.remind }} />
						)}
					</span>
				</Card>
			);
		case 'event':
			return (
				<Card
					{...common}
					icon={
						<i className={b.dot} style={{ background: `var(--${card.tone})` }} aria-hidden="true" />
					}
					title={card.text}
					actions={
						(card.link || card.task) && (
							<>
								{card.link && (
									<Button onClick={() => window.open(card.link!, '_blank', 'noopener,noreferrer')}>
										GitHub
									</Button>
								)}
								{card.task && taskButton(card.task)}
							</>
						)
					}
				/>
			);
	}
	if (!joint) return null;
	const joined = <JointIcon members={joint.members} bots={bots} />;
	switch (card.type) {
		case 'joint-plan':
			return (
				<Card {...common} icon={joined} title={l('Plan')}>
					{card.lines.map((line) => (
						<div key={line.id} className={b.assignment}>
							<BotTile id={line.id} name={line.name} size={16} />
							<span>
								<b>{line.name}</b> {line.paused ? l('Paused') : line.work}
							</span>
						</div>
					))}
				</Card>
			);
		case 'joint-message':
			return (
				<div data-bot-card={card.type}>
					<div className={b.speaker}>
						<BotTile id={card.speaker.id} name={card.speaker.name} size={16} />
						<b>{card.speaker.name}</b>
						<time dateTime={card.at}>{formatTime(card.at)}</time>
					</div>
					<Markdown text={promptDisplayText(card.text)} />
				</div>
			);
		case 'joint-summary':
			return (
				<Card
					{...common}
					icon={joined}
					title={title}
					hint={[jointLabel(joint, false), card.summary.dateRange].filter(Boolean).join(' · ')}
					actions={
						<>
							<Button disabled={blocked} onClick={() => answer('joint', 'task')}>
								{l('Start task…')}
							</Button>
							{modules.todo && (
								<Button disabled={blocked} onClick={() => answer('joint', 'todo')}>
									{l('Add to Todo')}
								</Button>
							)}
						</>
					}>
					{(
						[
							['What changed', card.summary.changed],
							['Risks', card.summary.risks],
							['Open findings', card.summary.findings],
						] as const
					).map(([head, text]) => (
						<div key={head}>
							<b>{l(head)}</b>
							<Markdown text={text} />
						</div>
					))}
				</Card>
			);
		case 'joint-limit':
			return (
				<Card
					{...common}
					icon={<Mark name="agent-hourglass" />}
					title={l('Turn limit reached · 12 of 12 messages')}
					note={card.closed ? undefined : l('Continue gives 12 more messages.')}
					actions={
						!card.closed && (
							<>
								<Button disabled={blocked} onClick={() => answer('joint', 'stop')}>
									{l('Stop')}
								</Button>
								<Button
									appearance="primary"
									disabled={blocked}
									onClick={() => answer('joint', 'continue')}>
									{l('Continue')}
								</Button>
							</>
						)
					}
				/>
			);
		case 'joint-choice':
			return (
				<Card
					{...common}
					icon={<Mark name="agent-question" />}
					title={l('Your call')}
					note={card.closed ? undefined : l('Reply in the chat.')}>
					<Markdown text={card.text} />
				</Card>
			);
	}
}

/** spec/remote-access-and-mobile#phone-bots: a request that waits for the person, answered in place. */
export function BotRequestCard({
	item: { request, view },
	locale,
}: {
	item: ReturnType<typeof botRequests>[number];
	locale: Locale;
}) {
	const l = (key: MessageKey) => t(locale, key);
	const { blocked, failed, run } = useAnswer();
	const bot = view.bot,
		name = botName(bot, locale);
	const common = {
		kind: 'request',
		locale,
		failed,
		icon: <BotTile id={bot.id} name={bot.name} />,
		title: name,
	};
	if (request.kind === 'review') {
		const { task } = request.row;
		return (
			<Card
				{...common}
				hint={request.row.repo.split('/').at(-1)}
				note={reviewReason(locale, request.row)}
				actions={task && <Button onClick={() => openTask(task)}>{l('Open task')}</Button>}>
				<b className={s.proposalTitle}>{request.title}</b>
			</Card>
		);
	}
	const chat = 'chat' in request ? request.chat : null;
	const answer = (action: 'reply' | 'decline' | 'start', value?: string) =>
		chat && run(() => window.brigadir.answerBrigadirCard(chat, request.id, action, value ?? null));
	const openChat = chat && (
		<Button onClick={() => navigate({ screen: 'bot-chat', botId: bot.id, chatId: chat })}>
			{l('Open chat')}
		</Button>
	);
	const hint = [request.project, 'destination' in request ? request.destination : null]
		.filter(Boolean)
		.join(' · ');
	if (request.kind === 'question')
		return (
			<Card
				{...common}
				hint={hint}
				actions={
					<>
						<fieldset className={b.reply} disabled={blocked}>
							<QuestionReply
								size="l"
								choices={request.choices}
								locale={locale}
								answer={(action, value) => answer(action, value)}
							/>
						</fieldset>
						{openChat}
					</>
				}>
				<b className={s.proposalTitle}>{request.title}</b>
			</Card>
		);
	if (request.kind === 'proposal')
		return (
			<Card
				{...common}
				hint={hint}
				actions={
					<>
						{openChat}
						<Button disabled={blocked} onClick={() => answer('decline')}>
							{l('Decline')}
						</Button>
						<Button appearance="primary" disabled={blocked} onClick={() => answer('start')}>
							{l('Start')}
						</Button>
					</>
				}>
				<b className={s.proposalTitle}>{request.title}</b>
				<Prompt text={request.prompt} locale={locale} />
			</Card>
		);
	if (request.kind !== 'trigger' || request.reason === 'access')
		return (
			<Card {...common} hint={hint} note={l('Continue on the computer.')}>
				<b className={s.proposalTitle}>{request.title}</b>
			</Card>
		);
	const choice = triggerAnswers(request);
	if (!choice) return null;
	const resolve = (op: 'approve' | 'dismiss' | 'skip' | 'catchUp' | 'resume') =>
		run(() =>
			window.brigadir.botAction({
				kind: 'trigger',
				id: request.bot,
				trigger: request.trigger,
				op,
				key: request.key,
			})
		);
	return (
		<Card
			{...common}
			hint={hint}
			note={request.blocked && l(request.blocked)}
			actions={
				<>
					<Button disabled={blocked} onClick={() => resolve(choice.no)}>
						{l(choice.noLabel)}
					</Button>
					<Button
						appearance="primary"
						disabled={blocked || !!request.blocked}
						onClick={() => resolve(choice.yes)}>
						{l(choice.yesLabel)}
					</Button>
				</>
			}>
			<b className={s.proposalTitle}>{request.title}</b>
			{request.message && <Prompt text={request.message} locale={locale} />}
		</Card>
	);
}
