import { useEffect, useState } from 'react';
import {
	formatTime,
	matterOutcomeText,
	matterProject,
	providerName,
	t,
	type AgentTask,
	type CoordinatorDecision,
	type CoordinatorWork,
	type Locale,
	type Matter,
	type TaskKey,
	type TaskOverlap,
} from '@brigadir/core';
import { autonomyRowText } from './AutonomyRow';
import { orderText } from './coordinator-words';
import { Button } from './ui/Controls';
import { Glyph } from './ui/Glyph';
import { toastError } from './ui/Toast';
import s from './CoordinatorWork.module.css';

const settleMs = 1000,
	shownLimit = 5;
/** Goals, shared files and decisions of a project (`*` — of all), read when the view opens and once its tasks settle after a change. */
export function useCoordinatorWork(scope: string, tasks: readonly AgentTask[]) {
	const [work, setWork] = useState<CoordinatorWork | null>(null),
		[again, setAgain] = useState(0),
		key = tasks
			.map((task) => `${task.id}:${task.status}:${task.updatedAt ?? ''}:${task.after?.id ?? ''}`)
			.join('|');
	useEffect(
		() =>
			window.brigadir.onGoalsChanged((project) => {
				if (scope === '*' || project === scope) setAgain((value) => value + 1);
			}),
		[scope]
	);
	useEffect(() => {
		let active = true;
		const timer = setTimeout(
			() =>
				void window.brigadir.readCoordinatorWork(scope).then(
					(next) => active && setWork(next),
					() => {}
				),
			work ? settleMs : 0
		);
		return () => {
			active = false;
			clearTimeout(timer);
		};
	}, [scope, key, again]);
	return work;
}
/** spec/coordinator#shared-files: pairs of tasks that change the same files, with a question to the coordinator. */
export function SharedFiles({
	overlaps,
	locale,
	size = 's',
	onAdvise,
}: {
	overlaps: readonly TaskOverlap[];
	locale: Locale;
	/** `l` — the phone's buttons. */ size?: 's' | 'l';
	onAdvise?: ((overlap: TaskOverlap) => void) | undefined;
}) {
	if (!overlaps.length) return null;
	return (
		<section className={s.section} aria-label={t(locale, 'The same files')}>
			<h3>{t(locale, 'The same files')}</h3>
			{overlaps.slice(0, shownLimit).map((overlap) => (
				<div
					key={overlap.tasks.map((task) => task.id).join('/')}
					className={s.row}
					data-coordinator-overlap
					data-size={size}
					title={overlap.files.join('\n')}>
					<Glyph name="review-warning" size={15} />
					<span>
						<b>{overlap.tasks.map((task) => task.title).join(' · ')}</b>
						<small>
							{overlap.files
								.slice(0, 3)
								.map((file) => file.split('/').at(-1))
								.join(', ')}
							{overlap.files.length > 3 &&
								` · ${t(locale, 'And {n} more').replace('{n}', String(overlap.files.length - 3))}`}
						</small>
					</span>
					{onAdvise && (
						<Button size={size} onClick={() => onAdvise(overlap)}>
							{t(locale, 'Which goes first?')}
						</Button>
					)}
				</div>
			))}
		</section>
	);
}
/** spec/coordinator#decided-itself: today's decisions made without the person; an order has `Undo`. */
export function DecidedList({
	decided,
	locale,
	size = 's',
	projectName,
	onOpenTask,
	onOpenMatter,
}: {
	decided: readonly CoordinatorDecision[];
	locale: Locale;
	/** `l` — the phone's buttons. */ size?: 's' | 'l';
	projectName?(id: string): string;
	onOpenTask(task: TaskKey): void;
	/** A case that led to no task opens its card. */ onOpenMatter?(matter: Matter): void;
}) {
	const [all, setAll] = useState(false),
		[undone, setUndone] = useState<ReadonlySet<string>>(new Set());
	if (!decided.length) return null;
	const label = t(locale, 'Decided without you');
	return (
		<section className={s.section} aria-label={label} data-coordinator-decided>
			<h3>
				{label} <span>{new Intl.NumberFormat(locale).format(decided.length)}</span>
			</h3>
			{decided.slice(0, all ? undefined : shownLimit).map((item, index) => {
				if (item.kind === 'matter') {
					const { card } = item.matter,
						task = card.outcome && 'task' in card.outcome ? card.outcome.task : null,
						project = matterProject(card);
					return (
						<div key={card.id} className={s.row} data-size={size} data-decided-matter={card.id}>
							<Glyph name="gauge" size={15} />
							<span>
								<button
									type="button"
									className={s.open}
									title={card.note}
									onClick={() => (task ? onOpenTask(task) : onOpenMatter?.(item.matter))}>
									{matterOutcomeText(locale, card)}
									{card.outcome?.kind === 'closed' && `: ${card.title}`}
								</button>
								<small>
									{[
										t(locale, 'From {bot}').replace('{bot}', () => card.name),
										project && projectName?.(project),
										formatTime(item.at),
									]
										.filter(Boolean)
										.join(' · ')}
								</small>
							</span>
						</div>
					);
				}
				const order = item.kind === 'order' ? item.card : null,
					task = item.kind === 'order' ? item.card.task : item.task,
					cancelled = !!order && (order.state === 'undone' || undone.has(order.id)),
					words =
						item.kind === 'order'
							? orderText(item.card, locale)
							: autonomyRowText(
									item.event,
									item.provider ? providerName(item.provider) : t(locale, 'Agent'),
									locale
								);
				return (
					<div
						key={order?.id ?? `${task.id}/${item.at}/${index}`}
						className={s.row}
						data-size={size}>
						<Glyph name={cancelled ? 'undo' : 'gauge'} size={15} />
						<span>
							<button type="button" className={s.open} onClick={() => onOpenTask(task)}>
								{words}
							</button>
							<small>
								{[
									item.kind === 'autonomy' ? item.title : null,
									projectName?.(task.projectId),
									cancelled ? t(locale, 'Undone') : formatTime(item.at),
								]
									.filter(Boolean)
									.join(' · ')}
							</small>
						</span>
						{order && item.kind === 'order' && !cancelled && (
							<Button
								size={size}
								onClick={() =>
									void window.brigadir.answerBrigadirCard(item.chat, order.id, 'cancel', null).then(
										() => setUndone((known) => new Set(known).add(order.id)),
										() => toastError(t(locale, 'Could not undo the order.'))
									)
								}>
								{t(locale, 'Undo (toast)')}
							</Button>
						)}
					</div>
				);
			})}
			{!all && decided.length > shownLimit && (
				<Button size={size} variant="ghost" onClick={() => setAll(true)}>
					{t(locale, 'Show all')}
				</Button>
			)}
		</section>
	);
}
