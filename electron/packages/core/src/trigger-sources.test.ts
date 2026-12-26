import { describe, it, expect } from 'vitest';
import {
	githubChanges,
	githubMatches,
	issueChanges,
	issueMiss,
	slackMatches,
	slackSignal,
} from './trigger-sources';
import type { PullRequestSummary } from './pull-requests';
const pr: PullRequestSummary = {
	number: 1,
	head: 'feature/foo',
	base: 'main',
	title: 'work',
	url: 'https://github.com/x/y/pull/1',
	author: 'Andy',
	state: 'DRAFT',
	headSha: 'a',
	checks: 'fail',

	comments: 0,
	waiting: false,
	mine: false,
	reviewDecision: null,
	reviewers: [],
	updatedAt: 'now',
	closedAt: null,
};
it('detects PR, CI and review edges, including different runs on the same head', () => {
	const first = githubChanges(undefined, pr);
	expect(first.events).toContain('PR opened');
	expect(githubChanges(first.point, pr).events).toEqual([]);
	const pending = githubChanges(first.point, { ...pr, checks: 'pending' });
	const second = githubChanges(pending.point, {
		...pr,
		headSha: 'b',
		recentComments: [{ id: 'one', at: 'now', bot: false, fromTask: false }],
		waiting: true,
		state: 'OPEN',
		merge: 'conflict',
		comments: 1,
		reviewDecision: 'CHANGES_REQUESTED',
	});
	expect(second.events).toEqual(
		expect.arrayContaining([
			'Ready for review',
			'Review requested from you',
			'New commits',
			'CI failed',
			'CI failed twice in a row',
			'Merge conflict',
			'Changes requested',
			'New PR comment',
		])
	);
	const passed = githubChanges(first.point, { ...pr, checks: 'pass' });
	expect(passed.events).toEqual(['CI passed']);
	expect(githubChanges(passed.point, pr).events).toEqual(['CI failed']);
	expect(githubChanges(first.point, { ...pr, state: 'MERGED' }).events).toEqual(['PR merged']);
	expect(githubChanges(first.point, { ...pr, state: 'CLOSED' }).events).toEqual(['PR closed']);
});
it('filters repositories, head branch patterns, people and task PRs, excluding bots', () => {
	const filters = {
		repo: 'x/y, x/z',
		branch: 'main, feature/*',
		authorMode: 'only',
		authors: 'alice, @andy',
		fromTasks: 'yes',
	};
	expect(githubMatches(filters, 'x/y', pr, true)).toBe(true);
	expect(githubMatches(filters, 'a/b', pr, true)).toBe(false);
	expect(githubMatches(filters, 'x/y', pr, false)).toBe(false);
	expect(githubMatches({ ...filters, authorMode: 'except' }, 'x/y', pr, true)).toBe(false);
	expect(githubMatches({ ...filters, branch: 'feat*bar' }, 'x/y', pr, true)).toBe(false);
	expect(githubMatches({}, 'x/y', { ...pr, botAuthor: true }, true)).toBe(false);
	expect(githubMatches({}, 'x/y', { ...pr, author: 'ci[bot]' }, true)).toBe(false);
});
it('matches normalized Slack messages and reactions, ignores app messages and deduplicates mention envelopes', () => {
	const event = {
		type: 'message',
		ts: '1.2',
		user: 'UA',
		channel: 'CA',
		channel_type: 'im',
		text: '<@UB> please CHECK',
	};
	const s = slackSignal({ event }, 'UB')!;
	expect(slackSignal({ event: { ...event, type: 'app_mention' } }, 'UB')?.key).toBe(s.key);
	expect(slackMatches('Direct message', {}, s)).toBe(true);
	expect(slackMatches('Bot mentioned', { channel: 'CA', people: 'UA,UC' }, s)).toBe(true);
	expect(slackMatches('Message contains', { phrase: 'check' }, s)).toBe(true);
	expect(slackMatches('Direct message', { people: 'UC' }, s)).toBe(false);
	expect(slackMatches('Bot mentioned', { channel: 'CB' }, s)).toBe(false);
	expect(slackSignal({ event: { ...event, bot_id: 'bot' } }, 'UB')).toBeNull();
	const r = slackSignal(
		{
			event_id: 'Ev',
			event: { type: 'reaction_added', user: 'UA', item: event, reaction: 'eyes' },
		},
		'UB'
	)!;
	expect(slackMatches('Reaction added', { emoji: ':eyes:' }, r)).toBe(true);
	expect(slackMatches('Reaction added', { emoji: 'smile' }, r)).toBe(false);
});

