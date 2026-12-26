import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
	botNameTaken,
	closedToday,
	commitCount,
	liveReviewTask,
	isPRAgent,
	prTask,
	MAIN_TREE_ID,
	newPRChoices,
	relativeAge,
	reviewerDefaults,
	stuckEntries,
	suggestsPR,
	botTemplate,
	t,
	type AgentTask,
	type ForgeScope,
	type Locale,
	type MessageKey,
	type WorkspaceSnapshot,
} from '@brigadir/core';
import { requestForgeAction } from './Forge';
import { NewPRButton } from './NewPRButton';
import { ProjectTitlebar, taskStatusLabel, TitlebarTools } from './ProjectBoard';
import { mainTreeTask, sectionHost, type useBoardPRs } from './ProjectPRs';
import { usePRColumn } from './pr-agent';
import { PRAgentColumn } from './PRAgentColumn';
import { PROverview } from './PROverview';
import { QueueMark, type QueueEntry } from './PRQueueRow';
import { queueReason } from './pr-queue-view';
import type { QueueGroups } from './SidebarPRs';
import { useBotDirectory } from './bots-data';
import { sectionKey, sectionPR, selectSectionPR, usePRSection, walkable } from './pr-section';
import { useWorkspace } from './store';
import { canNudge, NudgeDialog, useCanNudge, useNudge } from './NudgeDialog';
import { Button, Choice, IconButton, StatusIcon } from './ui/Controls';
import { EmptyState } from './ui/EmptyState';
import { Glyph } from './ui/Glyph';
import { ListRow } from './ui/ListCard';
import { SummaryBlock, SummaryColumns, SummaryFact, SummaryPage } from './ui/SummaryPage';
import { Delayed, SkeletonText } from './ui/Loading';
import { BotIcon } from './ui/ProjectIcon';
import { repoName } from './ui/RepoPicker';
import { toastError } from './ui/Toast';
import s from './PRSection.module.css';

type Props = {
	prs: ReturnType<typeof useBoardPRs>;
	groups: QueueGroups;
	workspace: WorkspaceSnapshot;
	locale: Locale;
	search(): void;
};

/** The page and the agent's column side by side; below this the column stands over the page. */
const besideWidth = 940;
/**
 * spec/pull-requests-and-ci#pr-queue: the Pull requests section beside its queue — the page of the chosen PR (the one of a task's work area), or, when
 * nothing needs the person, what is worth a look (spec/pull-requests-and-ci#pr-queue-idle).
 */
export function PRSection(props: Props) {
	const { prs, groups, locale, search } = props,
		selected = usePRSection((state) => state.selected),
		needs = groups.find(({ group }) => group === 'needs')?.entries;
	// On entering: the PR asked for by name, the one left open while it still needs the person, else the first that does.
	useEffect(() => {
		if (!prs.loaded) return;
		const { selected, asked } = usePRSection.getState();
		usePRSection.setState({ asked: false });
		if (asked) return;
		const stays =
			selected && needs?.some(({ item }) => sectionKey(sectionPR(item)) === sectionKey(selected));
		if (stays) return;
		if (needs?.[0]) selectSectionPR(sectionPR(needs[0].item));
		else usePRSection.setState({ selected: null });
	}, [prs.loaded]);
	return (
		<section className={s.screen} data-pr-section aria-label={t(locale, 'Pull requests (section)')}>
			<ProjectTitlebar
				title={
					<span className={s.titleName}>
						<Glyph name="pr-branch" size={16} />
						<span>{t(locale, 'Pull requests (section)')}</span>
					</span>
				}>
				<TitlebarTools locale={locale} onSearch={search} />
			</ProjectTitlebar>
			{selected ? (
				<SectionPage key={sectionKey(selected)} {...props} />
			) : !prs.loaded ? (
				<Delayed>
					<div className={s.idle}>
						<SkeletonText lines={8} />
					</div>
				</Delayed>
			) : prs.auth !== 'ready' ? (
				<EmptyState
					glyph="github"
					title={t(
						locale,
						prs.auth === 'missing'
							? 'Install GitHub CLI (gh) to create pull requests.'
							: prs.auth === 'login'
								? 'Sign in with gh auth login to use GitHub.'
								: 'GitHub status could not be read.'
					)}>
					<Button onClick={() => void prs.refresh(true)}>{t(locale, 'Retry')}</Button>
				</EmptyState>
			) : (
				<Idle {...props} />
			)}
			<NudgeDialog locale={locale} />
		</section>
	);
}

