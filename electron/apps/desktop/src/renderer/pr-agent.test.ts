import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentTask } from '@brigadir/core';
import {
	composeForPRAgent,
	giveFixes,
	openPRAgentTask,
	reviewWithPRAgent,
	tellPRAgent,
	usePRColumn,
} from './pr-agent';
import { usePRSection } from './pr-section';
import { useWorkspace } from './store';
import { useSurfaceLayout } from './surface-layout';

// spec/pull-requests-and-ci#pr-agent: one agent per PR — whoever writes to it and wherever the button stands.
const ref = { scopeId: 's1', number: 7 },
	main = { id: 'main', projectId: 'p1' } as AgentTask;
const task = (id: string, patch: Partial<AgentTask> = {}) =>
	({ id, projectId: 'p1', title: id, status: 'done', ...patch }) as AgentTask;
const agent = task('agent', { prReview: { ...ref, mode: 'review', base: 'main' } });
const bridge = {
	sendCommand: vi.fn(async () => {}),
	startSession: vi.fn(async () => {}),
	createAttachment: vi.fn(async () => ({ id: 'att' })),
	startPullRequestAgent: vi.fn(async () => ({
		task: agent,
		created: true,
		prompt: 'the prompt',
		count: 1,
	})),
	readWorkspace: vi.fn(async () => ({ projects: [], tasks: [] })),
	readPullRequestReview: vi.fn(async () => null),
	readPullRequestDetail: vi.fn(async () => null),
	saveSurfaceLayout: vi.fn(async () => {}),
};
beforeEach(() => {
	vi.clearAllMocks();
	vi.stubGlobal('window', { brigadir: bridge });
	usePRColumn.setState({ open: null, draft: '' });
	usePRSection.setState({ selected: null });
	useWorkspace.setState({
		workspace: { projects: [], tasks: [] } as never,
		selectedTask: null,
		load: async () => {},
	});
});
const live = (...tasks: AgentTask[]) =>
	useWorkspace.setState({ workspace: { projects: [], tasks } as never });

describe('the PR’s one agent', () => {
	it('starts with the words when the PR has none, a long part inside them', async () => {
		await tellPRAgent(main, ref, 'en', 'Look at this', { name: 'a.ts', text: 'code' });
		expect(bridge.startPullRequestAgent).toHaveBeenCalledWith(
			main,
			ref,
			'ask',
			false,
			null,
			false,
			null,
			'Look at this\n\na.ts\ncode'
		);
		expect(bridge.sendCommand).not.toHaveBeenCalled();
	});
	it('gets them in its chat when it is there, a long part as an attachment', async () => {
		live(agent, task('other', { prReview: { ...ref, number: 8, mode: 'review', base: 'main' } }));
		await tellPRAgent(main, ref, 'en', 'Look at this', { name: 'a.ts', text: 'code' });
		expect(bridge.startPullRequestAgent).not.toHaveBeenCalled();
		expect(bridge.sendCommand).toHaveBeenCalledWith(agent, {
			kind: 'prompt',
			text: 'Look at this',
			attachmentIds: ['att'],
		});
	});
	it('wakes a sleeping host before it sends again', async () => {
		live(agent);
		bridge.sendCommand.mockRejectedValueOnce(new Error('no host'));
		await tellPRAgent(main, ref, 'en', 'Hi');
		expect(bridge.startSession).toHaveBeenCalledWith(agent);
		expect(bridge.sendCommand).toHaveBeenCalledTimes(2);
	});
	it('delivers a review or fixes only to an agent that was there: a new one starts with them', async () => {
		const choice = { agent: null, crew: null, notes: '' };
		expect(await reviewWithPRAgent(main, ref, 'en', choice)).toBe(true);
		expect(bridge.sendCommand).not.toHaveBeenCalled();
		bridge.startPullRequestAgent.mockResolvedValue({
			task: agent,
			created: false,
			prompt: 'again',
			count: 2,
		});
		expect(await reviewWithPRAgent(main, ref, 'en', choice)).toBe(true);
		expect(await giveFixes(main, ref, 'en', false)).toBe(true);
		expect(bridge.sendCommand).toHaveBeenCalledTimes(2);
	});
	it('answers false when nothing started', async () => {
		bridge.startPullRequestAgent.mockRejectedValue(new Error('offline'));
		expect(await reviewWithPRAgent(main, ref, 'en', { agent: null, crew: null, notes: '' })).toBe(
			false
		);
		expect(await giveFixes(main, ref, 'en', false)).toBe(false);
	});
	it('takes picked code into the field of the column while there is no agent', async () => {
		await composeForPRAgent(main, ref, 'en', { name: 'src/a.ts', text: 'line' });
		expect(usePRColumn.getState()).toEqual({ open: true, draft: 'src/a.ts\n\nline' });
		expect(usePRSection.getState().selected).toEqual({ projectId: 'p1', ...ref });
	});
	it('opens as its PR, never as a task; other tasks open as before', () => {
		expect(openPRAgentTask(task('plain'))).toBe(false);
		expect(openPRAgentTask(task('worker', { ...agent, id: 'w', crewTaskId: 'agent' }))).toBe(false);
		expect(openPRAgentTask(agent)).toBe(true);
		expect(useSurfaceLayout.getState().layout.sidebarSection).toBe('prs');
		expect(usePRColumn.getState().open).toBe(true);
	});
});
