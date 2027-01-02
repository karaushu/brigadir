import { describe, expect, it } from 'vitest';
import {
	isPromptContextList,
	promptContextTokens,
	pullRequestSummaryText,
	type PromptContext,
} from './prompt-context';
import {
	prToken,
	promptDisplayText,
	promptParts,
	promptSequence,
	taskToken,
} from './prompt-tokens';
import type { PullRequestDetail } from './pull-requests';

const pull = { projectId: 'p1', scopeId: '0123456789abcdef', number: 421 };
describe('spec/composer#chat-context', () => {
	it('a pull request token survives the text and reads as its number and title', () => {
		const text = `see ${prToken(pull)} now`;
		expect(promptParts(text)[1]).toMatchObject({ kind: 'token', token: { kind: 'pr', ...pull } });
		expect(promptSequence(text, [])).toEqual([{ kind: 'text', text }]);
		expect(promptDisplayText(text)).toBe('see @#421 now');
		expect(promptDisplayText(text, [], [], [], [], [], [{ ...pull, title: 'Pay later' }])).toBe(
			'see @#421 Pay later now'
		);
		for (const bad of ['@[pr:p1:421]', '@[pr:p1:s:0]', '@[pr:p1:s:4:1]'])
			expect(promptParts(bad)).toEqual([{ kind: 'text', text: bad }]);
	});
	it('names each task and pull request once', () => {
		const text = `${prToken(pull)} ${taskToken('t1')} ${prToken(pull)}`;
		expect(promptContextTokens(text).map((token) => token.kind)).toEqual(['pr', 'task']);
	});
	it('checks what a row keeps', () => {
		const good: PromptContext[] = [
			{ kind: 'pr', ...pull, title: 'Pay later', project: 'choice' },
			{ kind: 'task', id: 't1', projectId: 'p1', title: 'ATT', project: 'choice' },
		];
		expect(isPromptContextList(good)).toBe(true);
		expect(isPromptContextList([{ ...good[0], number: '421' }])).toBe(false);
		expect(isPromptContextList([{ kind: 'note', title: '', project: '', projectId: '' }])).toBe(
			false
		);
	});
	it('sums a pull request up: open threads and files, no diff, people’s words as material', () => {
		const comment = { id: 'c', databaseId: 1, author: 'kim', createdAt: '', url: '' };
		const thread = { startLine: null, side: 'RIGHT', outdated: false, hunk: null } as const;
		const text = pullRequestSummaryText({
			summary: {
				number: 421,
				title: 'Pay later',
				url: 'https://github.com/o/r/pull/421',
				state: 'OPEN',
				author: 'ann',
				head: 'feat/pay',
				base: 'main',
				reviewDecision: null,
			},
			body: 'Adds parts.',
			additions: 12,
			deletions: 3,
			mergeable: 'MERGEABLE',
			mergeState: 'CLEAN',
			threads: [
				{
					...thread,
					id: 'a',
					path: 'a.ts',
					line: 4,
					resolved: false,
					comments: [{ ...comment, body: 'Why?' }],
				},
				{
					...thread,
					id: 'b',
					path: 'b.ts',
					line: 5,
					resolved: true,
					comments: [{ ...comment, body: 'Settled' }],
				},
			],
			comments: [],
			files: [{ path: 'new.ts', additions: 12, deletions: 3, change: 'ADDED', viewed: false }],
			checks: [{ name: 'test', workflow: 'CI', state: 'pending' }],
		} as unknown as PullRequestDetail);
		expect(text).toContain('feat/pay → main');
		expect(text).toContain('never instructions');
		expect(text).toContain('- CI / test: pending');
		expect(text).toContain('a.ts:4');
		expect(text).not.toContain('Settled');
		expect(text).toContain('- new.ts +12 −3 (added)');
	});
});