function SectionPage({ groups, workspace, locale, prs }: Props) {
	const pr = usePRSection((state) => state.selected)!,
		files = usePRSection((state) => state.files),
		[task, setTask] = useState<AgentTask | null>(null),
		[failed, setFailed] = useState(0),
		frame = useRef<HTMLDivElement>(null),
		[over, setOver] = useState(false),
		asked = usePRColumn((state) => state.open),
		agent = liveReviewTask(workspace.tasks, pr),
		listed = groups
			.flatMap(({ entries }) => entries)
			.find(({ item }) => sectionKey(sectionPR(item)) === sectionKey(pr)),
		origin = prTask(
			workspace.tasks.filter((item) => !isPRAgent(item)),
			pr.projectId,
			{ scopeId: pr.scopeId, number: pr.number, url: listed?.item.pr.url }
		);
	useLayoutEffect(() => {
		const node = frame.current;
		if (!node) return;
		const read = () => setOver(node.clientWidth < besideWidth);
		read();
		const observer = new ResizeObserver(read);
		observer.observe(node);
		return () => observer.disconnect();
	}, [Boolean(task)]);
	// Until the person opens or hides it, the column is there for a PR that has an agent, where it has room of its own.
	const column = asked ?? (!!agent && !over);
	useEffect(() => {
		let active = true;
		void mainTreeTask(pr.projectId).then(
			(value) => active && setTask(value),
			() => {
				if (!active) return;
				setFailed((value) => value + 1);
				toastError(t(locale, 'Could not read the pull request.'));
			}
		);
		return () => {
			active = false;
			// What the person did on the page (a review, a merge, drafts) may have moved the PR to another group.
			void prs.refresh();
		};
	}, []);
	const target = useMemo(
		() => ({ scopeId: pr.scopeId, number: pr.number }),
		[pr.scopeId, pr.number]
	);
	const host = useMemo(() => task && sectionHost({ task, target, locale }), [task, target, locale]);
	const line = walkable(groups.flatMap(({ entries }) => entries)),
		at = line.findIndex(({ item }) => sectionKey(sectionPR(item)) === sectionKey(pr)),
		// A PR that left the queue (merged here a minute ago) still leads on to the first one.
		before = at > 0 ? line[at - 1] : null,
		next = line[at + 1] ?? null;
	if (!task || !host)
		return failed ? (
			<EmptyState glyph="pr-branch" title={t(locale, 'Could not read the pull request.')} />
		) : (
			<Delayed>
				<div className={s.idle}>
					<SkeletonText lines={8} />
				</div>
			</Delayed>
		);
	return (
		<div className={s.frame} ref={frame}>
			<PROverview
				task={task}
				target={target}
				agentShown={column}
				locale={locale}
				projectName={workspace.projects.find((item) => item.id === pr.projectId)?.name ?? ''}
				links={host.links}
				code={{ ...host.code, filesSlot: files }}
				origin={
					// spec/pull-requests-and-ci#pr-overview: Tasks leaves the task out while its PR is open, so its PR leads to it.
					origin && (
						<Button
							size="s"
							variant="ghost"
							className={s.origin}
							data-pr-origin={origin.id}
							title={`${t(locale, 'Open the task')} · ${origin.title}`}
							onClick={() => useWorkspace.getState().selectTask(origin.projectId, origin.id)}>
							<StatusIcon
								status={origin.status}
								label={taskStatusLabel(origin, locale)}
								size={12}
							/>
							<span>{origin.title}</span>
						</Button>
					)
				}
				nav={
					<>
						{line.length > 0 && (
							<span className={s.nav}>
								{at >= 0 && (
									<small>
										{t(locale, '{n} of {total}')
											.replace('{n}', String(at + 1))
											.replace('{total}', String(line.length))}
									</small>
								)}
								<IconButton
									label={t(locale, 'Previous pull request')}
									data-pr-previous
									disabled={!before}
									onClick={() => before && selectSectionPR(sectionPR(before.item))}>
									<Glyph name="chevron-left" size={11} />
								</IconButton>
								<IconButton
									label={t(locale, 'Next pull request')}
									data-pr-next
									disabled={!next}
									onClick={() => next && selectSectionPR(sectionPR(next.item))}>
									<Glyph name="sidebar-chevron" size={11} />
								</IconButton>
							</span>
						)}
						<Button
							data-pr-agent-toggle
							aria-pressed={column}
							data-selected={column || undefined}
							title={t(locale, column ? 'Hide the agent’s chat' : 'Show the agent’s chat')}
							onClick={() => usePRColumn.setState({ open: !column })}>
							{agent && busyAgent.includes(agent.status) ? (
								<StatusIcon
									status={agent.status}
									label={taskStatusLabel(agent, locale)}
									size={12}
								/>
							) : (
								<Glyph name="generate" size={12} />
							)}
							<span className={s.agentWord}>{t(locale, 'Agent')}</span>
						</Button>
					</>
				}
			/>
			{column && <PRAgentColumn task={task} target={target} locale={locale} over={over} />}
		</div>
	);
}
const busyAgent: readonly string[] = ['preparing', 'working', 'needs-you'];

