import { useMemo, useState } from 'react';
import {
	agreedPoints,
	pointsLeft,
	t,
	teamNamesText,
	teamPartners,
	teamTalkLive,
	type Locale,
	type TaskReview,
	type TaskTeam,
	type TeamEntry,
	type TeamMember,
	type TeamPoint,
	type TeamTalk,
} from '@brigadir/core';
import { MarkdownStill, markdown } from './MarkdownBlock';
import type { TeamAct } from './team-data';
import { AgentTile } from './ui/AgentTile';
import { ChatCard } from './ui/ChatCard';
import { Button, StatusIcon } from './ui/Controls';
import { FoldButton } from './ui/FoldButton';
import { Glyph } from './ui/Glyph';
import { ProviderSign } from './ui/ProviderSign';
import n from './NoteChat.module.css';
import s from './TeamTalk.module.css';

const names = (members: readonly TeamMember[], ids: readonly string[]) =>
	ids
		.map((id) => members.find((member) => member.id === id)?.name)
		.filter(Boolean)
		.join(', ');
function Plan({ text }: { text: string }) {
	const html = useMemo(() => markdown.render(text), [text]);
	return (
		<div className={`${n.text} ${s.plan}`}>
			<MarkdownStill html={html} />
		</div>
	);
}
/** A proposal in short; the whole of it opens in place, across the row. */
function Proposal({
	member,
	entry,
	busy,
	locale,
}: {
	member: TeamMember;
	entry: TeamEntry | undefined;
	busy: boolean;
	locale: Locale;
}) {
	const [open, setOpen] = useState(false);
	return (
		<article className={s.proposal} data-open={open || undefined} data-team-proposal={member.id}>
			<header>
				<AgentTile provider={member.provider} />
				<strong>{member.name}</strong>
				<small>{t(locale, 'proposal (team)')}</small>
			</header>
			{entry ? (
				open && entry.plan ? (
					<Plan text={entry.plan} />
				) : (
					<p>{entry.text}</p>
				)
			) : (
				<p className={s.quiet} role="status">
					{busy && <StatusIcon status="working" label="" size={14} />}
					{t(locale, busy ? 'Reading the project and writing' : 'No proposal')}
				</p>
			)}
			{entry?.plan && (
				<Button
					appearance="primary"
					variant="ghost"
					className={s.whole}
					aria-expanded={open}
					onClick={() => setOpen(!open)}>
					{t(locale, open ? 'In short' : 'Whole proposal')}
				</Button>
			)}
		</article>
	);
}
function Said({ entry, talk, locale }: { entry: TeamEntry; talk: TeamTalk; locale: Locale }) {
	const member = talk.members.find((item) => item.id === entry.by),
		to = entry.to && talk.members.find((item) => item.id === entry.to);
	return (
		<div className={s.said} data-team-say={entry.by}>
			{member ? (
				<AgentTile provider={member.provider} />
			) : (
				<span className={s.person} aria-hidden="true">
					<Glyph name="person" size={14} />
				</span>
			)}
			<div>
				<strong>
					{member?.name ?? t(locale, entry.by === 'person' ? 'You' : 'Agent')}
					{to && <small>{t(locale, 'to {name}').replace('{name}', to.name)}</small>}
				</strong>
				<p>{entry.text}</p>
			</div>
		</div>
	);
}
function Point({
	point,
	talk,
	locale,
	disabled,
	answer,
}: {
	point: TeamPoint;
	talk: TeamTalk;
	locale: Locale;
	disabled: boolean;
	answer(option: number | null): void;
}) {
	return (
		<div className={s.point} role="group" aria-label={point.question} data-team-point={point.id}>
			<strong>{point.question}</strong>
			<div className={s.options}>
				{point.options.map((option, index) => {
					const member = talk.members.find((item) => item.id === option.by);
					return (
						<Button
							key={index}
							className={s.option}
							title={member?.name}
							aria-pressed={point.answer === option.text}
							disabled={disabled}
							onClick={() => answer(index)}>
							{member && <ProviderSign provider={member.provider} />}
							<span>{option.text}</span>
						</Button>
					);
				})}
				<Button
					variant="ghost"
					aria-pressed={point.answer === null}
					disabled={disabled}
					onClick={() => answer(null)}>
					{t(locale, 'Let them decide')}
				</Button>
			</div>
		</div>
	);
}
/** spec/team#talk: a talk of the task's agents in the log: the proposals side by side, the argument, what is left to the person and the plan. */
export function TeamTalkView({
	talk,
	locale,
	last,
	size,
	disabled = false,
	open,
	onToggle,
	act,
}: {
	talk: TeamTalk;
	locale: Locale;
	/** Nothing in the log came after it, so a stopped talk can go on. */ last: boolean;
	/** `l` for a finger. */ size?: 'l';
	disabled?: boolean;
	/** A finished talk is one line until it is opened. */ open: boolean;
	onToggle(): void;
	act: TeamAct;
}) {
	const [busy, setBusy] = useState(false),
		[plan, setPlan] = useState(false);
	const run = async (command: Parameters<TeamAct>[0]) => {
		setBusy(true);
		await act(command);
		setBusy(false);
	};
	const off = disabled || busy,
		live = teamTalkLive(talk),
		broken = talk.state === 'stopped' || talk.state === 'failed',
		folds = !live && !(broken && last),
		shown = !folds || open;
	const proposals = new Map(
			talk.entries.filter((entry) => entry.kind === 'proposal').map((entry) => [entry.by, entry])
		),
		said = talk.entries.filter((entry) => entry.kind === 'say'),
		started = talk.state !== 'waiting' && (proposals.size > 0 || talk.state === 'proposing'),
		left = talk.points.filter((point) => !point.settled),
		writer = talk.members.find((member) => member.id === talk.writer)?.name ?? '';
	return (
		<section
			className={s.talk}
			data-size={size}
			aria-label={t(locale, 'Conversation of the agents')}
			data-team-talk={talk.state}>
			{folds && (
				<FoldButton open={open} className={s.fold} onClick={onToggle}>
					{t(
						locale,
						talk.state === 'agreed'
							? '{names} agreed on a plan'
							: 'The conversation of {names} was stopped'
					).replace('{names}', teamNamesText(locale, talk.members))}
				</FoldButton>
			)}
			{talk.state === 'waiting' && (
				<p className={s.line} role="status">
					<Glyph name="clock" size={14} />
					{t(locale, 'The agents begin when {name} finishes its turn.').replace('{name}', writer)}
				</p>
			)}
			{shown && (
				<>
					{started && (
						<div className={s.proposals}>
							{talk.members.map((member) => (
								<Proposal
									key={member.id}
									member={member}
									entry={proposals.get(member.id)}
									busy={talk.state === 'proposing' && talk.busy.includes(member.id)}
									locale={locale}
								/>
							))}
						</div>
					)}
					{said.map((entry) => (
						<Said key={entry.id} entry={entry} talk={talk} locale={locale} />
					))}
					{talk.out.map((item) => (
						<p key={item.member} className={s.line} data-team-out={item.member}>
							<Glyph name="review-warning" size={14} />
							<span>
								{t(locale, '{name} dropped out').replace(
									'{name}',
									names(talk.members, [item.member])
								)}
								{item.reason && <small>{item.reason}</small>}
							</span>
						</p>
					))}
					{live && talk.state !== 'proposing' && talk.busy.length > 0 && (
						<p className={s.line} role="status">
							<StatusIcon status="working" label="" size={14} />
							{t(locale, 'Answering now: {names}').replace(
								'{names}',
								names(talk.members, talk.busy)
							)}
						</p>
					)}
				</>
			)}
			{talk.state === 'yours' && left.length > 0 && (
				<ChatCard
					className={s.card}
					glyph="agent-question"
					waiting
					data-team-decision
					title={agreedPoints(locale, talk.points.length - left.length, talk.points.length)}
					hint={pointsLeft(locale, left.length)}>
					{left.map((point) => (
						<Point
							key={point.id}
							point={point}
							talk={talk}
							locale={locale}
							disabled={off}
							answer={(option) => void run({ kind: 'answer', point: point.id, option })}
						/>
					))}
				</ChatCard>
			)}
			{shown && talk.plan && (
				<div className={s.shared} data-team-plan>
					<FoldButton open={plan} className={s.fold} onClick={() => setPlan(!plan)}>
						{t(locale, talk.state === 'agreed' ? 'Shared plan' : 'The plan so far')}
					</FoldButton>
					{plan && <Plan text={talk.plan} />}
				</div>
			)}
			{broken && last && (
				<ChatCard
					className={s.card}
					glyph={talk.state === 'failed' ? 'agent-failed' : 'agent-stopped'}
					data-team-broken={talk.state}
					title={t(
						locale,
						talk.state === 'failed'
							? 'The agents could not agree on a plan'
							: 'The conversation is stopped'
					)}
					note={talk.failure}
					noteWraps
					actions={
						<>
							<Button variant="ghost" disabled={off} onClick={() => void run({ kind: 'skip' })}>
								{t(locale, 'Start without a shared plan')}
							</Button>
							<Button disabled={off} onClick={() => void run({ kind: 'retry' })}>
								{t(locale, 'Try again')}
							</Button>
						</>
					}>
					{null}
				</ChatCard>
			)}
		</section>
	);
}
type Step = {
	id: 'proposals' | 'plan' | 'code' | 'review';
	state: 'done' | 'now' | 'yours' | 'idle' | 'next';
	name: string;
	line: string;
};
/** The steps of a team's work; null — nothing goes on, so the strip is not shown. */
export function teamSteps(
	locale: Locale,
	team: TaskTeam | null | undefined,
	talk: TeamTalk | null | undefined,
	review: Pick<TaskReview, 'state'> | null | undefined,
	/** The task's own agent works now. */ working: boolean
): Step[] | null {
	if (!team?.stage) return null;
	const reviewing =
			team.stage === 'review' ||
			(team.stage === 'code' && !!review && ['reading', 'verifying'].includes(review.state)),
		finished = !!review && ['passed', 'accepted', 'stopped', 'outdated'].includes(review.state);
	if (team.stage === 'review' && finished) return null;
	const talks = team.stage === 'talk' || team.stage === 'yours',
		proposing = talks && (!talk || talk.state === 'waiting' || talk.state === 'proposing'),
		partners = teamPartners(team)
			.map((member) => member.name)
			.join(', '),
		writer = team.members.find((member) => member.id === team.writer)?.name ?? '',
		given = talk?.entries.filter((entry) => entry.kind === 'proposal').length ?? 0,
		round = Math.max(1, talk?.round ?? 1);
	return [
		{
			id: 'proposals',
			state: proposing ? 'now' : 'done',
			name: t(locale, 'Proposals'),
			line: t(locale, '{n} of {total}')
				.replace('{n}', String(given))
				.replace('{total}', String(talk?.members.length ?? team.members.length)),
		},
		{
			id: 'plan',
			state: proposing ? 'next' : !talks ? 'done' : team.stage === 'yours' ? 'yours' : 'now',
			name: t(locale, 'Shared plan'),
			line: proposing
				? t(locale, 'up to {n} rounds').replace('{n}', String(talk?.rounds ?? 3))
				: !talks
					? t(locale, 'agreed')
					: team.stage === 'yours'
						? t(locale, 'your decision')
						: t(locale, 'round {n} of {total}')
								.replace('{n}', String(round))
								.replace('{total}', String(talk?.rounds ?? 3)),
		},
		{
			id: 'code',
			state: talks ? 'next' : reviewing ? 'done' : working ? 'now' : 'idle',
			name: t(locale, 'Code'),
			line: t(locale, '{name} writes').replace('{name}', writer),
		},
		{
			id: 'review',
			state: !reviewing ? 'next' : review?.state === 'yours' ? 'yours' : 'now',
			name: t(locale, 'Check (step)'),
			line: t(
				locale,
				teamPartners(team).length > 1 ? 'by {names} (several)' : 'by {names}'
			).replace('{names}', partners),
		},
	];
}
/** spec/team#steps: where the work of several agents is, over the log. */
export function TeamSteps({ steps, locale }: { steps: readonly Step[]; locale: Locale }) {
	return (
		<div className={s.strip}>
			<ol className={s.steps} aria-label={t(locale, 'Steps of the work')} data-team-steps>
				{steps.map((step, index) => (
					<li
						key={step.id}
						data-state={step.state}
						data-team-step={step.id}
						aria-current={['now', 'yours', 'idle'].includes(step.state) ? 'step' : undefined}
						title={`${step.name} · ${step.line}`}>
						{step.state === 'next' || step.state === 'idle' ? (
							<span className={s.number} aria-hidden="true">
								{index + 1}
							</span>
						) : (
							<StatusIcon
								status={
									step.state === 'done'
										? 'completed'
										: step.state === 'yours'
											? 'needs-you'
											: 'working'
								}
								label=""
								size={16}
							/>
						)}
						<span className={s.step}>
							<b>{step.name}</b>
							<small>{step.line}</small>
						</span>
					</li>
				))}
			</ol>
		</div>
	);
}
