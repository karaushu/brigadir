import { it, expect } from 'vitest';
import { githubChanges, githubMatches, slackMatches, slackSignal } from './trigger-sources';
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
	expect(slackMatches('Message contains…', { phrase: 'check' }, s)).toBe(true);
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
