import {
	isAutonomyPoint,
	t,
	type AutonomyLevel,
	type AutonomyPoint,
	type Locale,
	type MessageKey,
	type SessionEvent,
} from '@brigadir/core';
import { Chevron } from './ui/Controls';
import { Glyph, GaugeGlyph } from './ui/Glyph';
import { autonomyGaugeShare, autonomyLevelName, autonomyPointLabel } from './autonomy-ui';
import service from './Crew.module.css';
import styles from './AutonomyRow.module.css';

type Decided = Extract<SessionEvent, { kind: 'autonomy.decided' }>;
type LevelChange = Extract<SessionEvent, { kind: 'autonomy.level' }>;
/** Any `autonomy.*` fact; the kinds other slices add are read by their fields, so a new kind needs no new row. */
export type AutonomyFact = { kind: string } & Record<string, unknown>;

/** spec/autonomy#rows: who answered a point, in the row's quiet words. */
const decidedWords: Partial<Record<AutonomyPoint, MessageKey>> = {
	plan: 'plan approved by Brigadir',
	planDisputes: 'arbiter',
	codeDisputes: 'arbiter',
	hire: 'hired by Brigadir',
	model: 'model chosen by Brigadir',
	workerQuestions: 'arbiter answered',
	pullRequest: 'pull request opened by the agent',
	ci: 'CI fix',
	budget: 'stopped at the budget',
};
const deciderWords = {
	host: 'decided by Brigadir',
	arbiter: 'decided by the arbiter',
	agent: 'decided by the agent',
} as const satisfies Record<Decided['by'], MessageKey>;
/** spec/autonomy#rows «Back to you»: why a point the level gives away came back to the person. */
const reasonWords: Record<string, MessageKey> = {
	'no-arbiter': 'no arbiter is available',
	'no-plan-review': 'no plan review',
	'stop-list': 'the stop list',
	'ci-failed': 'two CI fixes failed',
};

function Gauge({ level }: { level: AutonomyLevel | null }) {
	// A row draws the level's needle; Custom's own share is the table's, which the row does not carry — it stands where Medium does.
	return (
		<GaugeGlyph
			size={13}
			share={level ? autonomyGaugeShare(level === 'custom' ? 'medium' : level, null) : 0}
		/>
	);
}

/** spec/autonomy#task-level: the first row of a task with its own level — `autonomy <level>`. */
export function AutonomyStartRow({ level, locale }: { level: AutonomyLevel; locale: Locale }) {
	return (
		<div className={service.service} data-autonomy-row="start">
			<Gauge level={level} />
			<small>{t(locale, 'autonomy')}</small>
			<span className={service.label}>{autonomyLevelName(locale, level)}</span>
		</div>
	);
}

/**
 * spec/autonomy#rows: one service row per autonomy fact, after the point's own row. A decision reads `<who> · <summary>`; the agent's own
 * record unfolds to the decision and its reason. A change of the task's level reads `autonomy <level> · from now on`. A point that came
 * back to the person — any fact with a `point` and a `reason` — reads `<point> · goes to you · <reason>` with the amber sign.
 */
export function AutonomyRow({
	event,
	locale,
	open,
	onToggle,
}: {
	event: AutonomyFact;
	locale: Locale;
	open: boolean;
	onToggle(event: React.SyntheticEvent<HTMLDetailsElement>): void;
}) {
	if (event.kind === 'autonomy.level') {
		const e = event as unknown as LevelChange;
		return (
			<div className={service.service} data-autonomy-row="level">
				<Gauge level={e.level} />
				<small>{t(locale, 'autonomy')}</small>
				<span className={service.label}>
					{e.level ? autonomyLevelName(locale, e.level) : t(locale, 'as in Settings')}
				</span>
				<small>
					{e.reason === 'no-worktree'
						? t(locale, 'the move into a worktree failed')
						: t(locale, 'from now on')}
				</small>
			</div>
		);
	}
	if (event.kind === 'autonomy.decided') {
		const e = event as unknown as Decided,
			words = t(locale, (e.point && decidedWords[e.point]) || deciderWords[e.by]),
			head = (
				<>
					<Gauge level={e.level} />
					<small>{words}</small>
					<span className={service.label}>{e.summary}</span>
				</>
			);
		if (e.ref.kind !== 'decision')
			return (
				<div
					className={service.service}
					data-autonomy-row="decided"
					data-point={e.point ?? undefined}>
					{head}
				</div>
			);
		return (
			<details
				className={service.answer}
				data-autonomy-row="decided"
				open={open}
				onToggle={onToggle}>
				<summary className={service.service}>
					<Chevron />
					{head}
				</summary>
				<p>
					{e.ref.decision}
					{'\n'}
					<span className={styles.reason}>
						{t(locale, 'Reason')}: {e.ref.reason}
					</span>
				</p>
			</details>
		);
	}
	const point = isAutonomyPoint(event.point) ? event.point : null,
		reason = typeof event.reason === 'string' ? reasonWords[event.reason] : undefined;
	if (!point) return null;
	return (
		<div className={service.service} data-autonomy-row="to-you" data-point={point}>
			<span className={styles.sign}>
				<Glyph name="review-warning" size={13} />
			</span>
			<span className={service.label}>{t(locale, autonomyPointLabel[point])}</span>
			<small>
				{t(locale, 'goes to you')}
				{reason && ` · ${t(locale, reason)}`}
			</small>
		</div>
	);
}
