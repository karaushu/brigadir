import {
	isPRAgent,
	draftCount,
	findingCount,
	relativeAge,
	reviewGroups,
	t,
	taskPRStageText,
	type Locale,
	type MessageKey,
	type PRQueueEntry,
	type PRQueueGroup,
} from '@brigadir/core';
import type { BoardPR } from './ProjectPRs';
import { useBotDirectory } from './bots-data';
import { Avatar } from './ui/Avatar';
import { Glyph } from './ui/Glyph';
import { author, ChecksGlyph } from './ui/PRRow';
import { PRStateGlyph } from './ui/PRGlyphs';
import { BotIcon } from './ui/ProjectIcon';
import { reviewReason } from './review-reason';
import s from './PRQueueRow.module.css';

export type QueueEntry = PRQueueEntry<BoardPR>;
/** spec/pull-requests-and-ci#pr-queue «Why»: the reason in words and its colour. */
export function queueReason(
	locale: Locale,
	{ group, reason, item }: QueueEntry
): { text: string; detail: string; tone: 'you' | 'good' | 'live' | 'quiet' } {
	const tone = group === 'needs' ? 'you' : group === 'progress' ? 'live' : 'quiet';
	switch (reason.kind) {
		case 'bot': {
			const { row } = reason,
				said = ['fixing', 'drafts'].includes(row.state) || !row.open;
			return {
				text: reviewReason(locale, row),
				detail: said ? '' : findingCount(locale, row.open),
				tone: row.state === 'ready' ? 'good' : tone,
			};
		}
		case 'question':
			return {
				text: t(locale, 'The agent has a question'),
				detail: isPRAgent(reason.task) ? '' : reason.task.title,
				tone,
			};
		case 'agent':
			return {
				text: t(locale, 'The agent is working'),
				detail: isPRAgent(reason.task) ? '' : reason.task.title,
				tone,
			};
		case 'drafts':
			return {
				text: t(locale, 'Your review is not sent'),
				detail: reason.count ? draftCount(locale, reason.count) : '',
				tone,
			};
		case 'review':
			return { text: t(locale, 'Waiting for your review'), detail: '', tone };
		case 'closed':
			return { text: t(locale, 'Closed'), detail: '', tone };
		case 'stage': {
			// Someone else's PR that GitHub would merge: the merge is its author's.
			const foreign = reason.pr.stage === 'ready' && !item.pr.mine;
			return {
				text: foreign ? t(locale, 'Waiting for author') : taskPRStageText(locale, reason.pr),
				detail: foreign ? taskPRStageText(locale, reason.pr) : '',
				tone: reason.pr.stage === 'ready' && item.pr.mine ? 'good' : tone,
			};
		}
	}
}
/** Who moves the PR now: the bot, the agent, or its author. */
export function QueueMark({ entry, size = 20 }: { entry: QueueEntry; size?: 20 | 28 }) {
	const { bots } = useBotDirectory(),
		{ reason, item, group } = entry;
	if (group === 'done')
		return (
			<span className={s.mark} data-size-px={size}>
				<PRStateGlyph pr={item.pr} size={14} />
			</span>
		);
	const live =
		reason.kind === 'agent' ||
		reason.kind === 'question' ||
		(reason.kind === 'bot' && reason.row.state === 'fixing');
	if (live)
		return (
			<span className={s.mark} data-size-px={size} data-agent>
				<Glyph name="generate" size={size === 28 ? 15 : 12} />
			</span>
		);
	if (reason.kind === 'bot') {
		const index = bots.findIndex((view) => view.bot.id === reason.row.bot);
		if (index >= 0) return <BotIcon bot={bots[index]!.bot} slot={index} size={size} />;
	}
	return (
		<span className={s.mark} data-size-px={size}>
			<Avatar login={item.pr.author} size={size === 28 ? 'xxl' : 'm'} />
		</span>
	);
}

/** spec/pull-requests-and-ci#pr-queue: a PR of the queue — who moves it, the title, why it is in this group, then `#N · author · repo`. */
export function PRQueueRow({
	entry,
	locale,
	now,
	repo,
	selected,
	open,
	menu,
}: {
	entry: QueueEntry;
	locale: Locale;
	now: number;
	repo: string;
	selected: boolean;
	open(): void;
	/** The PR's native menu: right-click, the ContextMenu key, `⇧F10`. */ menu(): void;
}) {
	const { item, group, reason } = entry,
		{ pr } = item,
		why = queueReason(locale, entry),
		done = group === 'done',
		at = (done && pr.closedAt) || pr.updatedAt;
	return (
		<button
			type="button"
			className={s.row}
			data-queue-pr={pr.number}
			data-queue-reason={reason.kind === 'bot' ? reviewGroups[reason.row.state] : reason.kind}
			data-done={done || undefined}
			aria-pressed={selected}
			title={`#${pr.number} · ${pr.title}`}
			onContextMenu={(event) => {
				event.preventDefault();
				menu();
			}}
			onKeyDown={(event) => {
				if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
					event.preventDefault();
					menu();
				}
			}}
			onClick={open}>
			<QueueMark entry={entry} />
			<span className={s.copy}>
				<span className={s.head}>
					<span className={s.title}>{pr.title}</span>
					{!done && <ChecksGlyph state={pr.checks} locale={locale} size={12} />}
				</span>
				{!done && (
					<span className={s.why} data-tone={why.tone}>
						<b>{why.text}</b>
						{why.detail && ` · ${why.detail}`}
					</span>
				)}
				<small className={s.meta}>
					<span>
						#{pr.number} · {done ? why.text : author(locale, pr)}
						{repo && ` · ${repo}`}
					</span>
					<time dateTime={at}>{relativeAge(locale, at, now)}</time>
				</small>
			</span>
		</button>
	);
}
export const queueGroupLabels = {
	needs: 'Needs you',
	progress: 'In progress',
	waiting: 'Waiting on others',
	drafts: 'Drafts',
	done: 'Done (PRs)',
} as const satisfies Record<PRQueueGroup, MessageKey>;
