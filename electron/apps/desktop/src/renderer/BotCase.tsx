import { useEffect, useRef, useState } from 'react';
import {
	brigadirBotId,
	caseRun,
	casesNeeding,
	earnedTrust,
	formatDateTime,
	postAnswers,
	relativeAge,
	t,
	triggerAnswers,
	triggerWhen,
	type AgentTask,
	type BotCase as Case,
	type BotsState,
	type Locale,
	type PostAnswer,
	type Project,
	type TaskKey,
} from '@brigadir/core';
import { caseProject, caseReason, type CaseGroups } from './bot-cases';
import { botName } from './bots-data';
import { MatterCase, MatterCaseSide, MatterCaseTools } from './MatterCase';
import { StopAsking } from './BotTrust';
import { requestAnswers } from './ui/BotRequestRow';
import { Button, IconButton } from './ui/Controls';
import { Glyph } from './ui/Glyph';
import { TextArea } from './ui/Input';
import { BotIcon } from './ui/ProjectIcon';
import { QuestionReply } from './ui/QuestionReply';
import { ReviewerRow } from './ui/ReviewerRow';
import { RunFeedback } from './ui/RunFeedback';
import { ScreenHead } from './ui/ScreenHead';
import { TextLink } from './ui/TextLink';
import { TitlebarTools } from './ProjectBoard';
import { useWorkspace } from './store';
import w from './BotWindow.module.css';
import s from './BotCase.module.css';

/** spec/bots#case-page: unsent edits, by case, for this run of the app. */
const edits = new Map<string, string>();
const answerGlyph = {
	sent: ['check-pass', 'Sent as written'],
	edited: ['edit', 'Edited (message)'],
	declined: ['check-fail', 'Declined'],
} as const satisfies Record<PostAnswer, readonly [string, string]>;

type Props = {
	locale: Locale;
	bots: BotsState['bots'];
	groups: CaseGroups;
	id: string;
	projects: readonly Project[];
	tasks: readonly AgentTask[];
	onOpenTask(key: TaskKey): void;
	onSearch(): void;
};
/** spec/bots#case-page: a case in the main area. One that was answered leads to the next that needs the person. */
export function BotCase({ id, groups, ...props }: Props) {
	const item = groups.flatMap(({ cases }) => cases).find((value) => value.id === id),
		next = casesNeeding(groups).find((value) => value.id !== id),
		waited = useRef<string | null>(null);
	if (item?.group === 'needs') waited.current = id;
	const left = !item || (waited.current === id && item.group !== 'needs');
	useEffect(() => {
		if (!left) return;
		edits.delete(id);
		const store = useWorkspace.getState();
		if (next) store.openCase(next.id);
		else if (props.bots.length > 1) store.openAllBots();
		else store.openBrigadir();
	}, [left, id, next?.id]);
	return left ? null : <Page key={id} item={item} groups={groups} {...props} />;
}

