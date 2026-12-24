import { useEffect, useRef, useState } from 'react';
import {
	coordinatorAway,
	coordinatorAwayMs,
	coordinatorFactsKey,
	coordinatorNow,
	type AgentTask,
	type AwayChange,
	type CoordinatorFacts,
	type CoordinatorNow,
	type CoordinatorSummaryState,
	type CoordinatorTaskFact,
	type Project,
	type TaskPR,
	type WaitReason,
} from '@brigadir/core';
import { taskActivityText } from './task-line';

/** Why a waiting task waits: its own request first, then its pull request. */
export function waitReason(task: AgentTask, pr: TaskPR | null): WaitReason {
	if (task.status === 'needs-you')
		return task.activity?.kind === 'question' || task.activity?.kind === 'plan'
			? task.activity.kind
			: 'request';
	return pr ? (pr.stage === 'ready' ? 'pr-ready' : 'pr-problem') : 'request';
}
/** One project's facts for the coordinator: only what lasts, so a tool call or a new token never changes them. */
export function projectFacts(
	project: Pick<Project, 'id' | 'name'>,
	parts: CoordinatorNow,
	prOf: (task: AgentTask) => TaskPR | null
): CoordinatorFacts[number] {
	const fact = (state: CoordinatorTaskFact['state']) => (task: AgentTask) => {
		const pr = prOf(task),
			why = state === 'waits' ? waitReason(task, pr) : undefined;
		return {
			id: task.id,
			title: task.title.slice(0, 500),
			state,
			...(why ? { why } : {}),
			// The words for the agent are English (rule 12).
			...(why && task.status === 'needs-you'
				? { detail: taskActivityText('en', task).slice(0, 400) }
				: {}),
			...(pr ? { pr: `#${pr.number} ${pr.stage}` } : {}),
		};
	};
	return {
		id: project.id,
		name: project.name,
		backlog: parts.next.length,
		tasks: [
			...parts.needsYou.map(fact('waits')),
			...parts.inProgress.map(fact('progress')),
			...parts.completedToday.map(fact('completed')),
		],
	};
}

/** What a look remembers: the same facts with everything completed in the last week, so a night does not hide what finished in the evening. */
export const lookFacts = (
	projects: readonly Pick<Project, 'id' | 'name'>[],
	tasks: readonly AgentTask[],
	prOf: (task: AgentTask) => TaskPR | null,
	waits: (task: AgentTask) => boolean,
	now: number
): CoordinatorFacts =>
	projects.map((project) =>
		projectFacts(
			project,
			coordinatorNow(
				tasks.filter((task) => task.projectId === project.id),
				prOf,
				waits,
				now,
				now - 7 * 24 * 60 * 60 * 1000
			),
			prOf
		)
	);
/** The person sees the view: the window is in front, or the phone's screen shows it. */
const attended = () =>
	document.hasFocus() || (document.documentElement.dataset.touch !== undefined && !document.hidden);
type Away = { since: string; changes: AwayChange[] };
/** What was told lately: a visit to one of its tasks does not take the list away. */
const told = new Map<string, Away & { at: number }>(),
	recent = (scope: string) => {
		const last = told.get(scope);
		return last && Date.now() - last.at < coordinatorAwayMs ? last : null;
	};
/**
 * spec/coordinator#while-away: what changed since the person last looked at this coordinator. A look is the view opening or the window coming
 * back to the front; leaving either is stamped too, so an app left open counts as away.
 */
export function useAway(scope: string, facts: CoordinatorFacts, ready: boolean) {
	const [away, setAway] = useState<Away | null>(() => recent(scope)),
		current = useRef(facts);
	current.current = facts;
	useEffect(() => {
		if (!ready) return;
		let active = true;
		const look = (tell: boolean) =>
			void window.brigadir.lookAtCoordinator(scope, current.current).then(
				(before) => {
					if (!active || !tell || !before) return;
					const changes = coordinatorAway(before, current.current, Date.now());
					if (!changes.length) return;
					const next = { since: before.at, changes };
					told.set(scope, { ...next, at: Date.now() });
					setAway(next);
				},
				() => {}
			);
		const came = () => look(true),
			left = () => look(false);
		// A phone tells of the app going to the back by its visibility.
		const turned = () => (document.hidden ? left() : came());
		if (attended()) came();
		window.addEventListener('focus', came);
		window.addEventListener('blur', left);
		document.addEventListener('visibilitychange', turned);
		return () => {
			active = false;
			window.removeEventListener('focus', came);
			window.removeEventListener('blur', left);
			document.removeEventListener('visibilitychange', turned);
			if (attended()) left();
		};
	}, [scope, ready]);
	return away;
}

/** After a change the facts settle before the agent writes, and it writes once a minute at most. */
const settleMs = 3_000,
	betweenMs = 60_000;
/**
 * spec/coordinator#all-projects: the agent's words for exactly these facts; null — the window says it itself. Asked for only while the
 * overview is open and only when the facts changed.
 */
export function useCoordinatorSummary(facts: CoordinatorFacts, ready: boolean) {
	const [state, setState] = useState<CoordinatorSummaryState | null>(null),
		asked = useRef(0),
		key = coordinatorFactsKey(facts),
		fits = (value: CoordinatorSummaryState | null) => !!value?.key.endsWith(`\n${key}`);
	useEffect(() => {
		if (!ready || !facts.some((project) => project.tasks.length) || fits(state)) return;
		let active = true,
			timer: ReturnType<typeof setTimeout> | undefined;
		void window.brigadir.readCoordinatorSummary().then(
			(last) => {
				if (!active) return;
				if (fits(last)) return setState(last);
				timer = setTimeout(
					() => {
						asked.current = Date.now();
						void window.brigadir.writeCoordinatorSummary(facts).then(
							(next) => active && next && setState(next),
							() => {}
						);
					},
					Math.max(settleMs, asked.current + betweenMs - Date.now())
				);
			},
			() => {}
		);
		return () => {
			active = false;
			clearTimeout(timer);
		};
	}, [key, ready]);
	return fits(state) ? state : null;
}
