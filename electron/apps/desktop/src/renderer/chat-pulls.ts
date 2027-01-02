import { useEffect } from 'react';
import { create } from 'zustand';
import { isOpenPR, samePR, type PRMention, type PullRequestSummary } from '@brigadir/core';

/** A pull request a chat can name (spec/composer#chat-composer). */
export type ChatPull = PRMention & { pr: PullRequestSummary };
/** The pull requests of the projects a chat named or listed, each project's as last read. */
export const useChatPulls = create<{ lists: Record<string, ChatPull[]>; reading: number }>(() => ({
	lists: {},
	reading: 0,
}));

async function read(projectId: string) {
	useChatPulls.setState((state) => ({ reading: state.reading + 1 }));
	const snapshot = await window.brigadir.readPullRequests(projectId, null).catch(() => null);
	useChatPulls.setState((state) => ({
		reading: state.reading - 1,
		...(snapshot
			? {
					lists: {
						...state.lists,
						[projectId]: snapshot.repos.flatMap((repo) =>
							repo.prs.map((pr) => ({ projectId, scopeId: repo.scopeId, number: pr.number, pr }))
						),
					},
				}
			: {}),
	}));
}
/** Reads the lists while `active`: when the `@` menu opens, or when a draft names a pull request (main keeps each list for 20 s). */
export function useReadChatPulls(projects: readonly string[], active: boolean) {
	const key = active ? projects.join('\0') : '';
	useEffect(() => {
		if (key) for (const id of key.split('\0')) void read(id);
	}, [key]);
}
export const findChatPull = (lists: Record<string, ChatPull[]>, ref: PRMention) =>
	lists[ref.projectId]?.find((item) => samePR(item, ref));

/** The search of the `@` menu and of the phone's sheet: a title, a number (`421`, `#421`) or a pasted link; open ones first, then by time. */
export function matchPulls(pulls: readonly ChatPull[], query: string): ChatPull[] {
	const needle = query.trim().toLocaleLowerCase();
	return pulls
		.filter(
			({ pr }) =>
				!needle ||
				pr.title.toLocaleLowerCase().includes(needle) ||
				`#${pr.number}`.startsWith(needle.startsWith('#') ? needle : `#${needle}`) ||
				linkMatches(pr.url, needle)
		)
		.sort(
			(a, b) =>
				Number(isOpenPR(b.pr)) - Number(isOpenPR(a.pr)) ||
				b.pr.updatedAt.localeCompare(a.pr.updatedAt)
		);
}
/** A link to the PR or to a page under it (`/files`, `#issuecomment-…`). */
function linkMatches(url: string, needle: string) {
	const page = url.toLocaleLowerCase();
	return needle.startsWith(page) && !/^\d/.test(needle.slice(page.length));
}