it('counts terminal rollups, including same-head reruns and consecutive failed heads', () => {
	const first = githubChanges(undefined, pr);
	const unchanged = githubChanges(first.point, { ...pr, updatedAt: 'later' });
	expect(unchanged.point.run).toBe(1);
	expect(unchanged.events).toEqual([]);
	const retry = githubChanges(unchanged.point, { ...pr, checks: 'pending' });
	const failed = githubChanges(retry.point, pr);
	expect(failed.point.run).toBe(2);
	expect(failed.events).toEqual(['CI failed', 'CI failed twice in a row']);
	const next = githubChanges(failed.point, { ...pr, headSha: 'b' });
	expect(next.events).toContain('CI failed twice in a row');
	const passed = githubChanges(next.point, { ...pr, headSha: 'b', checks: 'pass' });
	expect(passed.events).toEqual(['CI passed']);
	expect(githubChanges(passed.point, { ...pr, headSha: 'b' }).events).toEqual(['CI failed']);
});
it('ignores automated comments and retains a human comment in a mixed batch', () => {
	const { point } = githubChanges(undefined, pr);
	const human = { id: 'a', at: '1', bot: false, fromTask: false };
	const automated = [
		{ ...human, id: 'b', at: '2', bot: true },
		{ ...human, id: 'c', at: '3', fromTask: true },
	];
	expect(githubChanges(point, { ...pr, comments: 2, recentComments: automated }).events).toEqual(
		[]
	);
	expect(
		githubChanges(point, { ...pr, comments: 3, recentComments: [human, ...automated] }).events
	).toEqual(['New PR comment']);
});

describe('issue events (spec/bots#issue-events)', () => {
	const issue = (number: number, createdAt: string, labeled: [string, string][] = []) => ({
		number,
		title: 'Checkout',
		url: `https://github.com/x/y/issues/${number}`,
		author: 'ann',
		createdAt,
		text: '',
		labels: labeled.map(([name]) => name),
		labeled: labeled.map(([name, at]) => ({ name, at })),
	});
	it('takes the first read as the start and then fires each event once, by GitHub time', () => {
		const old = [issue(1, '2026-12-01T10:00:00Z', [['bug', '2026-12-01T10:00:05Z']])];
		const first = issueChanges('x/y', undefined, old);
		expect(first.changes).toEqual([]);
		// A label of the same second as the last event known, and a new issue.
		const now = [
			issue(2, '2026-12-01T11:00:00Z'),
			issue(1, '2026-12-01T10:00:00Z', [
				['bug', '2026-12-01T10:00:05Z'],
				['agent', '2026-12-01T10:00:05Z'],
			]),
		];
		const second = issueChanges('x/y', first.baseline, now);
		expect(second.changes.map((x) => [x.issue.number, x.event, x.label])).toEqual([
			[1, 'Issue labeled', 'agent'],
			[2, 'Issue opened', undefined],
		]);
		expect(issueChanges('x/y', second.baseline, now).changes).toEqual([]);
		expect(
			issueChanges('x/y', issueChanges('x/y', undefined, []).baseline, now).changes
		).toHaveLength(4);
		// The newest issue was closed: what is left is not new again.
		expect(issueChanges('x/y', second.baseline, old).changes).toEqual([]);
		expect(issueChanges('x/y', second.baseline, old).baseline.cursor).toBe('2026-12-01T11:00:00Z');
	});
	it('names the filter that turns an issue away', () => {
		const by = (author: string, botAuthor = false) => ({ author, botAuthor });
		expect(issueMiss({ label: 'agent, bug' }, 'x/y', by('ann'), ['Bug'])).toBeNull();
		expect(issueMiss({ label: 'agent' }, 'x/y', by('ann'), ['bug'])).toBe('label');
		expect(issueMiss({ repo: 'z' }, 'x/y', by('ann'), [])).toBe('repo');
		expect(issueMiss({ authorMode: 'except', authors: '@ann' }, 'x/y', by('ann'), [])).toBe(
			'author'
		);
		expect(issueMiss({}, 'x/y', by('sentry', true), [])).toBe('bot');
		expect(
			issueMiss({ authorMode: 'only', authors: 'sentry' }, 'x/y', by('sentry', true), [])
		).toBeNull();
	});
});
