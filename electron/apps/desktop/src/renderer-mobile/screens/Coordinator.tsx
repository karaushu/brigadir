/**
 * spec/coordinator#coordinator-phone: the coordinators on the phone — a project's one (the first segment of the project's screen), the
 * overview of all projects (a segment of the home) and the conversation about all of them.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
	brigadirBotId,
	coordinatorCount,
	coordinatorHeadline,
	coordinatorNow,
	decisionCards,
	formatTime,
	matterProject,
	mattersAsking,
	chatSendError,
	t,
	type MessageKey,
	type BotsState,
	type Locale,
	type Matter,
	type Project,
	type TaskKey,
	type TodoEntry,
} from '@brigadir/core';
import { AwayCard } from '../../renderer/AwayCard';
import { MatterLine, NowList, nowLists, NowSection } from '../../renderer/CoordinatorNow';
import { DueTodoRow, dueTodos } from '../../renderer/DueTodos';
import { DecidedList, useCoordinatorWork } from '../../renderer/CoordinatorWork';
import { useMatters, withMatters } from '../../renderer/matters-data';
import { usePendingPermissions } from '../../renderer/pending-permissions';
import { useBrigadirChat } from '../../renderer/brigadir-data';
import {
	lookFacts,
	projectFacts,
	useAway,
	useCoordinatorSummary,
} from '../../renderer/coordinator-facts';
import {
	coordinatorExamples,
	overviewRows,
	projectWords,
	type OverviewRow,
} from '../../renderer/coordinator-words';
import { Button, StatusIcon } from '../../renderer/ui/Controls';
import { Glyph } from '../../renderer/ui/Glyph';
import { ProjectIcon } from '../../renderer/ui/ProjectIcon';
import { CommentBox } from '../chat/CommentBox';
import { Conversation } from '../chat/Conversation';
import { back, navigate, replaceRoute, useRouter } from '../router';
import { useMobile, useOffline } from '../store';
import { openTaskPR, rememberCoordinator, useCoordinatorTasks } from '../tools/coordinator';
import { BackButton, NavBar, NavState } from '../ui/Nav';
import { useProjects } from '../ui/Groups';
import { Icon } from '../ui/Icon';
import screen from './Screen.module.css';
import s from './Coordinator.module.css';

const noBots: BotsState['bots'] = [];
const openTask = (task: TaskKey) =>
	navigate({ screen: 'task', projectId: task.projectId, taskId: task.id });
/** The permanent chat of a coordinator (`*` — of all projects), asked for again when the link comes back. */
function useCoordinatorChat(scope: string) {
	const links = useMobile((state) => state.links),
		[id, setId] = useState<string | null>(null),
		[failed, setFailed] = useState(false),
		[again, setAgain] = useState(0);
	useEffect(() => {
		let active = true;
		setFailed(false);
		void window.brigadir.openCoordinator(scope).then(
			(meta) => active && setId(meta.id),
			() => active && setFailed(true)
		);
		return () => {
			active = false;
		};
	}, [scope, links, again]);
	return { id, failed: failed && !id, retry: () => setAgain((value) => value + 1) };
}
/** The chat with its first words, the same tiles as on the computer. */
function CoordinatorTalk({
	chatId,
	chat,
	project,
	locale,
	footer,
	show,
}: {
	chatId: string;
	chat: ReturnType<typeof useBrigadirChat>;
	project: Project | null;
	locale: Locale;
	footer?: React.ReactNode;
	show?: { card: string } | null;
}) {
	const offline = useOffline(),
		[draft, setDraft] = useState<{ text: string } | null>(null);
	const send = useCallback(
		(text: string, attachments: string[] = []) =>
			window.brigadir.sendBrigadirChat(chatId, text, attachments),
		[chatId]
	);
	const intro = useMemo(
		() => (
			<div className={s.intro} data-coordinator-intro>
				<span className={s.mark}>
					<Glyph name="helmet" size={28} />
				</span>
				<h2>
					{project
						? t(locale, 'Coordinator of {project}').replace('{project}', project.name)
						: t(locale, 'Coordinator of all projects')}
				</h2>
				<div className={s.examples}>
					{coordinatorExamples.map((item) => (
						<button
							key={item.text}
							type="button"
							disabled={offline}
							onClick={() => {
								if (item.draft) setDraft({ text: `${t(locale, item.draft)} ` });
								else void send(t(locale, item.text)).catch(() => {});
							}}>
							<Glyph name={item.glyph} size={18} />
							<span>
								<b>{t(locale, item.text)}</b>
								<small>{t(locale, item.hint)}</small>
							</span>
						</button>
					))}
				</div>
			</div>
		),
		[project?.name, locale, offline, send]
	);
	return (
		<Conversation
			chatId={chatId}
			chat={chat}
			owner={brigadirBotId}
			context={{
				holder: async () => ({ chat: 'brigadir', id: chatId }),
				only: project && [project.id],
				projects: !project,
			}}
			title={t(locale, 'Coordinator')}
			placeholder={t(
				locale,
				project ? 'Assign work, ask, change the order' : 'Ask about any project or assign work'
			)}
			intro={intro}
			footer={footer}
			show={show ?? null}
			draft={draft}
			locale={locale}
			send={send}
		/>
	);
}
const openTodo = ({ list, item }: TodoEntry) =>
	navigate({ screen: 'todo-list', listId: list.id, itemId: item.id });
