import { afterEach, expect, it, vi } from 'vitest';
import { mkdtemp, readFile, rm, rename, writeFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	brigadirBot,
	emptyReviewDraft,
	reviewerDefaults,
	type AgentTask,
	type Bot,
	type EventRecord,
	type PullRequestSummary,
	type Trigger,
} from '@brigadir/core';
import { jsonText } from '@brigadir/persistence';
import {
	PRReviewer,
	readVerdict,
	reviewOptions,
	verdictPrompt,
	type Supervision,
} from './pr-reviewer';
const roots: string[] = [];
afterEach(async () => {
	vi.useRealTimers();
	for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});
const head = 'a'.repeat(40);
const trigger = { id: 'trigger', name: 'Review requested' } as Trigger;
function records(id: string, result = {}, reason = 'end_turn'): EventRecord[] {
	const text =
		'REVIEW ' +
		id +
		' ' +
		JSON.stringify({ fixed: [], open: [], call: [], blocking: [], ...result });
	const events: EventRecord['event'][] = [
		{ kind: 'turn.started', text: verdictPrompt({ head, id }, []) },
		{ kind: 'message.delta', role: 'assistant', content: { kind: 'text', text }, messageId: 'a' },
		{ kind: 'turn.completed', reason },
	];
	return events.map((event, seq) => ({
		schemaVersion: 1,
		seq,
		at: new Date().toISOString(),
		event,
	}));
}
async function fixture() {
	const root = await mkdtemp(join(tmpdir(), 'reviewer-'));
	roots.push(root);
	const bot: Bot = {
		...brigadirBot(null),
		id: 'scout',
		name: 'Scout',
		template: 'prReviewer',
		projects: ['p'],
		permissions: 'post',
		instructions: 'Check totals',
		settings: { ...reviewerDefaults, dm: true },
	};
	const second = { ...bot, id: 'other', name: 'Other' };
	const tasks: AgentTask[] = [],
		draft = emptyReviewDraft();
	const pr: PullRequestSummary = {
		number: 42,
		title: 'Checkout',
		url: 'https://github.com/x/y/pull/42',
		state: 'OPEN',
		author: 'alice',
		mine: false,
		waiting: true,
		head: 'dev',
		headSha: head,
		base: 'main',
		updatedAt: 'now',
		closedAt: null,
		reviewDecision: null,
		reviewers: [],
		comments: 0,
		checks: 'pass',
		merge: 'clean',
	};
	const disk = async () => readFile(join(root, 'bots/scout/prs/x%2Fy-42.json'), 'utf8');
	const record = async () => JSON.parse(await disk()) as Supervision;
	let journal: EventRecord[] = [];
	const launch = vi.fn(async (b: Bot, r: Supervision) => {
		const task: AgentTask = {
			id: 't' + r.number,
			projectId: 'p',
			title: 'Review',
			status: 'working',
			startedBy: { bot: b.id },
			prReview: { number: r.number, scopeId: 's', mode: 'review', base: 'main', supervised: true },
		};
		tasks.push(task);
		draft.agentReview = { taskId: task.id, head: r.latestHead, watch: true, supervisor: b.id };
		return task;
	});
	const deps: ConstructorParameters<typeof PRReviewer>[0] = {
		root,
		launch,
		tasks: async () => tasks,
		bots: async () => [bot, second],
		changed: vi.fn(),
		locale: () => 'en',
		resolve: async () => pr,
		read: async () => draft,
		records: async () => journal,
		manualWatch: vi.fn(),
		note: async (_, patch) => {
			Object.assign(draft.agentReview!, patch);
			if (patch.supervisor === '') delete draft.agentReview!.supervisor;
		},
		prepare: async () => ({ head: pr.headSha!, base: 'base' }),
		send: vi.fn(async (task: AgentTask) => {
			task.status = 'working';
			journal = [];
			return true;
		}),
		hand: vi.fn(async () => {}),
		verdict: vi.fn(async () => {}),
		global: () => 'agent',
		dm: vi.fn(async () => {}),
		notice: vi.fn(),
	};
	let engine = new PRReviewer(deps);
	const take = (b = bot, p = pr, event = 'event', repo = 'x/y') =>
		engine.take(b, trigger, event, 'p', 's', repo, p);
	const refresh = () =>
		engine.refresh('p', {
			auth: 'ready',
			viewer: 'me',
			repos: [
				{
					scopeId: 's',
					repository: { name: 'x/y', url: 'https://github.com/x/y', defaultBranch: 'main' },
					name: 'y',
					error: null,
					prs: [pr],
				},
			],
		});
	const finish = async (result = {}) => {
		journal = records((await record()).inProgress!.id, result);
		tasks.find((x) => x.id === 't42')!.status = 'done';
		await refresh();
	};
	return {
		get engine() {
			return engine;
		},
		setJournal(events: EventRecord[]) {
			journal = events;
		},
		dir: join(root, 'bots/scout/prs'),
		bot,
		second,
		pr,
		tasks,
		draft,
		disk,
		record,
		deps,
		take,
		refresh,
		finish,
		launch,
		rows: (b = bot) => engine.rows(b),
		restart: () => {
			engine = new PRReviewer(deps);
		},
		act: (op: 'stop' | 'claim' | 'again' | 'keep') =>
			engine.action({
				kind: 'review',
				id: 'scout',
				repo: 'x/y',
				number: 42,
				head: pr.headSha!,
				op,
			}),
	};
}
it('claims one PR across bots, saves sorted JSON and passes Reviewer options', async () => {
	const h = await fixture();
	await Promise.all([h.take(), h.take(h.second), h.take()]);
	expect(h.launch).toHaveBeenCalledOnce();
	expect(h.rows(h.second).rows[0]).toMatchObject({
		state: 'covered',
		watcher: 'Scout',
		task: { id: 't42' },
	});
	const r = await h.record();
	expect(await h.disk()).toBe(jsonText(r));
	expect(r).toMatchObject({
		schemaVersion: 1,
		rounds: 0,
		reviewedHead: null,
		inProgress: { head },
	});
	expect(reviewOptions(h.bot, r)).toMatchObject({
		crew: null,
		watch: true,
		notes: 'Check totals',
		tokenBudget: { codex: 500000, claude: 500000 },
		startedBy: { bot: 'scout', trigger: 'trigger' },
	});
	h.bot.settings = { ...reviewerDefaults, crew: 'review' };
	expect(reviewOptions(h.bot, r)).toMatchObject({ crew: 'review' });
});
it('keeps one live request across restart and clears it on a failing check, claim or new verdict', async () => {
	const h = await fixture();
	await h.take();
	await h.finish();
	const id = h.rows().requests[0]?.id;
	expect(id).toBeTruthy();
	h.restart();
	await h.refresh();
	await h.take();
	expect(h.rows().requests.map((x) => x.id)).toEqual([id]);
	h.pr.checks = 'fail';
	await h.refresh();
	expect(h.rows().requests).toHaveLength(0);
	h.pr.checks = 'pass';
	await h.refresh();
	expect(h.rows().requests[0]?.id).toBe(id);
	expect(h.deps.dm).toHaveBeenCalledOnce();
	expect(h.launch).toHaveBeenCalledOnce();
	await h.act('claim');
	await h.refresh();
	expect(h.rows().requests).toHaveLength(0);
	const v = await fixture();
	await v.take();
	await v.finish();
	v.pr.viewerVerdict = new Date().toISOString();
	await v.refresh();
	expect(v.rows().rows[0]?.state).toBe('reviewed');
});
it('collapses pushes onto the last successful base and enforces three rounds', async () => {
	const h = await fixture();
	await h.take();
	h.pr.waiting = false;
	h.pr.headSha = 'b'.repeat(40);
	await h.refresh();
	h.pr.headSha = 'c'.repeat(40);
	await h.refresh();
	expect(h.deps.send).not.toHaveBeenCalled();
	await h.finish();
	expect(h.deps.send).toHaveBeenCalledExactlyOnceWith(
		expect.anything(),
		expect.stringContaining('branch was rewritten'),
		head,
		h.pr.headSha
	);
	await h.finish();
	expect(h.rows().requests).toHaveLength(1);
	h.pr.headSha = 'd'.repeat(40);
	await h.refresh();
	expect(h.rows().requests).toHaveLength(0);
	await h.finish();
	h.pr.headSha = 'e'.repeat(40);
	await h.refresh();
	expect(h.rows().rows[0]).toMatchObject({ rounds: 3, state: 'call' });
	await h.act('again');
	expect(h.deps.send).toHaveBeenCalledTimes(3);
});
it('queues the third review, waits in draft and stops on merge', async () => {
	const h = await fixture();
	await h.take();
	await h.take(h.bot, { ...h.pr, number: 43 });
	await h.take(h.bot, { ...h.pr, number: 44 });
	expect(h.launch).toHaveBeenCalledTimes(2);
	expect(h.rows().rows[2]?.state).toBe('queued');
	h.pr.state = 'DRAFT';
	await h.refresh();
	expect(h.rows().rows[0]?.state).toBe('draft');
	h.pr.state = 'MERGED';
	await h.refresh();
	expect(h.rows().rows[0]?.state).toBe('merged');
});
it('never counts failed launches, interrupted turns or missing verdicts, including on restart', async () => {
	const h = await fixture();
	h.launch.mockRejectedValueOnce(Error('failed'));
	await h.take();
	expect(h.rows().rows[0]).toMatchObject({ rounds: 0, state: 'failed' });
	await h.act('again');
	h.tasks[0]!.status = 'interrupted';
	h.setJournal(records((await h.record()).inProgress!.id, {}, 'cancelled'));
	h.restart();
	await h.refresh();
	expect(h.rows().rows[0]).toMatchObject({ rounds: 0, state: 'failed' });
	expect(h.launch).toHaveBeenCalledTimes(2);
	const round = { id: 'r', head };
	expect(readVerdict(records('r', {}, 'cancelled'), round, [])).toBeNull();
	expect(
		readVerdict(
			records('r').filter((x) => x.seq !== 1),
			round,
			[]
		)
	).toBeNull();
	expect(readVerdict(records('r'), round, ['f'])).toBeNull();
	expect(
		readVerdict(records('r', { fixed: ['a'], open: ['b'], call: ['c'] }), round, ['a', 'b', 'c'])
	).toBeTruthy();
});
it('hands one private batch to the live task and rechecks the IDs on the next head', async () => {
	const h = await fixture();
	h.tasks.push({
		projectId: 'p',
		id: 'origin',
		title: 'Origin',
		status: 'done',
		pullRequests: { s: { ...h.pr, state: 'OPEN' } },
	});
	await h.take();
	h.draft.drafts.push({
		id: 'f',
		fromAgent: true,
		taskId: 't42',
		body: 'Bug',
		path: 'x',
		line: 1,
		side: 'RIGHT',
		startLine: null,
		replyTo: null,
		createdAt: 'now',
	});
	await h.finish({ blocking: ['f'] });
	h.restart();
	await h.refresh();
	expect(h.deps.hand).toHaveBeenCalledOnce();
	expect(h.deps.verdict).not.toHaveBeenCalled();
	h.draft.privateFindings = h.draft.drafts.splice(0);
	h.pr.headSha = 'b'.repeat(40);
	await h.refresh();
	await h.finish({ fixed: ['f'] });
	expect(h.rows().rows[0]).toMatchObject({ state: 'ready', fixed: 1 });
});
it('requests changes only for a posted blocker, waits seven days and sends one author DM', async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	const h = await fixture();
	h.bot.settings = { ...reviewerDefaults, direct: true, request: 'auto', authorDM: true };
	await h.take();
	h.draft.posted = [
		{
			id: 'p',
			taskId: 't42',
			body: 'Bug',
			path: 'x',
			line: 1,
			side: 'RIGHT',
			startLine: null,
			commitId: head,
			url: null,
			at: 'now',
			by: 'agent',
		},
	];
	await h.finish({ blocking: ['p'] });
	h.restart();
	await h.refresh();
	expect(h.deps.verdict).toHaveBeenCalledExactlyOnceWith(expect.anything(), head, true);
	expect(h.deps.dm).toHaveBeenCalledOnce();
	vi.setSystemTime(Date.now() + 7 * 86400000);
	await h.refresh();
	expect(h.rows().rows[0]?.state).toBe('timeout');
	await h.act('keep');
	expect(h.rows().rows[0]?.state).toBe('author');
});
it('works in the PR’s agent that is there already instead of starting another (spec/bots#pr-reviewer)', async () => {
	const h = await fixture();
	h.tasks.push({
		projectId: 'p',
		id: 'mine',
		title: 'Mine',
		status: 'done',
		prReview: { number: 42, scopeId: 's', mode: 'review', base: 'main' },
	});
	h.draft.agentReview = { taskId: 'mine', head, watch: false };
	await h.take();
	expect(h.launch).not.toHaveBeenCalled();
	expect(h.deps.send).toHaveBeenCalledOnce();
	expect(vi.mocked(h.deps.send).mock.calls[0]![0].id).toBe('mine');
	expect(h.rows().rows[0]).toMatchObject({ state: 'reviewing', task: { id: 'mine' } });
	expect(h.draft.agentReview).toMatchObject({ taskId: 'mine', supervisor: 'scout' });
});
it('reads a record that waited for «Let the bot follow» as stopped, not as damaged', async () => {
	const h = await fixture();
	await h.take();
	const saved = await h.record();
	saved.reason.state = 'offer' as never;
	saved.inProgress = null;
	const [name] = await readdir(h.dir);
	await writeFile(join(h.dir, name!), jsonText(saved));
	h.restart();
	await h.refresh();
	expect(h.rows()).toMatchObject({ invalid: false, rows: [{ state: 'stopped' }], requests: [] });
});
it('leaves a held task on its existing budget card without counting a round', async () => {
	const h = await fixture();
	await h.take();
	h.tasks[0]!.tokenHold = {
		id: 'hold',
		provider: 'codex',
		tokens: 501000,
		budget: 500000,
		state: 'asked',
	};
	await h.refresh();
	expect(h.rows().rows[0]).toMatchObject({ state: 'budget', rounds: 0 });
	h.tasks[0]!.tokenHold = null;
	await h.finish();
	expect(h.rows().rows[0]).toMatchObject({ state: 'ready', rounds: 1 });
});
it('does not make a nonblocking posted comment a blocker', async () => {
	const h = await fixture();
	await h.take();
	h.draft.posted = [
		{
			id: 'p',
			taskId: 't42',
			body: 'Nit',
			path: 'x',
			line: 1,
			side: 'RIGHT',
			startLine: null,
			commitId: head,
			url: null,
			at: 'now',
			by: 'agent',
		},
	];
	await h.finish();
	expect(h.rows().rows[0]).toMatchObject({ state: 'ready', open: 1 });
	expect(h.deps.verdict).not.toHaveBeenCalled();
});

