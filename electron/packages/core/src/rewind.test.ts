import { describe, expect, it } from 'vitest';
import {
	canRewind,
	rewindFilesText,
	conversationBefore,
	currentRecords,
	pendingRewind,
	resumableSession,
	rewindTurn,
	withoutRewound,
	type EventRecord,
	type SessionEvent,
} from './index';

const journal = (events: SessionEvent[]): EventRecord[] =>
	events.map((event, index) => ({
		schemaVersion: 1,
		seq: index + 1,
		at: new Date(Date.UTC(2026, 9, 9, 13, 0, index)).toISOString(),
		event,
	}));
const started = (sessionId: string): SessionEvent =>
		({
			kind: 'session.started',
			sessionId,
			modes: [],
			options: [],
		}) as unknown as SessionEvent,
	turn = (text: string, queuedPromptId?: string): SessionEvent => ({
		kind: 'turn.started',
		text,
		...(queuedPromptId ? { queuedPromptId } : {}),
	}),
	done: SessionEvent = { kind: 'turn.completed', reason: 'end_turn' },
	cursor = (cursorId: string, sessionId = 'S'): SessionEvent => ({
		kind: 'session.cursor',
		sessionId,
		cursorId,
	}),
	rewound = (seq: number, fork: { sessionId: string; cursorId: string } | null): SessionEvent => ({
		kind: 'conversation.rewound',
		seq,
		fork,
		restored: null,
		kept: [],
		checkpoint: null,
	});
const texts = (records: readonly EventRecord[]) =>
	records.flatMap(({ event }) => (event.kind === 'turn.started' ? [event.text] : []));

describe('spec/chat-turns-plans-and-questions#rewind', () => {
	const base = [started('S'), turn('one'), cursor('a'), done, turn('two'), cursor('b'), done];
	it('drops the message and what followed, and keeps what the task has', () => {
		const records = journal([
			...base,
			{ kind: 'checkpoint.created', checkpoint: 3 },
			rewound(5, { sessionId: 'S', cursorId: 'a' }),
			turn('two again'),
		]);
		const kept = withoutRewound(records);
		expect(texts(kept)).toEqual(['one', 'two again']);
		expect(kept.some((record) => record.event.kind === 'checkpoint.created')).toBe(true);
		// Back once more, over the first rewind.
		expect(texts(withoutRewound([...records, ...journal([rewound(2, null)])]))).toEqual([]);
	});
	it('keeps a message that still waits in the queue and drops one a cut turn took', () => {
		const queued = (id: string): SessionEvent => ({
			kind: 'prompt.queued',
			prompt: { id, command: { kind: 'prompt', text: id }, attachments: [] },
		});
		const kept = withoutRewound(
			journal([...base, queued('taken'), queued('waits'), turn('taken', 'taken'), rewound(5, null)])
		);
		expect(
			kept.flatMap(({ event }) => (event.kind === 'prompt.queued' ? [event.prompt.id] : []))
		).toEqual(['waits']);
	});
	it('returns the same journal without a rewind and the same prefix while one grows', () => {
		const plain = journal(base);
		expect(withoutRewound(plain)).toBe(plain);
		const project = currentRecords(),
			records = journal([...base, rewound(5, null), turn('three')]),
			first = project(records.slice(0, 8)),
			second = project(records);
		expect(second.slice(0, first.length)).toEqual(first);
		expect(texts(second)).toEqual(['one', 'three']);
		expect(texts(currentRecords()(records))).toEqual(['one', 'three']);
	});
	it('cuts the session at the place after the turn before, or says there is none', () => {
		const records = journal(base);
		expect(conversationBefore(records, 5)).toMatchObject({
			earlier: true,
			cursor: { sessionId: 'S', cursorId: 'a' },
		});
		expect(conversationBefore(records, 2)).toMatchObject({ earlier: false, cursor: null });
		// The turn before announced nothing (an older adapter).
		expect(
			conversationBefore(journal([started('S'), turn('one'), done, turn('two')]), 4)
		).toMatchObject({ earlier: true, cursor: null });
		// The first message after a rewind goes back to the same place.
		const again = journal([...base, rewound(5, { sessionId: 'S', cursorId: 'a' }), turn('new')]);
		expect(conversationBefore(again, 9).cursor).toEqual({ sessionId: 'S', cursorId: 'a' });
	});
	it('never cuts the session of the agent that handed the task over (spec/tasks#hand-over)', () => {
		const handed: SessionEvent = { kind: 'agent.changed', from: 'claude', provider: 'codex' },
			records = journal([
				...base,
				handed,
				started('C'),
				turn('three'),
				cursor('c', 'C'),
				done,
				turn('four'),
			]);
		expect(conversationBefore(records, 5)).toMatchObject({ earlier: true, cursor: null });
		expect(conversationBefore(records, 13).cursor).toEqual({ sessionId: 'C', cursorId: 'c' });
		expect(pendingRewind(journal([...base, rewound(5, null), handed]))).toBeNull();
	});
	it('starts the next session from the rewind until something is said after it', () => {
		const back = journal([...base, rewound(5, { sessionId: 'S', cursorId: 'a' }), started('F')]);
		expect(resumableSession(back)).toBeNull();
		expect(pendingRewind(back)).toMatchObject({ seq: 5 });
		const on = journal([...back.map((record) => record.event), turn('new')]);
		expect(resumableSession(on)).toMatchObject({ sessionId: 'F' });
		expect(pendingRewind(on)).toBeNull();
	});
	it('says what becomes of the files, with four forms in Ukrainian', () => {
		expect([1, 4, 5].map((count) => rewindFilesText('uk', count, '14:02'))).toEqual([
			'1 файл стане таким, як був о 14:02',
			'4 файли стануть такими, як були о 14:02',
			'5 файлів стануть такими, як були о 14:02',
		]);
		expect(rewindFilesText('uk', 1.5)).toBe('повернуто 1,5 файлу');
		expect(rewindFilesText('en', 1, '14:02')).toBe('1 file will be as it was at 14:02');
		expect(rewindFilesText('en', 3)).toBe('3 files restored');
	});
	it('is for a task whose agent works alone', () => {
		expect(canRewind({})).toBe(true);
		expect(canRewind({ transport: 'terminal' })).toBe(false);
		expect(canRewind({ crewTaskId: 'lead' })).toBe(false);
	});
	it('goes back only to the person’s own message that is still in the conversation', () => {
		const records = journal([
			...base,
			{ kind: 'turn.started', text: '', origin: 'agent' },
			rewound(5, null),
		]);
		expect(rewindTurn(records, 2)).toMatchObject({ text: 'one' });
		expect(rewindTurn(records, 5)).toBeNull();
		expect(
			rewindTurn(journal([{ kind: 'turn.started', text: '', origin: 'agent' }]), 1)
		).toBeNull();
	});
});
