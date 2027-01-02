/**
 * spec/remote-access-and-mobile#phone-bot-context: «Add to message» — the tasks, pull requests and projects the bot sees, grouped by
 * project, with a search by name, number or a pasted link. One tap adds and closes.
 */
import { useEffect, useMemo, useState } from 'react';
import { t, type AgentTask, type Locale } from '@brigadir/core';
import { statusLabels } from '../../renderer/task-line';
import { matchPulls } from '../../renderer/chat-pulls';
import { Segments, StatusIcon } from '../../renderer/ui/Controls';
import { PRStateGlyph } from '../../renderer/ui/PRGlyphs';
import { ProjectIcon } from '../../renderer/ui/ProjectIcon';
import { back } from '../router';
import { useMobile } from '../store';
import { loadPRList, usePRLists } from '../tools/prs';
import { Icon } from '../ui/Icon';
import { Loading } from '../ui/Loading';
import { Empty } from '../ui/Groups';
import { Group, Sheet, SheetRow } from '../ui/Sheet';
import { pullWords, seenProjects, type ContextItem, type ContextTab } from './message-context';
import s from './ContextSheet.module.css';
import screen from '../screens/Screen.module.css';

/** A list longer than this is for the search. */
const shownPerProject = 30;
export function ContextSheet({
	start,
	only,
	projects: withProjects,
	locale,
	add,
}: {
	start: ContextTab;
	only: readonly string[] | null;
	/** Projects can be named here (not in the chat of one project's coordinator). */ projects: boolean;
	locale: Locale;
	add(item: ContextItem): void;
}) {
	const workspace = useMobile((state) => state.workspace),
		pulls = useMobile((state) => state.modules.prs),
		lists = usePRLists((state) => state.lists);
	const [tab, setTab] = useState(start),
		[query, setQuery] = useState('');
	const all = workspace?.projects ?? [],
		seen = useMemo(() => seenProjects(workspace, only), [workspace, only?.join()]),
		needle = query.trim().toLocaleLowerCase(),
		has = (text: string) => text.toLocaleLowerCase().includes(needle);
	const key = tab === 'pr' ? seen.map((project) => project.id).join('\0') : '';
	useEffect(() => {
		if (key) for (const id of key.split('\0')) void loadPRList(id, false);
	}, [key]);
	const choose = (item: ContextItem) => {
		add(item);
		back();
	};
	const tasksOf = (projectId: string) =>
		(workspace?.tasks ?? [])
			.filter(
				(task: AgentTask) =>
					task.projectId === projectId && !task.archived && !task.parentTaskId && has(task.title)
			)
			.sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))
			.slice(0, shownPerProject);
	const pullsOf = (projectId: string) =>
		matchPulls(
			(lists[projectId]?.value?.repos ?? []).flatMap((repo) =>
				repo.prs.map((pr) => ({ projectId, scopeId: repo.scopeId, number: pr.number, pr }))
			),
			query
		).slice(0, shownPerProject);
	const groups =
		tab === 'project'
			? []
			: seen.flatMap((project) => {
					const rows =
						tab === 'task'
							? tasksOf(project.id).map((task) => (
									<SheetRow
										key={task.id}
										icon={
											<span className={s.glyph}>
												<StatusIcon
													size={18}
													status={task.status}
													question={task.activity?.kind === 'question'}
													label={t(locale, statusLabels[task.status])}
												/>
											</span>
										}
										title={task.title}
										sub={t(locale, statusLabels[task.status])}
										data={{ 'context-task': task.id }}
										onClick={() =>
											choose({
												kind: 'task',
												id: task.id,
												projectId: project.id,
												title: task.title,
												project: project.name,
											})
										}
									/>
								))
							: pullsOf(project.id).map(({ pr, scopeId, number }) => (
									<SheetRow
										key={`${scopeId}#${number}`}
										icon={
											<span className={s.glyph}>
												<PRStateGlyph pr={pr} size={18} />
											</span>
										}
										title={pr.title}
										sub={`#${number} · ${pullWords(locale, pr)}`}
										data={{ 'context-pr': String(number) }}
										onClick={() =>
											choose({
												kind: 'pr',
												projectId: project.id,
												scopeId,
												number,
												title: pr.title,
												project: project.name,
											})
										}
									/>
								));
					return rows.length ? [{ project, rows }] : [];
				});
	const named = seen.filter((project) => has(project.name));
	const entries = seen.map((project) => lists[project.id]),
		reading = tab === 'pr' && entries.some((entry) => !entry || entry.loading),
		failed = tab === 'pr' && entries.some((entry) => entry?.error);
	const empty = tab === 'project' ? !named.length : !groups.length;
	return (
		<Sheet
			label={t(locale, 'Add to message')}
			title={t(locale, 'Add to message')}
			locale={locale}
			close={back}
			tall
			top={100}>
			<div className={s.tabs} data-size="l">
				<Segments
					size="l"
					className={s.wide}
					label={t(locale, 'Add to message')}
					value={tab}
					options={[
						{ value: 'task' as const, label: t(locale, 'Tasks') },
						...(pulls ? [{ value: 'pr' as const, label: t(locale, 'PR') }] : []),
						...(withProjects ? [{ value: 'project' as const, label: t(locale, 'Projects') }] : []),
					]}
					onChange={(value) => setTab(value as ContextTab)}
				/>
			</div>
			<label className={`${screen.search} ${s.search}`}>
				<Icon name="search" size={18} />
				<input
					type="search"
					value={query}
					aria-label={t(locale, 'Title, number or link')}
					placeholder={t(locale, tab === 'pr' ? 'Title, number or link' : 'Name')}
					onChange={(event) => setQuery(event.target.value)}
				/>
			</label>
			<div className={s.list} data-context-list={tab}>
				{groups.map(({ project, rows }) => (
					<section key={project.id} aria-label={project.name}>
						<h3 className={s.project}>
							<ProjectIcon project={project} slot={all.indexOf(project)} size={16} />
							{project.name}
						</h3>
						<Group>{rows}</Group>
					</section>
				))}
				{tab === 'project' && named.length > 0 && (
					<Group>
						{named.map((project) => (
							<SheetRow
								key={project.id}
								icon={<ProjectIcon project={project} slot={all.indexOf(project)} size={28} />}
								title={project.name}
								data={{ 'context-project': project.id }}
								onClick={() => choose({ kind: 'project', id: project.id, title: project.name })}
							/>
						))}
					</Group>
				)}
				{empty &&
					(reading ? (
						<Loading locale={locale} />
					) : (
						<Empty
							glyph={tab === 'pr' ? 'pr-branch' : 'search'}
							title={t(
								locale,
								failed
									? 'PRs could not be read.'
									: needle
										? 'Nothing found'
										: tab === 'pr'
											? 'No open PRs'
											: tab === 'task'
												? 'No tasks'
												: 'No projects'
							)}
						/>
					))}
			</div>
		</Sheet>
	);
}
