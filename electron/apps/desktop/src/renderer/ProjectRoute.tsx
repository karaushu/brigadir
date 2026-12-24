import { useState, type ReactNode } from 'react';
import {
	autonomyTable,
	relativeAge,
	routeStages,
	t,
	taskCount,
	taskPRStageText,
	taskRoute,
	type AgentTask,
	type AutonomyAnswerer,
	type AutonomyPoint,
	type AutonomySettings,
	type Locale,
	type MessageKey,
	type Project,
	type RouteDecider,
	type RouteStage,
	type RouteStep,
	type TaskPhase,
	type TaskPR,
} from '@brigadir/core';
import { autonomyAnswererLabel } from '@brigadir/core';
import { autonomyLevelName } from './autonomy-ui';
import { statusLabels, taskActivityText } from './task-line';
import { StatusIcon } from './ui/Controls';
import { FoldButton } from './ui/FoldButton';
import { Glyph, type GlyphName } from './ui/Glyph';
import { ProjectIcon } from './ui/ProjectIcon';
import s from './ProjectRoute.module.css';

/** The stages by name, and which autonomy point stands for each (spec/projects-and-board#route-stages); merging is always the person's. */
const stages: Record<
	RouteStage,
	{ label: MessageKey; who: MessageKey; point: AutonomyPoint | null }
