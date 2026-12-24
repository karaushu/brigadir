import { reviewGroups, type Locale, type PRQueueEntry } from '@brigadir/core';
import type { BoardPR } from './ProjectPRs';
import { useBotDirectory } from './bots-data';
import { Avatar } from './ui/Avatar';
import { Glyph } from './ui/Glyph';
import { author, ChecksGlyph } from './ui/PRRow';
import { PRStateGlyph } from './ui/PRGlyphs';
import { BotIcon } from './ui/ProjectIcon';
import { QueueRow } from './ui/QueueRow';
import { queueReason } from './pr-queue-view';
import s from './PRQueueRow.module.css';

export type QueueEntry = PRQueueEntry<BoardPR>;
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
		<QueueRow
			data-queue-pr={pr.number}
			data-queue-reason={reason.kind === 'bot' ? reviewGroups[reason.row.state] : reason.kind}
			mark={<QueueMark entry={entry} />}
			title={pr.title}
			hint={`#${pr.number} · ${pr.title}`}
			trail={!done && <ChecksGlyph state={pr.checks} locale={locale} size={12} />}
			why={done ? undefined : why}
			meta={
				<>
					#{pr.number} · {done ? why.text : author(locale, pr)}
					{repo && ` · ${repo}`}
				</>
			}
			at={at}
			now={now}
			locale={locale}
			done={done}
			selected={selected}
			open={open}
			menu={menu}
		/>
	);
}
