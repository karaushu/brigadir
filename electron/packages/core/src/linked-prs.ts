import {
	isOpenPR,
	repoOfScope,
	type PullRequestSummary,
	type RepoPullRequests,
} from './pull-requests';
import type { AgentTask } from './workspace';

/** spec/pull-requests-and-ci#linked-prs: one of the PRs a task has in several repos. */
export type LinkedPR = {
	scopeId: string;
	number: number;
	url: string;
	title: string;
	state: PullRequestSummary['state'];
	/** Its repo in the task's list; absent while the list is not read or the repo is gone. */ repo?: RepoPullRequests;
	/** The task's other PRs in submodules of this repo that are still open: they merge first, by `scopeId`. */ first: string[];
};

/**
 * spec/pull-requests-and-ci#linked-prs: a task's PRs in the order to merge them — a submodule's before its parent's, else the order of
 * the repos. Fewer than two PRs are not linked.
 */
export function linkedPRs(
	task: Pick<AgentTask, 'pullRequests'> | null | undefined,
	repos: readonly RepoPullRequests[] | undefined
): LinkedPR[] {
	const refs = Object.entries(task?.pullRequests ?? {}).filter(
		([, ref], index, all) => all.findIndex(([, other]) => other.url === ref.url) === index
	);
	if (refs.length < 2) return [];
	/** The repos around a submodule, the nearest first. */
	const around = (scopeId: string) => {
		const result: string[] = [];
		let at = repoOfScope(repos, scopeId)?.parent;
		while (at && !result.includes(at)) {
			result.push(at);
			at = repoOfScope(repos, at)?.parent;
		}
		return result;
	};
	const rows = refs.map(([scopeId, ref]) => {
		const repo = repoOfScope(repos, scopeId),
			listed = repo?.prs.find((pr) => pr.number === ref.number),
			place = repo ? repos!.indexOf(repo) : Number.MAX_SAFE_INTEGER;
		return {
			scopeId,
			ref,
			repo,
			state: listed?.state ?? ref.state,
			place,
			around: around(scopeId),
		};
	});
	return rows
		.sort((a, b) => b.around.length - a.around.length || a.place - b.place)
		.map(({ scopeId, ref, repo, state }) => ({
			scopeId,
			number: ref.number,
			url: ref.url,
			title: ref.title,
			state,
			...(repo ? { repo } : {}),
			first: rows
				.filter((row) => isOpenPR(row) && row.around.includes(repo?.scopeId ?? scopeId))
				.map((row) => row.scopeId),
		}));
}