function Unopened({ retry, locale }: { retry(): void; locale: Locale }) {
	return (
		<div className={s.unopened} role="alert" data-size="l">
			<p>{t(locale, 'Could not open the coordinator.')}</p>
			<Button onClick={retry}>{t(locale, 'Retry (link)')}</Button>
		</div>
	);
}
/** A project's coordinator: `Now` as a card that unfolds over the chat, the chat and the field. */
export function ProjectCoordinator({ project, locale }: { project: Project; locale: Locale }) {
	const chat = useCoordinatorChat(project.id),
		offline = useOffline(),
		links = useMobile((state) => state.links),
		{ tasks, prOf, waits, ready, now, todo: todoFacts } = useCoordinatorTasks(project.id),
		talk = useBrigadirChat(chat.id, links);
	const permissionOf = usePendingPermissions(links),
		[unanswered, setUnanswered] = useState(false);
	const [open, setOpen] = useState(false),
		[show, setShow] = useState<{ card: string } | null>(null);
	const parts = useMemo(() => coordinatorNow(tasks, prOf, waits, now), [tasks, prOf, waits, now]),
		waiting = useMemo(
			() => decisionCards(talk.rows ?? []).filter((card) => card.state === 'waiting'),
			[talk.rows]
		),
		facts = useMemo(
			() => lookFacts([project], tasks, prOf, waits, now),
			[project, tasks, prOf, waits, now]
		),
		away = useAway(project.id, facts, ready),
		work = useCoordinatorWork(project.id, tasks),
		lists = useMobile((state) => state.todo),
		todos = useMemo(() => dueTodos(lists, project.id), [lists, project.id]),
		working = useMemo(() => nowLists(lists, project.id, todoFacts), [lists, project.id, todoFacts]),
		matters = useMatters(useMobile((state) => state.bots?.bots ?? noBots)),
		asking = useMemo(() => mattersAsking(matters, project.id), [matters, project.id]);
	const counts = [
		{
			kind: 'waiting' as const,
			count: parts.needsYou.length + todos.length + asking.length,
			status: 'needs-you' as const,
		},
		{ kind: 'working' as const, count: parts.inProgress.length, status: 'working' as const },
		{
			kind: 'completed' as const,
			count: parts.completedToday.length,
			status: 'completed' as const,
		},
	].filter((item) => item.count);
	const footer = useMemo(
		() => away && <AwayCard {...away} locale={locale} now={now} onOpen={openTask} />,
		[away, locale, now]
	);
	return (
		<>
			<section className={s.now} data-open={open || undefined} aria-label={t(locale, 'Now (when)')}>
				<button
					type="button"
					className={s.nowHead}
					aria-expanded={open}
					data-coordinator-now
					onClick={() => setOpen(!open)}>
					{open || !counts.length ? (
						<b>{t(locale, 'Now (when)')}</b>
					) : (
						counts.slice(0, 2).map(({ kind, count, status }) => {
							const words = coordinatorCount(locale, kind, count);
							return (
								<span key={kind} data-kind={kind}>
									<StatusIcon status={status} label="" size={16} />
									{words}
								</span>
							);
						})
					)}
					<i>
						<Icon name="chev" size={16} />
					</i>
				</button>
				{open && (
					<div className={s.nowList}>
						{unanswered && (
							<p className={s.failed} role="alert">
								{t(locale, 'Could not send the answer to the agent.')}
							</p>
						)}
						<NowList
							size="l"
							locale={locale}
							parts={parts}
							todos={todos}
							onOpenTodo={openTodo}
							lists={working}
							onOpenList={(item) => navigate({ screen: 'todo-list', listId: item.id })}
							work={work}
							matters={asking}
							decided={withMatters(work, matters, project.id, now)}
							onOpenMatter={({ card }) => {
								if (card.scope === '*') return navigate({ screen: 'coordinator' });
								setOpen(false);
								setShow({ card: card.id });
							}}
							prOf={prOf}
							waits={waits}
							{...(offline ? {} : { permissionOf })}
							onAnswerFailed={() => setUnanswered(true)}
							decisionOf={(task) => waiting.find((card) => card.task.id === task.id)}
							onDecision={(card) => {
								setOpen(false);
								setShow({ card: card.id });
							}}
							onOpen={openTask}
							onMenu={() => {}}
							onOpenPR={openTaskPR}
							onShowAll={() => {
								rememberCoordinator(project.id, false);
								replaceRoute({ screen: 'project', projectId: project.id });
							}}
							onOpenTask={openTask}
							{...(offline || !chat.id
								? {}
								: {
										onCloseGoal: (goal) =>
											void window.brigadir.closeGoal(goal.id, true).catch(() => {}),
										onSetGoal: () => {
											setOpen(false);
											void window.brigadir
												.sendBrigadirChat(
													chat.id!,
													t(
														locale,
														'Set a goal for the open tasks. Ask me what to call it and when it is due.'
													),
													[]
												)
												.catch(() => {});
										},
										onAdvise: (overlap) => {
											setOpen(false);
											void window.brigadir
												.sendBrigadirChat(
													chat.id!,
													t(
														locale,
														'Which should go first: «{one}» or «{two}»? They change the same files.'
													)
														.replace('{one}', () => overlap.tasks[0].title)
														.replace('{two}', () => overlap.tasks[1].title),
													[]
												)
												.catch(() => {});
										},
									})}
						/>
					</div>
				)}
			</section>
			{chat.failed && !offline ? (
				<Unopened retry={chat.retry} locale={locale} />
			) : (
				chat.id && (
					<CoordinatorTalk
						chatId={chat.id}
						chat={talk}
						project={project}
						locale={locale}
						footer={footer}
						show={show}
					/>
				)
			)}
		</>
	);
}
/** The overview of all projects: what the main point is, a card per project, and the field that begins the conversation. */
export function AllProjects({ locale }: { locale: Locale }) {
	const { projects, colors } = useProjects(),
		offline = useOffline(),
		{ tasks, prOf, waits, ready, now } = useCoordinatorTasks(null),
		chat = useCoordinatorChat('*');
	const [failed, setFailed] = useState<MessageKey | null>(null);
	const rows = useMemo(
			() => overviewRows(projects, tasks, (id) => colors.get(id) ?? 0, prOf, waits, now),
			[projects, colors, tasks, prOf, waits, now]
		),
		facts = useMemo(
			() => rows.map(({ project, parts }) => projectFacts(project, parts, prOf)),
			[rows, prOf]
		),
		seen = useMemo(
			() => lookFacts(projects, tasks, prOf, waits, now),
			[projects, tasks, prOf, waits, now]
		);
	const written = useCoordinatorSummary(facts, ready && !offline),
		away = useAway('*', seen, ready),
		work = useCoordinatorWork('*', tasks),
		lists = useMobile((state) => state.todo),
		todos = useMemo(() => dueTodos(lists, '*'), [lists]),
		matters = useMatters(useMobile((state) => state.bots?.bots ?? noBots)),
		asking = useMemo(() => mattersAsking(matters, '*'), [matters]);
	const openMatter = ({ card }: Matter) =>
		navigate(
			card.scope === '*'
				? { screen: 'coordinator' }
				: { screen: 'project', projectId: card.scope, tab: 'coordinator' }
		);
	const nameOf = (id: string) => projects.find((project) => project.id === id)?.name ?? '',
		waiting = rows.filter((row) => row.parts.needsYou.length).length;
	return (
		<>
			<div className={screen.scroll}>
				<div className={s.overview} data-coordinator="*">
					<header className={s.head}>
						{written && (
							<small>{t(locale, 'Updated {time}').replace('{time}', formatTime(written.at))}</small>
						)}
						<h2>
							{written?.summary.title ??
								(rows.length || asking.length
									? coordinatorHeadline(locale, waiting, todos.length, asking.length)
									: t(locale, 'Nothing in progress'))}
						</h2>
						{(written?.summary.text || !rows.length) && (
							<p>
								{written?.summary.text ||
									t(locale, 'Give the coordinator work, and it will hand it to the agents.')}
							</p>
						)}
					</header>
					{away && (
						<AwayCard {...away} locale={locale} now={now} projectName={nameOf} onOpen={openTask} />
					)}
					{asking.length > 0 && (
						<NowSection
							size="l"
							label={t(locale, 'From bots')}
							count={asking.length}
							locale={locale}
							waits>
							{asking.map((matter) => (
								<MatterLine
									key={matter.card.id}
									matter={matter}
									size="l"
									locale={locale}
									where={nameOf(matterProject(matter.card) ?? '')}
									onOpen={() => openMatter(matter)}
								/>
							))}
						</NowSection>
					)}
					{todos.length > 0 && (
						<NowSection
							size="l"
							label={t(locale, 'Due to-dos')}
							count={todos.length}
							locale={locale}
							waits>
							{todos.map((entry) => (
								<DueTodoRow
									key={entry.item.id}
									entry={entry}
									size="l"
									locale={locale}
									where={nameOf(entry.list.project ?? '') || undefined}
									onOpen={() => openTodo(entry)}
									onFailed={() => {}}
								/>
							))}
						</NowSection>
					)}
					{rows.map((row) => (
						<ProjectCard
							key={row.project.id}
							{...row}
							words={written?.summary.projects[row.project.id]}
							locale={locale}
						/>
					))}
					<DecidedList
						size="l"
						decided={withMatters(work, matters, '*', now)}
						locale={locale}
						projectName={nameOf}
						onOpenTask={openTask}
						onOpenMatter={openMatter}
					/>
				</div>
			</div>
			<div className={`${screen.bottom} ${s.ask}`} data-clear>
				{failed && (
					<p className={s.failed} role="alert">
						{t(locale, failed)}
					</p>
				)}
				<div className={s.whole} data-size="l">
					<Button
						variant="ghost"
						data-coordinator-chat
						onClick={() => navigate({ screen: 'coordinator' })}>
						<Glyph name="helmet" size={16} />
						{t(locale, 'Whole conversation')}
					</Button>
				</div>
				<CommentBox
					locale={locale}
					disabled={offline || !chat.id}
					label="Send"
					placeholder={t(locale, 'Ask about any project or assign work')}
					replyTo={null}
					cancelReply={() => {}}
					context={{
						holder: async () => ({ chat: 'brigadir', id: chat.id! }),
						only: null,
						projects: true,
					}}
					send={async (text, attachments) => {
						setFailed(null);
						try {
							await window.brigadir.sendBrigadirChat(chat.id!, text, attachments);
							navigate({ screen: 'coordinator' });
							return true;
						} catch (error) {
							setFailed(chatSendError(error));
							return false;
						}
					}}
				/>
			</div>
		</>
	);
}
/** A project of the overview: the whole card opens its coordinator. */
function ProjectCard({
	project,
	slot,
	parts,
	words,
	locale,
}: OverviewRow & {
	words: { lead: string; text: string } | undefined;
	locale: Locale;
}) {
	const { lead, text } = projectWords(parts, words, locale),
		waits = parts.needsYou.length;
	return (
		<button
			type="button"
			className={s.project}
			data-coordinator-project={project.id}
			data-waits={waits > 0 || undefined}
			onClick={() => navigate({ screen: 'project', projectId: project.id, tab: 'coordinator' })}>
			<ProjectIcon project={project} slot={slot} size={28} />
			<span>
				<strong className="ell">{project.name}</strong>
				<span>
					<b>{lead}</b> {text}
				</span>
			</span>
			{waits > 0 && (
				<em>
					{waits}
					<span className={s.spoken}> {t(locale, 'Needs you')}</span>
				</em>
			)}
		</button>
	);
}
/** The conversation about all projects. */
export function CoordinatorChatScreen({ locale }: { locale: Locale }) {
	const chat = useCoordinatorChat('*'),
		links = useMobile((state) => state.links),
		talk = useBrigadirChat(chat.id, links),
		offline = useOffline(),
		{ under } = useRouter(),
		{ tasks, waits } = useCoordinatorTasks(null);
	const waiting = tasks.filter(
		(task) => task.status !== 'completed' && (task.status === 'needs-you' || waits(task))
	).length;
	return (
		<div className={screen.screen} data-screen="coordinator">
			<NavBar
				left={
					<BackButton
						label={t(locale, under?.screen === 'bot' ? 'Bots' : 'All projects')}
						locale={locale}
						onClick={back}
					/>
				}
				title={t(locale, 'Coordinator')}
				sub={
					<>
						{waiting > 0 && (
							<>
								<NavState tone="amber">{coordinatorCount(locale, 'waiting', waiting)}</NavState>
								{' · '}
							</>
						)}
						{t(locale, 'All projects')}
					</>
				}
			/>
			{chat.failed && !offline ? (
				<Unopened retry={chat.retry} locale={locale} />
			) : (
				chat.id && <CoordinatorTalk chatId={chat.id} chat={talk} project={null} locale={locale} />
			)}
		</div>
	);
}
