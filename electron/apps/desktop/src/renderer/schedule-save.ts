/** spec/notifications-slack-notes-and-schedules#schedule-edit: what an edit starts from and how it ends, in the dialog and on the page. */
import { t, type Locale, type Schedule, type ScheduleDraft } from '@brigadir/core';
import { showToast, toastError } from './ui/Toast';

/** The part of a schedule that the person edits. */
export const scheduleDraft = ({
	name,
	timeZone,
	rule,
	missed,
	inTasks,
	task,
}: Schedule): ScheduleDraft => ({ name, timeZone, rule, missed, inTasks, task });
/** `Undo` puts back the schedule as it was before the edit. */
export function scheduleSaved(locale: Locale, before: Schedule) {
	showToast(t(locale, 'Schedule saved'), {
		label: t(locale, 'Undo'),
		run: () =>
			void window.brigadir
				.editSchedule(before.projectId, before.id, scheduleDraft(before))
				.catch(() => toastError(t(locale, 'Could not save the schedule.'))),
	});
}
