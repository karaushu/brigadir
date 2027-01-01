import {
	matterOutcomeText,
	reviewGroups,
	t,
	type BotCase,
	type BotCaseGroup,
	type Locale,
	type MessageKey,
	type Project,
	type botCases,
} from '@brigadir/core';
import { reviewReason } from './review-reason';
import { statusLabels } from './task-line';
import type { QueueTone } from './ui/QueueRow';

export type CaseGroups = ReturnType<typeof botCases>;
export const caseGroupLabels = {
	needs: 'Needs you',
	progress: 'In progress',
	waiting: 'Waiting on others',
	done: 'Done (PRs)',
} as const satisfies Record<BotCaseGroup, MessageKey>;

function requestReason(request: Extract<BotCase, { kind: 'request' }>['request']): MessageKey {
	if (request.kind === 'question') return 'Has a question';
	if (request.kind === 'proposal') return 'Asks to start a task';
	if (request.kind === 'trigger') {
		if (request.blocked) return request.blocked;
		if (request.reason === 'approval')
			return request.message ? 'Asks to post a message' : 'Asks to start a task';
		return request.reason === 'missed'
			? 'Missed run'
			: request.reason === 'stopped'
				? 'Stopped after failures'
				: 'Access lost';
	}
	return 'Needs you';
}
/** spec/bots#cases: why the case stands in its group, in words and its colour. */
export function caseReason(locale: Locale, item: BotCase): { text: string; tone: QueueTone } {
	const tone: QueueTone =
		item.group === 'needs' ? 'you' : item.group === 'progress' ? 'live' : 'quiet';
	switch (item.kind) {
		case 'request':
			return { text: t(locale, requestReason(item.request)), tone };
		case 'review':
			return {
				text: reviewReason(locale, item.row),
				tone: item.row.state === 'ready' && reviewGroups.ready === item.group ? 'good' : tone,
			};
		case 'task':
			return { text: t(locale, statusLabels[item.task.status]), tone };
		case 'joint':
			return { text: t(locale, 'Bots are talking'), tone };
		case 'post':
			return { text: t(locale, 'Posted a message'), tone };
		case 'matter':
			return {
				text:
					item.group === 'done'
						? matterOutcomeText(locale, item.matter.card)
						: t(locale, 'With the coordinator'),
				tone,
			};
	}
}
/** A task's case knows its project by id, a request and a PR by name. */
export const caseProject = (item: BotCase, projects: readonly Project[]) =>
	projects.find((project) => project.id === item.project)?.name ?? item.project ?? '';
