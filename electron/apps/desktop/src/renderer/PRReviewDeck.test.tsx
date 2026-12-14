import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
	emptyReviewDraft,
	type AgentTask,
	type PRDraft,
	type PRPostedComment,
	type PRReviewDraft,
	type PullRequestDetail,
} from '@brigadir/core';
import { PRReviewDeck } from './PRReviewDeck';
import { prReviewStore } from './pr-review';

// A server render reads a zustand store's initial state (React's server snapshot): the hook reads the seeded store as it is now.
vi.mock('./pr-review', async (original) => {
	const actual = await original<typeof import('./pr-review')>();
	return {
		...actual,
		usePRReview: (...args: Parameters<typeof actual.usePRReview>) => ({
			...actual.prReviewStore(...args).getState(),
			actions: {},
		}),
	};
});

// spec/pull-requests-and-ci#review-deck: the PR row of a review task's chat, from the PR's store (a server render runs no effects).
let seq = 0;
/** Each test gets its own task, so the shared PR stores do not leak between tests. */
const reviewTask = (): AgentTask =>
	({
		id: `task-${++seq}`,
		projectId: 'p1',
		title: 'Review #7 · Cart',
		status: 'done',
		provider: 'claude',
		prReview: { scopeId: 's1', number: 7, mode: 'review', base: 'main', repo: '.' },
	}) as AgentTask;
const posted = (taskId: string, patch: Partial<PRPostedComment> = {}): PRPostedComment => ({
	id: 'p1',
	path: 'src/a.ts',
	side: 'RIGHT',
	line: 9,
	startLine: null,
	body: 'Null check is missing\nSecond line',
	url: 'https://github.com/o/r/pull/7#discussion_r1',
	commitId: 'abcdef1',
	at: '2026-12-01T10:00:00.000Z',
	taskId,
	by: 'agent',
	...patch,
});
const draft = (taskId: string, patch: Record<string, unknown> = {}): PRDraft => ({
	id: 'd1',
	path: 'src/b.ts',
	side: 'RIGHT',
	line: 3,
	startLine: null,
	body: 'Rename this',
	createdAt: '2026-12-01T10:00:00.000Z',
	replyTo: null,
	fromAgent: true,
	taskId,
	...patch,
});
function render(
	review: Partial<PRReviewDraft>,
	options: { open?: boolean; state?: string; locale?: 'en' | 'uk'; disabled?: boolean } = {},
	task = reviewTask()
) {
	const store = prReviewStore(task, { scopeId: 's1', number: 7 });
	store.setState({
		review: { ...emptyReviewDraft(), ...review },
		detail: options.state
			? ({
					summary: { state: options.state, url: 'https://github.com/o/r/pull/7' },
				} as unknown as PullRequestDetail)
			: null,
	});
	const html = renderToStaticMarkup(
		<PRReviewDeck
			task={task}
			locale={options.locale ?? 'en'}
			disabled={options.disabled ?? false}
			{...(options.open === undefined ? {} : { open: options.open })}
		/>
	);
	return { html, doc: markup(html), task };
}
/**
 * The tests run in Node without a DOM: a small reader of the static markup. Deck sections and rows never nest in this component,
 * so a section is `<section …>…</section>` and a row `<li …>…</li>`.
 */
type Part = { open: string; inner: string };
const decode = (text: string) =>
	text
		.replace(/&#x27;/g, "'")
		.replace(/&quot;/g, '"')
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&amp;/g, '&');
const textOf = (part: Part | null | undefined) =>
	part
		? decode(part.inner.replace(/<[^>]+>/g, ' '))
				.replace(/\s+/g, ' ')
				.trim()
		: '';
const attr = (part: Part | null | undefined, name: string) => {
	const found = part && new RegExp(`\\s${name}="([^"]*)"`).exec(part.open);
	return found
		? decode(found[1]!)
		: part && new RegExp(`\\s${name}(\\s|>|=)`).test(part.open)
			? ''
			: null;
};
const all = (html: string, tag: string, where = '') =>
	[...html.matchAll(new RegExp(`(<${tag}\\b[^>]*${where}[^>]*>)([\\s\\S]*?)</${tag}>`, 'g'))].map(
		(match): Part => ({ open: match[1]!, inner: match[2]! })
	);
function markup(html: string) {
	return {
		row: () =>
			all(html, 'section', 'data-pr-review-deck').flatMap((part) => all(part.inner, 'li'))[0]!,
		list: (name: string) =>
			all(html, 'section', `data-pr-review-list="${name}"`).flatMap((part) =>
				all(part.inner, 'li')
			),
		hasList: (name?: string) =>
			html.includes(name ? `data-pr-review-list="${name}"` : 'data-pr-review-list'),
		fill: () => all(html, 'div', 'data-deck-fill')[0] ?? null,
		buttons: () => all(html, 'button').map(textOf),
		switch: () => all(html, 'button', 'role="switch"')[0]!,
	};
}
const switchOf = (doc: ReturnType<typeof markup>) => doc.switch();

