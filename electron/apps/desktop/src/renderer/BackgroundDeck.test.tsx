import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { t, type AgentTask, type EventRecord, type SessionEvent } from '@brigadir/core';
import { BackgroundDeck } from './BackgroundDeck';

// spec/chat-turns-plans-and-questions#background-commands: the watch row (the agent's own `Monitor`) beside a command row (a server render runs no effects).
const r = (seq: number, event: SessionEvent): EventRecord => ({
	schemaVersion: 1,
	seq,
	at: new Date(Date.now() - 60_000 + seq * 1000).toISOString(),
	event,
});
const rows = (records: EventRecord[]) => {
	const html = renderToStaticMarkup(
		<BackgroundDeck
			task={{ id: 't1' } as AgentTask}
			records={records}
			locale="en"
			send={async () => true}
			queue={null}
			onOpenSubagent={() => {}}
		/>
	);
	return [...html.matchAll(/<li[\s\S]*?<\/li>/g)].map((match) => match[0]);
};
const buttons = (html: string) => html.match(/<button/g)?.length ?? 0;

it('a running watch shows its kind and name, with nothing to open or stop; a command keeps Output and Stop', () => {
	const [watch, command] = rows([
		r(1, { kind: 'turn.started', text: 'release' }),
		r(2, {
			kind: 'background.started',
			id: 'm1',
			toolId: 'toolu_m1',
			name: 'Wait for the release workflow',
			watch: true,
		}),
		r(3, { kind: 'background.started', id: 'b1', toolId: 'toolu_b1', name: 'Start the server' }),
		r(4, { kind: 'turn.completed', reason: 'end_turn' }),
	]);
	expect(watch).toContain('data-background-kind="watch"');
	expect(watch).toContain('data-background-row="running"');
	expect(watch).toContain(t('en', 'Watch'));
	expect(watch).toContain('Wait for the release workflow');
	expect(buttons(watch!)).toBe(0);
	expect(command).not.toContain('data-background-kind="watch"');
	expect(buttons(command!)).toBeGreaterThanOrEqual(2);
});
it('a failed watch can only be removed', () => {
	const [watch] = rows([
		r(1, { kind: 'turn.started', text: 'release' }),
		r(2, {
			kind: 'background.started',
			id: 'm1',
			toolId: 'toolu_m1',
			name: 'Monitor',
			watch: true,
		}),
		r(3, { kind: 'turn.completed', reason: 'end_turn' }),
		r(4, { kind: 'background.changed', id: 'm1', state: 'failed' }),
	]);
	expect(watch).toContain('data-background-row="failed"');
	expect(buttons(watch!)).toBe(1);
	expect(watch).toContain(`aria-label="${t('en', 'Remove')}"`);
});