it('quarantines malformed and invalid files once and loads the other records and bots', async () => {
	const h = await fixture();
	await h.take();
	await h.take(h.second);
	const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
	try {
		await writeFile(join(h.dir, 'bad.json'), '{');
		await writeFile(join(h.dir, 'bad2.json'), jsonText({ schemaVersion: 1 }));
		h.restart();
		await h.refresh();
		await h.finish();
		expect(h.rows().invalid).toBe(true);
		expect(h.rows(h.second).invalid).toBe(false);
		expect(h.rows(h.second).rows[0]?.state).toBe('covered');
		expect(h.rows().rows[0]?.state).toBe('ready');
		await h.act('claim');
		await h.take(h.bot, { ...h.pr, number: 43 });
		expect(h.launch).toHaveBeenCalledTimes(2);
		expect(await readFile(join(h.dir, 'bad.json.invalid'), 'utf8')).toBe('{');
		expect(await readdir(h.dir)).toContain('bad2.json.invalid');
		expect(warning).toHaveBeenCalledTimes(2);
	} finally {
		warning.mockRestore();
	}
});

it('migrates a flat file by its stored repo and keeps hyphenated owner and repo pairs separate', async () => {
	const h = await fixture();
	await h.take(h.bot, h.pr, 'e1', 'a-b/c');
	await rename(join(h.dir, 'a-b%2Fc-42.json'), join(h.dir, 'a-b-c-42.json'));
	h.restart();
	await h.take(h.bot, h.pr, 'e2', 'a/b-c');
	expect((await readdir(h.dir)).sort()).toEqual(['a%2Fb-c-42.json', 'a-b%2Fc-42.json'].sort());
	for (const repo of ['a-b/c', 'a/b-c']) {
		const doc = JSON.parse(
			await readFile(join(h.dir, encodeURIComponent(repo) + '-42.json'), 'utf8')
		);
		expect(doc.repo.name).toBe(repo);
	}
});

