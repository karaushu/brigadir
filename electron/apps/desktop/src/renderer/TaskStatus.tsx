import { useMemo, useState, type ReactNode } from 'react';
import {
	checksState,
	fileCount,
	planLineCount,
	planLinesLabel,
	relativeAge,
	t,
	isMainTree,
	taskPlan,
	taskPRStageText,
	taskTimeline,
	todoReady,
	todosOfTask,
	type AgentTask,
	autonomyInProject,
	type AutonomyLevel,
	type EventRecord,
	type Locale,
	type MessageKey,
	type PRRefKey,
	type PullRequestDetail,
	type TaskMoment,
	type TaskPlan,
	type TaskPR,
} from '@brigadir/core';
import { AutonomyPopup } from './AutonomyPopup';
import { autonomyFallback } from './autonomy-ui';
import { counterText, useTaskTokens } from './TaskUsage';
import { useWorkspace } from './store';
import { reviewReason } from './review-reason';
import { usePRReview } from './pr-review';
import { commentLine } from './PRThreads';
import { PlanBody } from './PlanApproval';
import { Avatar, ChecksGlyph } from './PullRequestPanel';
import { cardTree, taskActivityText } from './task-line';
import { taskPRWaits, useTaskPR, useTaskPRs } from './task-pr';
import { LinkedPRRows, useLinkedPRs } from './LinkedPRs';
import { openTaskPR, useTaskState } from './task-state';
import { useTodoListsWhile } from './todo-data';
import { Chevron, IconButton, StatusIcon } from './ui/Controls';
import { BotIcon } from './ui/ProjectIcon';
import { ChangeCounts } from './ui/ChangeCounts';
import { Glyph, type GlyphName } from './ui/Glyph';
import { ListLead, ListRow } from './ui/ListCard';
import { SkeletonText } from './ui/Loading';
import { SummaryBlock, SummaryPage } from './ui/SummaryPage';
import s from './TaskStatus.module.css';

type Props = {
	task: AgentTask;
	records: readonly EventRecord[];
	locale: Locale;
	/** The work tree's state, for the links in the plan. */ revision: number;
	/** Changed files, once they are read. */ files: number | null;
};
type Pull = {
	pr: TaskPR | null;
	refKey: PRRefKey | null;
	detail: PullRequestDetail | null;
	failed?: boolean;
};
type ReadProps = { task: AgentTask; children: (pull: Pull) => ReactNode };
/** The pull request the task's line names, read as its page reads it (one cache). */
function TaskPull({ task, children }: ReadProps) {
	const pr = useTaskPR(task);
	const entries = Object.entries(task.pullRequests ?? {});
	const [scopeId, ref] =
		entries.find(([, item]) => item.number === pr?.number) ?? entries.at(-1) ?? [];
	return scopeId && ref ? (
		<ReadPull task={task} pr={pr} refKey={{ scopeId, number: ref.number }}>
			{children}
		</ReadPull>
	) : (
		children({ pr: null, refKey: null, detail: null })
	);
}
function ReadPull({
	task,
	pr,
	refKey,
	children,
}: ReadProps & { pr: TaskPR | null; refKey: PRRefKey }) {
	const { detail, detailError } = usePRReview(task, refKey);
	return children({ pr, refKey, detail, failed: !!detailError && !detail });
}
/** spec/task-window#panel-status: the panel's Status tab — what the task waits for, its way, plan, changes and pull request. */
export function TaskStatus(props: Props) {
	return <TaskPull task={props.task}>{(pull) => <Page {...props} {...pull} />}</TaskPull>;
}

const phaseNames: Record<TaskMoment['phase'], MessageKey> = {
	progress: 'In progress',
	awaiting: 'Awaiting review',
	reviewing: 'In review',
	completed: 'Completed (task)',
};
const momentGlyphs: Record<TaskMoment['phase'], GlyphName> = {
	progress: 'agent-run',
	awaiting: 'clock',
	reviewing: 'sidebar-eye',
	completed: 'tick',
};
const reviewerStates: Record<string, MessageKey> = {
	REQUESTED: 'Waiting for the review',
	APPROVED: 'Approved',
	CHANGES_REQUESTED: 'Changes requested',
};

const planStates: Partial<Record<TaskPlan['state'], MessageKey>> = {
	waiting: 'Plan for approval',
	approved: 'The plan is approved',
	revision: 'Plan in revision',
};
/** A row's mark; the narrowest panel leaves it out. */
const Lead = ({ children }: { children: ReactNode }) => (
	<span className={s.lead}>
		<ListLead>{children}</ListLead>
	</span>
);
/** The keyboard's way into a row that opens with a click anywhere on it; the row's name tells what opens. */
const Go = ({ label, onClick }: { label: string; onClick(): void }) => (
	<IconButton label={label} onClick={onClick}>
		<Chevron right />
	</IconButton>
);

