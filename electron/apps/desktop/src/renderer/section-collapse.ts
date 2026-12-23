import { create } from 'zustand';
import { t, type Locale, type TaskGrouping } from '@brigadir/core';
import { toastError } from './ui/Toast';
/**
 * spec/sidebar#task-grouping, spec/sidebar#task-sections: how the Tasks list is grouped and which of its sections are folded
 * (`<project id or *>/<phase>`). Both persist in sidebar.json; sections are open by default.
 */
type SidebarSections = { grouping: TaskGrouping; collapsed: ReadonlySet<string> };
export const useSidebarSections = create<SidebarSections>(() => ({
	grouping: 'project',
	collapsed: new Set(),
}));
let revision = 0,
	groupingRevision = 0,
	writes = Promise.resolve(),
	loading: Promise<void> | null = null;
export function loadSidebarSections() {
	const own = groupingRevision;
	loading ??= Promise.all([
		window.brigadir.readCollapsedSections(),
		window.brigadir.readTaskGrouping(),
	])
		.then(([keys, grouping]) => {
			useSidebarSections.setState({
				collapsed: new Set(keys),
				// A choice made while the file was read stays.
				...(own === groupingRevision ? { grouping } : {}),
			});
		})
		.catch(() => {
			loading = null;
		});
	return loading;
}
export function collapseSection(key: string, collapsed: boolean, locale: Locale) {
	const own = ++revision,
		next = new Set(useSidebarSections.getState().collapsed);
	if (collapsed) next.add(key);
	else next.delete(key);
	useSidebarSections.setState({ collapsed: next });
	writes = writes
		.then(async () => {
			const keys = await window.brigadir.collapseSection(key, collapsed);
			if (revision === own) useSidebarSections.setState({ collapsed: new Set(keys) });
		})
		.catch(() => {
			if (revision === own) {
				toastError(t(locale, 'Could not save the collapsed sections.'));
				loading = null;
				void loadSidebarSections();
			}
		});
}
export function setTaskGrouping(grouping: TaskGrouping, locale: Locale) {
	const own = ++groupingRevision,
		before = useSidebarSections.getState().grouping;
	if (before === grouping) return;
	useSidebarSections.setState({ grouping });
	void window.brigadir.saveTaskGrouping(grouping).catch(() => {
		if (groupingRevision !== own) return;
		useSidebarSections.setState({ grouping: before });
		toastError(t(locale, 'Could not save the task grouping.'));
	});
}
