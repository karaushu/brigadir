/**
 * spec/remote-access-and-mobile#phone-bots: what a bot shows and asks on the phone — the cards of its chat and the requests that wait for the person. A
 * person's answer acts here; a setting to confirm, a token and a setup are finished on the computer.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
	matterAskAction,
	matterAskTitle,
	matterOutcomeText,
	matterWaits,
	moreCases,
	type MatterCard as MatterCardData,
	botRequests,
	brigadirCardValueText,
	brigadirPlaceLabel,
	createTasksLabel,
	emptiedTask,
	formatTime,
	jointLabel,
	promptDisplayText,
	t,
	triggerAnswers,
	type BotView,
	type BrigadirCard,
	type DecisionCard,
	type JointChat,
	type Locale,
	type MessageKey,
	type ProposedTodo,
	type QuestionAnswer,
	type SessionCommand,
	type TaskKey,
	type TasksCard,
	type TodoMove,
} from '@brigadir/core';
import {
	decisionOutcome,
	goalNote,
	goalTitle,
	orderText,
	proposedLine,
} from '../../renderer/coordinator-words';
import { Button, Choice } from '../../renderer/ui/Controls';
import { Glyph, type GlyphName } from '../../renderer/ui/Glyph';
import { BotIcon, JointIcon } from '../../renderer/ui/ProjectIcon';
import { QuestionReply } from '../../renderer/ui/QuestionReply';
import { botName } from '../../renderer/bots-data';
import { markdown } from '../../renderer/markdown';
import { Question } from '../../renderer/ui/SessionInputs';
import { reviewReason } from '../../renderer/review-reason';
import { ReminderChip } from '../../renderer/TodoChips';
import { TodoOfferCard } from './TodoOffer';
import { namedTodos, splitHint, useSplit } from '../../renderer/split-tasks';
import { StatusTile } from '../../renderer/ui/StatusTile';
import { Icon } from '../ui/Icon';
import { Group, SectionHead, Sheet, SheetRow } from '../ui/Sheet';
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
export function Card({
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
export const Mark = ({ name, tone }: { name: GlyphName; tone?: string }) => (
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

/** spec/coordinator#coordinator-decisions: what a task asks; the answer goes to the task's agent. */
function Decision({ card, locale }: { card: DecisionCard; locale: Locale }) {
	const [answer, setAnswer] = useState<QuestionAnswer>({ labels: [], text: '' }),
		[whole, setWhole] = useState(false),
		[sent, setSent] = useState(false),
		{ blocked, failed, run } = useAnswer();
	// The answer was taken, but nothing came of it (the agent was not there): the card can be answered again.
	useEffect(() => {
		if (!sent) return;
		const timer = setTimeout(() => setSent(false), 10_000);
		return () => clearTimeout(timer);
	}, [sent]);
	const send = (command: SessionCommand) =>
		run(async () => {
			await window.brigadir.sendCommand(card.task, command);
			setSent(true);
		});
	if (card.state !== 'waiting')
		return (
			<button
				type="button"
				className={b.outcome}
				data-decision={card.id}
				data-state={card.state}
				onClick={() => openTask(card.task)}>
				<Glyph name={card.state === 'withdrawn' ? 'undo' : 'check-pass'} size={16} />
				<span>
					<b>{decisionOutcome(card, locale)}</b>
					<small>
						{card.ask === 'question' ? `${card.title} · ${card.question.question}` : card.title}
					</small>
				</span>
			</button>
		);
	const open = <Button onClick={() => openTask(card.task)}>{t(locale, 'Open task')}</Button>;
	if (card.ask === 'question')
		return (
			<div data-decision={card.id} data-state="waiting">
				<Question
					touch
					title={card.title}
					question={card.question}
					body={<Markdown text={card.question.question} />}
					locale={locale}
					disabled={blocked || sent}
					answer={answer}
					onChange={setAnswer}
					send={send}
				/>
				{failed && (
					<p className={b.failed} role="alert">
						{t(locale, 'Could not send the answer to the agent.')}
					</p>
				)}
				<button type="button" className={s.whole} onClick={() => openTask(card.task)}>
					{t(locale, 'Open task')}
				</button>
			</div>
		);
	return (
		<div data-decision={card.id} data-state="waiting">
			<Card
				kind="decision"
				locale={locale}
				failed={failed}
				icon={<Mark name="plan-document" tone="var(--amber)" />}
				title={card.title}
				hint={t(locale, 'Plan for approval')}
				actions={
					<>
						{open}
						{card.approve && (
							<Button
								appearance="primary"
								disabled={blocked || sent}
								onClick={() =>
									send({
										kind: 'answerPermission',
										id: card.request,
										optionId: card.approve!.optionId,
										...(card.approve!.returnMode ? { returnMode: card.approve!.returnMode } : {}),
									})
								}>
								{t(locale, 'Approve plan')}
							</Button>
						)}
					</>
				}>
				<div className={b.plan} data-folded={(!whole && long(card.plan)) || undefined}>
					<Markdown text={card.plan} />
				</div>
				{long(card.plan) && (
					<button
						type="button"
						className={s.whole}
						aria-expanded={whole}
						onClick={() => setWhole(!whole)}>
						{t(locale, whole ? 'Show less' : 'Show more')}
					</button>
				)}
			</Card>
		</div>
	);
}
/** spec/coordinator#propose-tasks: a split of the work; the person checks what to create. */
function Tasks({
	card,
	locale,
	blocked,
	failed,
	answer,
}: {
	card: TasksCard;
	locale: Locale;
	blocked: boolean;
	failed: boolean;
	answer(action: 'start' | 'decline', value?: string): void;
}) {
	const proposed = card.state === 'proposed',
		split = useSplit(card),
		{ chosen, setChosen } = split,
		shown = proposed ? split.card : card,
		[moving, setMoving] = useState<{
			todo: ProposedTodo;
			at: number | null;
			screen: Element;
		} | null>(null);
	const todo = (one: ProposedTodo, at: number | null) => (
		<li key={one.id} data-split-todo={one.id}>
			<Glyph name="todo" size={15} />
			<span>{one.title}</span>
			{proposed && (
				<button
					type="button"
					aria-label={`${t(locale, 'Change where the to-do goes')} · ${one.title}`}
					disabled={blocked}
					onClick={(event) =>
						setMoving({
							todo: one,
							at,
							screen: event.currentTarget.closest('[data-screen]') ?? document.body,
						})
					}>
					<Icon name="more" size={18} />
				</button>
			)}
		</li>
	);
	const move = (to: TodoMove['to']) => {
		split.move(moving!.todo.id, to);
		setMoving(null);
	};
	return (
		<>
			<Card
				kind="tasks"
				locale={locale}
				failed={failed}
				icon={<Mark name="tasks" {...(proposed ? { tone: 'var(--amber)' } : {})} />}
				title={proposed ? t(locale, 'Which tasks to create?') : card.title}
				hint={proposed ? undefined : card.project}
				note={card.state === 'declined' ? t(locale, 'Declined') : undefined}
				actions={
					proposed && (
						<>
							<Button disabled={blocked} onClick={() => answer('decline')}>
								{t(locale, 'Decline')}
							</Button>
							<Button
								appearance="primary"
								disabled={blocked || !chosen.size}
								onClick={() => answer('start', split.answer())}>
								{createTasksLabel(locale, chosen.size)}
							</Button>
						</>
					)
				}>
				{proposed && (
					<p className={b.about}>
						{splitHint(locale, shown, chosen) ?? `${card.title} · ${card.project}`}
					</p>
				)}
				<ul className={b.tasks} data-size="l">
					{shown.items.map((item, index) => {
						const words = (
							<span>
								<b>{item.title}</b>
								<small data-failed={item.failed || undefined}>
									{proposed || item.task
										? proposedLine(shown, index, locale)
										: t(locale, item.failed ? 'Could not create' : 'Not created')}
								</small>
							</span>
						);
						return (
							<li key={index}>
								{proposed ? (
									<label>
										<Choice
											type="checkbox"
											label={item.title}
											checked={chosen.has(index)}
											disabled={emptiedTask(item)}
											onChange={(event) => {
												const next = new Set(chosen);
												if (event.target.checked) next.add(index);
												else next.delete(index);
												setChosen(next);
											}}
										/>
										{words}
									</label>
								) : item.task ? (
									<button type="button" onClick={() => openTask(item.task!)}>
										<Glyph name="check-pass" size={18} />
										{words}
									</button>
								) : (
									<div>
										<Glyph name={item.failed ? 'check-fail' : 'check-skipped'} size={18} />
										{words}
									</div>
								)}
								{!!item.todos?.length && (proposed || namedTodos(item)) && (
									<ul className={b.todos}>{item.todos.map((one) => todo(one, index))}</ul>
								)}
							</li>
						);
					})}
					{!!shown.rest?.length && (
						<li data-split-rest>
							<h4>{t(locale, 'Left for you')}</h4>
							<ul className={b.todos}>{shown.rest.map((one) => todo(one, null))}</ul>
						</li>
					)}
				</ul>
			</Card>
			{/* Over the whole screen, not inside the row's own scroll area. */}
			{moving &&
				createPortal(
					<Sheet
						label={t(locale, 'Change where the to-do goes')}
						title={moving.todo.title}
						sub={
							moving.at === null
								? t(locale, 'Now left for you')
								: t(locale, 'Now in the task «{title}»').replace(
										'{title}',
										() => shown.items[moving.at!]!.title
									)
						}
						locale={locale}
						close={() => setMoving(null)}>
						<Group>
							{(moving.at === null || shown.items[moving.at]!.todos!.length > 1) && (
								<SheetRow
									icon={<StatusTile glyph="task-new" tone="neutral" />}
									title={t(locale, 'As a separate task')}
									sub={t(locale, 'Its own agent and its own PR')}
									data={{ 'split-to': 'new' }}
									onClick={() => move('new')}
								/>
							)}
							{moving.at !== null && (
								<SheetRow
									icon={<StatusTile glyph="todo" tone="neutral" />}
									title={t(locale, 'Leave it to me')}
									sub={t(locale, 'The to-do stays in Todo without a task')}
									data={{ 'split-to': 'me' }}
									onClick={() => move('me')}
								/>
							)}
						</Group>
						{shown.items.length > (moving.at === null ? 0 : 1) && (
							<>
								<SectionHead>{t(locale, 'Move to a task')}</SectionHead>
								<Group>
									{shown.items.map(
										(item, index) =>
											index !== moving.at && (
												<SheetRow
													key={index}
													icon={<StatusTile glyph="tasks" tone="neutral" />}
													title={item.title}
													data={{ 'split-to': String(index) }}
													onClick={() => move(index)}
												/>
											)
									)}
								</Group>
							</>
						)}
					</Sheet>,
					moving.screen
				)}
		</>
	);
}

