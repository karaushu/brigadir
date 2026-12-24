/**
 * spec/remote-access-and-mobile#phone-sections: the way into the machine's other sections — equal tiles, one per module that is on: its glyph,
 * its name, how much is there, or what waits for the person.
 */
import { openTodoItems, sectionCount, t, type Locale, type MessageKey } from '@brigadir/core';
import { StatusTile, type StatusTone } from '../../renderer/ui/StatusTile';
import type { GlyphName } from '../../renderer/ui/Glyph';
import { navigate, type Route } from '../router';
import { useMobile } from '../store';
import { schedulesWait, todoWaits, type Waits } from './waits';
import s from './SectionTiles.module.css';

type TileModule = 'notes' | 'schedules' | 'todo';
const looks: Record<TileModule, { glyph: GlyphName; name: MessageKey; route: Route }> = {
	notes: { glyph: 'note', name: 'Notes', route: { screen: 'notes' } },
	schedules: { glyph: 'schedule', name: 'Schedules', route: { screen: 'schedules' } },
	todo: { glyph: 'todo', name: 'Todo', route: { screen: 'todo' } },
};
export function SectionTiles({
	locale,
	files,
}: {
	locale: Locale;
	/** The files of a project: whose, when there is only one. */ files:
		{ sub: string | null; disabled: boolean; open(): void } | undefined;
}) {
	const { modules, notes, schedules, todo, workspace } = useMobile();
	const waits: Record<TileModule, Waits> = {
		notes: null,
		schedules: schedulesWait(schedules ?? [], workspace?.tasks ?? []),
		todo: todoWaits(todo ?? []),
	};
	const open = (todo ?? []).reduce((sum, list) => sum + openTodoItems(list).length, 0);
	const subs: Record<TileModule, string> = {
		notes: notes ? sectionCount(locale, 'note', notes.length) : '',
		schedules: schedules ? sectionCount(locale, 'schedule', schedules.length) : '',
		todo: todo ? sectionCount(locale, 'item', open) : '',
	};
	const tile = (
		id: string,
		glyph: GlyphName,
		name: MessageKey,
		sub: string,
		wait: Waits,
		run: () => void,
		disabled = false
	) => (
		<button
			key={id}
			type="button"
			className={s.tile}
			data-section={id}
			disabled={disabled}
			onClick={run}>
			<StatusTile glyph={glyph} tone={tone(wait)} />
			<span className={s.two}>
				<b className="ell">{t(locale, name)}</b>
				<small className="ell">{wait ? t(locale, wait.label) : sub}</small>
			</span>
		</button>
	);
	return (
		<nav className={s.tiles} aria-label={t(locale, 'Sections')}>
			{(['notes', 'schedules', 'todo'] as const)
				.filter((module) => modules[module])
				.map((module) => {
					const { glyph, name, route } = looks[module];
					return tile(module, glyph, name, subs[module], waits[module], () => navigate(route));
				})}
			{files &&
				tile(
					'files',
					'folder',
					'Files',
					files.sub ?? t(locale, 'Of any project'),
					null,
					files.open,
					files.disabled
				)}
		</nav>
	);
}
const tone = (wait: Waits): StatusTone =>
	!wait ? 'accent' : wait.tone === 'var(--red)' ? 'red' : 'amber';