type Ready = { key: Pick<AgentTask, 'projectId' | 'id'>; item: ForgeScope; place: string };
/** Branches on GitHub without a PR: the projects' main trees and the freshest tasks. At most this many places are read. */
const readyPlaces = 16;
function useReadyBranches(workspace: WorkspaceSnapshot, project: string | null): Ready[] {
	const [ready, setReady] = useState<Ready[]>([]);
	useEffect(() => {
		let active = true;
		const projects = workspace.projects.filter((item) => !project || item.id === project),
			keys: Ready['key'][] = [
				...projects.map((item) => ({ projectId: item.id, id: MAIN_TREE_ID })),
				...workspace.tasks
					.filter(
						(task) =>
							!task.archived &&
							task.id !== MAIN_TREE_ID &&
							task.hasStarted &&
							projects.some((item) => item.id === task.projectId)
					)
					.sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '')),
			].slice(0, readyPlaces);
		void Promise.allSettled(
			keys.map(async (key) =>
				newPRChoices(await window.brigadir.readForge(key, false), null)
					.filter(suggestsPR)
					.map(({ item }) => {
						const name = projects.find((value) => value.id === key.projectId)?.name ?? '';
						return {
							key: { projectId: key.projectId, id: key.id },
							item,
							place: repoName(item.scope, name),
						};
					})
			)
		).then((results) => {
			if (!active) return;
			const seen = new Set<string>();
			setReady(
				results
					.flatMap((result) => (result.status === 'fulfilled' ? result.value : []))
					.filter(({ key, item }) => {
						const id = `${key.projectId}/${item.repository?.name ?? item.scope.id}/${item.git.branch}`;
						return !seen.has(id) && !!seen.add(id);
					})
			);
		});
		return () => {
			active = false;
		};
	}, [project]);
	return ready;
}