> = {
	plan: { label: 'Plan (stage)', who: 'Approves: {who}', point: 'plan' },
	work: { label: 'Work (stage)', who: 'Questions: {who}', point: 'questions' },
	review: { label: 'Review (stage)', who: 'Disputes: {who}', point: 'codeDisputes' },
	pr: { label: 'PR and CI', who: 'CI failures: {who}', point: 'ci' },
	merge: { label: 'Merge (stage)', who: 'Always you', point: null },
};
const deciderGlyphs: Record<RouteDecider, GlyphName> = {
	you: 'person',
	host: 'gauge',
	arbiter: 'scales',
	agent: 'bots',
};
const stateWords: Record<RouteStep['state'], MessageKey> = {
	passed: 'Passed (stage)',
	skipped: 'Skipped (stage)',
	now: 'In progress',
	idle: 'Done',
	you: 'Needs you',
	stopped: 'Interrupted',
	failed: 'Error',
	next: 'Not reached yet',
};
function stepGlyph(step: RouteStep, task: AgentTask, pr: TaskPR | null): GlyphName | null {
	switch (step.state) {
		case 'passed':
			return step.by ? deciderGlyphs[step.by] : 'tick';
		case 'now':
			// With its turn over the task is with its checks or its reviewers, not with an agent.
			return task.status === 'done' && pr?.stage !== 'checks' ? 'clock' : 'agent-run';
		case 'idle':
			return 'tick';
		case 'you':
			return 'sidebar-needs-mark';
		case 'failed':
			return 'xmark';
		case 'stopped':
			return 'pause';
		default:
			return null;
	}
}
/** The word under a stage: who passed it, or what happens in it now. */
function stepText(step: RouteStep, task: AgentTask, pr: TaskPR | null, locale: Locale): string {
	const who = step.by ? t(locale, autonomyAnswererLabel[step.by]) : '';
	switch (step.state) {
		case 'passed':
			return step.stage === 'pr' && pr
				? [`#${pr.number}`, who].filter(Boolean).join(' · ')
				: step.stage === 'merge'
					? t(locale, 'Merged (PR)')
					: step.stage === 'review' && !who
						? t(locale, 'No findings (stage)')
						: who;
		case 'now':
		case 'idle':
		case 'you':
			if (task.status !== 'done') return taskActivityText(locale, task);
			return pr
				? pr.stage === 'blocked' && pr.review?.state === 'reviewing'
					? t(locale, 'In review')
					: taskPRStageText(locale, pr)
				: t(locale, 'Turn completed');
		case 'failed':
		case 'stopped':
			return t(locale, statusLabels[task.status]);
		default:
			return '';
	}
}
/** One task's route: five marks on a line, each with its word. */
export function RouteLine({
	task,
	pr,
	waits,
	locale,
}: {
	task: AgentTask;
	pr: TaskPR | null;
	waits: boolean;
	locale: Locale;
}) {
	const steps = taskRoute(task, pr, waits);
	return (
		<ol className={s.line} aria-label={t(locale, 'Route')}>
			{steps.map((step) => {
				const glyph = stepGlyph(step, task, pr),
					text = stepText(step, task, pr, locale),
					label = [t(locale, stages[step.stage].label), t(locale, stateWords[step.state]), text]
						.filter((part, index, all) => part && all.indexOf(part) === index)
						.join(' · ');
				return (
					<li
						key={step.stage}
						data-stage={step.stage}
						data-state={step.state}
						data-by={step.by}
						title={label}>
						<span className={s.mark} aria-hidden="true">
							{glyph && <Glyph name={glyph} size={step.state === 'now' ? 13 : 12} />}
						</span>
						<span className={s.word}>{text}</span>
						<span className={s.srOnly}>{label}</span>
					</li>
				);
			})}
		</ol>
	);
}
/** spec/coordinator#coordinator-now: the same route as five bars, for a narrow row; its words are the name of the image. */
export function RouteBars({
	task,
	pr,
	waits,
	locale,
}: {
	task: AgentTask;
	pr: TaskPR | null;
	waits: boolean;
	locale: Locale;
}) {
	const steps = taskRoute(task, pr, waits),
		label = steps
			.map((step) =>
				[t(locale, stages[step.stage].label), t(locale, stateWords[step.state])].join(': ')
			)
			.join(' · ');
	return (
		<span className={s.bars} role="img" aria-label={label} title={label}>
			{steps.map((step) => (
				<i key={step.stage} data-state={step.state} />
			))}
		</span>
	);
}
/** The table's head: the stages and who decides at each on the global level. */
export function RouteHead({
	count,
	autonomy,
	locale,
}: {
	count: number;
	autonomy: Pick<AutonomySettings, 'level' | 'custom'>;
	locale: Locale;
}) {
	const table = autonomyTable(autonomy.level, autonomy.custom),
		name = (who: AutonomyAnswerer) => t(locale, autonomyAnswererLabel[who]);
	return (
		<header className={s.head}>
			<div className={s.headTitle}>
				<b>{taskCount(locale, count)}</b>
				<small>
					{t(locale, 'Who decides · {level}').replace(
						'{level}',
						autonomyLevelName(locale, autonomy.level)
					)}
				</small>
			</div>
			<div className={s.headStages}>
				{routeStages.map((stage) => {
					const { label, who, point } = stages[stage],
						answerer = point ? table[point] : 'you';
					return (
						<div key={stage} data-route-stage={stage}>
							<b>{t(locale, label)}</b>
							<small>
								<Glyph name={deciderGlyphs[answerer]} size={11} />
								<span>{t(locale, who).replace('{who}', name(answerer))}</span>
							</small>
						</div>
					);
				})}
			</div>
		</header>
	);
}
/** A section of the table; a fold lasts while the screen is open. */
export function RouteSection({
	phase,
	label,
	count,
	locale,
	folded = false,
	extra,
	children,
}: {
	phase: TaskPhase;
	label: string;
	count: number;
	locale: Locale;
	folded?: boolean;
	extra?: ReactNode;
	children: ReactNode;
}) {
	const [open, setOpen] = useState(!folded);
	return (
		<section className={s.section} data-route-section={phase} aria-label={label}>
			<div className={s.sectionHead} data-size="s">
				<FoldButton
					tone="section"
					open={open}
					title={t(locale, open ? 'Collapse section' : 'Expand section')}
					onClick={() => setOpen(!open)}>
					{label} · {new Intl.NumberFormat(locale).format(count)}
				</FoldButton>
				{extra}
			</div>
			{open && children}
		</section>
	);
}
/** spec/projects-and-board#route-row: a task and its route; `children` in place of the route (a backlog task's Start). */
export function RouteRow({
	task,
	project,
	slot,
	all,
	pr,
	waits,
	live = 0,
	starter,
	level,
	now,
	locale,
	busy = false,
	onOpen,
	onMenu,
	actions,
	children,
}: {
	task: AgentTask;
	project: Pick<Project, 'name' | 'icon'>;
	slot: number;
	/** All projects: the row names its project. */ all: boolean;
	pr: TaskPR | null;
	waits: boolean;
	/** Workers of a foreman that hold an agent now. */ live?: number;
	/** The bot that started it. */ starter?: { name: string; icon: ReactNode } | undefined;
	/** The task's own autonomy level, when it differs from the global one. */ level?:
		string | undefined;
	now: number;
	locale: Locale;
	busy?: boolean;
	onOpen(): void;
	onMenu(): void;
	actions?: ReactNode;
	children?: ReactNode;
}) {
	const status = t(locale, statusLabels[task.status]);
	const facts = [
		all ? project.name : null,
		starter ? starter.name : null,
		level ?? null,
		live ? t(locale, '{n} working').replace('{n}', String(live)) : null,
		relativeAge(locale, task.completedAt ?? task.updatedAt, now),
	].filter(Boolean);
	return (
		<div
			className={s.row}
			data-route-row={task.id}
			data-status={task.status}
			data-waits={waits || task.status === 'needs-you' || undefined}
			aria-busy={busy || undefined}
			onContextMenu={(event) => {
				event.preventDefault();
				onMenu();
			}}>
			<div className={s.task}>
				<StatusIcon status={task.status} label={status} size={16} prStage={pr?.stage ?? null} />
				<div>
					<button
						type="button"
						className={s.open}
						data-board-task={task.id}
						title={`${task.title} · ${status}`}
						disabled={busy}
						onClick={onOpen}
						onKeyDown={(event) => {
							if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
								event.preventDefault();
								onMenu();
							}
						}}>
						{task.title}
					</button>
					<small>
						{all && <ProjectIcon project={project} slot={slot} size={14} />}
						{!all && starter?.icon}
						<span>{facts.join(' · ')}</span>
					</small>
				</div>
				{task.hasUnread && (
					<span className={s.unread} aria-label={t(locale, 'Unread')} title={t(locale, 'Unread')} />
				)}
			</div>
			{children || <RouteLine task={task} pr={pr} waits={waits} locale={locale} />}
			{actions && <div className={s.actions}>{actions}</div>}
		</div>
	);
}
export function RouteTable({ children }: { children: ReactNode }) {
	return (
		<div className={s.table} data-project-route>
			{children}
		</div>
	);
}
