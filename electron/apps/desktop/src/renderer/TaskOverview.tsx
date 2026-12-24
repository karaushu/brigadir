import { useMemo, useState, type ReactNode } from 'react';
import {
	checksState,
	planLineCount,
	planLinesLabel,
	relativeAge,
	t,
	taskPlan,
	taskPRStageText,
	taskTimeline,
	type AgentTask,
	type EventRecord,
	type Locale,
	type MessageKey,
	type PRRefKey,
	type PRThread,
	type PullRequestDetail,
	type TaskMoment,
	type TaskPlan,
	type TaskPR,
} from '@brigadir/core';
import { reviewReason } from './review-reason';
import { usePRReview } from './pr-review';
import { commentLine } from './PRThreads';
import { PlanBody } from './PlanApproval';
import { Avatar, ChecksGlyph } from './PullRequestPanel';
import { taskActivityText } from './task-line';
import { taskPRWaits, useTaskPR, useTaskPRs } from './task-pr';
import { openTaskPR, useTaskState } from './task-state';
import { Button } from './ui/Controls';
import { BotIcon } from './ui/ProjectIcon';
import { ChangeCounts } from './ui/ChangeCounts';
import { Glyph, type GlyphName } from './ui/Glyph';
import { ListLead, ListRow } from './ui/ListCard';
import { SkeletonText } from './ui/Loading';
import { SummaryBlock, SummaryPage } from './ui/SummaryPage';
import s from './TaskOverview.module.css';