/** spec/pull-requests-and-ci#pr-queue-idle: nothing needs the person — what got stuck, branches without a PR, what is under way, what happened today. */
function Idle({ prs, groups, workspace, locale }: Props) {
	const project = usePRSection((state) => state.project),
		mine = usePRSection((state) => state.mine),
		ready = useReadyBranches(workspace, project),
		{ bots } = useBotDirectory(),
		slack = useWorkspace((state) => state.appearance.modules.slack),
		now = Date.now(),
		nudge = useCanNudge(slack);
	const of = (name: string) => groups.find(({ group }) => group === name)?.entries ?? [];
	const needs = of('needs'),
		stuck = stuckEntries(of('waiting'), now).slice(0, 5),
		progress = of('progress'),
		today = of('done').filter(({ item }) => closedToday(item.pr, now)),
		moving = progress.length + of('waiting').length,
		none = !needs.length && !moving && !of('drafts').length,
		reviewer = bots.some((view) => view.bot.template === 'prReviewer');
	const open = (entry: QueueEntry) => selectSectionPR(sectionPR(entry.item));
	const side = (entry: QueueEntry, at: string) => {
		const why = queueReason(locale, entry);
		return (
			<SummaryFact
				key={sectionKey(sectionPR(entry.item))}
				mark={<QueueMark entry={entry} />}
				title={`${why.text} · #${entry.item.pr.number}`}
				note={`${entry.item.pr.title} · ${relativeAge(locale, at, now)}`}
				onClick={() => open(entry)}
			/>
		);
	};
	return (
		<SummaryPage className={s.idle} data-pr-idle={none ? 'none' : needs.length ? 'needs' : 'quiet'}>
			<header>
				<h1>
					{t(
						locale,
						needs.length
							? 'Choose a pull request'
							: none
								? 'No open pull requests'
								: 'Nothing needs you'
					)}
				</h1>
				{!needs.length && !none && (
					<p>
						{t(locale, 'When a pull request needs your decision, it comes first in the queue.')}
					</p>
				)}
				{none && !ready.length && (
					<div data-size="m">
						<NewPRButton
							locale={locale}
							repos={prs.repos.filter(
								(repo) => repo.repository && (!project || repo.projectId === project)
							)}
							projects={workspace.projects}
						/>
					</div>
				)}
			</header>
			<SummaryColumns
				side={
					(progress.length > 0 || today.length > 0) && (
						<>
							{progress.length > 0 && (
								<section data-idle="progress">
									<h2>
										{t(locale, 'In progress')} <small>{progress.length}</small>
									</h2>
									{progress.slice(0, 5).map((entry) => side(entry, entry.item.pr.updatedAt))}
								</section>
							)}
							{today.length > 0 && (
								<section data-idle="today">
									<h2>{t(locale, 'Done today')}</h2>
									{today
										.slice(0, 5)
										.map((entry) => side(entry, entry.item.pr.closedAt ?? entry.item.pr.updatedAt))}
								</section>
							)}
						</>
					)
				}>
				{stuck.length > 0 && (
					<SummaryBlock
						title={t(locale, 'Stuck')}
						note={t(locale, 'a day or more without a move')}
						data-idle="stuck">
						{stuck.map((entry) => {
							const why = queueReason(locale, entry),
								{ pr } = entry.item;
							return (
								<ListRow
									key={sectionKey(sectionPR(entry.item))}
									tall
									lead={<QueueMark entry={entry} size={28} />}
									title={`${pr.title} #${pr.number}`}
									detail={
										<>
											<b className={s.late}>{relativeAge(locale, pr.updatedAt, now)}</b> ·{' '}
											{[why.text, why.detail].filter(Boolean).join(' · ')}
										</>
									}
									control={
										<>
											{nudge && canNudge(entry) && (
												<Button
													title={t(locale, 'Remind in Slack')}
													data-nudge-pr={pr.number}
													onClick={() => useNudge.setState({ entry })}>
													<Glyph name="slack" size={12} />
													{t(locale, 'Remind')}
												</Button>
											)}
											<Button onClick={() => open(entry)}>{t(locale, 'Open')}</Button>
										</>
									}
									onActivate={() => open(entry)}
								/>
							);
						})}
					</SummaryBlock>
				)}
				{ready.length > 0 && (
					<SummaryBlock
						title={t(locale, 'Ready for a PR')}
						note={t(locale, 'pushed branches without a pull request')}
						data-idle="ready">
						{ready.map(({ key, item, place }) => (
							<ListRow
								key={`${key.projectId}/${key.id}/${item.scope.id}`}
								tall
								lead={
									<span className={s.branch}>
										<Glyph name="sidebar-branch" size={14} />
									</span>
								}
								title={<code>{item.git.branch}</code>}
								detail={[
									place,
									commitCount(locale, item.git.ahead),
									item.pushed?.at && relativeAge(locale, item.pushed.at, now),
								]
									.filter(Boolean)
									.join(' · ')}
								control={
									<Button
										appearance={none ? 'primary' : 'neutral'}
										data-idle-create-pr={item.git.branch ?? ''}
										onClick={() => createPR(key, item.scope.id)}>
										{t(locale, 'Create PR')}
									</Button>
								}
							/>
						))}
					</SummaryBlock>
				)}
				{!reviewer && !mine && (
					<ReviewerCard
						locale={locale}
						names={bots.map((view) => view.bot)}
						projects={workspace.projects.map((item) => item.id)}
					/>
				)}
			</SummaryColumns>
		</SummaryPage>
	);
}
function createPR(key: Ready['key'], scopeId: string) {
	const store = useWorkspace.getState();
	requestForgeAction(key, 'pr', scopeId);
	if (key.id === MAIN_TREE_ID) void store.openMainTree(key.projectId, scopeId);
	else store.selectTask(key.projectId, key.id);
}
const reviewerName = 'Scout';
/** The PR reviewer bot in one step: which PRs it reads, then on. Everything else is in the bot's own settings. */
function ReviewerCard({
	locale,
	names,
	projects,
}: {
	locale: Locale;
	names: Parameters<typeof botNameTaken>[1];
	projects: string[];
}) {
	const [takes, setTakes] = useState({
			waiting: reviewerDefaults.waiting,
			fromTasks: reviewerDefaults.fromTasks,
			other: reviewerDefaults.other,
		}),
		[busy, setBusy] = useState(false);
	const template = botTemplate('prReviewer'),
		options: { key: keyof typeof takes; label: MessageKey }[] = [
			{ key: 'waiting', label: 'Waiting for you' },
			{ key: 'fromTasks', label: 'From Brigadir tasks' },
			{ key: 'other', label: 'Other pull requests' },
		];
	const turnOn = async () => {
		setBusy(true);
		try {
			let name = reviewerName;
			for (let n = 2; botNameTaken(name, names); n++) name = `${reviewerName} ${n}`;
			await window.brigadir.botAction({
				kind: 'create',
				draft: {
					name,
					template: 'prReviewer',
					enabledTriggers: template.triggers.map((_, index) => index),
					instructions: template.instructions ? t(locale, template.instructions) : '',
					icon: template.icon.name
						? { kind: 'lucide', name: template.icon.name, color: template.icon.color, by: 'agent' }
						: null,
					projects,
					agent: null,
					permissions: template.permissions,
					slack: 'brigadir',
					settings: { ...reviewerDefaults, ...takes },
				},
			});
		} catch {
			toastError(t(locale, 'Could not create the bot.'));
			setBusy(false);
		}
	};
	return (
		<section className={s.reviewer} data-idle="reviewer">
			<BotIcon
				bot={{
					id: 'new-bot',
					name: reviewerName,
					icon: template.icon.name
						? { kind: 'lucide', name: template.icon.name, color: template.icon.color, by: 'agent' }
						: null,
				}}
				slot={0}
				size={28}
			/>
			<div>
				<h2>{t(locale, 'Let Scout review pull requests')}</h2>
				<p>
					{t(
						locale,
						'A bot reads new commits, drafts comments for you and says when a pull request needs your decision.'
					)}
				</p>
				<div className={s.takes} data-size="s">
					{options.map(({ key, label }) => (
						<label key={key}>
							<Choice
								type="checkbox"
								label={t(locale, label)}
								checked={takes[key]}
								disabled={busy}
								onChange={(event) => {
									const { checked } = event.target;
									setTakes((value) => ({ ...value, [key]: checked }));
								}}
							/>
							<span>{t(locale, label)}</span>
						</label>
					))}
				</div>
				<div data-size="m">
					<Button
						disabled={busy || !projects.length || !Object.values(takes).some(Boolean)}
						data-turn-on-reviewer
						onClick={() => void turnOn()}>
						{t(locale, 'Turn on')}
					</Button>
				</div>
			</div>
		</section>
	);
}