/** spec/task-window#status-plan: always there; a click opens the whole plan in place. */
function Plan({ task, records, locale, revision }: Props) {
	const plan = useMemo(() => taskPlan(records), [records]),
		[open, setOpen] = useState(false),
		toggle = () => setOpen((value) => !value);
	if (!plan)
		return (
			<section data-status="plan">
				<h2>{t(locale, 'Plan')}</h2>
				<p className={s.note}>{t(locale, 'This task has no plan.')}</p>
			</section>
		);
	const state = planStates[plan.state];
	return (
		<SummaryBlock title={t(locale, 'Plan')} data-status="plan">
			<ListRow
				tall
				lead={
					<Lead>
						<Glyph name={plan.state === 'steps' ? 'plan' : 'plan-document'} size={15} />
					</Lead>
				}
				title={plan.title}
				detail={[
					state && t(locale, state),
					plan.total
						? t(locale, 'Steps done: {n}').replace('{n}', `${plan.done}/${plan.total}`)
						: planLinesLabel(locale, planLineCount(plan.text)),
				]
					.filter(Boolean)
					.join(' · ')}
				control={
					<IconButton
						label={t(locale, open ? 'Collapse plan' : 'Open plan')}
						aria-expanded={open}
						onClick={toggle}>
						<Chevron right={!open} />
					</IconButton>
				}
				onActivate={toggle}
				below={
					open && (
						<div className={s.plan}>
							<PlanBody
								id={`status-plan-${task.id}`}
								text={plan.text}
								task={task}
								locale={locale}
								revision={revision}
								folded={false}
							/>
						</div>
					)
				}
			/>
		</SummaryBlock>
	);
}

/** spec/task-window#panel-status: the to-dos a task was made from, when there are several; a row opens its to-do. */
function Todos({ task, locale }: Pick<Props, 'task' | 'locale'>) {
	const on = useWorkspace((state) => state.appearance.modules.todo),
		lists = useTodoListsWhile(on),
		pr = useTaskPR(task),
		found = useMemo(() => todosOfTask(lists ?? [], task), [lists, task.projectId, task.id]);
	if (found.length < 2) return null;
	const ready = found.filter(({ item }) => todoReady(item, task, pr)).length,
		number = new Intl.NumberFormat(locale);
	return (
		<SummaryBlock
			title={t(locale, 'To-dos of the task')}
			note={t(locale, '{n} of {total} ready')
				.replace('{n}', number.format(ready))
				.replace('{total}', number.format(found.length))}
			data-status="todos">
			{found.map(({ list, item }) => {
				const done = todoReady(item, task, pr),
					label = `${t(locale, 'Open list')} · ${item.title}`;
				return (
					<ListRow
						key={item.id}
						compact
						lead={
							<Lead>
								<StatusIcon
									status={done ? 'completed' : 'backlog'}
									label={done ? t(locale, 'Ready (to-do)') : ''}
									size={15}
								/>
							</Lead>
						}
						title={item.title}
						open={{ label, run: () => useWorkspace.getState().openTodo(list.id, item.id) }}
						line={{ 'data-status-todo': item.id }}
					/>
				);
			})}
		</SummaryBlock>
	);
}

/** The task's way (spec/task-window#task-way); while a turn runs, its first part says what the agent does. */
function Way({
	task,
	records,
	locale,
	pr,
	detail,
}: Pick<Props, 'task' | 'records' | 'locale'> & Pull) {
	const started = records.find((record) => record.event.kind === 'turn.started')?.at ?? null,
		moments = taskTimeline(task, started, pr, detail),
		now = Date.now();
	const lasted = (from: string, to: number) =>
		to - Date.parse(from) < 60_000
			? t(locale, 'less than a minute')
			: relativeAge(locale, from, to);
	const span = ({ phase, state, from, to }: TaskMoment) =>
		state === 'next'
			? t(locale, phase === 'completed' && pr ? 'After the merge' : 'Not reached yet')
			: !from
				? ''
				: phase === 'completed'
					? new Date(from).toLocaleString(locale, {
							day: 'numeric',
							month: 'short',
							hour: '2-digit',
							minute: '2-digit',
						})
					: lasted(from, to ? Date.parse(to) : now);
	return (
		<section data-status="way">
			<ol className={s.moments}>
				{moments.map((moment) => (
					<li key={moment.phase} data-state={moment.state}>
						<Glyph
							name={moment.state === 'passed' ? 'check-pass' : momentGlyphs[moment.phase]}
							size={15}
						/>
						<span>
							<b>{t(locale, phaseNames[moment.phase])}</b>
							<small>{span(moment)}</small>
							{moment.state === 'now' && task.status === 'working' && (
								<small data-status="now">{taskActivityText(locale, task)}</small>
							)}
						</span>
					</li>
				))}
			</ol>
		</section>
	);
}

