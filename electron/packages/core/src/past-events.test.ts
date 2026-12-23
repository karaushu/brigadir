import { expect, it } from 'vitest';
import { heardMiss, isHeardEvent, isTriggerCommand, type HeardEvent } from './index';

// spec/bots#past-events
const heard = (more: Partial<HeardEvent> = {}, branch = 'release/4'): HeardEvent => ({
	key: 'k',
	at: '2020-01-01T00:00:00.000Z',
	project: 'p',
	pr: {
		repo: 'acme/choice',
		number: 7,
		url: 'https://github.com/a/b/pull/7',
		author: 'ann',
		branch,
	},
	...more,
});
it('judges a recorded pull request by the filters being edited, not by the one that turned it away', () => {
	const miss = (filters: object, event = heard()) => heardMiss('github', filters, event);
	expect(miss({}, heard({ miss: 'branch' }))).toBeNull();
	expect(miss({ branch: 'release/*' })).toBeNull();
	expect(miss({ branch: 'release/*' }, heard({}, 'docs/a'))).toBe('branch');
	expect(miss({ authors: 'ann', authorMode: 'except' })).toBe('author');
	expect(miss({ repo: 'acme/other' })).toBe('repo');
	expect(miss({ fromTasks: 'yes' })).toBe('fromTasks');
	expect(miss({ fromTasks: 'yes' }, heard({ fromTask: true }))).toBeNull();
	// A bot's PR stays out whatever the filters.
	expect(miss({}, heard({ miss: 'bot' }))).toBe('bot');
	const { pr: _, ...local } = heard({ tags: ['idea'], list: 'Home' });
	expect(heardMiss('brigadir', { tag: '#Idea' }, local)).toBeNull();
	expect(heardMiss('brigadir', { list: 'Work' }, local)).toBe('list');
});
it('accepts records with and without a filter, and only well-formed requests', () => {
	expect(isHeardEvent(heard())).toBe(true);
	expect(isHeardEvent(heard({ miss: 'author' }))).toBe(true);
	expect(isHeardEvent({ ...heard(), miss: 'x' })).toBe(false);
	expect(isHeardEvent({ ...heard(), tags: 'idea' })).toBe(false);
	const past = {
		kind: 'trigger',
		id: 'scout',
		op: 'past',
		listensTo: 'github',
		event: 'CI failed',
	};
	expect(isTriggerCommand({ ...past, filters: { branch: 'dev' } })).toBe(true);
	expect(isTriggerCommand({ ...past, filters: { branch: 1 } })).toBe(false);
	expect(isTriggerCommand({ ...past, listensTo: 'slack', filters: {} })).toBe(false);
});
