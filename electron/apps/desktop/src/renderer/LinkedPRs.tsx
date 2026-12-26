import { useEffect, useMemo, useState } from 'react';
import {
	isOpenPR,
	isPRAgent,
	linkedPRs,
	prStateText,
	t,
	type AgentTask,
	type LinkedPR,
	type Locale,
	type PRRefKey,
	type RepoPullRequests,
} from '@brigadir/core';
import { useWorkspace } from './store';
import { ListRow } from './ui/ListCard';
import { PRStateGlyph } from './ui/PRGlyphs';
import { repoName } from './ui/RepoPicker';
import styles from './LinkedPRs.module.css';

export type NamedPR = LinkedPR & { /** The repo's name in the task's project. */ name: string };
type Linked = { owner: AgentTask; prs: NamedPR[] };

/**
 * spec/pull-requests-and-ci#linked-prs: the PRs of the task that made the PR at `url`, in the order to merge them; null — it has no other.
 * The task's list is read through main's cache and only when there are at least two.
 */
export function useLinkedPRs(task: AgentTask, url: string | undefined): Linked | null {
	const workspace = useWorkspace((state) => state.workspace),
		has = (item: AgentTask) =>
			!!url && Object.values(item.pullRequests ?? {}).some((ref) => ref.url === url),
		owner = has(task)
			? task
			: workspace?.tasks.find(
					(item) =>
						item.projectId === task.projectId && !item.archived && !isPRAgent(item) && has(item)
				),
		several = Object.keys(owner?.pullRequests ?? {}).length > 1,
		states = Object.values(owner?.pullRequests ?? {})
			.map((ref) => `${ref.url} ${ref.state}`)
			.join('\n'),
		[repos, setRepos] = useState<RepoPullRequests[]>();
	useEffect(() => {
		if (!owner || !several) return;
		let active = true;
		void window.brigadir.readPullRequests(owner.projectId, owner.id, false).then(
			(value) => active && setRepos(value.repos),
			() => {}
		);
		return () => {
			active = false;
		};
	}, [owner?.projectId, owner?.id, several, states]);
	const projectName =
		workspace?.projects.find((project) => project.id === owner?.projectId)?.name ?? '';
	return useMemo(() => {
		const prs = linkedPRs(owner, repos);
		return owner && prs.length
			? {
					owner,
					prs: prs.map((pr) => ({
						...pr,
						name: pr.repo ? repoName(pr.repo, projectName) : (pr.url.split('/').at(-3) ?? ''),
					})),
				}
			: null;
	}, [owner?.id, states, repos, projectName]);
}

/** spec/pull-requests-and-ci#merge-card: the still open PRs of submodules that go before the PR at `url`. */
export const mergeFirst = (linked: Linked | null, url: string): NamedPR[] => {
	const own = linked?.prs.find((pr) => pr.url === url);
	return own ? linked!.prs.filter((pr) => own.first.includes(pr.scopeId)) : [];
};
export const mergeFirstText = (locale: Locale, prs: readonly NamedPR[]) =>
	t(locale, 'Merge {prs} first').replace(
		'{prs}',
		prs.map((pr) => `${pr.name} #${pr.number}`).join(', ')
	);

/** The PR in the repos of the page's own task: the Pull requests section reads the project's tree, not the task's. */
async function refOnPage(
	task: AgentTask,
	owner: AgentTask,
	pr: LinkedPR
): Promise<PRRefKey | null> {
	if (owner.id === task.id) return { scopeId: pr.scopeId, number: pr.number };
	const { repos } = await window.brigadir.readPullRequests(task.projectId, task.id, false),
		repo = repos.find(({ repository }) => repository && pr.url.startsWith(`${repository.url}/`));
	return repo ? { scopeId: repo.scopeId, number: pr.number } : null;
}

/** The PRs as rows: the state, the repo with the number, the title; a click opens the PR. */
export function LinkedPRRows({
	prs,
	current,
	locale,
	open,
}: {
	prs: readonly NamedPR[];
	current?: string | undefined;
	locale: Locale;
	open(pr: NamedPR): void;
}) {
	return prs.map((pr) => {
		const own = pr.url === current,
			label = `${pr.name} #${pr.number}`;
		return (
			<ListRow
				key={pr.url}
				compact
				line={{ 'data-linked-pr': String(pr.number) }}
				lead={<PRStateGlyph pr={pr} />}
				title={own ? <b>{label}</b> : label}
				detail={own ? t(locale, 'This pull request') : `${prStateText(locale, pr)} · ${pr.title}`}
				open={own ? undefined : { label: `${label} · ${pr.title}`, run: () => open(pr) }}
			/>
		);
	});
}

/** spec/pull-requests-and-ci#linked-prs: the card on a PR's Overview. */
export function LinkedPRsCard({
	linked: { owner, prs },
	task,
	url,
	locale,
	openPR,
	className,
	capClass,
}: {
	linked: Linked;
	task: AgentTask;
	url: string;
	locale: Locale;
	openPR(ref: PRRefKey): void;
	/** The card and its caption are the page's. */ className: string | undefined;
	capClass: string | undefined;
}) {
	const ordered = prs.some((pr) => isOpenPR(pr) && pr.first.length > 0);
	return (
		<section className={className} aria-label={t(locale, 'PRs of the task')} data-linked-prs>
			<h2>{t(locale, 'PRs of the task')}</h2>
			{ordered && <p className={capClass}>{t(locale, 'Merge from top to bottom')}</p>}
			<div className={styles.rows}>
				<LinkedPRRows
					prs={prs}
					current={url}
					locale={locale}
					open={(pr) => {
						void refOnPage(task, owner, pr)
							.catch(() => null)
							.then((ref) => ref && openPR(ref));
					}}
				/>
			</div>
		</section>
	);
}
