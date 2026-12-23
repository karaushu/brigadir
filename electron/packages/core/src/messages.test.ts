import { describe, expect, it } from 'vitest';
import {
	agentRequestCount,
	botCount,
	handedCount,
	locationCount,
	newCommitCount,
	riskyCount,
	selectLocale,
	subordinateCount,
	tabCount,
	taskCount,
	workflowsAwaiting,
} from './messages';
describe('Ukrainian messages', () => {
	it.each([
		[1, '1 вкладка', '1 запит'],
		[3, '3 вкладки', '3 запити'],
		[12, '12 вкладок', '12 запитів'],
		[1.5, '1,5 вкладки', '1,5 запиту'],
	] as const)('counts %s tabs and requests', (count, tabs, requests) => {
		expect(tabCount('uk', count)).toBe(tabs);
		expect(agentRequestCount('uk', count)).toBe(requests);
	});
	it.each([
		[1, '1 тригер', '1 подія'],
		[2, '2 тригери', '2 події'],
		[5, '5 тригерів', '5 подій'],
		[1.5, '1,5 тригера', '1,5 події'],
	] as const)('counts %s triggers and events', (count, triggers, events) => {
		expect(botCount('uk', 'trigger', count)).toBe(triggers);
		expect(botCount('uk', 'event', count)).toBe(events);
	});
	it.each([
		[1, '1 місце'],
		[3, '3 місця'],
		[11, '11 місць'],
		[22, '22 місця'],
		[1.5, '1,5 місця'],
	])('counts %s code locations', (count, expected) => {
		expect(locationCount('uk', count as number)).toBe(expected);
	});
	it.each([
		[1, '1 задача'],
		[2, '2 задачі'],
		[5, '5 задач'],
		[21, '21 задача'],
		[1.5, '1,5 задачі'],
	])('formats %s with the correct plural', (count, expected) => {
		expect(taskCount('uk', count as number)).toBe(expected);
	});
	it.each([
		['uk', 1, '1 підлеглий'],
		['uk', 2, '2 підлеглі'],
		['uk', 5, '5 підлеглих'],
		['uk', 11, '11 підлеглих'],
		['uk', 21, '21 підлеглий'],
		['uk', 22, '22 підлеглі'],
		['uk', 25, '25 підлеглих'],
		['en', 1, '1 subordinate'],
		['en', 2, '2 subordinates'],
	] as const)('counts %s subordinates: %s', (locale, count, expected) => {
		expect(subordinateCount(locale, count)).toBe(expected);
	});
	it('uses the system language with an English fallback', () => {
		expect(selectLocale('uk-UA')).toBe('uk');
		expect(selectLocale('fr-FR')).toBe('en');
	});
});

describe('the review counts (spec/appearance#evolution-redesign, four uk forms)', () => {
	it.each([
		[1, '1 ризикове місце', '1 новий коміт'],
		[2, '2 ризикові місця', '2 нові коміти'],
		[5, '5 ризикових місць', '5 нових комітів'],
		[11, '11 ризикових місць', '11 нових комітів'],
		[21, '21 ризикове місце', '21 новий коміт'],
		[22, '22 ризикові місця', '22 нові коміти'],
	])('%i', (count, risky, commits) => {
		expect(riskyCount('uk', count)).toBe(risky);
		expect(newCommitCount('uk', count)).toBe(commits);
	});
	it('names comments and threads handed to the agent together', () => {
		expect(handedCount('en', 2, 1)).toBe('2 comments and 1 thread');
		expect(handedCount('uk', 2, 5)).toBe('2 коментарі й 5 тредів');
		expect(handedCount('en', 4, 0)).toBe('4 comments');
		expect(riskyCount('en', 1)).toBe('1 risky spot');
		expect(newCommitCount('en', 2)).toBe('2 new commits');
	});
});

describe('workflows awaiting approval (spec/pull-requests-and-ci#approve-workflows, four uk forms)', () => {
	it.each([
		['en', 1, '1 workflow awaiting approval'],
		['en', 2, '2 workflows awaiting approval'],
		['uk', 1, '1 workflow чекає на схвалення'],
		['uk', 2, '2 workflow чекають на схвалення'],
		['uk', 5, '5 workflow чекають на схвалення'],
		['uk', 11, '11 workflow чекають на схвалення'],
		['uk', 21, '21 workflow чекає на схвалення'],
		['uk', 22, '22 workflow чекають на схвалення'],
	] as const)('%s %i', (locale, count, expected) => {
		expect(workflowsAwaiting(locale, count)).toBe(expected);
	});
});
