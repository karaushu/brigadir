import { expect, it, vi } from 'vitest';
import { t, withChatDays, type EventRecord, type SessionEvent } from '@brigadir/core';
import type { DisplayRow } from './conversation-rows';
vi.mock('./ToolTerminal', () => ({ default: () => null }));
const { displayRows, conversationSearchText, arbiterRuling, arbiterRoundEnded } =
	await import('./Conversation');
const { displayProjector, rowMoment, withoutCalls } = await import('./conversation-rows');
const record = (seq: number, event: SessionEvent): EventRecord => ({
	schemaVersion: 1,
	seq,
	at: '2026-09-23T00:00:00.000Z',
	event,
});
const answer = '## Heading\n\nSome **bold** text and `code`.\n\n```ts\nconst value = 1;\n```\n\n';
function journal(turns: number) {
	const records: EventRecord[] = [];
	let seq = 0;
	for (let i = 0; i < turns; i++) {
		records.push(record(++seq, { kind: 'turn.started', text: `Question ${i}` }));
		for (let k = 0; k < 20; k++)
			records.push(
				record(++seq, {
					kind: 'message.delta',
					role: 'assistant',
					messageId: `m${i}`,
					content: { kind: 'text', text: answer },
				})
			);
		records.push(record(++seq, { kind: 'turn.completed', reason: 'end_turn' } as SessionEvent));
	}
	return records;
}
it('reuses parsed answers and unchanged blocks while the last answer streams', () => {
	const cache = new Map(),
		records = journal(3),
		first = displayRows(records, cache);
	const grown = [
		...records.slice(0, -1),
		record(1000, {
			kind: 'message.delta',
			role: 'assistant',
			messageId: 'm2',
			content: { kind: 'text', text: 'Tail.' },
		}),
		records.at(-1)!,
	];
	const second = displayRows(grown, cache),
		byId = new Map(first.map((row) => [row.id, row]));
	const markdown = second.filter((row) => row.kind === 'markdown');
	expect(markdown.filter((row) => byId.get(row.id) === row).length).toBe(markdown.length - 1);
	expect(second.map((row) => row.id)).toEqual(displayRows(grown).map((row) => row.id));
	expect(JSON.stringify(second)).toBe(JSON.stringify(displayRows(grown)));
});
it('the projector shows what a whole projection shows after every record, and keeps settled rows (spec/chat#streaming-cost)', () => {
	const events: SessionEvent[] = [];
	const text = (messageId: string, value: string, role: 'assistant' | 'thought' = 'assistant') =>
		events.push({
			kind: 'message.delta',
			role,
			messageId,
			content: { kind: 'text', text: value },
		});
	const tool = (id: string, status: string) =>
		events.push({ kind: 'tool.changed', patch: { id, status } });
	for (let turn = 0; turn < 3; turn++) {
		events.push({ kind: 'turn.started', text: `Question ${turn}` });
		for (const part of ['One **bo', 'ld**\n\n', 'Two']) text('a', part);
		tool('1', 'in_progress');
		text('t', 'hm', 'thought');
		tool('2', 'in_progress');
		// No visible block yet: the run of calls goes on through it.
		text('blank', '\n');
		tool('3', 'completed');
		text('blank', '[x]: https://example.com\n');
		tool('4', 'completed');
		text('b', 'After');
		// A call before a boundary ends late: a settled row changes.
		tool('1', 'completed');
		text('b', ' it');
		events.push({ kind: 'turn.completed', reason: 'end_turn' });
	}
	const records = events.map((event, at) => record(at + 1, event)),
		cache = new Map(),
		project = displayProjector(cache);
	let last: DisplayRow[] = [];
	for (let length = 1; length <= records.length; length++) {
		const rows = project(records.slice(0, length));
		expect(rows).toEqual(displayRows(records.slice(0, length)));
		last = rows;
	}
	const more = project([
		...records,
		record(records.length + 1, {
			kind: 'message.delta',
			role: 'assistant',
			messageId: 'late',
			content: { kind: 'text', text: 'Late' },
		}),
	]);
	expect(last.every((row, at) => more[at] === row)).toBe(true);
	expect([...cache.keys()].some((id) => id.endsWith('/late'))).toBe(true);
});
it('a URL streamed in pieces ends as one link; the search finds its text, not its markup (spec/chat#web-links)', () => {
	const url = 'https://github.com/acme/shop-app/pull/1062',
		cache = new Map();
	const at = (text: string) =>
		displayRows(
			[
				record(1, { kind: 'turn.started', text: 'Q' }),
				record(2, {
					kind: 'message.delta',
					role: 'assistant',
					messageId: 'm',
					content: { kind: 'text', text },
				}),
			],
			cache
		).filter((row) => row.kind === 'markdown');
	at('opened a draft PR: https://github.com/acme/sho');
	const [row] = at(`opened a draft PR: ${url}.`);
	expect(row?.kind === 'markdown' && row.html).toBe(
		`<p>opened a draft PR: <a href="${url}" title="${url}">${url}</a>.</p>\n`
	);
	expect(conversationSearchText(row!)).toBe(`opened a draft PR: ${url}.\n`);
});
it('calls in a row fold into one group: Bash, failures and Edit too; an agent message closes it (spec/chat#tool-groups)', () => {
	const tool = (seq: number, id: string, name: string, status: string, extra: object = {}) =>
		record(seq, {
			kind: 'tool.changed',
			patch: { id, name, title: `${name} ${id}`, status, ...extra },
		} as SessionEvent);
	const rows = displayRows([
		record(1, { kind: 'turn.started', text: 'Q' }),
		tool(2, 'a', 'Bash', 'completed', { category: 'execute' }),
		record(3, {
			kind: 'message.delta',
			role: 'thought',
			messageId: 'h',
			content: { kind: 'text', text: 'hmm' },
		}),
		tool(4, 'b', 'Bash', 'failed', { category: 'execute', exitCode: 1, output: 'grep: no match' }),
		tool(5, 'c', 'Edit', 'completed', { category: 'edit' }),
		record(6, {
			kind: 'message.delta',
			role: 'assistant',
			messageId: 'm',
			content: { kind: 'text', text: 'Found it.' },
		}),
		tool(7, 'd', 'Read', 'completed', { category: 'read' }),
		record(8, {
			kind: 'message.delta',
			role: 'thought',
			messageId: 'h2',
			content: { kind: 'text', text: 'next' },
		}),
	]);
	expect(rows.map((row) => row.kind)).toEqual([
		'message',
		'toolGroup',
		'markdown',
		'tool',
		'message',
	]);
	const group = rows[1]!;
	expect(group.kind === 'toolGroup' && group.tools.map((tool) => tool.tool.id)).toEqual([
		'a',
		'b',
		'c',
	]);
	expect(group.kind === 'toolGroup' && group.items.map((item) => item.kind)).toEqual([
		'tool',
		'message',
		'tool',
		'tool',
	]);
	expect(group.id).toBe('group-1/tool/a');
	expect(conversationSearchText(group)).toContain('grep: no match');
	expect(conversationSearchText(group)).toContain('hmm');
});
it('a subagent is its own block that closes a tool group; its own calls fold inside it and its answer leaves its rows (spec/chat#subagents)', () => {
	const tool = (id: string, subagentId?: string): SessionEvent => ({
		kind: 'tool.changed',
		...(subagentId ? { subagentId } : {}),
		patch: { id, name: 'Bash', title: `ls ${id}`, status: 'completed' },
	});
	const rows = displayRows([
		record(1, { kind: 'turn.started', text: 'Q' }),
		record(2, tool('a')),
		record(3, tool('b')),
		record(4, {
			kind: 'subagent.started',
			id: 's',
			parentId: null,
			name: 'Map files',
			prompt: 'List src.',
		}),
		record(5, tool('c', 's')),
		record(6, tool('d', 's')),
		record(7, {
			kind: 'message.delta',
			subagentId: 's',
			role: 'assistant',
			messageId: null,
			content: { kind: 'text', text: 'Two files.' },
		}),
		record(8, { kind: 'subagent.changed', id: 's', state: 'completed' }),
		record(9, tool('e')),
		record(10, tool('f')),
	]);
	expect(rows.map((row) => row.kind)).toEqual([
		'message',
		'toolGroup',
		'subagentBlock',
		'toolGroup',
	]);
	const block = rows[2]!;
	if (block.kind !== 'subagentBlock') throw new Error('no block');
	expect(block.items.map((row) => row.kind)).toEqual(['toolGroup']);
	expect(block.view).toMatchObject({ answer: 'Two files.', calls: 2, state: 'completed' });
	expect(block.answer.map((row) => row.html)).toEqual(['<p>Two files.</p>\n']);
	expect(conversationSearchText(block)).toContain('Map files');
	expect(conversationSearchText(block)).toContain('ls c');
	expect(conversationSearchText(block)).toContain('Two files.');
});

