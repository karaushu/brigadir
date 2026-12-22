import { createContext, useEffect } from 'react';
import { createStore, useStore, type StoreApi } from 'zustand';
import {
	proposalLimit,
	proposalOf,
	type AgentTask,
	type PRProposal,
	type PRProposals,
	type PRRefKey,
	type PRThread,
	type PullRequestDetail,
} from '@brigadir/core';
import type { OverviewLinks } from './PROverview';
import { useWorkspace } from './store';
import { useTaskState } from './task-state';

/**
 * spec/pull-requests-and-ci#pr-proposals: what the agent suggests on the review threads of one's own PR. Main keeps it on disk per PR;
 * here it is read when a place that shows the PR opens, asked for by a click and stopped.
 */
type State = {
	proposals: PRProposals | null;
	busy: readonly string[];
	failed: readonly string[];
	/** The latest Stop: the calls started before it end without an error. */ stops: number;
};
const stores = new Map<string, StoreApi<State>>();
function store(task: Pick<AgentTask, 'projectId' | 'id'>, ref: PRRefKey) {
	const id = `${task.projectId}/${task.id}/${ref.scopeId}/${ref.number}`;
	let value = stores.get(id);
	if (!value) {
		value = createStore<State>(() => ({ proposals: null, busy: [], failed: [], stops: 0 }));
		stores.set(id, value);
	}
	return value;
}
const without = (list: readonly string[], ids: readonly string[]) =>
	list.filter((id) => !ids.includes(id));
export async function suggestThreads(task: AgentTask, ref: PRRefKey, threads: readonly string[]) {
	const value = store(task, ref),
		ids = without(threads, value.getState().busy).slice(0, proposalLimit),
		{ stops } = value.getState();
	if (!ids.length) return;
	value.setState(({ busy, failed }) => ({
		busy: [...busy, ...ids],
		failed: without(failed, ids),
	}));
	try {
		const proposals = await window.brigadir.suggestPullRequestThreads(task, ref, ids);
		value.setState(({ busy, failed }) => ({
			proposals,
			busy: without(busy, ids),
			// A thread the answer left out has none to show: the person sees that and may ask again.
			failed: [
				...failed,
				...ids.filter((id) => !proposals.items.some((item) => item.threadId === id)),
			],
		}));
	} catch {
		value.setState((state) => ({
			busy: without(state.busy, ids),
			failed: state.stops === stops ? [...state.failed, ...ids] : state.failed,
		}));
	}
}
export function stopSuggesting(task: AgentTask, ref: PRRefKey) {
	store(task, ref).setState(({ stops }) => ({ stops: stops + 1 }));
	void window.brigadir.stopPullRequestThreads(task, ref).catch(() => {});
}
/** Test seam: the state of one PR's suggestions. */
export const proposalsState = (task: Pick<AgentTask, 'projectId' | 'id'>, ref: PRRefKey) =>
	store(task, ref).getState();

/** What the agent has on a thread; `off` — the thread takes no suggestions (someone else's PR, resolved, no agent). */
export type ThreadHelp = {
	state: 'off' | 'idle' | 'busy' | 'failed' | 'ready';
	proposal: PRProposal | null;
	handed: boolean;
};
export type ThreadAgent = {
	of(thread: PRThread): ThreadHelp;
	ask(threads: readonly PRThread[]): void;
	stop(): void;
	/** To the PR's task, with the agent's plan; absent where nothing takes it. */ fix:
		((threads: readonly PRThread[]) => Promise<boolean>) | null;
};
const none: ThreadHelp = { state: 'off', proposal: null, handed: false };
/** The PR page gives it to every thread shown in it: Overview, Code and Conversation. */
export const ThreadAgentContext = createContext<ThreadAgent>({
	of: () => none,
	ask: () => {},
	stop: () => {},
	fix: null,
});
export function useThreadAgent(
	task: AgentTask,
	ref: PRRefKey,
	detail: PullRequestDetail | null,
	hand: OverviewLinks['handThreads']
): ThreadAgent {
	const value = store(task, ref),
		state = useStore(value),
		[{ prHanded }] = useTaskState(task),
		agents = useWorkspace((item) => item.appearance.agentsEnabled),
		own = detail?.summary.mine === true,
		on =
			own &&
			(detail.summary.state === 'OPEN' || detail.summary.state === 'DRAFT') &&
			(!agents || agents.claude || agents.codex);
	useEffect(() => {
		if (!own) return;
		void window.brigadir.readPullRequestProposals(task, ref).then(
			// What was written meanwhile is newer than what the disk had.
			(proposals) =>
				value.setState((now) => (now.busy.length ? {} : { proposals: proposals ?? now.proposals })),
			() => {}
		);
	}, [value, own, detail?.headSha]);
	return {
		of(thread) {
			if (!on || thread.resolved) return none;
			const proposal = proposalOf(state.proposals, detail.headSha, thread);
			return {
				state: state.busy.includes(thread.id)
					? 'busy'
					: state.failed.includes(thread.id)
						? 'failed'
						: proposal
							? 'ready'
							: 'idle',
				proposal,
				handed: prHanded.includes(thread.id),
			};
		},
		ask: (threads) =>
			void suggestThreads(
				task,
				ref,
				threads.map((thread) => thread.id)
			),
		stop: () => stopSuggesting(task, ref),
		fix: on && hand ? (threads) => hand(detail, threads) : null,
	};
}
