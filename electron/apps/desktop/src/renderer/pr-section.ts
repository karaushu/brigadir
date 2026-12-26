import { create } from 'zustand';
import {
	MAIN_TREE_ID,
	prKeyOf,
	type AgentTask,
	type PRQueueEntry,
	type PRRefKey,
} from '@brigadir/core';
import type { BoardPR } from './ProjectPRs';
import { showPRTab } from './pr-review';
import { useWorkspace } from './store';
import { useSurfaceLayout } from './surface-layout';

/** spec/pull-requests-and-ci#pr-queue: the PR on the right of the queue — of a project's main tree, whose key its review file has. */
export type SectionPR = PRRefKey & { projectId: string };
/**
 * The Pull requests section, shared by its sidebar (the queue) and its main area (the page of the chosen PR). `files` is the place in the
 * sidebar the Code tab puts the PR's files in, while the queue steps aside.
 */
export const usePRSection = create<{
	selected: SectionPR | null;
	/** Opened by name from elsewhere (a task card): it stays when the section opens. */ asked: boolean;
	/** One project, or every one. */ project: string | null;
	mine: boolean;
	files: HTMLElement | null;
	/** The task a PR was opened from: Tasks shows it again. */ from: Pick<
		AgentTask,
		'projectId' | 'id'
	> | null;
}>(() => ({
	selected: null,
	asked: false,
	project: null,
	mine: false,
	files: null,
	from: null,
}));
/** The section stands beside no task; what was on screen comes back with Tasks. */
function leaveTask(remember: boolean) {
	const { selectedTask } = useWorkspace.getState();
	if (!selectedTask) return;
	if (remember) usePRSection.setState({ from: selectedTask });
	useWorkspace.setState({ selectedTask: null });
}

export const sectionKey = (pr: SectionPR) => `${pr.projectId}/${prKeyOf(pr.scopeId, pr.number)}`;
export const sectionPR = (item: Pick<BoardPR, 'projectId' | 'scopeId' | 'pr'>): SectionPR => ({
	projectId: item.projectId,
	scopeId: item.scopeId,
	number: item.pr.number,
});
/** The main tree's hidden record is the key of a PR's page in the section. */
export const sectionTask = (pr: SectionPR): Pick<AgentTask, 'projectId' | 'id'> => ({
	projectId: pr.projectId,
	id: MAIN_TREE_ID,
});
/** A row of the queue, an arrow of the page or a link: the PR opens on its Overview. */
export function selectSectionPR(pr: SectionPR) {
	leaveTask(false);
	showPRTab(sectionTask(pr), pr, 'overview');
	usePRSection.setState({ selected: pr });
}
/** From another screen (the badge of a task card, a task's page): the section opens on this PR. */
export function openSectionPR(pr: SectionPR) {
	leaveTask(useSurfaceLayout.getState().layout.sidebarSection !== 'prs');
	showPRTab(sectionTask(pr), pr, 'overview');
	usePRSection.setState({ selected: pr, asked: true });
	const store = useWorkspace.getState();
	store.closeNotes();
	store.closeSpend();
	store.closeSchedules();
	store.closeBrigadir();
	store.closeTodo();
	store.closeSlack();
	useSurfaceLayout.getState().setSection('prs');
}
/** The queue as the arrows walk it: what is open, in the order of the groups. */
export const walkable = (entries: readonly PRQueueEntry<BoardPR>[]) =>
	entries.filter(({ group }) => group !== 'done');

let readFilter: Promise<void> | null = null;
/** The queue's filter, kept between runs in the `*` record of project-views.json; a project that is gone shows all of them. */
export function loadSectionFilter(projects: readonly string[]) {
	return (readFilter ??= window.brigadir.readProjectModes().then(
		(modes) => {
			const mode = modes['*'];
			if (!mode) return;
			usePRSection.setState({
				mine: mode.filter === 'mine',
				project: mode.project && projects.includes(mode.project) ? mode.project : null,
			});
		},
		() => {}
	));
}
export function setSectionFilter(next: { mine?: boolean; project?: string | null }) {
	usePRSection.setState(next);
	const { mine, project } = usePRSection.getState();
	void window.brigadir
		.saveProjectMode('*', { tab: 'prs', filter: mine ? 'mine' : 'all', project })
		.catch(() => {});
}