/** Until there is a pull request: the branch the task works on, and whether it is in a worktree of its own. */
function Branch({ task, locale }: Pick<Props, 'task' | 'locale'>) {
	const tree = cardTree(locale, task),
		base = tree?.worktree && !tree.scopeId ? task.launch?.baseRef : undefined;
	if (!tree) return null;
	return (
		<SummaryBlock title={t(locale, 'Branch')} data-status="branch">
			<ListRow
				tall
				wrap
				lead={
					<Lead>
						<Glyph name={tree.worktree ? 'sidebar-worktree' : 'sidebar-branch'} size={15} />
					</Lead>
				}
				title={tree.branch ?? t(locale, 'Detached HEAD')}
				detail={
					tree.worktree
						? [t(locale, 'Worktree'), base && `${t(locale, 'from')} ${base}`]
								.filter(Boolean)
								.join(' · ')
						: t(locale, 'No isolation, in the project folder')
				}
			/>
		</SummaryBlock>
	);
}

/** The pull request in one row, who reviews it and the threads still open; every row leads to it in the panel. */
function PullBlocks({
	task,
	locale,
	pr,
	refKey,
	detail,
	failed = false,
}: Pick<Props, 'task' | 'locale'> & Pull) {
	const [{ prHanded }] = useTaskState(task),
		{ byTask, reviews } = useTaskPRs(),
		url = refKey ? task.pullRequests?.[refKey.scopeId]?.url : undefined,
		others = useLinkedPRs(task, url)?.prs.filter((item) => item.url !== url);
	if (!refKey) return null;
	const bots = reviews.filter((row) => row.pr.url === url),
		people = detail?.summary.reviewers ?? [],
		threads = (detail?.threads ?? []).filter((thread) => !thread.resolved),
		checks = detail?.checks ?? [];
	const open = (tab?: 'comments') => openTaskPR(task, refKey, tab);
	return (
		<>
			{failed && (
				<p className={s.note} role="status">
					{t(locale, 'Could not read the pull request.')}
				</p>
			)}
			{pr && (
				<SummaryBlock title={t(locale, 'Pull request')} data-status="pr">
					<ListRow
						tall
						lead={
							checks.length ? (
								<Lead>
									<ChecksGlyph state={checksState(checks)} locale={locale} />
								</Lead>
							) : (
								<Lead>
									<Glyph name="pr-branch" size={15} />
								</Lead>
							)
						}
						title={t(locale, '#{n} into {base}')
							.replace('{n}', String(pr.number))
							.replace('{base}', pr.base)}
						detail={[
							<span key="stage" className={taskPRWaits(task, byTask) ? s.ready : undefined}>
								{taskPRStageText(locale, pr)}
							</span>,
							checks.length > 0 &&
								` · ${t(locale, 'Checks')} ${checks.filter(({ state }) => state === 'pass').length}/${checks.length}`,
						]}
						control={<Go label={t(locale, 'Open pull request')} onClick={() => open()} />}
						onActivate={() => open()}
					/>
				</SummaryBlock>
			)}
			{!!others?.length && (
				<SummaryBlock title={t(locale, 'Other PRs of the task')} data-status="linked-prs">
					<LinkedPRRows prs={others} locale={locale} open={(item) => openTaskPR(task, item)} />
				</SummaryBlock>
			)}
			{!detail && !failed && <SkeletonText lines={4} />}
			{people.length + bots.length > 0 && (
				<SummaryBlock
					title={t(locale, 'Who is reviewing')}
					note={people.length + bots.length}
					data-status="reviewers">
					{bots.map((row) => (
						<ListRow
							key={row.bot}
							tall
							lead={<BotIcon bot={{ id: row.bot, name: row.name, icon: null }} size={22} />}
							title={row.name}
							detail={reviewReason(locale, row)}
						/>
					))}
					{people.map(({ login, state }) => (
						<ListRow
							key={login}
							tall
							lead={<Avatar login={login} size="l" />}
							title={login}
							detail={t(locale, reviewerStates[state] ?? 'Commented')}
						/>
					))}
				</SummaryBlock>
			)}
			{threads.length > 0 && (
				<SummaryBlock
					title={t(locale, 'Open comments')}
					note={threads.length}
					data-status="comments">
					{threads.map((thread) => {
						const handed = prHanded.includes(thread.id);
						return (
							<ListRow
								key={thread.id}
								tall
								lead={
									<Lead>
										<Glyph name={handed ? 'agent-run' : 'bubble'} size={15} />
									</Lead>
								}
								title={commentLine(thread.comments[0]?.body ?? '')}
								detail={[
									handed && t(locale, 'Agent fixing'),
									`${thread.path.split('/').at(-1)}${thread.line ? `:${thread.line}` : ''}`,
								]
									.filter(Boolean)
									.join(' · ')}
								control={
									<Go label={t(locale, 'Open the comments')} onClick={() => open('comments')} />
								}
								onActivate={() => open('comments')}
							/>
						);
					})}
				</SummaryBlock>
			)}
		</>
	);
}

