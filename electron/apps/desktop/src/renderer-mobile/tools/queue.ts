/**
 * spec/remote-access-and-mobile#phone-prs: the pull requests of every project in the computer's queue (spec/pull-requests-and-ci#pr-queue).
 * The lists are the ones the project's PR segment reads (`usePRLists`), so both share one read.
 */
import { useEffect, useMemo } from 'react';
import { create } from 'zustand';
import {
	prKeyOf,
	prQueue,
	queueNeeds,
	type AgentTask,
	type PRLocalReview,
	type Project,
	type PullRequestSummary,
} from '@brigadir/core';
import { useMobile } from '../store';
import { loadPRList, usePRLists } from './prs';
import { repoName } from './pr-list';

export type QueuePR = {
	projectId: string;
	project: string;
	scopeId: string;
	repo: string;
	pr: PullRequestSummary;
	local: PRLocalReview | null;
};
/** Reviews begun and not sent, by project: they put a PR in «Needs you» and are not in GitHub's list. */
const useLocalReviews = create<{ states: Record<string, Record<string, PRLocalReview>> }>(() => ({
	states: {},
}));
const noProjects: Project[] = [];
const noTasks: AgentTask[] = [];
/** Reads every project's list; `fresh` — past main's cache, for the pull to refresh. */
export async function loadQueue(projects: readonly Pick<Project, 'id'>[], fresh: boolean) {
	await Promise.all(
		projects.map(async ({ id }) => {
			await loadPRList(id, fresh);
			const refs = (usePRLists.getState().lists[id]?.value?.repos ?? []).flatMap((repo) =>
				repo.prs.map((pr) => ({ scopeId: repo.scopeId, number: pr.number }))
			);
			if (!refs.length) return;
			const states = await window.brigadir.readPullRequestReviewStates(id, refs).catch(() => null);
			if (states)
				useLocalReviews.setState((state) => ({ states: { ...state.states, [id]: states } }));
		})
	);
}
/** The queue's first read, once the machine's projects are known: the tab's count needs it before the tab opens. */
export function useQueueRead() {
	const key = useMobile((state) =>
			state.modules.prs ? (state.workspace?.projects ?? []).map(({ id }) => id).join('\0') : ''
		),
		links = useMobile((state) => state.links);
	useEffect(() => {
		if (key)
			void loadQueue(
				key.split('\0').map((id) => ({ id })),
				false
			);
	}, [key, links]);
}
export function useQueue() {
	const projects = useMobile((state) => state.workspace?.projects ?? noProjects),
		tasks = useMobile((state) => state.workspace?.tasks ?? noTasks),
		bots = useMobile((state) => state.bots),
		lists = usePRLists((state) => state.lists),
		states = useLocalReviews((state) => state.states);
	const items = useMemo(
		() =>
			projects.flatMap((project) =>
				(lists[project.id]?.value?.repos ?? []).flatMap((repo) =>
					repo.prs.map((pr): QueuePR => ({
						projectId: project.id,
						project: project.name,
						scopeId: repo.scopeId,
						repo: repoName(repo, project.name),
						pr,
						local: states[project.id]?.[prKeyOf(repo.scopeId, pr.number)] ?? null,
					}))
				)
			),
		[projects, lists, states]
	);
	const facts = useMemo(
		() => ({ tasks, reviews: (bots?.bots ?? []).flatMap((view) => view.reviews ?? []) }),
		[tasks, bots]
	);
	return { projects, lists, items, facts };
}
/** How many pull requests need the person: the tab's count, as the rail's. */
export function usePRNeeds(): number {
	const { items, facts } = useQueue();
	return useMemo(() => queueNeeds(prQueue(items, facts)), [items, facts]);
}
