import { relayJournal } from './relay';
import type { EventRecord, SessionEvent } from './session';
import type { AgentTask } from './workspace';

/** spec/chat-turns-plans-and-questions#rewind: where the agent's session is cut: a cursor it announced. */
export type SessionFork = { sessionId: string; cursorId: string };
/** What a rewind to a message would do to the files (spec/chat-turns-plans-and-questions#rewind-files). `kept` — paths the person changed since. */
export type RewindPreview = { files: number; kept: string[] };

/** Records of the conversation itself: a rewind drops them, while what the task has (options, checkpoints, pull requests, usage) stays. */
const dropped = (event: SessionEvent) =>
	/^(turn|message|tool|subagent|plan(?!\.mode)|permission|question|task\.proposal|context)\./.test(
		event.kind
	) ||
	event.kind === 'session.failed' ||
	event.kind === 'host.stopped' ||
	event.kind === 'session.cursor' ||
	event.kind === 'conversation.rewound' ||
	event.kind === 'quick-ask.changed';

/** Cuts `held` at the message of `rewound`, in place. A message that still waits in the queue stays; one the cut turns took goes with them. */
function cut(held: EventRecord[], seq: number) {
	const from = held.findIndex((record) => record.seq >= seq);
	if (from < 0) return held;
	const kept = held.slice(0, from),
		tail = held.slice(from),
		taken = new Set(
			tail.flatMap(({ event }) =>
				event.kind === 'turn.started' && event.queuedPromptId
					? [event.queuedPromptId]
					: event.kind === 'prompt.steered'
						? [event.prompt.id]
						: event.kind === 'prompt.removed'
							? [event.id]
							: []
			)
		);
	for (const record of tail) {
		const { event } = record;
		if (dropped(event)) continue;
		const id =
			event.kind === 'prompt.queued' ||
			event.kind === 'prompt.held' ||
			event.kind === 'prompt.steered'
				? event.prompt.id
				: event.kind === 'prompt.removed'
					? event.id
					: null;
		if (id === null || !taken.has(id)) kept.push(record);
	}
	return kept;
}
/**
 * spec/chat-turns-plans-and-questions#rewind: the journal without the turns the person went back over. A journal without a rewind is
 * returned as it is; one that only grew keeps its place, so what folds it by appending goes on (spec/chat#streaming-cost).
 */
export function currentRecords() {
	let seen: readonly EventRecord[] = [],
		held: EventRecord[] = [],
		rewound = false;
	return (records: readonly EventRecord[]): readonly EventRecord[] => {
		if (records === seen) return rewound ? held : records;
		const continues =
			seen.length > 0 &&
			records.length >= seen.length &&
			records[seen.length - 1] === seen[seen.length - 1];
		if (!continues) {
			held = [];
			rewound = false;
		}
		const added = continues ? records.slice(seen.length) : records;
		if (!rewound && !added.some((record) => record.event.kind === 'conversation.rewound')) {
			seen = records;
			return records;
		}
		let next = rewound ? held.slice() : [...seen.slice(0, continues ? seen.length : 0)];
		for (const record of added) {
			if (record.event.kind === 'conversation.rewound') next = cut(next, record.event.seq);
			next.push(record);
		}
		rewound = true;
		held = next;
		seen = records;
		return held;
	};
}
export const withoutRewound = (records: readonly EventRecord[]) => currentRecords()(records);

/** The conversation before the person's message at `seq`: `earlier` — it has turns, `cursor` — where the session can be cut there. */
export function conversationBefore(records: readonly EventRecord[], seq: number) {
	const before = withoutRewound(records.filter((record) => record.seq < seq));
	let cursor: SessionFork | null = null,
		placed = 0,
		earlier = false;
	for (const { seq: at, event } of before) {
		// The place after a turn is announced as the turn ends, or when the session is loaded again.
		if (event.kind === 'turn.started') {
			cursor = null;
			earlier = true;
		} else if (event.kind === 'session.cursor') {
			cursor = { sessionId: event.sessionId, cursorId: event.cursorId };
			placed = at;
		}
		// The first place after a rewind is the one it was cut at.
		else if (event.kind === 'conversation.rewound') {
			cursor = event.fork;
			placed = at;
		}
	}
	// spec/tasks#hand-over: the session of the agent before cannot be cut for this one.
	const handed = records.findLast((record) => record.event.kind === 'agent.changed')?.seq ?? 0;
	return { records: before, cursor: earlier && placed > handed ? cursor : null, earlier };
}
/** The rewind the next session starts from: nothing was said after it. */
export function pendingRewind(records: readonly EventRecord[]) {
	for (let index = records.length - 1; index >= 0; index--) {
		const event = records[index]!.event;
		if (event.kind === 'turn.started' || event.kind === 'agent.changed') return null;
		if (event.kind === 'conversation.rewound') return event;
	}
	return null;
}
/** The conversation for a session that could not be cut (rule 12: English around the person's own words). */
export const earlierConversation = (records: readonly EventRecord[]) =>
	`This is the conversation of this task so far. You said and did what is marked as the assistant's; go on from here. The files may have changed since.\n\n${relayJournal(records)}`;
/** A crew's agents share their work through its journal and branches: none of them goes back alone. The CLI keeps its own history. */
export const canRewind = (task: Pick<AgentTask, 'transport' | 'crew' | 'crewTaskId'>) =>
	task.transport !== 'terminal' && !task.crew && !task.crewTaskId;
/** The person's own message that began a turn: the only place to go back to. */
export const isOwnTurn = (event: SessionEvent) =>
	event.kind === 'turn.started' && event.origin !== 'agent' && !event.crew && !event.review;
/** The message at `seq`, while it is still in the conversation. */
export function rewindTurn(records: readonly EventRecord[], seq: number) {
	const event = withoutRewound(records).find((record) => record.seq === seq)?.event;
	return event?.kind === 'turn.started' && isOwnTurn(event) ? event : null;
}
/** spec/tasks#relay-message: a copied conversation speaks of the folder it ran in; the first prompt says where the agent is now. */
export const copiedConversation = (cwd: string, files: boolean) =>
	`This conversation was copied from another task, up to this point; that task goes on by itself. You now work in ${cwd}: use only this folder, not the paths of the earlier one. ${files ? 'Its files are as they were at this point of the conversation.' : 'Its files may differ from what you saw: read them again before changing them.'}`;