type Props = {
	task: AgentTask;
	records: readonly EventRecord[];
	locale: Locale;
	/** The work tree's state, for the links in the plan. */ revision: number;
	/** The agent's last words, as the chat draws them. */ answer: ReactNode;
	/** The composer floats over the page's end. */ bottomInset: number;
	openChat(): void;
};
type Pull = {
	pr: TaskPR | null;
	refKey: PRRefKey | null;
	detail: PullRequestDetail | null;
	failed?: boolean;
};
type ReadProps = { task: AgentTask; children: (pull: Pull) => ReactNode };
/** The pull request the task's line names, read once for the Overview and the panel's Status (one cache). */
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
/** spec/task-window#overview: what waits, who reviews, the comments and what was done, before the conversation. */
export function TaskOverview(props: Props) {
	return <TaskPull task={props.task}>{(pull) => <Page {...props} {...pull} />}</TaskPull>;
}
/** spec/task-window#panel-status: the panel's Status tab — the task's way and its pull request. */
export function TaskStatus(props: Pick<Props, 'task' | 'records' | 'locale'>) {
	return <TaskPull task={props.task}>{(pull) => <StatusPage {...props} {...pull} />}</TaskPull>;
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
/** spec/task-window#overview-plan: always there; a click opens the whole plan in place. */
function Plan({ task, records, locale, revision }: Props) {
	const plan = useMemo(() => taskPlan(records), [records]),
		[open, setOpen] = useState(false),
		toggle = () => setOpen((value) => !value);
	if (!plan)
		return (
			<section data-overview="plan">
				<h2>{t(locale, 'Plan')}</h2>
				<p className={s.note}>{t(locale, 'This task has no plan.')}</p>
			</section>
		);
	const state = planStates[plan.state];
	return (
		<SummaryBlock title={t(locale, 'Plan')} data-overview="plan">
			<ListRow
				tall
				lead={
					<ListLead>
						<Glyph name={plan.state === 'steps' ? 'plan' : 'plan-document'} size={15} />
					</ListLead>
				}
				title={plan.title}
				detail={
					plan.state === 'steps'
						? t(locale, 'Steps done: {n}').replace('{n}', `${plan.done}/${plan.total}`)
						: [state && t(locale, state), planLinesLabel(locale, planLineCount(plan.text))]
								.filter(Boolean)
								.join(' · ')
				}
				control={
					<Button disclosure aria-expanded={open} onClick={toggle}>
						{t(locale, open ? 'Collapse plan' : 'Open')}
					</Button>
				}
				onActivate={toggle}
				below={
					open && (
						<div className={s.plan}>
							<PlanBody
								id={`overview-plan-${task.id}`}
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

function StatusPage({
	task,
	records,
	locale,
	pr,
	refKey,
	detail,
}: Pick<Props, 'task' | 'records' | 'locale'> & Pull) {
	const started = records.find((record) => record.event.kind === 'turn.started')?.at ?? null,
		moments = taskTimeline(task, started, pr, detail),
		now = Date.now(),
		checks = detail?.checks ?? [];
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
		<SummaryPage className={s.status} data-task-status>
			<section data-overview="status">
				<h2>{t(locale, 'Status')}</h2>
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
							</span>
						</li>
					))}
				</ol>
			</section>
			{pr && refKey && (
				<section data-overview="pr">
					<h2>{t(locale, 'Pull request')}</h2>
					<ul className={s.facts}>
						<li>
							<Glyph name="pr-branch" size={14} />
							<span>
								{t(locale, '#{n} into {base}')
									.replace('{n}', String(pr.number))
									.replace('{base}', pr.base)}
							</span>
						</li>
						{checks.length > 0 && (
							<li>
								<ChecksGlyph state={checksState(checks)} locale={locale} />
								<span>
									{t(locale, 'Checks')} {checks.filter(({ state }) => state === 'pass').length}/
									{checks.length}
								</span>
							</li>
						)}
					</ul>
					<div data-size="s">
						<Button onClick={() => openTaskPR(task, refKey)}>{t(locale, 'Open')}</Button>
					</div>
				</section>
			)}
		</SummaryPage>
	);
}

function Page(props: Props & Pull) {
	const {
		task,
		records,
		locale,
		answer,
		bottomInset,
		openChat,
		pr,
		refKey,
		detail,
		failed = false,
	} = props;
	const [{ prHanded }] = useTaskState(task),
		{ byTask, reviews } = useTaskPRs();
	const url = refKey && task.pullRequests?.[refKey.scopeId]?.url,
		bots = reviews.filter((row) => row.pr.url === url),
		people = detail?.summary.reviewers ?? [],
		threads = [...(detail?.threads ?? [])].sort((a, b) => Number(a.resolved) - Number(b.resolved));
	const openPR = (tab?: 'comments') => refKey && openTaskPR(task, refKey, tab);
	const waits =
		task.status === 'needs-you'
			? { title: taskActivityText(locale, task), act: openChat, label: 'Open chat' as const }
			: pr && taskPRWaits(task, byTask)
				? { title: taskPRStageText(locale, pr), act: () => openPR(), label: 'Open' as const }
				: null;
	const threadState = (thread: PRThread) =>
		thread.resolved ? 'Resolved' : prHanded.includes(thread.id) ? 'Agent fixing' : null;
	return (
		<SummaryPage
			className={s.page}
			data-task-overview
			role="tabpanel"
			aria-label={t(locale, 'Overview')}
			style={{ paddingBottom: bottomInset + 24 }}>
			<div className={s.column}>
				{waits && (
					<SummaryBlock title={t(locale, 'Waits for you')} data-overview="waits">
						<ListRow
							tall
							lead={
								<ListLead>
									<span className={s.waits}>
										<Glyph name="sidebar-needs-mark" size={16} />
									</span>
								</ListLead>
							}
							title={waits.title}
							detail={pr && task.status !== 'needs-you' ? `PR #${pr.number}` : undefined}
							control={
								<Button appearance="primary" onClick={waits.act}>
									{t(locale, waits.label)}
								</Button>
							}
							onActivate={waits.act}
						/>
					</SummaryBlock>
				)}
				<Plan {...props} />
				{failed && (
					<p className={s.note} role="status">
						{t(locale, 'Could not read the pull request.')}
					</p>
				)}
				{refKey && !detail && !failed && <SkeletonText lines={4} />}
				{people.length + bots.length > 0 && (
					<SummaryBlock
						title={t(locale, 'Who is reviewing')}
						note={people.length + bots.length}
						data-overview="reviewers">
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
						title={t(locale, 'Comments')}
						note={threads.length}
						data-overview="comments">
						{threads.map((thread) => {
							const state = threadState(thread);
							return (
								<ListRow
									key={thread.id}
									tall
									dim={thread.resolved}
									lead={
										<ListLead>
											<Glyph
												name={thread.resolved ? 'check-pass' : state ? 'agent-run' : 'bubble'}
												size={15}
											/>
										</ListLead>
									}
									title={commentLine(thread.comments[0]?.body ?? '')}
									detail={[
										`${thread.path}${thread.line ? `:${thread.line}` : ''}`,
										state && t(locale, state),
									]
										.filter(Boolean)
										.join(' · ')}
									control={<Button onClick={() => openPR('comments')}>{t(locale, 'Open')}</Button>}
									onActivate={() => openPR('comments')}
								/>
							);
						})}
					</SummaryBlock>
				)}
				<section data-overview="done">
					<h2>{t(locale, task.status === 'working' ? 'Agent’s last words' : 'What was done')}</h2>
					{task.changeSummary && (
						<p className={s.note}>
							<ChangeCounts {...task.changeSummary} locale={locale} />
						</p>
					)}
					{answer ? (
						<div className={s.answer}>{answer}</div>
					) : (
						<p className={s.note}>{t(locale, 'The agent has not answered yet.')}</p>
					)}
				</section>
			</div>
		</SummaryPage>
	);
}
