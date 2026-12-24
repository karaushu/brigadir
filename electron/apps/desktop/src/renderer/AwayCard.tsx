import { ageShort, t, type AwayChange, type Locale, type MessageKey } from '@brigadir/core';
import { Glyph } from './ui/Glyph';
import s from './AwayCard.module.css';

const shown = 5;
const words: Record<NonNullable<AwayChange['why']>, MessageKey> = {
	question: 'The agent asks',
	plan: 'Plan for approval',
	request: 'Needs you',
	'pr-ready': 'Ready to merge',
	'pr-problem': 'The pull request needs you',
};
/** spec/coordinator#while-away: what finished and what began to wait while the person was gone; a row opens its task. */
export function AwayCard({
	since,
	changes,
	locale,
	now,
	projectName,
	onOpen,
}: {
	since: string;
	changes: readonly AwayChange[];
	locale: Locale;
	now: number;
	/** The overview of all projects names each task's project. */
	projectName?(id: string): string;
	onOpen(task: { projectId: string; id: string }): void;
}) {
	return (
		<section className={s.card} data-coordinator-away aria-label={t(locale, 'While you were away')}>
			<header>
				{t(locale, 'While you were away')} · {ageShort(locale, Date.parse(since), now)}
			</header>
			{changes.slice(0, shown).map((change) => (
				<button
					key={`${change.project}/${change.id}`}
					type="button"
					data-kind={change.kind}
					onClick={() => onOpen({ projectId: change.project, id: change.id })}>
					<Glyph name={change.kind === 'completed' ? 'tick' : 'sidebar-needs-mark'} size={13} />
					<b>{change.title}</b>
					<small>
						{[
							t(
								locale,
								change.kind === 'completed' ? 'Completed task' : words[change.why ?? 'request']
							),
							projectName?.(change.project),
						]
							.filter(Boolean)
							.join(' · ')}
					</small>
				</button>
			))}
			{changes.length > shown && (
				<small className={s.more}>
					{t(locale, 'And {n} more').replace('{n}', String(changes.length - shown))}
				</small>
			)}
		</section>
	);
}
