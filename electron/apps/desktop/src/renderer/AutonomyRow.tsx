import {
	autonomyCIFixes,
	gapCount,
	isAutonomyPoint,
	isAutonomyReturnReason,
	providerName,
	t,
	workerCount,
	type AgentProvider,
	type ArbiterRuling,
	type AutonomyParts,
	type AutonomyReturnReason,
	type AutonomyLevel,
	type AutonomyPoint,
	type Locale,
	type MessageKey,
	type SessionEvent,
	type TaskKey,
	type TaskReviewView,
} from '@brigadir/core';
import { Chevron } from './ui/Controls';
import { Tag } from './ui/Tag';
import { Glyph, GaugeGlyph } from './ui/Glyph';
import { autonomyGaugeShare, autonomyLevelName, autonomyPointLabel } from './autonomy-ui';
import { useTaskReview } from './TaskReview';
import service from './Crew.module.css';
import styles from './AutonomyRow.module.css';

type Decided = Extract<SessionEvent, { kind: 'autonomy.decided' }>;
type LevelChange = Extract<SessionEvent, { kind: 'autonomy.level' }>;
/** Any `autonomy.*` fact; the kinds other slices add are read by their fields, so a new kind needs no new row. */
export type AutonomyFact = { kind: string } & Record<string, unknown>;
/** spec/autonomy#rows: the arbiter's ruling an open-findings row unfolds to — its round's `task-review.arbiter` (`ruled`). */
export type AutonomyRuling = { provider: AgentProvider; rulings: ArbiterRuling[] };

const deciderWords = {
	host: 'decided by Brigadir',
	arbiter: 'decided by the arbiter',
} as const satisfies Record<Exclude<Decided['by'], 'agent'>, MessageKey>;
/** spec/autonomy#rows «Back to you»: why a point the level gives away came back to the person. */
const reasonWords: Record<AutonomyReturnReason, MessageKey> = {
	'no-arbiter': 'no arbiter is available',
	'arbiter-failed': 'the arbiter failed',
	'no-plan-review': 'no plan review',
	'stop-list': 'the stop list',
	'ci-failed': 'two CI fixes failed',
	'no-pull-request': 'no pull request',
};

/**
 * spec/autonomy#decisions: the parts of a decision's row. A journal written before the host kept `parts` carries only the English summary;
 * its known shapes are read back into parts, so an older row reads in the interface language too.
 */
function decidedParts(e: Decided): AutonomyParts | null {
	if (e.parts) return e.parts;
	const s = e.summary;
	let m: RegExpExecArray | null;
	switch (e.point) {
		case 'gaps':
			m = /^(\d+) gaps? in the ticket$/.exec(s);
			return m ? { count: Number(m[1]) } : null;
		case 'hire':
			m = /(\d+) workers?$/.exec(s);
			return m ? { count: Number(m[1]) } : null;
		case 'model':
			m = /^model (.+) · chosen by Brigadir$/.exec(s);
			return m ? { name: m[1]! } : null;
		case 'workerQuestions':
			m = /^arbiter answered (.+)$/.exec(s);
			return m ? { name: m[1]! } : null;
		case 'planDisputes':
		case 'codeDisputes': {
			m = /^arbiter · (claude|codex)(?: · fix (\d+))?(?: · accept (\d+))?$/.exec(s);
			return m
				? {
						provider: m[1] as AgentProvider,
						fix: Number(m[2] ?? 0),
						accept: Number(m[3] ?? 0),
					}
				: null;
		}
		default:
			return null;
	}
}
/** `fix 2 · accept 1` in the interface language. */
function rulingWords(locale: Locale, fix: number, accept: number) {
	return [
		fix ? t(locale, 'fix {n}').replace('{n}', String(fix)) : '',
		accept ? t(locale, 'accept {n}').replace('{n}', String(accept)) : '',
	]
		.filter(Boolean)
		.join(' · ');
}
/**
 * spec/autonomy#rows: a decision's row as words — who decided (`words`, and a second quiet word `second`), the main part and the quiet
 * words after it (`trailing`: at the row's end, or right after the main part when the sentence goes on, `inline`). Every
 * part comes from the catalog (rule 8); the host's English summary stands only for the agent's own words (a topic) and for a shape the
 * row does not know.
 */