/** Who started the task, who answers for the person, and what it took. */
function Facts({ task, locale }: Pick<Props, 'task' | 'locale'>) {
	const settings = autonomyInProject(
			useWorkspace((state) => state.appearance.autonomy) ?? autonomyFallback,
			task.projectId
		),
		tokens = useTaskTokens(task, locale);
	const from = task.startedBy
		? (task.startedBy.name ?? task.startedBy.bot)
		: t(locale, task.slackThread ? 'Slack' : 'You');
	// spec/autonomy#levels: a worker runs at its crew's level, a read-only agent, a CLI task and a main tree at Off.
	const own =
		!task.crewTaskId && !task.readOnlyAgent && !isMainTree(task) && task.transport !== 'terminal';
	const [failed, setFailed] = useState(false);
	const setLevel = (level: AutonomyLevel | null) => {
		setFailed(false);
		void window.brigadir.setAutonomy(level, task).then(
			() => {},
			() => setFailed(true)
		);
	};
	return (
		<section data-status="facts">
			<h2>{t(locale, 'Details')}</h2>
			<dl className={s.facts}>
				{!task.crewTaskId && <Fact name="Started by" value={from} locale={locale} />}
				{own && (
					<div data-size="s">
						<dt>{t(locale, 'Autonomy')}</dt>
						<dd>
							<AutonomyPopup
								locale={locale}
								level={task.autonomy ?? null}
								global={settings}
								noGit={!!task.launch && !task.launch.scopes.some((scope) => scope.name === '.')}
								disabled={!!task.archived}
								onChange={setLevel}
							/>
						</dd>
					</div>
				)}
				{tokens.sum.providers.length > 0 && (
					<Fact name="Spent" value={counterText(locale, tokens).text} locale={locale} />
				)}
			</dl>
			{failed && (
				<p className={s.note} role="alert">
					{t(locale, 'The level could not be changed.')}
				</p>
			)}
		</section>
	);
}
const Fact = ({ name, value, locale }: { name: MessageKey; value: string; locale: Locale }) => (
	<div>
		<dt>{t(locale, name)}</dt>
		<dd title={value}>{value}</dd>
	</div>
);

function Page(props: Props & Pull) {
	const { task, locale, files } = props;
	const [, setTask] = useTaskState(task);
	const changed = !!files || !!task.changeSummary?.additions || !!task.changeSummary?.deletions;
	const showChanges = () => setTask({ panel: 'changes', panelShown: true });
	return (
		<SummaryPage className={s.page} data-task-status>
			{task.status === 'needs-you' && (
				<SummaryBlock title={t(locale, 'Waits for you')} data-status="waits">
					<ListRow
						tall
						wrap
						lead={
							<Lead>
								<span className={s.waits}>
									<Glyph name="sidebar-needs-mark" size={16} />
								</span>
							</Lead>
						}
						title={taskActivityText(locale, task)}
						detail={t(locale, 'Answer in the chat')}
					/>
				</SummaryBlock>
			)}
			<Way {...props} />
			<Plan {...props} />
			<Todos task={task} locale={locale} />
			{task.changeSummary && changed && (
				<SummaryBlock title={t(locale, 'Changes')} data-status="changes">
					<ListRow
						lead={
							<Lead>
								<Glyph name="diff" size={15} />
							</Lead>
						}
						title={
							<span className={s.changes}>
								{!!files && <span>{fileCount(locale, files)}</span>}
								<ChangeCounts {...task.changeSummary} locale={locale} />
							</span>
						}
						control={<Go label={t(locale, 'Show changes')} onClick={showChanges} />}
						onActivate={showChanges}
					/>
				</SummaryBlock>
			)}
			{props.refKey ? <PullBlocks {...props} /> : <Branch task={task} locale={locale} />}
			<Facts task={task} locale={locale} />
		</SummaryPage>
	);
}
