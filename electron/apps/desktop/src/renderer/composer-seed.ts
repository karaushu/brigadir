import type { SessionEvent } from '@brigadir/core';
/**
 * spec/tasks#launch-queue: whether this event takes the composer's text — the host has it now. A message sent as a turn of its own always
 * does. The task's stored prompt (`stored`, what the composer of a task that has not run shows) also goes when the host queues it or
 * starts it from the queue: the first turn may wait for a move to a worktree. The person's own queued message left the composer when
 * it was sent, so a queued turn takes nothing else.
 */
export function takesComposerText(event: SessionEvent, text: string, stored: string | undefined) {
	if (!text) return false;
	if (event.kind === 'turn.started')
		return event.text === text && (!event.queuedPromptId || text === stored);
	return (
		event.kind === 'prompt.queued' &&
		event.prompt.command.kind === 'prompt' &&
		event.prompt.command.text === text &&
		text === stored
	);
}
