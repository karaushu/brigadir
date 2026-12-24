/** spec/remote-access-and-mobile#phone-sections: what in a section waits for the person — its tile's dot, and the dot of the «More» tab. */
import {
	scheduleState,
	todoReminderDue,
	type AgentTask,
	type MessageKey,
	type ScheduleSummary,
	type TodoList,
} from '@brigadir/core';
import { stateGlyph } from '../../renderer/schedule-view';

export type Waits = { tone: string; label: MessageKey } | null;
export function todoWaits(lists: readonly TodoList[]): Waits {
	return lists.some((list) => list.items.some(todoReminderDue))
		? { tone: 'var(--amber)', label: 'Reminder' }
		: null;
}
/** A failed run first, then a missed one that waits for an answer, as the rail's dot does. */
export function schedulesWait(schedules: readonly ScheduleSummary[], tasks: AgentTask[]): Waits {
	const states = new Set(schedules.map((schedule) => scheduleState(schedule, tasks)));
	if (states.has('failed')) return { tone: stateGlyph.failed.tone, label: 'Last run failed' };
	if (states.has('ask')) return { tone: stateGlyph.ask.tone, label: 'Missed' };
	return null;
}
