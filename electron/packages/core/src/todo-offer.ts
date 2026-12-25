import type { ToolPatch } from './agent';
import { mcpCall } from './mcp-tools';
import { isTodoRepeat, type TodoRemindInput } from './todo-reminder';
import type { TodoList } from './todo';
import { isId, isRecord } from './workspace';

/**
 * spec/todo-and-slack-inbox#todo-offer: a to-do an agent offers from a conversation. It is on no list until the person adds it; `key` names
 * the offer, so the card finds the to-do made from it and one offer is added once.
 */
export type TodoOffer = {
	key: string;
	title: string;
	description: string;
	/** A project id; null — `No project`. */ project: string | null;
	/** The reminder as the agent wrote it; one whose time has passed is left out when the to-do is added. */
	remind?: TodoRemindInput;
};
/** When an agent offers a to-do (English, rule 12): one wording for the chats, the tasks and the notes. */
export const todoOfferRule =
	'When the talk leaves something the person has to do themselves later and they did not ask you to write it down (a promise they made, a check or an answer only they can give), offer it once with todo_suggest: they see a card and decide. Never offer what an agent can do, what a list already has, or more than two at a time; when there is nothing like that, say nothing about it.';
const limits = { key: 400, title: 500, description: 20_000 } as const;
const isRemind = (value: unknown): value is TodoRemindInput =>
	isRecord(value) &&
	typeof value.at === 'string' &&
	value.at.length <= 40 &&
	Number.isFinite(Date.parse(value.at)) &&
	(value.repeat === undefined || value.repeat === null || isTodoRepeat(value.repeat));
export const isTodoOffer = (value: unknown): value is TodoOffer =>
	isRecord(value) &&
	typeof value.key === 'string' &&
	!!value.key &&
	value.key.length <= limits.key &&
	typeof value.title === 'string' &&
	!!value.title.trim() &&
	value.title.length <= limits.title &&
	typeof value.description === 'string' &&
	value.description.length <= limits.description &&
	(value.project === null || isId(value.project)) &&
	(value.remind === undefined || isRemind(value.remind));
/** The offer in the arguments of `todo_suggest`; null — they do not read. */
export function todoOfferFrom(
	args: Record<string, unknown>,
	key: string,
	project: string | null
): TodoOffer | null {
	const offer = {
		key,
		title: typeof args.title === 'string' ? args.title.trim() : '',
		description: typeof args.description === 'string' ? args.description.trim() : '',
		project,
		...(isRemind(args.remind)
			? { remind: { at: args.remind.at, repeat: args.remind.repeat ?? null } }
			: {}),
	};
	return isTodoOffer(offer) ? offer : null;
}
const suggestion = (tool: ToolPatch) => {
	const call = tool.status === 'completed' ? mcpCall(tool) : null;
	return call?.server === 'brigadir' && call.tool === 'todo_suggest' ? call : null;
};
/** The call offered a to-do: the log shows its card in place of the call, outside any group of calls. */
export const isTodoOfferCall = (tool: ToolPatch) => suggestion(tool) !== null;
/**
 * The offer a finished tool call of a task or a note stands for; null — another tool, or a call that did not go through. `own` — the project
 * it goes to when the agent named none; a name main did not know was refused there.
 */
export function todoToolOffer(
	tool: ToolPatch,
	scope: string,
	projects: readonly { id: string; name: string }[],
	own: string | null
): TodoOffer | null {
	const call = suggestion(tool);
	if (!call) return null;
	const name = typeof call.args.project === 'string' ? call.args.project.trim().toLowerCase() : '',
		project = name
			? (projects.find((one) => one.id === name || one.name.toLowerCase() === name)?.id ?? null)
			: own;
	return todoOfferFrom(call.args, `${scope}/${tool.id}`, project);
}
/** The to-do made from an offer; null — not added, or deleted since. */
export function offeredTodo(lists: readonly TodoList[], key: string) {
	for (const list of lists) {
		const item = list.items.find((one) => one.offer === key);
		if (item) return { list, item };
	}
	return null;
}
