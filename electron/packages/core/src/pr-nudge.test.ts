import { expect, it } from 'vitest';
import { isNudgeAsk, nudgeAnswer, nudgeMatch, nudgeWho } from './pr-nudge';
import type { SlackMember } from './slack-mentions';

const member = (id: string, ...names: string[]): SlackMember => ({
	id,
	handle: names[0]!,
	name: names[0]!,
	names: names.map((name) => name.toLowerCase()),
});
it('reminds the asked reviewers of your PR, else the author (spec/pull-requests-and-ci#pr-nudge)', () => {
	const reviewers = [
		{ login: 'olena', state: 'REQUESTED' as const },
		{ login: 'ihor', state: 'CHANGES_REQUESTED' as const },
		{ login: 'max', state: 'APPROVED' as const },
	];
	expect(nudgeWho({ mine: true, author: 'me', reviewers })).toEqual({
		role: 'reviewer',
		logins: ['olena'],
	});
	expect(nudgeWho({ mine: true, author: 'me', reviewers: reviewers.slice(1) }).logins).toEqual([
		'ihor',
	]);
	expect(nudgeWho({ mine: false, author: 'max', reviewers })).toEqual({
		role: 'author',
		logins: ['max'],
	});
});
it('picks a person only when one fits', () => {
	const people = [
		member('U1', 'olena.k', 'Olena Kovalenko'),
		member('U2', 'ihor'),
		member('U3', 'Ihor'),
	];
	expect(nudgeMatch('Olena-Kovalenko', people)?.id).toBe('U1');
	expect(nudgeMatch('ihor', people)).toBeNull();
	expect(nudgeMatch('nobody', people)).toBeNull();
});
it('keeps the link in the message', () => {
	const url = 'https://github.com/a/b/pull/1';
	expect(nudgeAnswer('"Глянь, будь ласка"', url)).toBe(`Глянь, будь ласка\n${url}`);
	expect(nudgeAnswer(`Глянь ${url}`, url)).toBe(`Глянь ${url}`);
	expect(nudgeAnswer('  ', url)).toBeNull();
	expect(
		isNudgeAsk({
			title: 'x',
			number: 1,
			url,
			days: 2,
			why: '',
			role: 'author',
			person: 'Ihor',
			before: null,
		})
	).toBe(true);
	expect(
		isNudgeAsk({
			title: 'x',
			number: 1,
			url: 'file:///x',
			days: 2,
			why: '',
			role: 'author',
			person: 'Ihor',
			before: null,
		})
	).toBe(false);
});