export function decidedRow(
	e: Decided,
	agent: string,
	locale: Locale,
	ruling?: AutonomyRuling | null
): { words: string; second?: string; main: string; trailing: string; inline?: boolean } {
	const ref = e.ref,
		parts = decidedParts(e);
	if (ref.kind === 'pullRequest' && e.point === 'budget')
		return {
			words: t(locale, 'stopped at the budget'),
			main: t(locale, 'draft pull request #{n}').replace('{n}', ref.id),
			trailing: '',
		};
	if (ref.kind === 'pullRequest')
		return {
			words: t(locale, 'pull request #{n}').replace('{n}', ref.id),
			main: t(locale, 'opened by {agent}').replace('{agent}', agent),
			trailing: '',
		};
	if (ref.kind === 'run' && ref.attempt)
		return {
			words: t(locale, 'CI fix'),
			main:
				t(locale, '{n} of {total}')
					.replace('{n}', String(ref.attempt))
					.replace('{total}', String(autonomyCIFixes)) + (ref.workflow ? ` · ${ref.workflow}` : ''),
			trailing: '',
		};
	switch (e.point) {
		case 'plan':
			// The host approves a plan only after its plan review (spec/autonomy#plan).
			return {
				words: t(locale, 'plan approved by Brigadir'),
				main: '',
				trailing: t(locale, 'after the plan review'),
			};
		case 'planDisputes':
		case 'codeDisputes': {
			const provider = ruling?.provider ?? parts?.provider,
				counts = ruling
					? {
							fix: ruling.rulings.filter((item) => item.ruling === 'fix').length,
							accept: ruling.rulings.filter((item) => item.ruling === 'accept').length,
						}
					: parts && (parts.fix !== undefined || parts.accept !== undefined)
						? { fix: parts.fix ?? 0, accept: parts.accept ?? 0 }
						: null;
			// The canvas's `arbiter · Codex`: both quiet words; the counts at the end.
			return {
				words: t(locale, 'arbiter'),
				...(provider ? { second: providerName(provider) } : {}),
				main: '',
				trailing: counts ? rulingWords(locale, counts.fix, counts.accept) : e.summary,
			};
		}
		case 'gaps':
			return {
				words: t(locale, 'decided by {agent}').replace('{agent}', agent),
				main:
					parts?.count !== undefined
						? t(locale, '{gaps} in the ticket').replace('{gaps}', gapCount(locale, parts.count))
						: e.summary,
				trailing: '',
			};
		case 'hire':
			return {
				words: t(locale, 'hired by Brigadir'),
				main: parts?.count !== undefined ? workerCount(locale, parts.count) : e.summary,
				trailing: '',
			};
		case 'model': {
			// `model <model> · chosen by Brigadir`: the model sits inside the sentence, where each language puts it.
			const [before = '', after = ''] = t(locale, 'model {model} · chosen by Brigadir').split(
				'{model}'
			);
			return {
				words: before.trim(),
				main: parts?.name ?? e.summary,
				trailing: after.trim(),
				inline: true,
			};
		}
		case 'workerQuestions':
			return {
				words: t(locale, 'arbiter answered'),
				main: parts?.name ?? e.summary,
				trailing: '',
			};
		case 'budget':
			// spec/autonomy#budget: the answer to the budget question; its draft pull request is the row above.
			return {
				words: t(locale, 'stopped at the budget'),
				main: ref.kind === 'budget' ? t(locale, 'Finish turns, then stop') : e.summary,
				trailing: '',
			};
		case 'ci':
			return { words: t(locale, 'CI fix'), main: e.summary, trailing: '' };
		default:
			// The agent's own record and its decided question: the topic is the agent's own words.
			return {
				words:
					e.by === 'agent'
						? t(locale, 'decided by {agent}').replace('{agent}', agent)
						: t(locale, deciderWords[e.by]),
				main: e.summary,
				trailing: '',
			};
	}
}
/** spec/chat#find-in-view: what an autonomy row reads, for the chat's find. */
export function autonomyRowText(
	event: AutonomyFact,
	agent: string,
	locale: Locale,
	ruling?: AutonomyRuling | null,
	/** The findings' current texts by id, when the review is at hand; the ruling's kept `title` otherwise. */
	findingTexts?: ReadonlyMap<string, string>
): string {
	if (event.kind === 'autonomy.level') {
		const e = event as unknown as LevelChange;
		return [
			t(locale, 'autonomy'),
			e.level ? autonomyLevelName(locale, e.level) : t(locale, 'as in Settings'),
			e.start
				? ''
				: e.reason === 'no-worktree'
					? t(locale, 'the move into a worktree failed')
					: t(locale, 'from now on'),
		]
			.filter(Boolean)
			.join(' ');
	}
	if (event.kind === 'autonomy.decided') {
		const e = event as unknown as Decided,
			row = decidedRow(e, agent, locale, ruling);
		return [
			row.words,
			row.second,
			row.main,
			row.trailing,
			...(e.ref.kind === 'decision'
				? [e.ref.decision, `${t(locale, 'Reason')}: ${e.ref.reason}`]
				: []),
			...(ruling?.rulings.flatMap((item) => [
				t(locale, item.ruling),
				findingTexts?.get(item.findingId) ?? item.title ?? '',
				item.reason,
			]) ?? []),
		]
			.filter(Boolean)
			.join(' ');
	}
	if (event.kind === 'autonomy.unguarded')
		return `${t(locale, 'Commands are not held in this session')} ${t(locale, 'the stop list is only an instruction')}`;
	const point = isAutonomyPoint(event.point) ? event.point : null;
	if (!point) return '';
	return [
		t(locale, autonomyPointLabel[point]),
		t(locale, 'goes to you'),
		isAutonomyReturnReason(event.reason) ? t(locale, reasonWords[event.reason]) : '',
	]
		.filter(Boolean)
		.join(' ');
}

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