it.each(['claim', 'modal', 'github'])(
	'keeps supervision after %s and reviews the next head once',
	async (kind) => {
		vi.useFakeTimers({ toFake: ['Date'] });
		const h = await fixture();
		await h.take();
		if (kind === 'modal')
			h.draft.drafts.push({
				id: 'f',
				fromAgent: true,
				taskId: 't42',
				body: 'Bug',
				path: 'x',
				line: 1,
				side: 'RIGHT',
				startLine: null,
				replyTo: null,
				createdAt: 'now',
			});
		await h.finish();
		expect(h.rows().rows[0]?.state).toBe(kind === 'modal' ? 'drafts' : 'ready');
		vi.setSystemTime(Date.now() + 1000);
		const at = new Date().toISOString();
		if (kind === 'claim') await h.act('claim');
		if (kind === 'github') h.pr.viewerVerdict = at;
		if (kind === 'modal') {
			h.bot.settings = { ...reviewerDefaults, authorDM: true };
			h.draft.drafts = [];
			h.draft.last = { at, event: 'COMMENT', head };
			h.draft.posted = [
				{
					id: 'f',
					taskId: 't42',
					body: 'Bug',
					path: 'x',
					line: 1,
					side: 'RIGHT',
					startLine: null,
					commitId: head,
					at,
					by: 'person',
					url: null,
				},
			];
		}
		await h.refresh();
		h.restart();
		await h.refresh();
		expect(h.rows().rows[0]?.state).toBe('reviewed');
		expect(h.rows().requests).toEqual([]);
		expect(h.draft.agentReview).toMatchObject({ supervisor: 'scout', watch: true });
		expect(h.deps.notice).not.toHaveBeenCalledWith('Review stopped', expect.anything());
		expect(h.engine.menu('p', h.pr.url)).toBeDefined();
		if (kind === 'modal') {
			expect(h.deps.dm).toHaveBeenCalledExactlyOnceWith(h.bot, 'alice', expect.any(String));
		}
		vi.setSystemTime(Date.now() + 86400000);
		h.pr.headSha = 'b'.repeat(40);
		await h.refresh();
		await h.refresh();
		expect(h.deps.send).toHaveBeenCalledOnce();
		expect(h.rows().rows[0]?.state).toBe('checking');
		await h.finish(kind === 'modal' ? { fixed: ['f'] } : {});
		expect(h.rows().rows[0]?.state).toBe('ready');
		expect(h.deps.verdict).not.toHaveBeenCalled();
	}
);

