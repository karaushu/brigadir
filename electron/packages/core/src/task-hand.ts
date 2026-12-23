import { brigadirBotId, type Bot } from './bots';
import type { MessageKey } from './messages';
import type { AgentTask } from './workspace';

/**
 * spec/bots#hand-task: why a backlog task cannot go to a bot; null — it can. The board shows the reason, main checks it again. A drop
 * never widens what the bot may do.
 */
export function handRefusal(
	task: Pick<AgentTask, 'projectId' | 'status'>,
	bot: Pick<Bot, 'id' | 'paused' | 'permissions' | 'projects'>
): MessageKey | null {
	if (task.status !== 'backlog') return 'Only a backlog task can be handed to a bot.';
	if (bot.paused) return 'This bot is paused.';
	if (bot.permissions === 'read') return 'This bot is read-only and cannot start tasks.';
	if (bot.id !== brigadirBotId && !bot.projects.includes(task.projectId))
		return 'This bot does not work in this project.';
	return null;
}
/** What a handed task records: the bot, not a trigger or a chat — the person did it. */
export const handReason = 'Handed over from the backlog';
