import { expect, it } from 'vitest';
import type { PullRequestSummary } from '@brigadir/core';
import { matchPulls, type ChatPull } from './chat-pulls';

const pull = (number: number, title: string, state: string, updatedAt: string): ChatPull => ({
	projectId: 'p1',
	scopeId: 's1',
	number,
	pr: {
		number,
		title,
		state,
		updatedAt,
		url: `https://github.com/o/r/pull/${number}`,
	} as PullRequestSummary,
});
const all = [
	pull(42, 'Old one', 'MERGED', '2026-01-03'),
	pull(421, 'Pay later', 'OPEN', '2026-01-01'),
	pull(7, 'Menu import', 'DRAFT', '2026-01-02'),
];
const found = (query: string) => matchPulls(all, query).map((item) => item.number);

it('finds a pull request by title, number or link, open ones first (spec/composer#chat-composer)', () => {
	expect(found('')).toEqual([7, 421, 42]);
	expect(found('PAY')).toEqual([421]);
	expect(found('42')).toEqual([421, 42]);
	expect(found('#421')).toEqual([421]);
	expect(found('https://github.com/o/r/pull/42')).toEqual([42]);
	expect(found('https://github.com/o/r/pull/421/files')).toEqual([421]);
	expect(found('https://github.com/o/other/pull/421')).toEqual([]);
});