it('ignores a delayed GitHub verdict for a previous head', async () => {
	const h = await fixture();
	await h.take();
	await h.finish();
	h.pr.headSha = 'b'.repeat(40);
	await h.refresh();
	h.pr.viewerVerdict = new Date().toISOString();
	h.pr.viewerVerdictHead = head;
	await h.finish();
	expect(h.rows().rows[0]?.state).toBe('ready');
});

it.each(['stop', 'CLOSED', 'MERGED', 'removed'] as const)(
	'takes a new event after %s but ignores redelivery',
	async (why) => {
		const h = await fixture();
		await h.take();
		await h.finish();
		if (why === 'stop') await h.act('stop');
		else {
			if (why === 'removed') h.bot.projects = [];
			else h.pr.state = why;
			await h.refresh();
		}
		expect(h.draft.agentReview?.supervisor).toBeUndefined();
		expect(h.draft.agentReview?.watch).toBe(false);
		expect(h.deps.manualWatch).toHaveBeenCalledWith(h.tasks[0], false);
		h.bot.projects = ['p'];
		h.pr.state = 'OPEN';
		await h.take();
		expect(h.deps.send).not.toHaveBeenCalled();
		await h.take(h.bot, h.pr, 'new');
		expect(h.deps.send).toHaveBeenCalledOnce();
		expect(h.launch).toHaveBeenCalledOnce();
		expect(h.draft.agentReview).toMatchObject({ supervisor: 'scout', watch: true });
	}
);