// spec/chat#find-in-view: a service row drawn from the message catalog (an autonomy row) is found by the text it shows in the interface
// language, its unfolded part included (spec/autonomy#rows).
const eventRow = (rec: EventRecord): DisplayRow => ({
	id: `e${rec.seq}`,
	kind: 'event',
	record: rec,
});
const ruled = (seq: number, reason: string) =>
	record(seq, {
		kind: 'task-review.arbiter',
		id: 'review-1',
		point: 'code',
		state: 'ruled',
		arbiter: 'arbiter-1',
		provider: 'claude',
		rulings: [{ findingId: 'f1', ruling: 'fix', reason }],
	} as unknown as SessionEvent);
const arbiterDecided = (seq: number) =>
	record(seq, {
		kind: 'autonomy.decided',
		point: 'codeDisputes',
		by: 'arbiter',
		level: 'medium',
		summary: 'arbiter · claude · fix 1',
		ref: { kind: 'review', id: 'review-1', findings: ['f1'] },
		parts: { provider: 'claude', fix: 1, accept: 0 },
	} as SessionEvent);
it('autonomy rows are found by what they read in the interface language, not by the journal’s fields (spec/chat#find-in-view)', () => {
	const hire = eventRow(
		record(1, {
			kind: 'autonomy.decided',
			point: 'hire',
			by: 'host',
			level: 'full',
			summary: 'hired by Brigadir · 5 workers',
			ref: { kind: 'hire', id: 'h1' },
			parts: { count: 5 },
		} as SessionEvent)
	);
	const uk = conversationSearchText(hire, { locale: 'uk', agent: 'Codex' });
	expect(uk).toContain(t('uk', 'hired by Brigadir'));
	expect(uk).toContain('5 воркерів');
	expect(uk).not.toContain('workers');
	expect(uk).not.toContain('"kind"');
	expect(conversationSearchText(hire, { locale: 'en', agent: 'Codex' })).toBe(
		'hired by Brigadir 5 workers'
	);
	const level = eventRow(
		record(2, { kind: 'autonomy.level', level: 'full', by: 'person', scope: 'task' })
	);
	expect(conversationSearchText(level, { locale: 'uk', agent: 'Codex' })).toBe(
		`${t('uk', 'autonomy')} ${t('uk', 'Full (autonomy)')} ${t('uk', 'from now on')}`
	);
	// The first row of a task with its own level.
	const start: DisplayRow = { id: 'autonomy-start', kind: 'autonomyStart', level: 'medium' };
	expect(conversationSearchText(start, { locale: 'uk', agent: 'Codex' })).toBe(
		`${t('uk', 'autonomy')} ${t('uk', 'Medium (autonomy)')}`
	);
	expect(conversationSearchText(start, { locale: 'en', agent: 'Codex' })).toBe('autonomy Medium');
});
it('the arbiter’s row is found by the rulings it unfolds to: the round just before it, not a later one (spec/autonomy#rows)', () => {
	const records = [
		ruled(1, 'Breaks the import.'),
		arbiterDecided(2),
		ruled(3, 'Drops the time zone.'),
		arbiterDecided(4),
	];
	expect(arbiterRuling(records, records[1]!)).toEqual({
		provider: 'claude',
		rulings: [{ findingId: 'f1', ruling: 'fix', reason: 'Breaks the import.' }],
	});
	expect(arbiterRuling(records, records[3]!)?.rulings[0]!.reason).toBe('Drops the time zone.');
	// Not an arbiter's decision: no ruling.
	expect(arbiterRuling(records, records[0]!)).toBeNull();
	const first = conversationSearchText(eventRow(records[1]!), {
		locale: 'en',
		agent: 'Codex',
		records,
	});
	expect(first).toContain('Breaks the import.');
	expect(first).not.toContain('Drops the time zone.');
	expect(first).toContain('arbiter Claude fix 1');
	// spec/autonomy#rows: the arbiter's row is also found by its findings' texts, from the reviews at hand.
	expect(
		conversationSearchText(eventRow(records[1]!), {
			locale: 'uk',
			agent: 'Codex',
			records,
			findingTexts: new Map([['f1', 'The export drops the time zone']]),
		})
	).toContain('The export drops the time zone');
	// A round with no ruling journaled before the decision: the row reads its parts only.
	expect(arbiterRuling([arbiterDecided(1)], arbiterDecided(1))).toBeNull();
});
// spec/chat#find-in-view: a journal fact the chat draws no row for has no search text; one rule with the rows (`reviewEventDrawn`).
it('facts the chat draws no row for have no find text: the arbiter’s ruled round and the review’s machinery', () => {
	const find = (event: Record<string, unknown>, taskId: string | undefined = 'task-1') =>
		conversationSearchText(eventRow(record(1, event as unknown as SessionEvent)), {
			locale: 'en',
			agent: 'Codex',
			...(taskId ? { taskId } : {}),
		});
	const arbiter = {
		kind: 'task-review.arbiter',
		id: 'review-1',
		point: 'code',
		arbiter: 'Arbiter · Claude',
		provider: 'claude',
	};
	// The ruling is shown by its decision row, not by a row of its own.
	expect(
		find({
			...arbiter,
			state: 'ruled',
			rulings: [{ findingId: 'f1', ruling: 'fix', reason: 'Breaks the import.' }],
		})
	).toBe('');
	expect(
		conversationSearchText(
			eventRow(
				record(1, {
					...arbiter,
					state: 'ruled',
					rulings: [{ findingId: 'f1', ruling: 'fix', reason: 'Breaks the import.' }],
				} as unknown as SessionEvent)
			)
		)
	).toBe('');
	expect(find({ ...arbiter, state: 'failed', failure: 'Stopped.' })).toBe('');
	for (const event of [
		{ kind: 'task-review.finished', id: 'review-1', state: 'passed' },
		{ kind: 'task.class', class: 'large', cause: 'threshold' },
		{ kind: 'plan.mode', on: true, by: 'agent' },
		{ kind: 'crew.review', taskId: 'task-1', state: 'reviewing' },
		{ kind: 'crew.report', report: { taskId: 'task-1' } },
		{ kind: 'crew.worker.created', nodeId: 'review-1', taskId: 'w1' },
		{ kind: 'task.proposal.resolved', id: 'p1' },
	])
		expect(find(event), JSON.stringify(event)).toBe('');
	// What the chat draws keeps its text.
	for (const event of [
		{ ...arbiter, state: 'started' },
		{ ...arbiter, state: 'cancelled' },
		{ kind: 'task-review.finished', id: 'review-1', state: 'stopped' },
		{ kind: 'task.class', class: 'large', cause: 'person' },
		{ kind: 'plan.mode', on: true, by: 'host' },
		{ kind: 'crew.report', report: { taskId: 'worker-2' } },
		{ kind: 'crew.worker.created', nodeId: 'dev-1', taskId: 'w1' },
	])
		expect(find(event), JSON.stringify(event)).not.toBe('');
});
// spec/autonomy#rows: `arbiter · <provider> · arbiter reading` stands only before the ruling; a round's `started` fact draws no row
// once a later arbiter fact of the same review follows it, and then has no find text (spec/chat#find-in-view).
const arbiterFact = (seq: number, state: string, id = 'review-1') =>
	record(seq, {
		kind: 'task-review.arbiter',
		id,
		point: 'code',
		state,
		arbiter: 'Arbiter · Claude',
		provider: 'claude',
		...(state === 'ruled'
			? { rulings: [{ findingId: 'f1', ruling: 'fix', reason: 'Breaks the import.' }] }
			: {}),
		...(state === 'failed' ? { failure: 'Stopped.' } : {}),
	} as unknown as SessionEvent);
