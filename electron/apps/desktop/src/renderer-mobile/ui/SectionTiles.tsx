/**
 * spec/remote-access-and-mobile#phone-sections: Home's way into the machine's other sections — equal tiles, one per module that is on: its glyph,
 * its count, a dot while something there waits for the person.
 */
import {
	botRequests,
	openTodoItems,
	scheduleState,
	t,
	todoReminderDue,
	type Locale,
	type MessageKey,
	type ScheduleSummary,
	type TodoList,
	type AgentTask,
} from '@brigadir/core';
import { Glyph, type GlyphName } from '../../renderer/ui/Glyph';
import { stateGlyph } from '../../renderer/schedule-view';
import { navigate, type Route } from '../router';
import { sectionModules, useMobile, type SectionModule } from '../store';
import s from './SectionTiles.module.css';

const looks: Record<SectionModule, { glyph: GlyphName; name: MessageKey; route: Route }> = {
	notes: { glyph: 'note', name: 'Notes', route: { screen: 'notes' } },
	schedules: { glyph: 'schedule', name: 'Schedules', route: { screen: 'schedules' } },
	bots: { glyph: 'bots', name: 'Bots', route: { screen: 'bots' } },
	todo: { glyph: 'todo', name: 'Todo', route: { screen: 'todo' } },
};
type Waits = { tone: string; label: MessageKey } | null;
export function todoWaits(lists: readonly TodoList[]): Waits {
	return lists.some((list) => list.items.some(todoReminderDue))
		? { tone: 'var(--amber)', label: 'Reminder' }
		: null;
}
/** A failed run first, then a missed one that waits for an answer, as the rail's dot does. */
export function schedulesWait(schedules: readonly ScheduleSummary[], tasks: AgentTask[]): Waits {
	const states = new Set(schedules.map((schedule) => scheduleState(schedule, tasks)));
	if (states.has('failed')) return { tone: stateGlyph.failed.tone, label: 'Last run failed' };
	if (states.has('ask')) return { tone: stateGlyph.ask.tone, label: 'Missed · needs your answer' };
	return null;
}
export function SectionTiles({ locale }: { locale: Locale }) {
	const { modules, notes, schedules, bots, todo, workspace } = useMobile();
	const on = sectionModules.filter((module) => modules[module]);
	if (!on.length) return null;
	const counts: Record<SectionModule, number | undefined> = {
		notes: notes?.length,
		schedules: schedules?.length,
		bots: bots?.bots.length,
		todo: todo?.reduce((sum, list) => sum + openTodoItems(list).length, 0),
	};
	const waits: Record<SectionModule, Waits> = {
		notes: null,
		schedules: schedulesWait(schedules ?? [], workspace?.tasks ?? []),
		bots: botRequests(bots?.bots ?? []).length
			? { tone: 'var(--amber)', label: 'Needs you' }
			: null,
		todo: todoWaits(todo ?? []),
	};
	return (
		<nav className={s.tiles} aria-label={t(locale, 'Sections')}>
			{on.map((module) => {
				const { glyph, name, route } = looks[module],
					wait = waits[module];
				return (
					<button
						key={module}
						type="button"
						className={s.tile}
						data-section={module}
						onClick={() => navigate(route)}>
						<span className={s.top}>
							<Glyph name={glyph} size={20} />
							<span className={s.space} />
							{wait && (
								<i
									className={s.dot}
									style={{ background: wait.tone }}
									role="img"
									aria-label={t(locale, wait.label)}
								/>
							)}
							<span className={s.count}>{counts[module]}</span>
						</span>
						<span className={`ell ${s.name}`}>{t(locale, name)}</span>
					</button>
				);
			})}
		</nav>
	);
}