it('waits for its own prompt to start and end even if the task still says done', async () => {
	const h = await fixture();
	await h.take();
	const first = (await h.record()).inProgress!;
	await h.finish();
	h.pr.headSha = 'b'.repeat(40);
	await h.refresh();
	const round = (await h.record()).inProgress!;
	h.tasks[0]!.status = 'done';
	h.setJournal(records(first.id));
	h.restart();
	await h.refresh();
	expect((await h.record()).inProgress?.id).toBe(round.id);
	h.setJournal([...records(first.id), ...records(round.id).slice(0, 2)]);
	await h.refresh();
	expect(h.rows().rows[0]?.state).toBe('checking');
	h.setJournal([...records(first.id), ...records(round.id).filter((r) => r.seq !== 1)]);
	await h.refresh();
	expect(h.rows().rows[0]?.state).toBe('failed');
});

it('releases the watch even when deletion precedes the first refresh and leaves other owners alone', async () => {
	const h = await fixture();
	await h.take();
	h.restart();
	await h.engine.removeBot(h.second.id);
	expect(h.deps.manualWatch).not.toHaveBeenCalled();
	await h.engine.removeBot(h.bot.id);
	expect(h.draft.agentReview?.supervisor).toBeUndefined();
	expect(h.draft.agentReview?.watch).toBe(true);
	expect(h.deps.manualWatch).toHaveBeenCalledWith(h.tasks[0], true);
});

