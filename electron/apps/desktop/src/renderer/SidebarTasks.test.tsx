import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { AgentTask, PRRef, PullRequestSummary } from '@brigadir/core';

// The row's live browser state comes from main; a server render has no main to ask.
vi.mock('./browser-live', () => ({ useBrowserLive: () => false }));
// The module reads the test hook for the attention flash on load.
vi.stubGlobal('window', { brigadir: {} });
// spec/sidebar#pr-line «Mark completed»: the row's button calls the same completion as the board; catch its props to click it.
const hoisted = vi.hoisted(() => ({
	complete: vi.fn(async (_task: unknown) => {}),
	toastError: vi.fn((_text: string) => {}),
	buttons: [] as Record<string, unknown>[],
}));
vi.mock('./Archive', () => ({ completeTask: hoisted.complete }));
vi.mock('./ui/Toast', async (load) => ({
	...(await load<typeof import('./ui/Toast')>()),
	toastError: hoisted.toastError,
}));
vi.mock('./ui/Controls', async (load) => {
	const actual = await load<typeof import('./ui/Controls')>();
	const { createElement } = await import('react');
	return {
		...actual,
		IconButton: (props: Parameters<typeof actual.IconButton>[0]) => {
			hoisted.buttons.push(props as Record<string, unknown>);
			return createElement(actual.IconButton, props);
		},
	};
});
const { TaskRow } = await import('./SidebarTasks');
const { setTaskPRs, useTaskPRs } = await import('./task-pr');
const { useWorkspace } = await import('./store');

const summary = (extra: Partial<PullRequestSummary> = {}): PullRequestSummary => ({
	number: 503,
	title: 'Cart: totals',
	url: 'https://github.com/acme/shop/pull/503',
	state: 'OPEN',
	author: 'me',
	mine: true,
	waiting: false,
	head: 'brigadir/cart',
	base: 'main',
	updatedAt: '2026-12-10T00:00:00Z',
	closedAt: null,
	reviewDecision: null,
	reviewers: [],
	comments: 0,
	checks: 'pass',
	merge: 'clean',
	...extra,
});
const ref = (pr: PullRequestSummary): PRRef => ({
	number: pr.number,
	url: pr.url,
	title: pr.title,
	state: 'OPEN',
	head: pr.head,
	base: pr.base,
});
const task = (extra: Partial<AgentTask> = {}): AgentTask => ({
	id: 't1',
	projectId: 'p1',
	title: 'Cart totals',
	status: 'done',
	taskTree: { branch: 'brigadir/cart', worktree: true },
	pullRequests: { root: ref(summary()) },
	...extra,
});
/** A server render reads a zustand store through its initial state object: copy the current state into it first. */
const row = (item: AgentTask, preview = false) => {
	Object.assign(useWorkspace.getInitialState(), useWorkspace.getState());
	Object.assign(useTaskPRs.getInitialState(), useTaskPRs.getState());
	return renderToStaticMarkup(
		<TaskRow task={item} onMenu={() => {}} onOpen={() => {}} preview={preview} />
	);
};

beforeEach(() => {
	hoisted.buttons.length = 0;
	hoisted.complete.mockClear();
	hoisted.toastError.mockClear();
	useWorkspace.setState((state) => ({ appearance: { ...state.appearance, locale: 'en' } }));
	useTaskPRs.setState({ byTask: new Map() });
});

