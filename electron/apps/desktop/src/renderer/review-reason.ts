import {
	findingCount,
	reviewerCount,
	t,
	type Locale,
	type MessageKey,
	type ReviewerRow as Row,
} from '@brigadir/core';

/** spec/bots#pr-reviewer-home: what a watched PR waits for, in words. */
export function reviewReason(locale: Locale, row: Row) {
	const l = (k: MessageKey) => t(locale, k);
	switch (row.state) {
		case 'ready':
			return (
				l('Ready for you') + (row.pr.ownChanges ? ' · ' + l('Review your change request') : '')
			);
		case 'waiting':
			return l('Waiting for you');
		case 'drafts':
			return reviewerCount(locale, 'drafts', row.drafts);
		case 'call':
			return l('Your call');
		case 'request':
			return l('Request changes');
		case 'timeout':
			return reviewerCount(locale, 'timeout', row.days);
		case 'budget':
			return l('Budget reached');
		case 'failed':
			return l('Review failed');
		case 'offer':
			return l('Open the review');
		case 'covered':
			return l('Watched by {bot}').replace('{bot}', row.watcher ?? row.name);
		case 'queued':
			return l('Queued');
		case 'reviewing':
		case 'checking':
			return l(
				row.state === 'checking' ? 'Checking fixes · Round {n}' : 'Reviewing · Round {n}'
			).replace('{n}', (row.rounds + 1).toLocaleString(locale));
		case 'fixing':
			return l('Agent fixing') + ' · ' + findingCount(locale, row.open);
		case 'author':
			return l('Waiting for author');
		case 'ci':
			return l('CI running');
		case 'checks':
			return l('Checks failed');
		case 'conflict':
			return l('Merge conflict');
		case 'draft':
			return l('Draft');
		case 'paused':
			return l('Paused');
		case 'merged':
			return l('Merged');
		case 'closed':
			return l('Closed');
		case 'reviewed':
			return l('Reviewed by you');
		case 'stopped':
			return l('Stopped');
	}
}
