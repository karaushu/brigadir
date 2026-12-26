/**
 * The session events after which the sidebar re-reads the workspace (activity line, state, counts): one list for the
 * computer's sidebar and the phone's home (spec/remote-access-and-mobile#phone-app).
 */
export const workspaceEventKinds: ReadonlySet<string> = new Set([
	'tool.changed',
	'rate-limit.changed',
	'rate-limit.expired',
	'checkpoint.created',
	'scopes.changed',
	'file.saved',
	'scope.violation',
	'session.started',
	'options.changed',
	'turn.started',
	'turn.completed',
	'session.failed',
	'permission.requested',
	'permission.resolved',
	'question.requested',
	'question.resolved',
	'task.proposal.requested',
	'task.proposal.resolved',
	'host.stopped',
	// spec/sidebar#pr-line: a pull request the host recorded (opened by the agent, merged) reaches the row at once.
	'pull-request.changed',
	'background.started',
	'background.changed',
	// spec/chat-turns-plans-and-questions#background-subagents: a subagent's start (the activity line) and its end (the background line).
	'subagent.started',
	'subagent.changed',
	'crew.worker.created',
	'crew.part.started',
	'crew.part.dropped',
	'crew.plan.requested',
	'crew.plan.resolved',
	'crew.report',
	'crew.review',
	'crew.accepted',
	'crew.worker.stopped',
	'crew.question.requested',
	'crew.question.resolved',
	// spec/crew#auto-hire, spec/crew#auto-model, spec/crew#auto-dismiss, spec/crew#auto-budget: the card's state and its worker rows.
	'crew.hire.requested',
	'crew.hire.resolved',
	'crew.model.requested',
	'crew.model.resolved',
	'crew.worker.dismissed',
	'crew.budget.exceeded',
	// spec/reviews#surfaces: the reviewer rows, and the activity line a review takes (`Review · N findings open`) and gives back.
	'task-review.started',
	'task-review.findings',
	'task-review.answered',
	'task-review.verified',
	'task-review.decided',
	'task-review.arbiter',
	'task-review.finished',
	// spec/agents-and-providers#task-tokens: the card's token count and the budget's reason on the activity line.
	'usage.changed',
	'turn.usage',
	'budget.reached',
	// spec/tasks#hand-over: the card shows the new agent's sign.
	'agent.changed',
	'budget.decided',
	// spec/smoke-run#ready-surfaces: `Ready to look` on the activity line and the unread dot.
	'task.ready',
]);
