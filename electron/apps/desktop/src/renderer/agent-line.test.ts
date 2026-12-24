import { describe, expect, it } from 'vitest';
import type { AgentTask, PermissionRequest, UserQuestion } from '@brigadir/core';
import { agentLineView, hasAgentLine, shortPermission, shortQuestion } from './agent-line';

const task = (over: Partial<AgentTask> = {}) =>
	({ status: 'working', transport: 'gui', ...over }) as unknown as AgentTask;
const question = (over: Partial<UserQuestion> = {}): UserQuestion => ({
	id: 'q',
	question: 'How to round the discount?',
	header: '',
	options: [
		{ label: 'To a cent', description: '' },
		{ label: 'To a dollar', description: '' },
	],
	allowsFreeText: true,
	allowsMultiple: false,
	...over,
});
const permission = (tool: Partial<PermissionRequest['tool']> = {}) =>
	({
		id: 'p',
		tool: { id: 't', title: 'Run pnpm test', category: 'execute', input: 'pnpm test', ...tool },
		options: [{ id: 'a', name: 'Allow', kind: 'allow_once' }],
	}) as unknown as PermissionRequest;
const none = { permissions: [], questions: [], proposals: [] };
const idle = { running: false, unread: false };

describe('the agent line (spec/task-window-workspace#agent-line)', () => {
	it('answers one short request in place', () => {
		const q = question(),
			p = permission();
		expect(agentLineView('en', task(), { ...none, questions: [q] }, idle)).toEqual({
			kind: 'question',
			question: q,
		});
		expect(agentLineView('en', task(), { ...none, permissions: [p] }, idle)).toEqual({
			kind: 'permission',
			request: p,
		});
	});
	it('leaves several requests, and one that needs room, to their cards', () => {
		const view = agentLineView(
			'uk',
			task(),
			{ ...none, questions: [question(), question({ id: 'q2' })] },
			idle
		);
		expect(view).toEqual({ kind: 'requests', count: 2, text: 'Потрібен ти · 2 запити' });
		expect(agentLineView('en', task(), { ...none, proposals: [{}] }, idle).kind).toBe('requests');
		// The CLI answers in its own terminal or on the cards.
		expect(
			agentLineView(
				'en',
				task({ transport: 'terminal' }),
				{ ...none, questions: [question()] },
				idle
			).kind
		).toBe('requests');
		expect(shortQuestion(question({ allowsMultiple: true }))).toBe(false);
		expect(shortQuestion(question({ question: 'One\nTwo' }))).toBe(false);
		expect(
			shortQuestion(question({ options: Array(4).fill({ label: 'x', description: '' }) }))
		).toBe(false);
		expect(shortQuestion(question({ options: [], allowsFreeText: true }))).toBe(true);
		expect(shortPermission(permission({ category: 'switch_mode' }))).toBe(false);
		expect(shortPermission(permission({ input: 'cat <<E\nhi\nE' }))).toBe(false);
	});
	it('leads to the chat for a plan for approval', () => {
		expect(
			agentLineView(
				'en',
				task(),
				{ ...none, permissions: [permission({ category: 'switch_mode' })] },
				idle
			)
		).toEqual({ kind: 'state', state: 'waiting', text: 'Plan for approval' });
	});
	it('says the state otherwise', () => {
		const state = (over: Partial<AgentTask>, agent = idle) =>
			agentLineView('en', task(over), none, agent);
		expect(state({}, { running: true, unread: true })).toMatchObject({ state: 'running' });
		expect(state({ status: 'done' }, { running: false, unread: true })).toEqual({
			kind: 'state',
			state: 'unread',
			text: 'Done',
		});
		expect(state({ status: 'done' })).toMatchObject({ state: 'idle' });
		expect(state({ status: 'failed' })).toMatchObject({ state: 'failed', text: 'Error' });
		expect(state({ status: 'needs-you' })).toMatchObject({ state: 'waiting' });
	});
	it('is not there before the agent starts and in the archive', () => {
		expect(hasAgentLine(task())).toBe(true);
		for (const status of ['backlog', 'queued', 'preparing'] as const)
			expect(hasAgentLine(task({ status }))).toBe(false);
		expect(hasAgentLine(task({ archived: { at: '' } as never }))).toBe(false);
	});
});