describe('TaskRow PR line (spec/sidebar#pr-line)', () => {
	it('a done task with a stage draws the stage glyph and the PR line; the tree line drops its #N', () => {
		const item = task();
		setTaskPRs([item], [{ projectId: 'p1', pr: summary({ checks: 'fail' }) }]);
		const html = row(item);
		expect(html).toMatch(/data-status="done"[^>]*data-pr-stage="failed"/);
		expect(html).toMatch(/data-pr-stage="failed"[^>]*><svg data-glyph="pr-branch"/);
		expect(html).toContain('aria-label="Done"');
		expect(html).toMatch(/data-task-pr-line="503"[^>]*data-stage="failed"/);
		expect(html).toContain('Checks failed');
		expect(html).toContain('data-checks="fail"');
		expect(html).toContain('title="PR #503 · Cart: totals · Checks failed"');
		expect(html).toContain('data-task-tree');
		expect(html).not.toMatch(/data-task-pr="/);
	});
	it('a working task keeps its own glyph but still shows the PR line', () => {
		const item = task({ status: 'working' });
		setTaskPRs([item], [{ projectId: 'p1', pr: summary({ checks: 'pending' }) }]);
		const html = row(item);
		expect(html).not.toContain('data-pr-stage');
		expect(html).toMatch(/data-status="working"[^>]*><svg data-glyph="agent-run"/);
		expect(html).toMatch(/data-task-pr-line="503"[^>]*data-stage="checks"/);
		expect(html).toContain('data-checks="pending"');
		expect(html).not.toMatch(/data-task-pr="/);
	});
	it('a merged PR has no checks glyph', () => {
		const item = task();
		setTaskPRs([item], [{ projectId: 'p1', pr: summary({ state: 'MERGED', checks: 'pass' }) }]);
		const html = row(item);
		expect(html).toMatch(/data-pr-stage="merged"[^>]*><svg data-glyph="pr-merged"/);
		expect(html).toContain('Merged');
		expect(html).not.toContain('data-checks=');
	});
	it('no list, no line: the tree line keeps #N of the open PR and the glyph stays the idle tick', () => {
		const html = row(task());
		expect(html).not.toContain('data-task-pr-line');
		expect(html).not.toContain('data-pr-stage');
		expect(html).toMatch(/data-task-pr="503"/);
	});
	it('the intro’s sample reads no PR line even when the store holds one', () => {
		const item = task();
		setTaskPRs([item], [{ projectId: 'p1', pr: summary() }]);
		const html = row(item, true);
		expect(html).not.toContain('data-task-pr-line');
		expect(html).toMatch(/data-task-pr="503"/);
	});
});

describe('TaskRow PR age (spec/sidebar#pr-line «Age»)', () => {
	const day = 24 * 60 * 60 * 1000;
	it('ends the PR line with the age once the PR is a day old', () => {
		const item = task();
		const opened = new Date(Date.now() - 3 * day - 60_000).toISOString();
		setTaskPRs([item], [{ projectId: 'p1', pr: summary({ createdAt: opened }) }]);
		const html = row(item);
		expect(html).toMatch(/data-task-pr-line="503"[^]*data-task-pr-age="true">3 d</);
	});
	it('counts a merged PR from its merge', () => {
		const item = task();
		setTaskPRs(
			[item],
			[
				{
					projectId: 'p1',
					pr: summary({
						state: 'MERGED',
						createdAt: new Date(Date.now() - 10 * day).toISOString(),
						closedAt: new Date(Date.now() - 2 * day - 60_000).toISOString(),
					}),
				},
			]
		);
		expect(row(item)).toMatch(/data-task-pr-age="true">2 d</);
	});
	it('has no age for a PR younger than a day, or when the list does not say', () => {
		const item = task();
		setTaskPRs(
			[item],
			[
				{
					projectId: 'p1',
					pr: summary({ createdAt: new Date(Date.now() - day + 60_000).toISOString() }),
				},
			]
		);
		expect(row(item)).toContain('data-task-pr-line');
		expect(row(item)).not.toContain('data-task-pr-age');
		setTaskPRs([item], [{ projectId: 'p1', pr: summary() }]);
		expect(row(item)).not.toContain('data-task-pr-age');
	});
});

describe('TaskRow «Mark completed» (spec/sidebar#pr-line)', () => {
	const merged = () => summary({ state: 'MERGED', closedAt: '2026-12-10T00:00:00Z' });
	const completeButtons = () => hoisted.buttons.filter((props) => 'data-task-complete' in props);
	it('a done task whose PR is merged has the button beside the row and a slot in the title line', () => {
		const item = task();
		setTaskPRs([item], [{ projectId: 'p1', pr: merged() }]);
		const html = row(item);
		expect(html).toMatch(/^<div[^>]*data-completable="true"><button[^>]*data-sidebar-task="t1"/);
		expect(html).toMatch(/data-task-complete="true"/);
		expect(html).toContain('aria-label="Mark completed"');
		expect(html).toMatch(/<svg data-glyph="check-pass"/);
		// The slot sits inside the row button's title line, the button outside it.
		const rowButton = html.slice(html.indexOf('<button'), html.indexOf('</button>'));
		expect(rowButton).toContain('aria-hidden="true"></span>');
		expect(rowButton).not.toContain('data-task-complete');
		expect(completeButtons()).toHaveLength(1);
	});
	it('a click marks the task completed; a failure says so in a toast', async () => {
		const item = task();
		setTaskPRs([item], [{ projectId: 'p1', pr: merged() }]);
		row(item);
		const click = completeButtons()[0]!.onClick as () => void;
		click();
		expect(hoisted.complete).toHaveBeenCalledTimes(1);
		expect(hoisted.complete).toHaveBeenCalledWith(item);
		await Promise.resolve();
		expect(hoisted.toastError).not.toHaveBeenCalled();
		hoisted.complete.mockRejectedValueOnce(new Error('disk'));
		click();
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(hoisted.toastError).toHaveBeenCalledWith('Could not complete the task.');
	});
	it('no button for a merged PR on a task that is not done, in the intro sample, or for a PR not merged', () => {
		const cases: [AgentTask, PullRequestSummary, boolean][] = [
			[task({ status: 'interrupted' }), merged(), false],
			[task({ status: 'working' }), merged(), false],
			[task(), merged(), true],
			[task(), summary(), false],
			[task(), summary({ state: 'DRAFT' }), false],
		];
		for (const [item, pr, preview] of cases) {
			hoisted.buttons.length = 0;
			setTaskPRs([item], [{ projectId: 'p1', pr }]);
			const html = row(item, preview);
			expect(html).not.toContain('data-completable');
			expect(html).not.toContain('data-task-complete');
			expect(completeButtons()).toHaveLength(0);
			expect(html.startsWith('<button')).toBe(true);
		}
	});
});
