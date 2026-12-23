import { describe, expect, it } from 'vitest';
import {
	botCases,
	brigadirBot,
	caseRun,
	casesNeeding,
	earnedTrust,
	postAnswers,
	type AgentTask,
	type BotRequest,
	type BotView,
	type ReviewerRow,
	type TriggerRun,
	type TriggerView,
} from './index';

const now = Date.parse('2026-12-23T12:00:00.000Z'),
	at = '2026-12-23T11:00:00.000Z',
	yesterday = '2026-12-21T11:00:00.000Z';
const view = (extra: Partial<BotView> = {}, id = 'scout'): BotView => ({
	bot: { ...brigadirBot(null), id, name: id },
	chats: [],
	archived: [],
	activity: [],
	...extra,
});
const task = (
	id: string,
	status: AgentTask['status'],
	extra: Partial<AgentTask> = {}
): AgentTask => ({
	id,
	projectId: 'p',
	title: id,
	status,
	updatedAt: at,
	startedBy: { bot: 'scout', name: 'Scout', reason: 'CI failed' },
	...extra,
});
const row = (state: ReviewerRow['state'], extra: Partial<ReviewerRow> = {}) =>
	({
		bot: 'scout',
		name: 'Scout',
		repo: 'acme/choice',
		pr: { url: 'https://github.com/acme/choice/pull/1', title: 'Fix rounding', number: 1 },
		task: null,
		state,
		at,
		...extra,
	}) as ReviewerRow;
const run = (key: string, extra: Partial<TriggerRun> = {}): TriggerRun => ({
	eventKey: key,
	at,
	outcome: 'Completed',
	post: { channel: '#releases', account: 'T1', text: 'main is red' },
	...extra,
});
const trigger = (runs: TriggerRun[]) => ({ id: 'ci', name: 'CI failed', runs }) as TriggerView;
const approval: BotRequest = {
	kind: 'trigger',
	id: 'trigger:scout:ci:k1',
	bot: 'scout',
	trigger: 'ci',
	key: 'k1',
	at,
	title: 'CI failed',
	reason: 'approval',
	message: 'main is red',
	destination: '#releases',
};
const ids = (groups: ReturnType<typeof botCases>) =>
	Object.fromEntries(groups.map(({ group, cases }) => [group, cases.map((item) => item.id)]));

describe('the cases of the bots (spec/bots#cases)', () => {
	it('groups requests and the tasks bots started by whose turn it is', () => {
		const groups = botCases(
			[view({ requests: [approval] })],
			[
				task('asks', 'needs-you'),
				task('runs', 'working'),
				task('queued', 'queued'),
				task('ended', 'done'),
				task('old', 'done', { updatedAt: yesterday }),
				task('held', 'backlog'),
				task('gone', 'working', { archived: { at } as NonNullable<AgentTask['archived']> }),
				task('mine', 'working', { startedBy: undefined as never }),
			],
			now
		);
		expect(ids(groups)).toEqual({
			needs: ['trigger:scout:ci:k1', 'task:p/asks'],
			progress: ['task:p/runs'],
			waiting: ['task:p/queued'],
			done: ['task:p/ended'],
		});
		expect(casesNeeding(groups)).toHaveLength(2);
	});
	it('shows a supervised PR once, in its highest group, and not its review task', () => {
		const ready = row('ready', { task: { projectId: 'p', id: 'review' } });
		const request: BotRequest = {
			kind: 'review',
			id: 'review:1',
			at,
			title: 'Fix rounding',
			row: ready,
		};
		const tasks = [task('review', 'working')];
		expect(ids(botCases([view({ reviews: [ready], requests: [request] })], tasks, now))).toEqual({
			needs: ['review:https://github.com/acme/choice/pull/1'],
		});
		// Needs you notifications are off: no request, so it does not call the person.
		expect(casesNeeding(botCases([view({ reviews: [ready] })], tasks, now))).toEqual([]);
	});
	it('keeps today’s sent messages under Done with their run', () => {
		const views = [view({ triggers: [trigger([run('k2'), run('k0', { at: yesterday })])] })];
		const [done] = botCases(views, [], now);
		expect(done?.group).toBe('done');
		expect(done?.cases).toHaveLength(1);
		expect(caseRun(done!.cases[0]!)?.run.eventKey).toBe('k2');
	});
	it('offers to stop asking only after ten unchanged messages in a row (spec/bots#earned-trust)', () => {
		const action = { kind: 'post', target: 'channel', approval: 'ask', instructions: 'x' };
		const of = (runs: TriggerRun[], extra = {}) =>
			earnedTrust({ ...trigger(runs), action, draft: false, ...extra } as TriggerView);
		const sent = Array.from({ length: 10 }, (_, i) => run('s' + i, { approved: true }));
		expect(of(sent)).toBe(true);
		expect(of(sent.slice(1))).toBe(false);
		expect(of([run('e', { approved: true, edited: true }), ...sent])).toBe(false);
		expect(of([run('d', { outcome: 'Skipped' }), ...sent])).toBe(false);
		expect(of([run('u', { approved: true, undone: at }), ...sent])).toBe(false);
		expect(of(sent, { action: { ...action, approval: 'post' } })).toBe(false);
	});
	it('reads the person’s earlier answers, the oldest first', () => {
		expect(
			postAnswers(
				trigger([
					run('5', { outcome: 'Approval required' }),
					run('4', { approved: true }),
					run('3', { outcome: 'Skipped' }),
					run('2', { approved: true, edited: true }),
					// Posted without asking: the person answered nothing.
					run('1'),
				])
			)
		).toEqual(['edited', 'declined', 'sent']);
	});
});
