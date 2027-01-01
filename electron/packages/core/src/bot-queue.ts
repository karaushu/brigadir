import { botRequests, type BotRequest, type BotView } from './bots';
import type { TriggerRun, TriggerView } from './bot-triggers';
import { reviewGroups, type ReviewerRow } from './pr-reviewer';
import { matterProject, sameDay, type Matter } from './matters';
import { runningJoints } from './joint-chat';
import type { AgentTask } from './workspace';

/** spec/bots#cases: whose turn a case is. */
export const botCaseOrder = ['needs', 'progress', 'waiting', 'done'] as const;
export type BotCaseGroup = (typeof botCaseOrder)[number];
/** spec/bots#cases: one thing a bot is busy with. The id stays the same while the case moves between groups. */
export type BotCase = {
	id: string;
	group: BotCaseGroup;
	at: string;
	title: string;
	/** A project's id, or the name a request carries. */
	project?: string;
	view: BotView;
} & (
	| { kind: 'request'; request: Exclude<BotRequest, { kind: 'review' }> }
	| { kind: 'review'; row: ReviewerRow }
	| { kind: 'task'; task: AgentTask }
	| { kind: 'joint'; chat: ReturnType<typeof runningJoints>[number] }
	| { kind: 'post'; trigger: TriggerView; run: TriggerRun }
	| { kind: 'matter'; matter: Matter }
);
const ended: readonly string[] = ['done', 'completed', 'failed', 'interrupted'];
const taskGroup = ({ status }: AgentTask): BotCaseGroup | null =>
	status === 'needs-you'
		? 'needs'
		: status === 'working' || status === 'preparing'
			? 'progress'
			: status === 'queued' || status === 'rate-limited'
				? 'waiting'
				: ended.includes(status)
					? 'done'
					: null;

/** spec/bots#cases: every case of the bots, once, by group and the newest first. Empty groups stay out. */
export function botCases(
	views: readonly BotView[],
	tasks: readonly AgentTask[],
	now = Date.now()
): { group: BotCaseGroup; cases: BotCase[] }[] {
	const all = new Map<string, BotCase>();
	const add = (item: BotCase) => {
		const known = all.get(item.id);
		if (!known || botCaseOrder.indexOf(item.group) < botCaseOrder.indexOf(known.group))
			all.set(item.id, item);
	};
	const review = (view: BotView, row: ReviewerRow, group: BotCaseGroup) =>
		add({
			kind: 'review',
			id: `review:${row.pr.url}`,
			group,
			at: row.at,
			title: row.pr.title,
			project: row.repo.split('/').at(-1)!,
			view,
			row,
		});
	for (const { request, view } of botRequests(views)) {
		if (request.kind === 'review') review(view, request.row, 'needs');
		else
			add({
				kind: 'request',
				id: request.id,
				group: 'needs',
				at: request.at,
				title: request.title,
				...(request.project ? { project: request.project } : {}),
				view,
				request,
			});
	}
	for (const view of views) {
		for (const row of view.reviews ?? []) {
			const group = reviewGroups[row.state];
			// Its request is absent only while the bot's Needs you notifications are off.
			if (group === 'needs') review(view, row, 'waiting');
			else if (group !== 'done' || sameDay(row.at, now)) review(view, row, group);
		}
		for (const task of tasks) {
			const group = taskGroup(task);
			if (
				!group ||
				task.archived ||
				task.startedBy?.bot !== view.bot.id ||
				view.reviews?.some((row) => row.task?.id === task.id) ||
				(group === 'done' && !sameDay(task.updatedAt, now))
			)
				continue;
			add({
				kind: 'task',
				id: `task:${task.projectId}/${task.id}`,
				group,
				at: task.updatedAt ?? '',
				title: task.title,
				project: task.projectId,
				view,
				task,
			});
		}
		// spec/bots#to-coordinator: its question to the person stands with the coordinator, so here it waits on others.
		for (const matter of view.matters ?? []) {
			const { card } = matter,
				done = card.state === 'done';
			if (card.bot !== view.bot.id || (done && !sameDay(card.decided, now))) continue;
			const project = matterProject(card);
			add({
				kind: 'matter',
				id: `matter:${card.id}`,
				group: done ? 'done' : 'waiting',
				at: (done && card.decided) || card.at,
				title: card.title,
				...(project ? { project } : {}),
				view,
				matter,
			});
		}
		for (const trigger of view.triggers ?? [])
			for (const run of trigger.runs)
				if (run.post && run.outcome === 'Completed' && sameDay(run.at, now))
					add({
						kind: 'post',
						id: ['trigger', view.bot.id, trigger.id, run.eventKey].join(':'),
						group: 'done',
						at: run.at,
						title: trigger.name,
						view,
						trigger,
						run,
					});
	}
	for (const chat of runningJoints([...views])) {
		const view = views.find((item) => item.bot.id === chat.joint.members[0]?.id);
		if (view)
			add({
				kind: 'joint',
				id: `joint:${chat.id}`,
				group: 'progress',
				at: chat.updatedAt,
				title: chat.title,
				view,
				chat,
			});
	}
	return botCaseOrder.flatMap((group) => {
		const cases = [...all.values()]
			.filter((item) => item.group === group)
			.sort((a, b) => b.at.localeCompare(a.at));
		return cases.length ? [{ group, cases }] : [];
	});
}
/** spec/bots#section: the rail counts only what needs the person. */
export const casesNeeding = (groups: ReturnType<typeof botCases>) =>
	groups.find(({ group }) => group === 'needs')?.cases ?? [];

