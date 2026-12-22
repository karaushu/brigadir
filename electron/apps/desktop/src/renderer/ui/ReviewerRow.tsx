import { useRef, useState } from 'react';
import {
	commentCount,
	draftCount,
	relativeAge,
	reviewerCount,
	reviewGroups,
	supervisesReview,
	t,
	type SupervisionAction,
	type ReviewerRow as Row,
	type Locale,
	type MessageKey,
} from '@brigadir/core';
import { Button, IconButton } from './Controls';
import { MenuItem, MenuPopover } from './Popover';
import { Glyph } from './Glyph';
import { PRRow } from './PRRow';
import { toastError } from './Toast';
import { useWorkspace } from '../store';
import { openTaskPR } from '../task-state';
import { openReview } from '../pr-review';
import { reviewReason } from '../review-reason';
import s from './ReviewerRow.module.css';
import app from '../App.module.css';

export function ReviewerRow({
	row,
	locale,
	owner,
}: {
	row: Row;
	locale: Locale;
	owner?: string | undefined;
}) {
	const [expanded, expand] = useState(false),
		[menu, show] = useState(false),
		anchor = useRef<HTMLButtonElement>(null);
	const { state, pr, task } = row,
		group = reviewGroups[state],
		needs = group === 'needs',
		canChange = supervisesReview(state);
	const l = (k: MessageKey) => t(locale, k);
	const run = (op: SupervisionAction['op']) =>
		void window.brigadir
			.botAction({
				kind: 'review',
				id: row.bot,
				repo: row.repo,
				number: pr.number,
				head: pr.headSha ?? '',
				op,
			})
			.catch(() => toastError(l('Could not answer the request.')));
	const visit = (modal = false) => {
		if (!task) return;
		const store = useWorkspace.getState(),
			review = store.workspace?.tasks.find(
				(x) => x.id === task.id && x.projectId === task.projectId
			);
		const target = { scopeId: row.scopeId, number: pr.number };
		if (review) openTaskPR(review, target);
		store.selectTask(task.projectId, task.id);
		if (modal) openReview(task, target);
	};
	const round = l('Round {n} of {max}')
		.replace(
			'{n}',
			(row.rounds + Number(state === 'checking' || state === 'reviewing')).toLocaleString(locale)
		)
		.replace('{max}', row.limit.toLocaleString(locale));
	const evidence =
		state === 'ready'
			? [
					row.fixed ? reviewerCount(locale, 'fixed', row.fixed) : '',
					pr.checks === 'pass'
						? l('Checks passed')
						: pr.checks === 'none'
							? l('No checks')
							: l('CI running'),
					l('No conflicts'),
				]
					.filter(Boolean)
					.join(' · ')
			: state === 'call'
				? round + ' · ' + reviewerCount(locale, 'open', row.open)
				: '';
	const openButton = task && <Button onClick={() => visit()}>{l('Open the review')}</Button>;
	return (
		<div className={s.item} data-needs={needs} data-menu={menu}>
			<PRRow
				pr={pr}
				locale={locale}
				selected={false}
				expanded={expanded}
				query=""
				repo={[owner, row.repo.split('/').at(-1)].filter(Boolean).join(' · ')}
				reason={<strong>{reviewReason(locale, row)}</strong>}
				detail={evidence && <small>{evidence}</small>}
				open={() => expand(!expanded)}
				menu={async () => {
					if (canChange) show(true);
				}}
			/>
			{(canChange || state === 'covered') && (
				<div className={s.hover} data-size="s">
					{(!needs || state === 'call' || state === 'timeout') && openButton}
					{canChange && (
						<IconButton ref={anchor} label={l('More')} onClick={() => show(true)}>
							<Glyph name="more" size={14} />
						</IconButton>
					)}
					<MenuPopover
						open={menu}
						onClose={() => show(false)}
						anchor={anchor}
						label={pr.title}
						locale={locale}>
						<MenuItem onSelect={() => run(state === 'paused' ? 'resume' : 'pause')}>
							{l(state === 'paused' ? 'Resume reviews' : 'Pause reviews')}
						</MenuItem>
						<MenuItem onSelect={() => run('stop')}>{l('Stop watching')}</MenuItem>
					</MenuPopover>
				</div>
			)}
			{needs && (
				<div className={s.actions} data-size="s">
					{state === 'ready' && (
						<Button onClick={() => void window.brigadir.openWebLink(pr.url)}>{l('Open PR')}</Button>
					)}
					{['drafts', 'request'].includes(state) && (
						<Button onClick={() => visit(true)}>
							{l(state === 'request' ? 'Request changes' : 'Continue review')}
						</Button>
					)}
					{['failed', 'call', 'timeout'].includes(state) && (
						<>
							<Button onClick={() => run(state === 'timeout' ? 'keep' : 'again')}>
								{l(state === 'timeout' ? 'Keep watching' : 'Review again')}
							</Button>
							<Button onClick={() => run('stop')}>{l('Stop watching')}</Button>
						</>
					)}
					{!['call', 'timeout'].includes(state) && openButton}
					{state === 'offer' && (
						<Button onClick={() => run('follow')}>
							{l('Let {bot} follow').replace('{bot}', row.name)}
						</Button>
					)}
				</div>
			)}
			<div className={app.projectDisclosure} data-open={expanded} inert={!expanded}>
				<div>
					<div className={s.detail}>
						<span>
							{['@' + pr.author, row.reviewed?.slice(0, 7), round].filter(Boolean).join(' · ')}
						</span>
						<span>
							{[
								reviewerCount(locale, 'open', row.open),
								commentCount(locale, row.comments),
								draftCount(locale, row.drafts),
								relativeAge(locale, row.at),
							].join(' · ')}
						</span>
						<div data-size="s">
							{(!needs || ['call', 'timeout'].includes(state)) && openButton}
							{state === 'ready' && (
								<Button onClick={() => run('claim')}>{l('I’ll review it')}</Button>
							)}
						</div>
					</div>
				</div>
			</div>
		</div>
	);
}