describe('PRReviewDeck', () => {
	it('with nothing yet: `PR #N` · `no comments yet`, the switch off, no Continue review, no lists', () => {
		const { doc } = render({});
		const row = doc.row();
		expect(textOf(row)).toContain('PR #7');
		expect(textOf(row)).toContain('no comments yet');
		expect(attr(switchOf(doc), 'aria-checked')).toBe('false');
		expect(attr(switchOf(doc), 'aria-label')).toBe('Watch new commits');
		expect(attr(switchOf(doc), 'disabled')).toBeNull();
		expect(attr(row, 'data-tone')).toBeNull();
		expect(doc.buttons()).not.toContain('Continue review');
		expect(doc.hasList()).toBe(false);
	});
	it('open with nothing: one muted line `No comments yet`', () => {
		const { doc } = render({}, { open: true });
		expect(doc.hasList()).toBe(false);
		expect(textOf(doc.fill())).toBe('No comments yet');
	});
	it('counts the task’s comments in the PR and its drafts that wait; drafts waiting tone the row amber and offer Continue review', () => {
		const task = reviewTask();
		const { doc } = render(
			{
				posted: [posted(task.id), posted('other-task', { id: 'p2' })],
				drafts: [
					draft(task.id),
					draft(task.id, { id: 'd2', createdAt: '2026-12-01T11:00:00.000Z' }),
					draft('other-task', { id: 'd3' }),
					draft(task.id, { id: 'mine', fromAgent: undefined }),
					draft(task.id, { id: 'reply', replyTo: 12 }),
				],
			},
			{},
			task
		);
		const row = doc.row();
		expect(textOf(row)).toContain('1 in the PR · 2 for you');
		expect(attr(row, 'data-tone')).toBe('amber');
		expect(doc.buttons()).toContain('Continue review');
	});
	it('only comments in the PR: no amber, no Continue review', () => {
		const task = reviewTask();
		const { doc } = render({ posted: [posted(task.id)] }, {}, task);
		const row = doc.row();
		expect(textOf(row)).toContain('1 in the PR');
		expect(textOf(row)).not.toContain('for you');
		expect(attr(row, 'data-tone')).toBeNull();
		expect(doc.buttons()).not.toContain('Continue review');
	});
	it('open: `In the PR · N` and `For you · N`, newest first, with path:line and the first line', () => {
		const task = reviewTask();
		const { doc } = render(
			{
				posted: [
					posted(task.id, { id: 'old', at: '2026-12-01T09:00:00.000Z', path: 'old.ts' }),
					posted(task.id, {
						id: 'new',
						at: '2026-12-01T12:00:00.000Z',
						path: 'new.ts',
						line: 9,
						startLine: 7,
						by: 'person',
						url: null,
					}),
				],
				drafts: [draft(task.id)],
			},
			{ open: true },
			task
		);
		const inPR = doc.list('posted');
		expect(inPR).toHaveLength(2);
		expect(textOf(inPR[0])).toContain('In the PR · 2');
		expect(textOf(inPR[0])).toContain('new.ts:7-9');
		expect(textOf(inPR[0])).toContain('Null check is missing');
		expect(textOf(inPR[0])).not.toContain('Second line');
		expect(inPR[0]!.inner).toContain('title="sent by you"');
		expect(textOf(inPR[1])).toContain('old.ts:9');
		expect(inPR[1]!.inner).toContain('title="from the agent"');
		const waiting = doc.list('waiting');
		expect(waiting).toHaveLength(1);
		expect(textOf(waiting[0])).toContain('For you · 1');
		expect(textOf(waiting[0])).toContain('src/b.ts:3');
		expect(textOf(waiting[0])).toContain('Rename this');
		expect(textOf(doc.fill())).not.toContain('No comments yet');
	});
	it('an empty list is left out when the other has rows', () => {
		const task = reviewTask();
		const { doc } = render({ drafts: [draft(task.id)] }, { open: true }, task);
		expect(doc.hasList('posted')).toBe(false);
		expect(doc.hasList('waiting')).toBe(true);
	});
	it('the switch is on only while this task owns the watch with it on', () => {
		const task = reviewTask();
		expect(
			attr(
				switchOf(
					render({ agentReview: { taskId: task.id, head: null, watch: true } }, {}, task).doc
				),
				'aria-checked'
			)
		).toBe('true');
		expect(
			attr(
				switchOf(render({ agentReview: { taskId: 'another', head: null, watch: true } }).doc),
				'aria-checked'
			)
		).toBe('false');
		const off = reviewTask();
		expect(
			attr(
				switchOf(
					render({ agentReview: { taskId: off.id, head: null, watch: false } }, {}, off).doc
				),
				'aria-checked'
			)
		).toBe('false');
	});
	it.each([
		['MERGED', 'merged'],
		['CLOSED', 'closed'],
	])('a %s PR reads `%s` with its counts; its switch is off and inactive', (state, word) => {
		const task = reviewTask();
		const { doc } = render(
			{ posted: [posted(task.id)], agentReview: { taskId: task.id, head: null, watch: true } },
			{ state },
			task
		);
		const row = doc.row();
		expect(textOf(row)).toContain(`${word} · 1 in the PR`);
		expect(attr(switchOf(doc), 'aria-checked')).toBe('false');
		expect(attr(switchOf(doc), 'disabled')).not.toBeNull();
	});
	it('a disabled deck makes the switch inactive', () => {
		expect(attr(switchOf(render({}, { disabled: true }).doc), 'disabled')).not.toBeNull();
	});
	it('reads in Ukrainian', () => {
		const task = reviewTask();
		const { doc } = render(
			{ posted: [posted(task.id)], drafts: [draft(task.id)] },
			{ locale: 'uk', open: true },
			task
		);
		const row = doc.row();
		expect(textOf(row)).toContain('1 у PR · 1 для тебе');
		expect(attr(switchOf(doc), 'aria-label')).toBe('Стежити за новими комітами');
		expect(textOf(doc.list('posted')[0])).toContain('У PR · 1');
		expect(textOf(doc.list('waiting')[0])).toContain('Для тебе · 1');
		expect(textOf(render({}, { locale: 'uk' }).doc.row())).toContain('коментарів ще немає');
	});
});
