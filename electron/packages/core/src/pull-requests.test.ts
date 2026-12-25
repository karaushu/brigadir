import { describe, expect, it } from 'vitest';
import {
	agentCommentSignature,
	agentReviewLists,
	branchPR,
	commitsSince,
	isPRAgentReview,
	isPRPostedComment,
	postedCommentLimit,
	type PRDraft,
	type PRPostedComment,
	fitPatch,
	keepsBranch,
	locateSummaryItem,
	mergeAllowed,
	mergeBlock,
	mergeControlState,
	chapterFiles,
	parsePRSummary,
	summaryChecks,
	summaryMarks,
	summarySpotKey,
	summarySpots,
	parsePRVerdictHint,
	mergeProposals,
	parsePRProposals,
	proposalOf,
	threadsForAuthor,
	type PRThread,
	type PullRequestSummary,
} from './pull-requests';
const file = (name: string, lines: number) =>
	`diff --git a/${name} b/${name}\n--- a/${name}\n+++ b/${name}\n@@ -1 +1,${lines} @@\n${Array.from({ length: lines }, (_, index) => `+line ${index}`).join('\n')}\n`;
it('finds the pull request of a branch: the open one, else the newest, never a fork’s (spec/git#branch-picker)', () => {
	const pr = (number: number, state: 'OPEN' | 'DRAFT' | 'MERGED' | 'CLOSED', fork?: true) => ({
		number,
		state,
		head: 'feat/cart',
		...(fork ? { fork } : {}),
	});
	expect(branchPR([pr(3, 'MERGED'), pr(7, 'CLOSED'), pr(5, 'DRAFT')], 'feat/cart')?.number).toBe(5);
	expect(branchPR([pr(3, 'CLOSED'), pr(7, 'MERGED')], 'feat/cart')?.number).toBe(7);
	expect(branchPR([pr(9, 'OPEN', true)], 'feat/cart')).toBeNull();
	expect(branchPR([pr(3, 'OPEN')], 'cart')).toBeNull();
});
it('fits a large patch by file instead of dropping it (spec/agents-and-providers#adapter-launch)', () => {
	const small = file('a.ts', 3),
		patch = small + file('b.ts', 2000) + file('c.ts', 2000);
	expect(fitPatch(patch, 1e6)).toBe(patch);
	const fitted = fitPatch(patch, 4000);
	expect(fitted.length).toBeLessThan(4200);
	expect(fitted.startsWith(small)).toBe(true);
	for (const name of ['b.ts', 'c.ts']) expect(fitted).toContain(`diff --git a/${name} b/${name}\n`);
	expect(fitted).toMatch(/\+line \d+\n… \d+ more lines of this file trimmed\n/);
});