/** The texts of a task's findings by id: a code review's comments and a plan review's findings, of every review it keeps. */
export function reviewFindingTexts(view: TaskReviewView): ReadonlyMap<string, string> {
	const texts = new Map<string, string>();
	for (const review of [...view.past, ...(view.review ? [view.review] : [])])
		for (const finding of review.findings ?? []) texts.set(finding.id, finding.text);
	for (const comment of view.comments) texts.set(comment.id, comment.text);
	return texts;
}
/**
 * spec/autonomy#rows: the arbiter's ruling unfolded — each finding with its ruling as the shared tag (`fix` accent, `accept` neutral),
 * its text and the arbiter's reason under it, on a rule under the row.
 */
function Rulings({
	task,
	ruling,
	locale,
}: {
	task: TaskKey | null;
	ruling: AutonomyRuling;
	locale: Locale;
}) {
	const texts = reviewFindingTexts(useTaskReview(task));
	return (
		<div className={service.answerBody}>
			<div className={styles.rulings}>
				{ruling.rulings.map((item) => (
					<div key={item.findingId} className={styles.ruling} data-ruling={item.ruling}>
						<Tag tone={item.ruling === 'fix' ? 'accent' : 'neutral'}>{t(locale, item.ruling)}</Tag>
						<span className={styles.finding}>
							<b>{texts.get(item.findingId) ?? item.title ?? item.findingId}</b>
							<small>{item.reason}</small>
						</span>
					</div>
				))}
			</div>
		</div>
	);
}