it('the arbiter’s reading row ends with its round: a later ruling, failure, cancel or new start of the same review (spec/autonomy#rows)', () => {
	for (const state of ['ruled', 'failed', 'cancelled', 'started']) {
		const started = arbiterFact(1, 'started');
		expect(arbiterRoundEnded([started, arbiterFact(2, state)], started), state).toBe(true);
	}
	// A later fact with other facts in between still ends it.
	const started = arbiterFact(1, 'started');
	expect(
		arbiterRoundEnded(
			[started, record(2, { kind: 'turn.started', text: 'Question' }), arbiterFact(3, 'ruled')],
			started
		)
	).toBe(true);
});
it('the arbiter’s reading row stays while its round is open', () => {
	const started = arbiterFact(5, 'started');
	// Nothing after it.
	expect(arbiterRoundEnded([started], started)).toBe(false);
	// A later fact of another review.
	expect(arbiterRoundEnded([started, arbiterFact(6, 'ruled', 'review-2')], started)).toBe(false);
	// A fact of the same review earlier in the journal.
	expect(
		arbiterRoundEnded([arbiterFact(3, 'cancelled'), arbiterFact(4, 'ruled'), started], started)
	).toBe(false);
	// Not a `started` fact: the rule is about the reading row only.
	for (const state of ['ruled', 'failed', 'cancelled']) {
		const fact = arbiterFact(1, state);
		expect(arbiterRoundEnded([fact, arbiterFact(2, 'started')], fact), state).toBe(false);
	}
	const decided = arbiterDecided(1);
	expect(arbiterRoundEnded([decided, arbiterFact(2, 'ruled')], decided)).toBe(false);
});
it('an ended reading row has no find text; an open one keeps its text (spec/chat#find-in-view)', () => {
	const started = arbiterFact(1, 'started');
	const context = { locale: 'en' as const, agent: 'Codex', taskId: 'task-1' };
	for (const state of ['ruled', 'failed', 'cancelled', 'started']) {
		const records = [started, arbiterFact(2, state)];
		expect(conversationSearchText(eventRow(started), { ...context, records }), state).toBe('');
	}
	const open = conversationSearchText(eventRow(started), {
		...context,
		records: [arbiterFact(0, 'ruled', 'review-2'), started, arbiterFact(2, 'ruled', 'review-2')],
	});
	expect(open).not.toBe('');
	expect(open).toBe(conversationSearchText(eventRow(started), context));
	// The same row with no records at hand keeps its text too.
	expect(conversationSearchText(eventRow(started), context)).not.toBe('');
});
it('an offered to-do is a card of its own and ends the group of calls (spec/todo-and-slack-inbox#todo-offer)', () => {
	const tool = (seq: number, name: string, input: object) =>
		record(seq, {
			kind: 'tool.changed',
			patch: { id: `t${seq}`, name, status: 'completed', input: JSON.stringify(input) },
		});
	const rows = (middle: string) =>
		displayRows(
			[
				record(1, { kind: 'turn.started', text: 'Go' }),
				tool(2, 'Bash', { command: 'ls' }),
				tool(3, 'Bash', { command: 'pwd' }),
				tool(4, middle, { title: 'Call Olena' }),
				tool(5, 'Bash', { command: 'ls' }),
				tool(6, 'Bash', { command: 'pwd' }),
			],
			new Map()
		).filter((row) => row.kind.startsWith('tool'));
	expect(rows('Bash')).toHaveLength(1);
	expect(rows('mcp__brigadir__todo_suggest')).toHaveLength(3);
});
it('gives every row its moment; a plan that changes in place starts no day (spec/chat#day-lines)', () => {
	const at = (row: SessionEvent, seq: number, time: string) => ({ ...record(seq, row), at: time }),
		yesterday = '2026-12-25T12:00:00.000Z',
		today = '2026-12-26T12:00:00.000Z',
		plan = (status: string): SessionEvent =>
			({
				kind: 'plan.changed',
				entries: [{ text: 'One', priority: 'high', status }],
			}) as unknown as SessionEvent,
		text = (value: string): SessionEvent => ({
			kind: 'message.delta',
			role: 'assistant',
			messageId: value,
			content: { kind: 'text', text: value },
		});
	const rows = displayRows([
		at({ kind: 'turn.started', text: 'Go' }, 1, yesterday),
		at(plan('pending'), 2, yesterday),
		at(text('First'), 3, yesterday),
		at(text('Second'), 4, today),
		at(plan('completed'), 5, today),
	]);
	expect(
		withChatDays(rows, rowMoment, '2026-12-26').map((row) =>
			row.kind === 'day' ? row.day : row.kind
		)
	).toEqual(['2026-12-25', 'message', 'event', 'markdown', '2026-12-26', 'markdown']);
});
it('leaves out calls and thoughts by the choice, keeps text and what the person was led to (spec/chat#calls-in-chat)', () => {
	const call = (id: string, status: string) => ({
		kind: 'tool.changed',
		patch: { id, title: id, status },
	});
	const say = (role: string, messageId: string) => ({
		kind: 'message.delta',
		role,
		messageId,
		content: { kind: 'text', text: messageId },
	});
	const rows = displayRows(
		(
			[
				{ kind: 'turn.started', text: 'Go' },
				say('thought', 'hm'),
				call('read', 'completed'),
				call('test', 'failed'),
				say('assistant', 'text'),
				call('edit', 'completed'),
				{ kind: 'turn.completed', reason: 'end_turn' },
			] as unknown as SessionEvent[]
		).map((event, index) => record(index + 1, event))
	);
	const kinds = (list: DisplayRow[]) =>
		list.map((row) => (row.kind === 'tool' ? row.tool.id : row.kind));
	expect(withoutCalls(rows, 'all')).toBe(rows);
	const errors = withoutCalls(rows, 'errors');
	expect(kinds(errors)).toEqual(['message', 'test', 'markdown', 'event']);
	expect(errors[1]).toMatchObject({ plate: true });
	expect(withoutCalls(rows, 'errors')[1]).toBe(errors[1]);
	expect(kinds(withoutCalls(rows, 'none'))).toEqual(['message', 'markdown', 'event']);
	const edit = rows.find((row) => row.kind === 'tool' && row.tool.id === 'edit')!;
	expect(kinds(withoutCalls(rows, 'none', new Set([edit.id])))).toEqual([
		'message',
		'markdown',
		'edit',
		'event',
	]);
});
