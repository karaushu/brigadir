/**
 * spec/remote-access-and-mobile#phone-prs: the PR tab — the pull requests of every project in the computer's queue: whose turn it is,
 * why, and where it belongs. A row opens the PR; the project's own list with its repos stays on the project's screen.
 */
import { useMemo, useState } from 'react';
import { prAge, prQueue, t, type Locale, type PRQueueEntry } from '@brigadir/core';
import { Button } from '../../renderer/ui/Controls';
import { Highlight } from '../../renderer/ui/PanelSearch';
import { StatusTile, type StatusTone } from '../../renderer/ui/StatusTile';
import { queueGroupLabels, queueReason } from '../../renderer/pr-queue-view';
import type { QueueTone } from '../../renderer/ui/QueueRow';
import { TitleBar } from '../ui/Nav';
import { Banner } from '../ui/Cards';
import { Group, SectionHead, SheetRow } from '../ui/Sheet';
import { Empty } from '../ui/Groups';
import { Icon } from '../ui/Icon';
import { Loading } from '../ui/Loading';
import { navigate } from '../router';
import { useMobile, useOffline } from '../store';
import { loadQueue, useQueue, type QueuePR } from '../tools/queue';
import { prMatches } from '../tools/pr-list';
import { PullHint, usePull } from '../tools/PullRequests';
import s from './PullRequests.module.css';
import screen from './Screen.module.css';

const tones: Record<QueueTone, StatusTone> = {
	you: 'amber',
	good: 'green',
	live: 'accent',
	quiet: 'neutral',
};
export function PullRequestsScreen({ locale }: { locale: Locale }) {
	const { projects, lists, items, facts } = useQueue(),
		machine = useMobile((state) => state.machine),
		offline = useOffline();
	const [query, setQuery] = useState('');
	const groups = useMemo(
		() =>
			prQueue(
				items.filter((item) => prMatches(item, query)),
				facts
			),
		[items, facts, query]
	);
	const refresh = () => loadQueue(projects, true),
		pull = usePull(refresh);
	const entries = projects.map((project) => lists[project.id]);
	const read = entries.some((entry) => entry?.value),
		failed = entries.some((entry) => entry?.error),
		loading = !read && !failed && projects.length > 0,
		/** GitHub CLI is missing or signed out on the machine: the same for every project. */
		auth = entries.find((entry) => entry?.value && ['missing', 'login'].includes(entry.value.auth))
			?.value?.auth;
	const retry = (
		<Button
			size="l"
			className={screen.bannerAction}
			disabled={offline}
			onClick={() => void refresh()}>
			{t(locale, 'Retry (link)')}
		</Button>
	);
	return (
		<div className={screen.screen} data-screen="prs">
			<TitleBar title={t(locale, 'Pull requests (section)')} />
			<div ref={pull.scroller} className={screen.scroll}>
				<PullHint pull={pull} locale={locale} />
				<label className={screen.search}>
					<Icon name="search" size={18} />
					<input
						type="search"
						value={query}
						aria-label={t(locale, 'Find a PR')}
						placeholder={t(locale, 'Find a PR')}
						onChange={(event) => setQuery(event.target.value)}
					/>
				</label>
				{auth ? (
					<div className={s.banner}>
						<Banner
							amber
							data="pr-auth"
							icon={<Icon name="lock" size={20} />}
							title={t(locale, 'GitHub is not connected on {machine}').replace(
								'{machine}',
								machine
							)}
							sub={t(
								locale,
								auth === 'missing'
									? 'Install GitHub CLI (gh) to create pull requests.'
									: 'Sign in with gh auth login to use GitHub.'
							)}
							action={retry}
						/>
					</div>
				) : (
					failed && (
						<div className={s.banner}>
							<Banner
								data="pr-error"
								icon={<Icon name="x2" size={18} className={s.failed} />}
								title={t(locale, 'PRs could not be read.')}
								sub={entries.find((entry) => entry?.error)?.error ?? ''}
								action={retry}
							/>
						</div>
					)
				)}
				<div className={offline ? `${s.groups} ${screen.dim}` : s.groups} data-pr-queue>
					{groups.map(({ group, entries }) => (
						<section
							key={group}
							aria-label={t(locale, queueGroupLabels[group])}
							data-queue-group={group}>
							<SectionHead count={entries.length}>{t(locale, queueGroupLabels[group])}</SectionHead>
							<Group flat>
								{entries.map((entry) => (
									<Row
										key={`${entry.item.projectId}/${entry.item.scopeId}#${entry.item.pr.number}`}
										entry={entry}
										query={query}
										locale={locale}
									/>
								))}
							</Group>
						</section>
					))}
					{read && !groups.length && (
						<Empty
							glyph="pr-branch"
							title={t(locale, query.trim() ? 'Nothing found' : 'No open PRs')}
						/>
					)}
					{loading && !offline && <Loading locale={locale} />}
				</div>
			</div>
		</div>
	);
}
function Row({
	entry,
	query,
	locale,
}: {
	entry: PRQueueEntry<QueuePR>;
	query: string;
	locale: Locale;
}) {
	const { pr, projectId, project, scopeId, repo } = entry.item,
		why = queueReason(locale, entry),
		done = entry.group === 'done';
	return (
		<SheetRow
			icon={<StatusTile glyph="pr-branch" tone={done ? 'neutral' : tones[why.tone]} />}
			title={<Highlight text={pr.title} query={query} />}
			sub={
				<>
					<b data-tone={done ? undefined : why.tone} className={s.why}>
						{why.text}
					</b>
					{' · '}#{pr.number} · {project}
					{repo !== project && ` · ${repo}`}
				</>
			}
			tail={prAge(locale, (done && pr.closedAt) || pr.updatedAt)}
			data={{ 'queue-pr': String(pr.number) }}
			onClick={() => navigate({ screen: 'pr', projectId, scopeId, number: pr.number })}
		/>
	);
}