it('names the files left out when the budget is too small even for their headers', () => {
	const patch = Array.from({ length: 50 }, (_, index) => file(`f${index}.ts`, 20)).join(''),
		fitted = fitPatch(patch, 3000);
	expect(fitted.length).toBeLessThan(4500);
	expect(fitted).toMatch(/Omitted from this patch to fit the budget \(\d+ files/);
	const names = /: (.*)\n$/.exec(fitted)![1]!.split(', ');
	for (const name of names) expect(fitted).not.toContain(`diff --git a/${name} b/`);
});

describe('keepsBranch', () => {
	it('keeps main, master, stage and staging whatever the case, and lets feature branches go', () => {
		for (const name of ['main', 'master', 'stage', 'staging', 'Main', ' staging '])
			expect(keepsBranch(name)).toBe(true);
		for (const name of ['feat/stage', 'main-fix', 'staging2', 'fix/master'])
			expect(keepsBranch(name)).toBe(false);
	});
});

describe('the review summary (spec/appearance#evolution-redesign)', () => {
	it('reads the headline, what to check and the minutes; an older answer still parses', () => {
		const files = ['src/a.ts', 'src/b.ts'];
		const value = parsePRSummary(
			JSON.stringify({
				headline: 'Locks the toggle\nsecond line',
				done: [{ path: 'a.ts', start: 2, end: 4, text: 'adds the check' }],
				watch: [],
				check: ['A web build', ' ', 7],
				minutes: 9.6,
			}),
			files
		);
		expect(value).toEqual({
			headline: 'Locks the toggle second line',
			done: [{ path: 'src/a.ts', start: 2, end: 4, text: 'adds the check' }],
			watch: [],
			check: ['A web build'],
			minutes: 10,
		});
		expect(parsePRSummary(JSON.stringify({ done: [], watch: [] }), files)).toMatchObject({
			headline: '',
			check: [],
			minutes: null,
		});
	});
	it('reads the parts: known files only, each in one part (spec/pull-requests-and-ci#pr-chapters)', () => {
		const files = ['src/a.ts', 'src/b.ts', 'x/en.json', 'y/en.json'];
		const value = parsePRSummary(
			JSON.stringify({
				chapters: [
					{
						title: ' The model ',
						why: 'Adds\n a field',
						files: ['b.ts', 'src/b.ts', 'gone.ts', 'en.json'],
					},
					{ title: 'The screen', files: ['src/b.ts', 'src/a.ts'] },
					{ title: '', files: ['x/en.json'] },
					{ title: 'Nothing known', files: ['gone.ts'] },
				],
			}),
			files
		);
		expect(value.chapters).toEqual([
			{ title: 'The model', why: 'Adds a field', files: ['src/b.ts'] },
			{ title: 'The screen', why: '', files: ['src/a.ts'] },
		]);
		const listed = files.map((path) => ({ path }));
		expect(
			chapterFiles(listed, value.chapters).map(({ chapter, files }) => [
				chapter?.title ?? null,
				files.map((file) => file.path),
			])
		).toEqual([
			['The model', ['src/b.ts']],
			['The screen', ['src/a.ts']],
			[null, ['x/en.json', 'y/en.json']],
		]);
		expect(chapterFiles(listed, undefined)).toEqual([{ chapter: null, files: listed }]);
		expect(chapterFiles([], value.chapters)).toEqual([]);
	});
	it('reads «what to check» on a line as well as a plain sentence (spec/appearance#evolution-redesign)', () => {
		const value = parsePRSummary(
			JSON.stringify({
				done: [],
				watch: [],
				check: [{ path: 'b.ts', start: 7, text: 'the web build' }, 'a case', { text: ' ' }],
			}),
			['src/a.ts', 'src/b.ts']
		);
		expect(value.check).toEqual([
			{ path: 'src/b.ts', start: 7, end: 7, text: 'the web build' },
			'a case',
		]);
	});
	it('places an item without a path by the first file:line of its text that names one file of the PR (spec/appearance#evolution-redesign)', () => {
		const files = ['src/index.tsx', 'src/enums/Partners.ts', 'a/en.json', 'b/en.json'];
		expect(locateSummaryItem('Check index.tsx:110 on web.', files)).toEqual({
			path: 'src/index.tsx',
			start: 110,
			end: 110,
			text: 'Check index.tsx:110 on web.',
		});
		expect(locateSummaryItem('enums/Partners.ts:12–14 lowercases', files)).toMatchObject({
			path: 'src/enums/Partners.ts',
			start: 12,
			end: 14,
		});
		// Two files share the name: no guess; the next reference still counts.
		expect(locateSummaryItem('en.json:3 and Partners.ts:4-2', files)).toMatchObject({
			path: 'src/enums/Partners.ts',
			start: 4,
			end: 4,
		});
		expect(locateSummaryItem('A partner named in another case.', files).path).toBeNull();
		expect(locateSummaryItem('other.ts:5 is not in the PR', files).path).toBeNull();
		const item = { path: 'src/index.tsx', start: 3, end: 3, text: 'a.ts:9' };
		expect(locateSummaryItem(item, files)).toBe(item);
	});
	it('gives each file its risks ⚠ and things to check ✓ in the order of the summary (spec/appearance#evolution-redesign)', () => {
		const files = ['src/index.tsx', 'src/uk.json', 'src/x.ts'];
		const summary = {
			watch: [
				{ path: 'src/index.tsx', start: 110, end: 110, text: 'bare alert' },
				{ path: null, start: null, end: null, text: 'uk.json:4 is long' },
				{ path: null, start: null, end: null, text: 'no place' },
				{ path: 'src/gone.ts', start: 1, end: 1, text: 'not a file of the PR' },
			],
			check: [
				'A web build of index.tsx:12.',
				{ path: 'src/index.tsx', start: 9, end: 9, text: 'the toggle' },
				'by hand',
			],
		};
		const marks = summaryMarks(summary, files);
		expect([...marks.keys()]).toEqual(['src/index.tsx', 'src/uk.json']);
		expect(marks.get('src/index.tsx')!.risks.map((item) => item.text)).toEqual(['bare alert']);
		expect(marks.get('src/index.tsx')!.checks.map((item) => item.start)).toEqual([12, 9]);
		expect(marks.get('src/uk.json')).toEqual({
			risks: [{ path: 'src/uk.json', start: 4, end: 4, text: 'uk.json:4 is long' }],
			checks: [],
		});
		expect(summaryChecks(summary, files).map((item) => item.path)).toEqual([
			'src/index.tsx',
			'src/index.tsx',
			null,
		]);
		expect(summaryMarks({ watch: [] }, files).size).toBe(0);
	});
	it('gives a file the markers of its risks and checks with a line, without dismissed ones (spec/appearance#evolution-redesign)', () => {
		const files = ['src/index.tsx', 'src/uk.json'];
		const summary = {
			headSha: 'h1',
			watch: [
				{ path: 'src/index.tsx', start: 110, end: 112, text: 'bare alert' },
				{ path: 'src/index.tsx', start: null, end: null, text: 'no line' },
				{ path: null, start: null, end: null, text: 'index.tsx:45 lowercases' },
				{ path: 'src/uk.json', start: 4, end: 4, text: 'long text' },
			],
			check: [
				'A web build: index.tsx:9.',
				'by hand',
				{ path: 'src/index.tsx', start: 7, end: 3, text: 'odd end' },
			],
		};
		const spots = summarySpots(summary, files, 'src/index.tsx');
		expect(spots.map(({ key, kind, start, end }) => [key, kind, start, end])).toEqual([
			['h1:risk:0', 'risk', 110, 112],
			['h1:risk:2', 'risk', 45, 45],
			['h1:check:0', 'check', 9, 9],
			['h1:check:2', 'check', 7, 7],
		]);
		expect(spots[0]).toMatchObject({ path: 'src/index.tsx', text: 'bare alert' });
		const dismissed = {
			[summarySpotKey('h1', 'risk', 0)]: true as const,
			'h0:check:0': true as const,
		};
		expect(
			summarySpots(summary, files, 'src/index.tsx', dismissed).map((spot) => spot.key)
		).toEqual(['h1:risk:2', 'h1:check:0', 'h1:check:2']);
		expect(summarySpots(summary, files, 'src/other.ts')).toEqual([]);
	});
	it('counts the commits after the head of the summary; a head no longer in the PR is unknown', () => {
		const commits = [{ sha: 'a' }, { sha: 'b' }, { sha: 'c' }];
		expect(commitsSince(commits, 'a')).toEqual(['b', 'c']);
		expect(commitsSince(commits, 'c')).toEqual([]);
		expect(commitsSince(commits, 'x')).toBeNull();
	});
	it('takes a verdict hint only as one of the decisions of GitHub, with a reason', () => {
		expect(parsePRVerdictHint('{"event":"REQUEST_CHANGES","reason":"a bug"}')).toEqual({
			event: 'REQUEST_CHANGES',
			reason: 'a bug',
		});
		expect(parsePRVerdictHint('{"event":"AGENT","reason":"x"}')).toBeNull();
		expect(parsePRVerdictHint('no json')).toBeNull();
	});
});
it('tells the review modal what its merge control stands for (spec/appearance#evolution-redesign)', () => {
	const pr = (patch: Record<string, unknown> = {}, state = 'OPEN') =>
		({
			summary: { state, reviewDecision: 'APPROVED' },
			mergeState: 'CLEAN',
			mergeable: 'MERGEABLE',
			canMerge: true,
			checks: [],
			canPush: true,
			crossRepository: false,
			...patch,
		}) as never;
	expect(mergeControlState(pr(), true)).toBe('ready');
	expect(mergeControlState(pr({}, 'MERGED'), true)).toBe('merged');
	expect(mergeControlState(pr({}, 'CLOSED'), true)).toBe('closed');
	expect(mergeControlState(pr({}, 'DRAFT'), true)).toBe('blocked');
	const conflict = { mergeState: 'DIRTY', mergeable: 'CONFLICTING' };
	expect(mergeControlState(pr(conflict), true)).toBe('conflicts');
	// Nobody here can resolve it — no way in, no push or a fork: «Merge PR…» stays off with its reason.
	expect(mergeControlState(pr(conflict), false)).toBe('blocked');
	expect(mergeControlState(pr({ ...conflict, canPush: false }), true)).toBe('blocked');
	expect(mergeControlState(pr({ ...conflict, crossRepository: true }), true)).toBe('blocked');
	expect(
		mergeControlState(
			pr({ mergeState: 'BLOCKED', summary: { state: 'OPEN', reviewDecision: 'REVIEW_REQUIRED' } }),
			true
		)
	).toBe('blocked');
});
it('merges at every state GitHub merges at, and blocks for failed checks only when GitHub does too (spec/pull-requests-and-ci#merge, spec/pull-requests-and-ci#merge-card)', () => {
	for (const state of ['CLEAN', 'HAS_HOOKS', 'UNSTABLE']) expect(mergeAllowed(state)).toBe(true);
	for (const state of ['BLOCKED', 'BEHIND', 'DIRTY', 'DRAFT', 'UNKNOWN', 'clean', ''])
		expect(mergeAllowed(state)).toBe(false);
	const failed = [{ state: 'fail' as const }],
		pr = (patch: Record<string, unknown> = {}) =>
			({
				summary: { state: 'OPEN', reviewDecision: 'APPROVED' },
				mergeState: 'UNSTABLE',
				mergeable: 'MERGEABLE',
				canMerge: true,
				checks: [],
				...patch,
			}) as never;
	// UNSTABLE: checks that are not required failed or still run — GitHub merges it, so «Merge PR…» is on.
	expect(mergeBlock(pr({ checks: failed }))).toBeNull();
	expect(mergeBlock(pr({ checks: [{ state: 'pending' }] }))).toBeNull();
	expect(mergeBlock(pr({ mergeState: 'HAS_HOOKS' }))).toBeNull();
	expect(mergeControlState(pr({ checks: failed }), true)).toBe('ready');
	// A required check that failed keeps it BLOCKED, and the reason is the checks.
	expect(mergeBlock(pr({ mergeState: 'BLOCKED', checks: failed }))).toBe('checks');
	expect(mergeBlock(pr({ mergeState: 'BLOCKED' }))).toBe('blocked');
	// The other blocks still come first.
	expect(mergeBlock(pr({ canMerge: false }))).toBe('permission');
	expect(mergeBlock(pr({ summary: { state: 'DRAFT', reviewDecision: null } }))).toBe('draft');
	expect(mergeBlock(pr({ mergeState: 'DIRTY', mergeable: 'CONFLICTING', checks: failed }))).toBe(
		'conflicts'
	);
});

describe('the agent’s comments in the PR (spec/pull-requests-and-ci#review-posting, #review-deck)', () => {
	const posted = (patch: Partial<PRPostedComment> = {}): PRPostedComment => ({
		id: 'p1',
		path: 'src/a.ts',
		side: 'RIGHT',
		line: 4,
		startLine: null,
		body: 'Null check is missing',
		url: 'https://github.com/o/r/pull/7#discussion_r1',
		commitId: 'abcdef1',
		at: '2026-12-01T10:00:00.000Z',
		taskId: 'task-1',
		by: 'agent',
		...patch,
	});
	const draft = (patch: Record<string, unknown> = {}): PRDraft => ({
		id: 'd1',
		path: 'src/b.ts',
		side: 'RIGHT',
		line: 9,
		startLine: null,
		body: 'Maybe rename',
		createdAt: '2026-12-01T10:00:00.000Z',
		replyTo: null,
		fromAgent: true,
		taskId: 'task-1',
		...patch,
	});
	it('keeps the last 200 and signs with the agent review line', () => {
		expect(postedCommentLimit).toBe(200);
		expect(agentCommentSignature).toBe('— agent review (Brigadir)');
	});
	it('reads a posted comment of either author, and refuses a broken one', () => {
		expect(isPRPostedComment(posted())).toBe(true);
		expect(
			isPRPostedComment(posted({ by: 'person', url: null, commitId: null, taskId: null }))
		).toBe(true);
		expect(isPRPostedComment(posted({ by: 'bot' as never }))).toBe(false);
		expect(isPRPostedComment(posted({ side: 'MIDDLE' as never }))).toBe(false);
		expect(isPRPostedComment(posted({ line: 1.5 }))).toBe(false);
		expect(isPRPostedComment({ ...posted(), at: undefined })).toBe(false);
		expect(isPRPostedComment(null)).toBe(false);
	});
	it('reads the watch state: a task, a hex head or null, a switch', () => {
		expect(isPRAgentReview({ taskId: 't', head: null, watch: false })).toBe(true);
		expect(isPRAgentReview({ taskId: 't', head: 'abcdef1234', watch: true })).toBe(true);
		expect(isPRAgentReview({ taskId: '', head: null, watch: false })).toBe(false);
		expect(isPRAgentReview({ taskId: 't', head: 'main', watch: false })).toBe(false);
		expect(isPRAgentReview({ taskId: 't', head: 'abc', watch: false })).toBe(false);
		expect(isPRAgentReview({ taskId: 't', head: null, watch: 'yes' })).toBe(false);
	});
	it('lists the task’s comments in the PR newest first, without another task’s', () => {
		const lists = agentReviewLists(
			{
				drafts: [],
				posted: [
					posted({ id: 'old', at: '2026-12-01T09:00:00.000Z' }),
					posted({ id: 'other', taskId: 'task-2', at: '2026-12-01T12:00:00.000Z' }),
					posted({ id: 'new', at: '2026-12-01T11:00:00.000Z', by: 'person', url: null }),
					{ broken: true } as never,
				],
			},
			'task-1'
		);
		expect(lists.posted.map((item) => item.id)).toEqual(['new', 'old']);
	});
	it('waiting: only the agent drafts of that task that are not replies, newest first', () => {
		const lists = agentReviewLists(
			{
				drafts: [
					draft({ id: 'a', createdAt: '2026-12-01T09:00:00.000Z' }),
					draft({ id: 'b', createdAt: '2026-12-01T11:00:00.000Z' }),
					draft({ id: 'mine', fromAgent: undefined, taskId: undefined }),
					draft({ id: 'other', taskId: 'task-2' }),
					draft({ id: 'reply', replyTo: 42 }),
				],
			},
			'task-1'
		);
		expect(lists.waiting.map((item) => item.id)).toEqual(['b', 'a']);
		expect(lists.posted).toEqual([]);
	});
});

describe('suggestions on the threads of an own PR (spec/pull-requests-and-ci#pr-proposals)', () => {
	const thread = (id: string, authors: string[], resolved = false) =>
			({
				id,
				resolved,
				comments: authors.map((author, index) => ({ id: `${id}-${index}`, author })),
			}) as unknown as PRThread,
		summary = { mine: true, state: 'OPEN', author: 'me' } as PullRequestSummary,
		threads = [thread('a', ['olena']), thread('b', ['ihor'])],
		at = '2026-01-01T00:00:00.000Z';
	it('a thread waits for the author until the author answers', () => {
		const all = [
			...threads,
			thread('answered', ['olena', 'me']),
			thread('again', ['olena', 'me', 'olena']),
			thread('note', ['me']),
			thread('done', ['olena'], true),
		];
		expect(threadsForAuthor({ summary, threads: all }).map((item) => item.id)).toEqual([
			'a',
			'b',
			'again',
			'note',
		]);
		expect(threadsForAuthor({ summary: { ...summary, mine: false }, threads: all })).toEqual([]);
		expect(threadsForAuthor({ summary: { ...summary, state: 'MERGED' }, threads: all })).toEqual(
			[]
		);
	});
	it('reads an answer by the thread numbers and drops what names none', () => {
		const items = parsePRProposals(
			`Here: ${JSON.stringify({
				threads: [
					{ n: 2, kind: 'reply', reply: 'It is a comma.' },
					{ n: 1, kind: 'change', text: ' Stream it. ', reply: 'Will do.' },
					{ n: 1, kind: 'reply', text: 'twice' },
					{ n: 7, kind: 'change', text: 'nowhere' },
					{ n: 2 },
				],
			})}`,
			threads,
			at
		);
		expect(items).toEqual([
			{
				threadId: 'b',
				commentId: 'b-0',
				kind: 'reply',
				text: 'It is a comma.',
				reply: 'It is a comma.',
				at,
			},
			{
				threadId: 'a',
				commentId: 'a-0',
				kind: 'change',
				text: 'Stream it.',
				reply: 'Will do.',
				at,
			},
		]);
		expect(parsePRProposals('I cannot.', threads, at)).toEqual([]);
	});
	it('a new comment or a new head makes a suggestion old', () => {
		const [first] = parsePRProposals('{"threads":[{"n":1,"text":"x"}]}', threads, at),
			[second] = parsePRProposals('{"threads":[{"n":2,"text":"y"}]}', threads, at),
			both = mergeProposals(mergeProposals(null, 'h1', [first!]), 'h1', [second!]);
		expect(proposalOf(both, 'h1', threads[0]!)?.text).toBe('x');
		expect(proposalOf(both, 'h1', thread('a', ['olena', 'olena']))).toBeNull();
		expect(proposalOf(both, 'h2', threads[0]!)).toBeNull();
		expect(mergeProposals(both, 'h2', [first!]).items).toHaveLength(1);
	});
});