function Page({
	item,
	groups,
	locale,
	bots,
	projects,
	tasks,
	onOpenTask,
	onSearch,
}: Omit<Props, 'id'> & { item: Case }) {
	const l = (key: Parameters<typeof t>[1]) => t(locale, key),
		{ bot } = item.view,
		request = item.kind === 'request' ? item.request : null,
		original = request?.kind === 'trigger' ? request.message : undefined;
	const [edited, setEdited] = useState(edits.get(item.id)),
		[busy, setBusy] = useState(false);
	const edit = (text: string | undefined) => {
		setEdited(text);
		if (text === undefined) edits.delete(item.id);
		else edits.set(item.id, text);
	};
	const run = caseRun(item),
		why = caseReason(locale, item),
		project = caseProject(item, projects),
		key = item.kind === 'task' ? item.task : request?.kind === 'trigger' ? request.task : undefined,
		task = key && tasks.find((value) => value.id === key.id && value.projectId === key.projectId),
		chatId = request && 'chat' in request ? request.chat : task?.startedBy?.chat,
		history = run ? postAnswers(run.trigger) : [];
	const line = groups
			.filter(({ group }) => group !== 'done')
			.flatMap(({ cases }) => cases)
			.filter((value) => value.kind !== 'joint'),
		at = line.findIndex((value) => value.id === item.id),
		open = (value: Case | undefined) => value && useWorkspace.getState().openCase(value.id);
	const answers = request && requestAnswers(request, locale),
		choice = request?.kind === 'trigger' ? triggerAnswers(request) : null;
	const send = async (work: Promise<void> | undefined) => {
		setBusy(true);
		await work;
		setBusy(false);
	};
	// spec/bots#follow-through: how the task ended, from the run that started it.
	const result =
		item.kind === 'task'
			? item.view.triggers
					?.flatMap((trigger) => trigger.runs)
					.find((value) => value.ended && value.destination?.id === item.task.id)
			: undefined;
	const text =
		original ??
		(request?.kind === 'proposal'
			? request.prompt
			: request?.kind === 'question'
				? request.title
				: item.kind === 'post'
					? item.run.post?.text
					: task?.prompt);
	return (
		<section className={w.window} aria-label={item.title} data-bot-case-page={item.id}>
			{/* spec/appearance#screen-head: the case is the screen's head — whose it is and why it waits are its facts. */}
			<ScreenHead
				title={item.title}
				facts={
					<>
						<BotIcon bot={bot} slot={bots.indexOf(item.view)} size={16} />
						<span className={s.facts}>
							{botName(bot, locale)} · <b data-tone={why.tone}>{why.text}</b>
							{project && ` · ${project}`}
							{item.at && ` · ${relativeAge(locale, item.at)}`}
						</span>
					</>
				}
				tools={<TitlebarTools locale={locale} onSearch={onSearch} plain />}>
				{at >= 0 && line.length > 1 && (
					<span className={s.nav}>
						<small>
							{l('{n} of {total}')
								.replace('{n}', (at + 1).toLocaleString(locale))
								.replace('{total}', line.length.toLocaleString(locale))}
						</small>
						<IconButton
							label={l('Previous case')}
							disabled={at === 0}
							onClick={() => open(line[at - 1])}>
							<Glyph name="chevron-left" size={11} />
						</IconButton>
						<IconButton
							label={l('Next case')}
							data-case-next
							disabled={at === line.length - 1}
							onClick={() => open(line[at + 1])}>
							<Glyph name="sidebar-chevron" size={11} />
						</IconButton>
					</span>
				)}
				{item.kind === 'matter' && <MatterCaseTools matter={item.matter} locale={locale} />}
				{choice && request?.kind === 'trigger' && (
					<>
						<Button disabled={busy} onClick={() => void send(answers?.resolve(choice.no))}>
							{l(choice.noLabel)}
						</Button>
						<Button
							appearance="primary"
							disabled={busy || !!request.blocked || (edited !== undefined && !edited.trim())}
							onClick={() =>
								void send(
									answers?.resolve(choice.yes, choice.yes === 'approve' ? edited : undefined)
								)
							}>
							{l(choice.yesLabel)}
						</Button>
					</>
				)}
				{request?.kind === 'proposal' && (
					<>
						<Button disabled={busy} onClick={() => void send(answers?.answer('decline'))}>
							{l('Decline')}
						</Button>
						<Button
							appearance="primary"
							disabled={busy}
							onClick={() => void send(answers?.answer('start'))}>
							{l('Start')}
						</Button>
					</>
				)}
			</ScreenHead>
			<div className={s.body}>
				<div className={s.columns}>
					<div className={s.main}>
						{item.kind === 'matter' && <MatterCase matter={item.matter} locale={locale} />}
						{item.kind === 'review' && <ReviewerRow row={item.row} locale={locale} />}
						{request?.kind === 'trigger' && request.reason === 'stopped' && (
							<p className={s.text}>
								{l(
									'Three runs in a row failed, so the trigger is paused. Its runs show the errors.'
								)}
							</p>
						)}
						{text && (
							<section>
								<div className={s.title} data-size="s">
									<h2>
										{l(
											item.kind === 'post'
												? 'Sent message'
												: request?.kind === 'question'
													? 'The bot asks'
													: item.kind === 'task'
														? 'Task'
														: 'What the bot wants to do'
										)}
									</h2>
									{original !== undefined &&
										(edited === undefined ? (
											<Button onClick={() => edit(original)}>
												<Glyph name="edit" size={12} />
												{l('Edit text')}
											</Button>
										) : (
											<Button variant="ghost" onClick={() => edit(undefined)}>
												{l('Restore the original')}
											</Button>
										))}
								</div>
								{edited !== undefined ? (
									<TextArea
										autoFocus
										className={s.editor}
										aria-label={l('Message text')}
										maxLength={40000}
										value={edited}
										onChange={(event) => edit(event.target.value)}
									/>
								) : (
									<p className={s.text}>{text}</p>
								)}
								{request?.kind === 'question' && request.until && (
									<p className={s.note}>
										{l('Waits for your answer until {time}.').replace(
											'{time}',
											formatDateTime(request.until)
										)}
									</p>
								)}
								{request?.kind === 'question' && (
									<QuestionReply
										choices={request.choices}
										locale={locale}
										size="l"
										answer={(...value) => void send(answers?.answer(...value))}
									/>
								)}
							</section>
						)}
						{result?.summary && (
							<section>
								<div className={s.title} data-size="s">
									<h2>{l(result.ended === 'failed' ? 'What went wrong' : 'Result')}</h2>
								</div>
								<p className={s.text}>{result.summary}</p>
								{result.again && <p className={s.note}>{l('Tried twice.')}</p>}
							</section>
						)}
						{item.kind === 'post' && (
							<RunFeedback bot={bot.id} trigger={item.trigger} run={item.run} locale={locale} />
						)}
						{run && (
							<section>
								<div className={s.title}>
									<h2>{l('How it got here')}</h2>
								</div>
								<ol className={s.steps}>
									<li>
										<b>
											{l('Heard: {event}').replace(
												'{event}',
												triggerWhen(locale, run.trigger, botName(bot, locale))
											)}
										</b>
										{run.run.event && (
											<small>
												<TextLink
													onClick={() => void window.brigadir.openWebLink(run.run.event!.url)}>
													{run.run.event.repo} #{run.run.event.number}
												</TextLink>
												{run.run.event.title && ` · ${run.run.event.title}`}
											</small>
										)}
									</li>
									<li>
										<b>{l(run.run.post ? 'Wrote a message' : 'Prepared a task')}</b>
										{task && <small>{task.title}</small>}
									</li>
									<li>
										<b>
											{l(item.kind === 'post' ? 'Posted a message' : 'Stopped for your approval')}
										</b>
										<small>
											{item.kind === 'post'
												? relativeAge(locale, item.at)
												: run.run.held
													? l(
															run.run.held === 'limit'
																? 'The bot reached its daily limit.'
																: 'The bot’s Trust tab says to ask first.'
														)
													: l(
															run.run.post
																? 'This trigger asks before posting.'
																: 'This trigger asks before starting a task.'
														)}
										</small>
									</li>
								</ol>
							</section>
						)}
					</div>
					<aside className={s.side}>
						{item.kind === 'matter' && (
							<MatterCaseSide
								matter={item.matter}
								projects={projects}
								locale={locale}
								onOpenTask={onOpenTask}
							/>
						)}
						{run?.run.post && (
							<div className={s.card}>
								<h3>{l('Destination')}</h3>
								<p>
									{['Slack', run.run.post.channel, run.run.post.thread && l('in a thread')]
										.filter(Boolean)
										.join(' · ')}
								</p>
								<p>
									{bot.slack.mode === 'own' || bot.id === brigadirBotId
										? botName(bot, locale)
										: l('{bot} · via Brigadir').replace('{bot}', bot.name)}
								</p>
							</div>
						)}
						{history.length > 0 && (
							<div className={s.card} data-case-history>
								<h3>{l('Earlier messages')}</h3>
								<div className={s.marks}>
									{history.map((answer, index) => (
										<span
											key={index}
											data-answer={answer}
											role="img"
											aria-label={l(answerGlyph[answer][1])}
											title={l(answerGlyph[answer][1])}>
											<Glyph name={answerGlyph[answer][0]} size={14} />
										</span>
									))}
								</div>
								<p>
									{l('Sent without changes: {n} of {total}')
										.replace(
											'{n}',
											history.filter((value) => value === 'sent').length.toLocaleString(locale)
										)
										.replace('{total}', history.length.toLocaleString(locale))}
								</p>
								{earnedTrust(run!.trigger) && (
									<StopAsking locale={locale} bot={bot} trigger={run!.trigger} />
								)}
							</div>
						)}
						<div className={s.links} data-size="s">
							{item.kind === 'post' && item.run.link && (
								<Button onClick={() => void window.brigadir.openWebLink(item.run.link!)}>
									{l('Open thread')}
								</Button>
							)}
							{key && <Button onClick={() => onOpenTask(key)}>{l('Open task')}</Button>}
							{chatId && (
								<Button onClick={() => useWorkspace.getState().openBot(bot.id, chatId)}>
									{l('Open chat')}
								</Button>
							)}
							{(run || request?.kind === 'trigger') && (
								<Button
									onClick={() =>
										useWorkspace
											.getState()
											.openBot(
												bot.id,
												undefined,
												request?.kind === 'trigger' &&
													request.reason === 'access' &&
													request.key !== 'notion'
													? 'settings'
													: 'triggers',
												request?.kind === 'trigger' ? request.trigger : run?.trigger.id
											)
									}>
									{l(
										request?.kind === 'trigger' &&
											request.reason === 'access' &&
											request.key !== 'notion'
											? 'Open settings'
											: 'Open trigger'
									)}
								</Button>
							)}
						</div>
					</aside>
				</div>
			</div>
		</section>
	);
}
