import { brigadirBotId, t, type Bot, type Locale, type NativeMenuItem } from '@brigadir/core';

/**
 * spec/bots#ask-bot: the bots a menu of a task or a PR offers — Brigadir, then those that see its project. The answer is
 * `ask:<bot>`: the window opens a new chat with it.
 */
export function askBotItems(
	locale: Locale,
	bots: readonly Pick<Bot, 'id' | 'name' | 'projects' | 'paused'>[],
	projectId: string
): NativeMenuItem[] {
	return bots
		.filter((bot) => bot.id === brigadirBotId || bot.projects.includes(projectId))
		.map((bot) => ({
			id: `ask:${bot.id}`,
			label: bot.id === brigadirBotId ? t(locale, 'Brigadir (section)') : bot.name,
			enabled: !bot.paused,
			...(bot.paused ? { sublabel: t(locale, 'Bot paused') } : {}),
		}));
}
