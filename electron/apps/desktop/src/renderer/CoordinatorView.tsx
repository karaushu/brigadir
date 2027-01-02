import { useEffect, useMemo, useState } from 'react';
import {
	brigadirBotId,
	coordinatorCount,
	coordinatorNow,
	decisionCards,
	mattersAsking,
	t,
	type AgentTask,
	type Locale,
	type Project,
	type SettingsTab,
	type TaskPR,
} from '@brigadir/core';
import { AwayCard } from './AwayCard';
import { useWorkspace } from './store';
import { BrigadirChat } from './BrigadirChat';
import { NowList, nowLists, type NowProps } from './CoordinatorNow';
import { useTodoListsWhile } from './todo-data';
import { useTodoFacts } from './todo-take';
import { useCoordinatorWork } from './CoordinatorWork';
import { useDueTodos } from './DueTodos';
import { lookFacts, useAway } from './coordinator-facts';
import { usePendingPermissions } from './pending-permissions';
import { showDecision } from './DecisionCard';
import { openMatter, showMatter } from './MatterCard';
import { useMatters, useShownMatter, withMatters } from './matters-data';
import { useBotDirectory } from './bots-data';
import { useBrigadirChat } from './brigadir-data';
import { FoldButton } from './ui/FoldButton';
import { notify, toastError } from './ui/Toast';
import s from './CoordinatorView.module.css';

const noTasks: readonly AgentTask[] = [];
/**
 * spec/coordinator#coordinator-view: a project's coordinator — its permanent chat in the middle and `Now` on the right; in a narrow window
 * `Now` is a strip over the chat.
 */
