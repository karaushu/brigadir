import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { t, type TaskTeam, type TeamMember, type TeamStage, type TeamTalk } from '@brigadir/core';
import { withTeamTalks, type DisplayRow } from './conversation-rows';
import { TeamTalkView, teamSteps } from './TeamTalk';
import { taskActivityText } from './task-line';

const member = (id: string, name: string, provider: 'claude' | 'codex'): TeamMember => ({
	id,
	name,
	provider,
	model: null,
	effort: null,
});
const members = [member('writer', 'Claude', 'claude'), member('m1', 'Codex', 'codex')];
const at = (minute: number) => new Date(Date.UTC(2026, 0, 1, 10, minute)).toISOString();
const talk = (patch: Partial<TeamTalk> = {}): TeamTalk => ({
	id: 't1',
	startedAt: at(1),
	state: 'proposing',
	round: 0,
	rounds: 3,
	members,
	writer: 'writer',
	busy: [],
	out: [],
	entries: [],
	points: [],
	plan: null,
	...patch,
});
const user = (id: string, minute: number, attachment?: string): DisplayRow => ({
	id,
	kind: 'message',
	role: 'user',
	text: id,
	startedAt: Date.parse(at(minute)),
	...(attachment
		? { attachments: [{ id: attachment, kind: 'text' as const, name: 'Shared plan', bytes: 1 }] }
		: {}),
});
const ids = (rows: DisplayRow[]) => rows.map((row) => row.id);
const task = { prompt: 'Push many repos' };
const view = (value: TeamTalk, last = true, open = false) =>
	renderToStaticMarkup(
		<TeamTalkView
			talk={value}
			locale="en"
			last={last}
			open={open}
			onToggle={() => {}}
			act={async () => true}
		/>
	);

test('spec/team#talk: until the writer starts, the task text stands over the conversation', () => {
	const rows = withTeamTalks([], [talk()], task);
	expect(ids(rows)).toEqual(['team-prompt', 'team-t1']);
	expect(rows[1]).toMatchObject({ kind: 'team', last: true });
	expect(withTeamTalks([], [], task)).toEqual([]);
});
test('spec/team#talk: a new task has the conversation under its text, one that worked over the message it led to', () => {
	const rows = [user('user-1', 5, 'plan-1'), user('user-9', 20, 'plan-2'), user('user-12', 30)];
	const first = talk({ state: 'agreed', attachment: 'plan-1' }),
		second = talk({ id: 't2', state: 'agreed', attachment: 'plan-2', joined: true });
	expect(ids(withTeamTalks(rows, [first, second], task))).toEqual([
		'user-1',
		'team-t1',
		'team-t2',
		'user-9',
		'user-12',
	]);
	// A stopped one led to no plan: the next message in time.
	expect(
		ids(withTeamTalks(rows, [talk({ state: 'stopped', startedAt: at(10), joined: true })], task))
	).toEqual(['user-1', 'team-t1', 'user-9', 'user-12']);
});
test('spec/team#decision: an open question has a button per side and one for the agents', () => {
	const html = view(
		talk({
			state: 'yours',
			points: [
				{ id: 'a', question: 'Stop on an error?', settled: true, options: [] },
				{
					id: 'b',
					question: 'New commits on the server?',
					settled: false,
					options: [
						{ by: 'writer', text: 'Pull first' },
						{ by: 'm1', text: 'Skip the repo' },
					],
				},
			],
		})
	);
	expect(html).toContain('Agreed on 1 of 2');
	expect(html).not.toContain('Stop on an error?');
	for (const text of ['Pull first', 'Skip the repo', 'Let them decide'])
		expect(html).toContain(text);
});
test('spec/team#failures: a stopped conversation offers a way on only while nothing came after it', () => {
	const broken = talk({ state: 'failed', failure: 'No answer' });
	expect(view(broken)).toContain('Start without a shared plan');
	expect(view(broken, false)).not.toContain('Start without a shared plan');
	expect(view(broken, false)).toContain('The conversation of Claude and Codex was stopped');
});
test('spec/team#steps: the strip follows the work and leaves when the review has ended', () => {
	const team = (stage: TeamStage | null): TaskTeam => ({ members, writer: 'writer', stage });
	const states = (stage: TeamStage | null, value: TeamTalk, review?: 'reading' | 'yours') =>
		teamSteps('en', team(stage), value, review ? { state: review } : null, true)?.map(
			(step) => step.state
		);
	expect(states('talk', talk())).toEqual(['now', 'next', 'next', 'next']);
	expect(states('talk', talk({ state: 'arguing', round: 2 }))).toEqual([
		'done',
		'now',
		'next',
		'next',
	]);
	expect(states('yours', talk({ state: 'yours' }))).toEqual(['done', 'yours', 'next', 'next']);
	expect(states('code', talk({ state: 'agreed' }))).toEqual(['done', 'done', 'now', 'next']);
	expect(states('review', talk({ state: 'agreed' }), 'yours')).toEqual([
		'done',
		'done',
		'done',
		'yours',
	]);
	expect(teamSteps('en', team('review'), talk(), { state: 'passed' }, false)).toBeNull();
	expect(teamSteps('en', team(null), talk(), null, false)).toBeNull();
});
test('spec/team#talk: the sidebar says who agrees on the plan', () => {
	const line = (stage: TeamStage | null) =>
		taskActivityText('uk', {
			id: 'a',
			projectId: 'p',
			title: 'A',
			status: 'working',
			team: { members, writer: 'writer', stage },
		} as never);
	expect(line('talk')).toBe('Claude і Codex узгоджують план');
	expect(line('yours')).toBe(t('uk', 'The agents wait for your decision'));
});