/** The run behind a trigger's case, while the view still holds it. */
export function caseRun(item: BotCase): { trigger: TriggerView; run: TriggerRun } | null {
	if (item.kind === 'post') return { trigger: item.trigger, run: item.run };
	if (item.kind !== 'request' || item.request.kind !== 'trigger') return null;
	const { trigger: id, key } = item.request,
		trigger = item.view.triggers?.find((value) => value.id === id),
		run = trigger?.runs.find((value) => value.eventKey === key);
	return trigger && run ? { trigger, run } : null;
}
/** spec/bots#attention: the two answers of a trigger's request, none for lost access. */
export function triggerAnswers(request: Extract<BotRequest, { kind: 'trigger' }>) {
	switch (request.reason) {
		case 'access':
			return null;
		case 'missed':
			return { no: 'skip', noLabel: 'Skip', yes: 'catchUp', yesLabel: 'Run once' } as const;
		case 'stopped':
			return { no: 'dismiss', noLabel: 'Keep paused', yes: 'resume', yesLabel: 'Resume' } as const;
		case 'approval':
			return {
				no: 'dismiss',
				noLabel: 'Decline',
				yes: 'approve',
				yesLabel: request.message ? 'Send' : 'Start',
			} as const;
	}
}
export type PostAnswer = 'sent' | 'edited' | 'declined';
/** spec/bots#earned-trust: this many answers in a row, all sent as written. */
export const earnedAnswers = 10;
/** The trigger still asks, and the person changed or declined none of its last messages. */
export function earnedTrust(trigger: TriggerView): boolean {
	if (trigger.draft || trigger.action.kind !== 'post' || trigger.action.approval !== 'ask')
		return false;
	const last = postAnswers(trigger, earnedAnswers);
	return last.length === earnedAnswers && last.every((answer) => answer === 'sent');
}
/** spec/bots#case-page «Earlier messages»: how the person answered the trigger's last posts, the oldest first. */
export function postAnswers(trigger: TriggerView, limit = 12): PostAnswer[] {
	return trigger.runs
		.flatMap((run): PostAnswer[] =>
			!run.post
				? []
				: run.undone
					? ['declined']
					: run.outcome === 'Completed' && run.approved
						? [run.edited ? 'edited' : 'sent']
						: run.outcome === 'Skipped'
							? ['declined']
							: []
		)
		.slice(0, limit)
		.reverse();
}