export function CoordinatorView({
	project,
	projects,
	ask,
	onAsked,
	draft,
	show,
	matter,
	onShown,
	ready,
	narrow,
	onOpenSettings,
	onOpenTask,
	...rest
}: NowProps & {
	project: Project;
	projects: readonly Project[];
	/** A message to send once the chat is there. */
	ask: string | null;
	onAsked(): void;
	/** Text to leave in the composer. */ draft?: string | null;
	/** The case from a bot whose card to bring into view. */ matter?: string | null;
	/** The task whose waiting card to bring into view. */ show: string | null;
	onShown(): void;
	/** The pull requests are read, so what waits is known. */ ready: boolean;
	narrow: boolean;
	onOpenSettings(target: { tab: SettingsTab; setting?: string; module?: 'slack' }): void;
	onOpenTask(task: { projectId: string; id: string }): void;
}) {
	const { locale, tasks, prOf, waits, now } = rest;
	const [chat, setChat] = useState<string | null>(null),
		[unfolded, setUnfolded] = useState(false);
	const { rows } = useBrigadirChat(chat),
		{ bots } = useBotDirectory();
	useEffect(() => {
		let active = true;
		void window.brigadir.openCoordinator(project.id).then(
			(meta) => active && setChat(meta.id),
			() => active && toastError(t(locale, 'Could not open the coordinator.'))
		);
		return () => {
			active = false;
		};
	}, [project.id]);
	const waiting = useMemo(
			() => decisionCards(rows ?? []).filter((card) => card.state === 'waiting'),
			[rows]
		),
		parts = useMemo(() => coordinatorNow(tasks, prOf, waits, now), [tasks, prOf, waits, now]);
	const shown = show ? waiting.find((card) => card.task.id === show) : undefined;
	useEffect(() => {
		if (!shown) return;
		const frame = requestAnimationFrame(() => showDecision(shown.id));
		onShown();
		return () => cancelAnimationFrame(frame);
	}, [shown?.id]);
	const facts = useMemo(
			() => lookFacts([project], tasks, prOf, waits, now),
			[project, tasks, prOf, waits, now]
		),
		away = useAway(project.id, facts, ready);
	const work = useCoordinatorWork(project.id, tasks),
		todoOn = useWorkspace((state) => state.appearance.modules.todo),
		todos = useDueTodos(project.id, todoOn),
		allTasks = useWorkspace((state) => state.workspace?.tasks ?? noTasks),
		todoFacts = useTodoFacts(allTasks),
		todoLists = useTodoListsWhile(todoOn),
		lists = useMemo(
			() => nowLists(todoLists, project.id, todoFacts),
			[todoLists, project.id, todoFacts]
		),
		matters = useMatters(bots),
		asking = useMemo(() => mattersAsking(matters, project.id), [matters, project.id]),
		needs = parts.needsYou.length + todos.length + asking.length;
	useShownMatter(matter, !!rows, showMatter, onShown);
	const permissionOf = usePendingPermissions();
	const list = (
		<NowList
			work={work}
			matters={asking}
			decided={withMatters(work, matters, project.id, now)}
			onOpenMatter={(item) => {
				setUnfolded(false);
				openMatter(item);
			}}
			onOpenTask={onOpenTask}
			onAdvise={(overlap) =>
				useWorkspace.getState().openCoordinator(project.id, {
					ask: t(locale, 'Which should go first: «{one}» or «{two}»? They change the same files.')
						.replace('{one}', () => overlap.tasks[0].title)
						.replace('{two}', () => overlap.tasks[1].title),
				})
			}
			onCloseGoal={(goal) => {
				const failed = () => toastError(t(locale, 'Could not change the goal.'));
				void window.brigadir.closeGoal(goal.id, true).then(
					() =>
						notify('success', t(locale, 'Goal «{title}» closed').replace('{title}', goal.title), {
							action: {
								label: t(locale, 'Undo (toast)'),
								run: () => void window.brigadir.closeGoal(goal.id, false).catch(failed),
							},
						}),
					failed
				);
			}}
			onSetGoal={() =>
				useWorkspace.getState().openCoordinator(project.id, {
					ask: t(
						locale,
						'Set a goal for the open tasks. Ask me what to call it and when it is due.'
					),
				})
			}
			{...rest}
			parts={parts}
			todos={todos}
			lists={lists}
			onOpenList={(item) => useWorkspace.getState().openTodo(item.id)}
			onOpenTodo={({ list, item }) => useWorkspace.getState().openTodo(list.id, item.id)}
			onTodoFailed={() => toastError(t(locale, 'Could not save the to-do.'))}
			permissionOf={permissionOf}
			onAnswerFailed={() => toastError(t(locale, 'Could not send the answer to the agent.'))}
			decisionOf={(task) => waiting.find((card) => card.task.id === task.id)}
			onDecision={(card) => {
				setUnfolded(false);
				requestAnimationFrame(() => showDecision(card.id));
			}}
		/>
	);
	return (
		<div className={s.view} data-coordinator={project.id} data-narrow={narrow || undefined}>
			{narrow && (
				<div className={s.strip} data-size="s">
					<span>
						{[
							needs > 0 && <b key="you">{coordinatorCount(locale, 'waiting', needs)}</b>,
							parts.inProgress.length > 0 &&
								coordinatorCount(locale, 'working', parts.inProgress.length),
							parts.completedToday.length > 0 &&
								coordinatorCount(locale, 'completed', parts.completedToday.length),
						]
							.filter(Boolean)
							.flatMap((part, index) => (index ? [' · ', part] : [part]))}
					</span>
					<FoldButton open={unfolded} onClick={() => setUnfolded(!unfolded)}>
						{t(locale, 'Now (when)')}
					</FoldButton>
				</div>
			)}
			{narrow && unfolded && <div className={s.unfolded}>{list}</div>}
			<div className={s.chat}>
				{chat && (
					<BrigadirChat
						bare
						coordinator={project}
						locale={locale}
						chat={chat}
						ask={ask}
						startDraft={draft ?? null}
						onAsked={onAsked}
						footer={
							away && (
								<AwayCard {...away} locale={locale} now={now} onOpen={(task) => onOpenTask(task)} />
							)
						}
						project={project.name}
						projects={projects}
						paused={!!bots.find(({ bot }) => bot.id === brigadirBotId)?.bot.paused}
						onOpenChat={() => {}}
						onOpenSettings={onOpenSettings}
						onOpenTask={onOpenTask}
					/>
				)}
			</div>
			{!narrow && (
				<aside className={s.now} aria-label={t(locale, 'Now (when)')}>
					{list}
				</aside>
			)}
		</div>
	);
}