/** spec/coordinator#bot-matters: a case from a bot, with what the coordinator asks or its outcome. */
function MatterCard({
	card,
	group = [card],
	chat,
	locale,
}: {
	card: MatterCardData;
	/** The cases over the bot's daily limit, `card` first. */ group?: MatterCardData[] | undefined;
	chat: string;
	locale: Locale;
}) {
	const l = (key: MessageKey) => t(locale, key),
		{ blocked, failed, run } = useAnswer(),
		{ outcome, ask } = card,
		waits = matterWaits(locale, card),
		from = l('From {bot}').replace('{bot}', () => card.name),
		time = formatTime(card.decided ?? card.at);
	const answer = (action: 'start' | 'decline') =>
		run(async () => {
			for (const { id } of group)
				if (!(await window.brigadir.answerBrigadirCard(chat, id, action, null))) return false;
			return true;
		});
	const common = {
		kind: 'matter',
		locale,
		failed,
		icon: <BotTile id={card.bot} name={card.name} />,
	};
	if (card.state === 'done')
		return (
			<Card
				{...common}
				title={matterOutcomeText(locale, card)}
				actions={
					outcome && 'task' in outcome ? (
						<Button onClick={() => openTask(outcome.task)}>{l('Open task')}</Button>
					) : (
						outcome?.kind === 'bot' && (
							<Button
								onClick={() =>
									navigate({ screen: 'bot-chat', botId: outcome.bot, chatId: outcome.chat })
								}>
								{l('Open chat')}
							</Button>
						)
					)
				}>
				<p className={s.prompt}>{`${from}: ${card.title} · ${time}`}</p>
			</Card>
		);
	return (
		<Card
			{...common}
			title={group.length > 1 ? moreCases(locale, group.length, card.name) : card.title}
			note={waits}
			actions={
				(ask || card.hold) && (
					<>
						<Button disabled={blocked} onClick={() => answer('decline')}>
							{l(ask ? 'Decline' : 'Close')}
						</Button>
						<Button
							appearance={ask ? 'primary' : 'neutral'}
							disabled={blocked}
							onClick={() => answer('start')}>
							{ask ? matterAskAction(locale, ask) : l('Sort out now')}
						</Button>
					</>
				)
			}>
			{group.length > 1 ? (
				group.map((item) => <p key={item.id}>{item.title}</p>)
			) : (
				<>
					<p className={s.prompt}>
						{[from, card.source, formatTime(card.at)].filter(Boolean).join(' · ')}
					</p>
					<Prompt text={card.text} locale={locale} />
					<p className={s.prompt}>{card.why}</p>
					{card.link && (
						<a href={card.link} target="_blank" rel="noreferrer">
							{card.link.replace(/^https:\/\//, '')}
						</a>
					)}
					{card.also?.map((item) => (
						<p key={item.bot} className={s.prompt}>
							{l('The same from {bot}, {time}')
								.replace('{bot}', () => item.name)
								.replace('{time}', formatTime(item.at))}
							: {item.text}
						</p>
					))}
				</>
			)}
			{ask && (
				<>
					<b className={s.proposalTitle}>{matterAskTitle(locale, ask)}</b>
					{card.note && <p className={s.prompt}>{card.note}</p>}
					<Prompt text={ask.kind === 'task' ? ask.prompt : ask.text} locale={locale} />
				</>
			)}
		</Card>
	);
}
/** spec/remote-access-and-mobile#phone-bots: one card of a chat in its latest state. */
export function BotCard({
	card,
	group,
	chat,
	joint,
	title,
	locale,
}: {
	card: BrigadirCard;
	group?: MatterCardData[] | undefined;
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
		case 'decision':
			return <Decision card={card} locale={locale} />;
		case 'tasks':
			return (
				<Tasks card={card} locale={locale} failed={failed} blocked={blocked} answer={answer} />
			);
		// spec/coordinator#task-order
		case 'order':
			return (
				<Card
					{...common}
					icon={<Mark name={card.state === 'undone' ? 'undo' : 'check-pass'} />}
					title={orderText(card, locale)}
					note={card.state === 'undone' ? l('Undone') : undefined}
					actions={
						<>
							{card.state === 'done' && (
								<Button disabled={blocked} onClick={() => answer('cancel')}>
									{l('Undo (toast)')}
								</Button>
							)}
							{taskButton(card.task)}
						</>
					}>
					{card.reason || null}
				</Card>
			);
		case 'matter':
			return <MatterCard card={card} group={group} chat={chat} locale={locale} />;
		// spec/coordinator#goals
		case 'goal':
			return (
				<Card
					{...common}
					icon={<Mark name={card.state === 'undone' ? 'undo' : 'base-task'} />}
					title={goalTitle(card, locale)}
					note={card.state === 'undone' ? l('Undone') : undefined}
					actions={
						card.state === 'done' && (
							<Button disabled={blocked} onClick={() => answer('cancel')}>
								{l('Undo (toast)')}
							</Button>
						)
					}>
					{goalNote(card, locale)}
				</Card>
			);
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
						<ReminderChip
							locale={locale}
							item={{
								done: false,
								...(card.remind ? { remind: card.remind } : {}),
								...(card.on ? { on: card.on } : {}),
							}}
						/>
					</span>
				</Card>
			);
		case 'todo-offer':
			return <TodoOfferCard offer={card.offer} project={card.project} locale={locale} />;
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
								{l('Start task (action)')}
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