/**
 * spec/autonomy#rows: one service row per autonomy fact, after the point's own row. A decision reads `<who> · <parts>`; the agent's own
 * record unfolds to the decision and its reason, the arbiter's ruling to each finding with its ruling. A change of the task's level reads
 * `autonomy <level> · from now on`; the level a task started with, `autonomy <level>`. A point that came back to the person — any fact
 * with a `point` and a `reason` — reads `<point> · goes to you · <reason>` with the amber sign.
 */
export function AutonomyRow({
	event,
	agent,
	locale,
	open,
	onToggle,
	ruling = null,
	task = null,
}: {
	event: AutonomyFact;
	/** The task's agent by name (`Claude`, `Codex`): `decided by Claude`, `opened by Codex`. */ agent: string;
	locale: Locale;
	open: boolean;
	onToggle(event: React.SyntheticEvent<HTMLDetailsElement>): void;
	/** The arbiter's ruling of an open-findings decision, when the journal has it. */ ruling?: AutonomyRuling | null;
	/** The task whose findings the ruling names. */ task?: TaskKey | null;
}) {
	if (event.kind === 'autonomy.level') {
		const e = event as unknown as LevelChange;
		if (e.start && e.level) return <AutonomyStartRow level={e.level} locale={locale} />;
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
			dispute = e.point === 'planDisputes' || e.point === 'codeDisputes',
			shown = dispute && ruling?.rulings.length ? ruling : null,
			{ words, second, main, trailing, inline } = decidedRow(e, agent, locale, shown),
			// The canvas's plan and arbiter rows: who decided on the left, the quiet words at the end — or, where the sentence goes on
			// (`model <model> · chosen by Brigadir`), right after the main part, the empty label taking the rest of the row.
			head = (
				<>
					<Gauge level={e.level} />
					{words && <small>{words}</small>}
					{second && <small>{second}</small>}
					{inline ? (
						<>
							<span className={`${service.label} ${styles.inline}`}>{main}</span>
							{trailing && <small>{trailing}</small>}
							<span className={service.label} />
						</>
					) : (
						<>
							<span className={service.label}>{main}</span>
							{trailing && <small>{trailing}</small>}
						</>
					)}
				</>
			);
		if (e.ref.kind !== 'decision' && !shown)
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
				data-point={e.point ?? undefined}
				open={open}
				onToggle={onToggle}>
				<summary className={service.service}>
					<Chevron />
					{head}
				</summary>
				{e.ref.kind === 'decision' ? (
					<p>
						{e.ref.decision}
						{'\n'}
						<span className={styles.reason}>
							{t(locale, 'Reason')}: {e.ref.reason}
						</span>
					</p>
				) : (
					open && shown && <Rulings task={task} ruling={shown} locale={locale} />
				)}
			</details>
		);
	}
	if (event.kind === 'autonomy.unguarded')
		return (
			<div className={service.service} data-autonomy-row="unguarded">
				<span className={styles.sign}>
					<Glyph name="review-warning" size={13} />
				</span>
				<span className={service.label}>{t(locale, 'Commands are not held in this session')}</span>
				<small>{t(locale, 'the stop list is only an instruction')}</small>
			</div>
		);
	// spec/autonomy#rows «Back to you»: `autonomy.returned`, and any later fact of the same shape.
	const point = isAutonomyPoint(event.point) ? event.point : null,
		reason = isAutonomyReturnReason(event.reason) ? reasonWords[event.reason] : undefined;
	if (!point) return null;
	return (
		<div className={service.service} data-autonomy-row="to-you" data-point={point}>
			<span className={styles.sign}>
				<Glyph name="review-warning" size={13} />
			</span>
			<small>{t(locale, autonomyPointLabel[point])}</small>
			<small>{t(locale, 'goes to you')}</small>
			<span className={service.label} />
			{reason && <small>{t(locale, reason)}</small>}
		</div>
	);
}
