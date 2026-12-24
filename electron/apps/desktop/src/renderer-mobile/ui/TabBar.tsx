/**
 * spec/remote-access-and-mobile#phone-tabs: the bar at the foot of the phone — Tasks, PR, Bots, More. It stands on the tabs and
 * on the sections of More; a task, a note, a PR and everything else under them takes the whole screen.
 */
import { botRequests, t, type Locale, type MessageKey } from '@brigadir/core';
import { Glyph, type GlyphName } from '../../renderer/ui/Glyph';
import { openTab, type Route } from '../router';
import { useMobile } from '../store';
import { usePRNeeds } from '../tools/queue';
import { schedulesWait, todoWaits } from './waits';
import s from './TabBar.module.css';

type Tab = 'home' | 'prs' | 'bots' | 'more';
const tabs: { tab: Tab; glyph: GlyphName; name: MessageKey }[] = [
	{ tab: 'home', glyph: 'tasks', name: 'Tasks' },
	{ tab: 'prs', glyph: 'pr-branch', name: 'PR (tab)' },
	{ tab: 'bots', glyph: 'bots', name: 'Bots' },
	{ tab: 'more', glyph: 'more', name: 'More' },
];
/** The tab a screen belongs to; null — a screen without the bar. */
export function tabOf(route: Route): Tab | null {
	switch (route.screen) {
		case 'home':
		case 'prs':
		case 'bots':
		case 'more':
			return route.screen;
		case 'notes':
		case 'todo':
		case 'schedules':
			return 'more';
		default:
			return null;
	}
}
export function TabBar({ active, locale }: { active: Tab; locale: Locale }) {
	const { bots, modules, schedules, todo, workspace } = useMobile(),
		needs = usePRNeeds();
	const asks = botRequests(bots?.bots ?? []).length > 0,
		wait = schedulesWait(schedules ?? [], workspace?.tasks ?? []) ?? todoWaits(todo ?? []);
	return (
		<nav className={s.bar} aria-label={t(locale, 'Sections')} data-tab-bar>
			{tabs
				.filter(({ tab }) => tab !== 'prs' || modules.prs)
				.map(({ tab, glyph, name }) => (
					<button
						key={tab}
						type="button"
						className={s.tab}
						data-tab={tab}
						aria-current={tab === active ? 'page' : undefined}
						onClick={() => openTab({ screen: tab })}>
						<span className={s.glyph}>
							<Glyph name={glyph} size={22} />
							{tab === 'prs' && needs > 0 && (
								<span className={s.count}>
									{needs > 9 ? '9+' : needs}
									<span className={s.spoken}> {t(locale, 'Needs you')}</span>
								</span>
							)}
							{tab === 'bots' && asks && (
								<i
									className={s.dot}
									style={{ background: 'var(--amber)' }}
									role="img"
									aria-label={t(locale, 'Needs you')}
								/>
							)}
							{tab === 'more' && wait && (
								<i
									className={s.dot}
									style={{ background: wait.tone }}
									role="img"
									aria-label={t(locale, wait.label)}
								/>
							)}
						</span>
						<span>{t(locale, name)}</span>
					</button>
				))}
		</nav>
	);
}
