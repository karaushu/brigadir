/**
 * spec/pull-requests-and-ci#pr-queue: how the queue reads — a group's name and why a PR stands in it. Shared by the computer's
 * lists and the phone (spec/remote-access-and-mobile#phone-prs), so it draws nothing.
 */
import {
	draftCount,
	findingCount,
	isPRAgent,
	t,
	taskPRStageText,
	type Locale,
	type MessageKey,
	type PRQueueEntry,
	type PRQueueGroup,
} from '@brigadir/core';
import { reviewReason } from './review-reason';
import type { QueueTone } from './ui/QueueRow';

/** spec/pull-requests-and-ci#pr-queue «Why»: the reason in words and its colour. */
export function queueReason(
	locale: Locale,
	{ group, reason, item }: PRQueueEntry
): { text: string; detail: string; tone: QueueTone } {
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
export const queueGroupLabels = {
	needs: 'Needs you',
	progress: 'In progress',
	waiting: 'Waiting on others',
	later: 'Not now',
	drafts: 'Drafts',
	done: 'Done (PRs)',
} as const satisfies Record<PRQueueGroup, MessageKey>;