it('keeps the watch through missing and unidentified repos until a definitive closure', async () => {
	const h = await fixture();
	await h.take();
	await h.finish();
	await h.engine.refresh('p', { auth: 'ready', viewer: 'me', repos: [] });
	await h.engine.refresh('p', {
		auth: 'ready',
		viewer: 'me',
		repos: [{ scopeId: 's', name: 'y', repository: null, error: null, prs: [] }],
	});
	expect(h.rows().rows[0]?.state).toBe('ready');
	expect(h.draft.agentReview?.supervisor).toBe('scout');
	h.pr.state = 'CLOSED';
	await h.refresh();
	expect(h.rows().rows[0]?.state).toBe('closed');
});

it('keeps only the latest head while waiting for an answer and starts on idle', async () => {
	const h = await fixture();
	await h.take();
	await h.finish();
	const task = h.tasks[0]!;
	task.status = 'needs-you';
	h.pr.headSha = 'b'.repeat(40);
	await h.refresh();
	h.pr.headSha = 'c'.repeat(40);
	await h.refresh();
	expect(h.rows().requests).toMatchObject([{ row: { state: 'waiting' } }]);
	task.status = 'working';
	await h.engine.changed(task);
	expect(h.deps.send).not.toHaveBeenCalled();
	task.status = 'done';
	await h.engine.changed(task);
	expect(h.deps.send).toHaveBeenCalledExactlyOnceWith(task, expect.any(String), head, h.pr.headSha);
	expect(h.rows().requests).toEqual([]);
});
