import {
	t,
	todoCountsLine,
	todoPR,
	todoPRCount,
	todoStandCount,
	todoStands,
	type Locale,
	type TodoItem,
	type TodoProgress,
	type TodoStand,
	type TodoWork,
} from '@brigadir/core';
import { statusLabels } from './task-line';
import { todoWorkText } from './todo-work';
import { ChatCardChip } from './ui/ChatCard';
import { StatusIcon } from './ui/Controls';
import { Glyph } from './ui/Glyph';
import { ProgressParts, type ProgressTone } from './ui/ProgressBar';
import s from './TodoProgress.module.css';

const tones: Record<TodoStand, ProgressTone | null> = {
	done: 'green',
	you: 'amber',
	working: 'accent',
	own: null,
};
/**
 * spec/todo-and-slack-inbox#todo-progress: how far a list given to agents is — over its to-dos, and, with its `name`, as a card of the
 * coordinator's `Now` that opens the list.
 */
export function TodoProgressCard({
	progress,
	locale,
	size = 's',
	name,
	onOpen,
}: {
	progress: TodoProgress;
	locale: Locale;
	/** `l` — the phone. */ size?: 's' | 'l';
	name?: string;
	onOpen?(): void;
}) {
	const { counts, total } = progress,
		number = new Intl.NumberFormat(locale),
		prs = size === 's' ? todoPRCount(locale, progress.prs, progress.merged) : '',
		shown = todoStands.filter((stand) => counts[stand] && !(name && stand === 'done'));
	const body = (
		<>
			<span className={s.head}>
				{name !== undefined ? (
					<>
						<Glyph name="todo" size={16} />
						<b>{name}</b>
						<small>
							{t(locale, '{n} of {total}')
								.replace('{n}', number.format(counts.done))
								.replace('{total}', number.format(total))}
						</small>
					</>
				) : (
					<>
						<b>
							{t(locale, '{done} of {total} done')
								.replace('{done}', number.format(counts.done))
								.replace('{total}', number.format(total))}
						</b>
						{prs && <small>{prs}</small>}
					</>
				)}
			</span>
			<ProgressParts
				parts={todoStands.map((stand) => ({ value: counts[stand], tone: tones[stand] }))}
			/>
			{shown.length > 0 && (
				<span className={s.counts}>
					{shown.map((stand) => (
						<span key={stand} data-stand={stand}>
							{todoStandCount(locale, stand, counts[stand])}
						</span>
					))}
				</span>
			)}
		</>
	);
	return onOpen ? (
		<button type="button" className={s.card} data-size={size} data-todo-progress onClick={onOpen}>
			{body}
		</button>
	) : (
		<div className={s.card} data-size={size} data-todo-progress>
			{body}
		</div>
	);
}
/** What happens to a to-do in its task, under its title; with `onOpen` a click opens the task. */
export function TodoWorkLine({
	item,
	work,
	locale,
	size = 's',
	onOpen,
}: {
	item: TodoItem;
	work: TodoWork;
	locale: Locale;
	size?: 's' | 'l';
	onOpen?: (() => void) | undefined;
}) {
	const text = todoWorkText(locale, item, work);
	if (!text) return null;
	const { task, pr } = work,
		icon = size === 's' ? 13 : 15;
	const body = (
		<>
			{item.done ? (
				<Glyph name="helmet" size={icon} />
			) : work.closed ? (
				<Glyph name="pr-closed" size={icon} />
			) : work.ready ? (
				<Glyph name="check-pass" size={icon} />
			) : (
				task && (
					<StatusIcon
						status={task.status}
						question={task.activity?.kind === 'question'}
						label={t(locale, statusLabels[task.status])}
						size={icon}
						prStage={pr?.stage ?? null}
					/>
				)
			)}
			<span>{text}</span>
		</>
	);
	const look = {
		className: s.line,
		'data-size': size,
		'data-todo-work': work.stand,
		'data-closed': work.closed || undefined,
		'data-ready': work.ready || undefined,
	};
	return task && onOpen ? (
		<button
			type="button"
			{...look}
			tabIndex={-1}
			title={`${t(locale, 'Open task')} · ${task.title}`}
			onClick={onOpen}>
			{body}
		</button>
	) : (
		<span {...look}>{body}</span>
	);
}
/** The number of the pull request a to-do is done in, coloured by its stage. */
export function TodoPRChip({
	item,
	work,
	locale,
	onOpen,
}: {
	item: TodoItem;
	work: TodoWork;
	locale: Locale;
	onOpen?: (() => void) | undefined;
}) {
	const shown = todoPR(item, work);
	if (!shown) return null;
	const label = t(locale, 'Open PR #{n}').replace('{n}', String(shown.number)),
		stage = work.pr?.stage ?? (item.task?.pr?.merged ? 'merged' : null);
	return (
		<ChatCardChip
			size="s"
			title={label}
			aria-label={onOpen && label}
			data-todo-pr={shown.number}
			onClick={onOpen}>
			{stage ? (
				<StatusIcon status="done" label="" size={12} prStage={stage} />
			) : (
				<Glyph name="pr-branch" size={12} />
			)}
			<span>#{shown.number}</span>
		</ChatCardChip>
	);
}
