import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { AgentTask, PRRef, PullRequestSummary } from '@brigadir/core';

// The row's live browser state comes from main; a server render has no main to ask.
vi.mock('./browser-live', () => ({ useBrowserLive: () => false }));
// The module reads the test hook for the attention flash on load.
vi.stubGlobal('window', { brigadir: {} });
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
