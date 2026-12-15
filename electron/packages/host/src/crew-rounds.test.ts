import { afterEach, expect, it, vi } from 'vitest';
import { mkdtemp, mkdir, rm, stat, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { SessionStore, atomicJson, readDocument } from '@brigadir/persistence';
import {
	builtinAgentTemplates,
	resolveCrew,
	templateLookup,
	type CrewTemplate,
	type CrewWorkerRecord,
	type EventRecord,
	type ReviewRun,
	type SessionEvent,
	type TaskKey,
} from '@brigadir/core';
import {
	CrewHost,
	crewHiddenTools,
	crewPlanExists,
	partBrief,
	type CrewContext,
	type SelfReviewHooks,
} from './crew';

const run = promisify(execFile);
const cleanup: (() => Promise<unknown>)[] = [];
afterEach(async () => {
	for (const fn of cleanup.splice(0).reverse()) await fn();
});
const git = (cwd: string, ...args: string[]) =>
	run('git', args, {
		cwd,
		env: {
			...process.env,
			GIT_AUTHOR_NAME: 'T',
			GIT_AUTHOR_EMAIL: 't@x',
			GIT_COMMITTER_NAME: 'T',
			GIT_COMMITTER_EMAIL: 't@x',
		},
	});
const reviewLoop: CrewTemplate = {
	schemaVersion: 1,
	id: 'review-loop',
	name: 'Developer + Reviewer',
	builtin: false,
	root: {
		id: 'root',
		name: 'Foreman',
		template: 'foreman-default',
		agents: [
			{ id: 'developer', name: 'Developer', template: 'developer', checkedBy: ['reviewer'] },
			{ id: 'reviewer', name: 'Reviewer', template: 'reviewer' },
		],
	},
};
/**
 * A root foreman CrewHost in-process (spec/crew#reviewer): worker hosts are never launched — a worker's turn is written into its journal and its report
 * handed to `handleReport` as the worker host would push it; the link to a worker answers every command and records the prompts.
 */
async function crew(
	prompt = 'Build the client details screen in out/. Prove it with pnpm test out.'
) {
	const root = await mkdtemp(join(tmpdir(), 'brigadir-crew-rounds-'));
	cleanup.push(() => rm(root, { recursive: true, force: true }));
	const repo = join(root, 'repo');
	await mkdir(repo, { recursive: true });
	await git(repo, 'init', '-q', '-b', 'main');
	await writeFile(join(repo, 'a.txt'), 'a\n');
	await git(repo, 'add', '-A');
	await git(repo, 'commit', '-q', '-m', 'init');
	const store = await SessionStore.at(join(root, 'data')),
		project = await store.addProject(repo);
	const spec = resolveCrew(reviewLoop, {
		lookup: templateLookup([...builtinAgentTemplates]),
		defaultProvider: 'claude',
		now: new Date().toISOString(),
	});
	let task = await store.createTask(project.id, 'Split the work', 'claude');
	task = await store.updateTask(task, { crew: spec });
	// The person approved a plan before any worker starts (spec/crew#plan).
	const events: SessionEvent[] = [
		{ kind: 'crew.plan.resolved', id: 'plan', approved: true, parts: [] },
	];
	const prompts: { text: string; kind: string | undefined }[] = [];
	const sent: { taskId: string; text: string; assignment?: string }[] = [];
	const context: CrewContext = {
		role: 'foreman',
		crewKey: task,
		spec,
		node: spec.root,
		parent: null,
		parentKey: null,
		isRoot: true,
	};
	const host = new CrewHost({
		store,
		key: task,
		context,
		services: {
			dataDir: store.root,
			mcpEntry: resolve('apps/desktop/out/services/mcp-relay'),
			runtime: process.execPath,
		},
		emit: async (event) => {
			events.push(event);
		},
		prompt: async (text, marker) => {
			prompts.push({ text, kind: marker?.kind });
		},
		records: () => events.map((event, seq) => ({ schemaVersion: 1, seq, at: '', event })),
		parent: () => null,
	});
	host['watchSlots'] = () => {};
	host['spawn'] = (async (key: TaskKey) => ({
		key,
		peer: {
			request: async (
				_method: string,
				params: { kind: string; text?: string; assignment?: string }
			) => {
				if (params.kind === 'prompt')
					sent.push({
						taskId: key.id,
						text: params.text ?? '',
						...(params.assignment ? { assignment: params.assignment } : {}),
					});
				return {};
			},
		},
	})) as never;
	await host.start();
	const signal = new AbortController().signal;
	const created = (await host.tool(
		'create_worker_task',
		{
			agent: 'Developer',
			title: 'Client details',
			prompt,
			acceptance: 'The screen shows the name, phone and notes; pnpm test out passes.',
			files: ['out/**'],
		},
		signal
	)) as { taskId: string };
	const workers = () => host['workers'] as CrewWorkerRecord[];
	const developer = () => workers().find((item) => item.taskId === created.taskId)!;
	const reviewer = () => workers().find((item) => item.nodeId === 'reviewer')!;
	const key = { projectId: task.projectId, id: created.taskId };
	const writer = await store.writer(key);
	cleanup.unshift(() => writer.close());
	let files = 1;
	host['partFiles'] = async () => files;
	/**
	 * The developer ends a turn: its task status and turn end as the worker host writes them, then its report is pushed — with the status that turn
	 * left when `pushed` is given, as a current worker host sends it, or without one, as an older outbox holds it.
	 */
	const report = async (
		status: 'done' | 'interrupted' = 'done',
		reason = 'end_turn',
		pushed?: string
	) => {
		await writer.append({ kind: 'turn.started', text: 'work' });
		const ended = await writer.append({ kind: 'turn.completed', reason });
		await store.setStatus(key, status);
		await host['handleReport'](developer(), ended.seq, pushed);
	};
	const runs = () => host['reviews'] as ReviewRun[];
	/** Every reviewer of the open run gives its verdict, as `submit_review` / `approve` record it. */
	const verdict = async (approved: boolean) => {
		const open = runs().find((item) => item.state === 'reviewing')!;
		open.verdicts.push({
			reviewerNodeId: reviewer().nodeId,
			reviewer: reviewer().name,
			approved,
			comments: approved ? 0 : 1,
			at: new Date().toISOString(),
		});
		await host['settleRun'](open);
	};
	return {
		store,
		key,
		host,
		events,
		prompts,
		sent,
		signal,
		created,
		developer,
		reviewer,
		report,
		runs,
		verdict,
		setFiles: (count: number) => {
			files = count;
		},
	};
}

it('counts review rounds per part, never restarted by a return: after a dispute and a return the next report opens no new round (spec/crew#review-limit)', async () => {
	const { host, prompts, signal, created, developer, report, runs, verdict } = await crew();
	await report();
	expect(runs().map((item) => [item.round, item.state])).toEqual([[1, 'reviewing']]);
	await verdict(false);
	// The fix report is round 2; the reviewer still disagrees, so the part is disputed and goes up.
	await report();
	await verdict(false);
	expect(runs().map((item) => [item.round, item.state])).toEqual([
		[1, 'comments'],
		[2, 'disputed'],
	]);
	const dispute = prompts.at(-1)!;
	expect(dispute.text).toContain('did not agree after two rounds');
	expect(dispute.text).toContain('reached its review limit');
	expect(dispute.text).toContain(
		'Accept it with accept_task, or put the decision to the human with ask_user'
	);
	expect(developer()).toMatchObject({ rounds: 2, limitTold: true });
	// The foreman returns the work anyway: the return spends nothing and restarts nothing.
	await host.tool('prompt_task', { taskId: created.taskId, text: 'Fix the phone format.' }, signal);
	expect(developer().rounds).toBe(2);
	const before = prompts.length;
	await report();
	// No third run: the run left in `comments` no longer makes the next report «round 2» again.
	expect(runs()).toHaveLength(2);
	expect(prompts).toHaveLength(before + 1);
	expect(prompts.at(-1)!.kind).toBe('report');
	expect(prompts.at(-1)!.text).not.toContain('review limit');
	// And again: every later report of the part goes straight up, never to the reviewer.
	await host.tool('prompt_task', { taskId: created.taskId, text: 'One more thing.' }, signal);
	await report();
	expect(runs()).toHaveLength(2);
});

it('reviews the fix after a return that followed an approval, and tells the foreman once when both checks are spent (spec/crew#review-limit)', async () => {
	const { host, prompts, signal, created, developer, report, runs, verdict } = await crew();
	// A clarification before the first report spends nothing.
	await host.tool(
		'prompt_task',
		{ taskId: created.taskId, text: 'Use the shared phone field.' },
		signal
	);
	expect(developer().rounds ?? 0).toBe(0);
	await report();
	await verdict(true);
	expect(prompts.at(-1)!.text).toContain('Reviewer approved');
	await host.tool('prompt_task', { taskId: created.taskId, text: 'Rename the field.' }, signal);
	await report();
	expect(runs().map((item) => [item.round, item.state])).toEqual([
		[1, 'approved'],
		[2, 'reviewing'],
	]);
	await verdict(true);
	await host.tool('prompt_task', { taskId: created.taskId, text: 'And the label.' }, signal);
	await report();
	expect(runs()).toHaveLength(2);
	expect(prompts.at(-1)!.text).toContain('This part reached its review limit: 2 checks.');
	expect(prompts.at(-1)!.text).not.toContain('comments stay open');
	await host.tool('prompt_task', { taskId: created.taskId, text: 'And the icon.' }, signal);
	await report();
	expect(prompts.at(-1)!.text).not.toContain('review limit');
});

it('opens a review only for a done report with changed files; other reports go up without spending a round (spec/crew#reports)', async () => {
	const { prompts, developer, report, runs, setFiles } = await crew();
	await report('interrupted', 'cancelled');
	await report('done', 'max_tokens');
	expect(runs()).toEqual([]);
	expect(prompts.map((item) => item.kind)).toEqual(['report', 'report']);
	setFiles(0);
	await report();
	expect(runs()).toEqual([]);
	expect(developer().rounds ?? 0).toBe(0);
	setFiles(3);
	await report();
	expect(runs().map((item) => [item.round, item.state, item.part])).toEqual([[1, 'reviewing', 1]]);
	expect(developer().rounds).toBe(1);
});

it('judges a report by the status its own turn left, not by the task status when it arrives (spec/crew#reports)', async () => {
	const { developer, report, runs } = await crew();
	// A rate-limited end_turn whose report waited in the outbox while the retry finished: the task is done now, the report was not.
	await report('done', 'end_turn', 'rate-limited');
	expect(runs()).toEqual([]);
	expect(developer().rounds ?? 0).toBe(0);
	// The retry's own report opens the one check.
	await report('done', 'end_turn', 'done');
	expect(runs().map((item) => item.round)).toEqual([1]);
	expect(developer().rounds).toBe(1);
	// An interrupted turn whose task is done again by the time its report arrives is still not done.
	await report('done', 'cancelled', 'interrupted');
	expect(runs().filter((item) => item.state === 'reviewing')).toEqual([]);
	expect(developer().rounds).toBe(1);
});

it('makes an open check stale on any newer report, interrupted or empty (spec/crew#reviewer)', async () => {
	const { host, reviewer, created, report, runs, setFiles } = await crew();
	const approve = (reviewId: string) =>
		host['reviewerTool'](reviewer(), 'approve', { taskId: created.taskId, reviewId });
	await report();
	const first = runs()[0]!;
	await report('interrupted', 'cancelled');
	expect(first.state).toBe('superseded');
	await expect(approve(first.reviewId)).rejects.toThrow(/stale_review/);
	await report();
	const second = runs().at(-1)!;
	expect([second.round, second.state]).toEqual([2, 'reviewing']);
	setFiles(0);
	await report();
	expect(second.state).toBe('superseded');
	await expect(approve(second.reviewId)).rejects.toThrow(/stale_review/);
});

it("gives the reviewer the part's prompt and acceptance criteria with the report (spec/crew#reviewer)", async () => {
	const { store, host, sent, key, reviewer, report } = await crew();
	expect(await readDocument(join(await store.taskDir(key), 'crew-part.json'))).toEqual({
		schemaVersion: 1,
		part: 1,
		prompt: 'Build the client details screen in out/. Prove it with pnpm test out.',
		acceptance: 'The screen shows the name, phone and notes; pnpm test out passes.',
	});
	// The reviewer's task has started and waits for a report.
	await store.setStatus({ projectId: key.projectId, id: reviewer().taskId }, 'done');
	await report();
	await host['dispatchReviews']();
	const check = sent.find((item) => item.taskId === reviewer().taskId)!;
	expect(check.text).toMatch(
		/^Check task \S+ of `Developer` \(reviewId \S+, round 1 of 2\)\.\nReport from `Developer` · Client details/
	);
	expect(check.text).toContain(
		'<part_prompt>\nBuild the client details screen in out/. Prove it with pnpm test out.\n</part_prompt>'
	);
	expect(check.text).toContain(
		'<acceptance>\nThe screen shows the name, phone and notes; pnpm test out passes.\n</acceptance>'
	);
	expect(check.text).toContain('ask the foreman only what they leave open');
});

it("keeps a long part prompt out of crew-workers.json: the reviewer copy is clipped in the member's own file, and both reload within their limits (spec/crew#workers)", async () => {
	// 150 000 two-byte characters: 300 KB of prompt for one member; six such members used to push crew-workers.json past its 1 MiB read limit.
	const { store, host, sent, key, reviewer, report } = await crew('я'.repeat(150_000));
	const part = await readDocument(join(await store.taskDir(key), 'crew-part.json'));
	expect(part).toMatchObject({ part: 1, clipped: true });
	expect((part.prompt as string).length).toBe(100_000);
	const workersFile = join(await store.taskDir(host['deps'].key as TaskKey), 'crew-workers.json');
	expect((await stat(workersFile)).size).toBeLessThan(8 * 1024);
	expect((await readDocument(workersFile)).workers).toHaveLength(2);
	await store.setStatus({ projectId: key.projectId, id: reviewer().taskId }, 'done');
	await report();
	await host['dispatchReviews']();
	expect(sent.find((item) => item.taskId === reviewer().taskId)!.text).toContain(
		'[The prompt is longer; the rest is left out.]'
	);
});

it('clips a long part prompt for the reviewer and leaves out what the foreman did not give (spec/crew#reviewer)', () => {
	expect(partBrief('A', null)).toBe('');
	expect(partBrief('A', { prompt: 'Do it.' })).toBe(
		'\nThe part as the foreman gave it to `A`:\n<part_prompt>\nDo it.\n</part_prompt>'
	);
	const long = partBrief('A', { prompt: 'x'.repeat(10), acceptance: 'Tests pass.', clipped: true });
	expect(long).toContain('xxxxxxxxxx\n[The prompt is longer; the rest is left out.]');
	expect(long).toContain('<acceptance>\nTests pass.\n</acceptance>');
});

it('hides create_task from the root foreman while its plan waits or was approved, not after a rejection, never from a solo task (spec/crew#roles)', () => {
	const record = (seq: number, event: SessionEvent): EventRecord => ({
		schemaVersion: 1,
		seq,
		at: '',
		event,
	});
	const plan = { id: 'p1', summary: '', parts: [] };
	const requested = record(1, { kind: 'crew.plan.requested', plan } as SessionEvent);
	const foreman = { role: 'foreman' } as CrewContext;
	expect(crewPlanExists([])).toBe(false);
	expect(crewPlanExists([requested])).toBe(true);
	expect(
		crewPlanExists([
			requested,
			record(2, { kind: 'crew.plan.resolved', id: 'p1', approved: true, parts: null }),
		])
	).toBe(true);
	const rejected = [
		requested,
		record(2, { kind: 'crew.plan.resolved', id: 'p1', approved: false, parts: null }),
	];
	expect(crewPlanExists(rejected)).toBe(false);
	expect([...crewHiddenTools(foreman, [requested])]).toEqual(['create_task']);
	expect([...crewHiddenTools(foreman, rejected)]).toEqual([]);
	expect([...crewHiddenTools(null, [requested])]).toEqual([]);
	expect([...crewHiddenTools({ role: 'lead' } as CrewContext, [requested])]).toEqual([]);
});

it("builds a member's current assignment after a compaction: the open part with its open comments, the reviewer's open check, nothing once closed (spec/crew#assignment-after-compaction)", async () => {
	const { store, host, key, sent, developer, reviewer, report, runs, verdict } = await crew();
	const prompt = 'Build the client details screen in out/. Prove it with pnpm test out.';
	const part = (await host.memberAssignment(developer()))!;
	expect(part.kind).toBe('part');
	expect(part.id).toBe(`part:${developer().taskId}:1`);
	expect(part.text).toBe(
		`Part 1: Client details\n<part_prompt>\n${prompt}\n</part_prompt>\nAcceptance criteria:\n<acceptance>\nThe screen shows the name, phone and notes; pnpm test out passes.\n</acceptance>`
	);
	// Open comments: by the part's reviewer or the parent and not resolved; a person's draft (no author) and a resolved one stay out.
	const anchor = (path: string, start: number) => ({
		scopeId: 's',
		path,
		side: 'new',
		blob: 'b',
		start,
		end: start + 1,
		quote: [],
		before: [],
		after: [],
		contextHash: 'h',
		symbolPath: null,
	});
	await atomicJson(join(await store.taskDir(key), 'review.json'), {
		schemaVersion: 1,
		notes: [],
		comments: [
			{
				id: 'c2',
				version: 1,
				author: 'Foreman',
				text: 'Use the shared field.',
				at: '2030-01-02T00:00:00.000Z',
				anchor: anchor('out/b.ts', 3),
			},
			{
				id: 'c1',
				version: 1,
				author: 'Reviewer · checks Developer',
				text: 'The phone is not validated.',
				at: '2030-01-01T00:00:00.000Z',
				anchor: anchor('out/a.ts', 10),
			},
			{
				id: 'c3',
				version: 1,
				resolvedVersion: 1,
				author: 'Reviewer · checks Developer',
				text: 'Resolved.',
				at: '2030-01-01T00:00:00.000Z',
				anchor: anchor('out/a.ts', 1),
			},
			{
				id: 'c4',
				version: 1,
				text: 'A draft of the person.',
				at: '2030-01-01T00:00:00.000Z',
				anchor: anchor('out/a.ts', 2),
			},
		],
	});
	expect((await host.memberAssignment(developer()))!.text).toContain(
		'Open review comments on this part:\n1. Reviewer · checks Developer, out/a.ts lines 10-11: The phone is not validated.\n2. Foreman, out/b.ts lines 3-4: Use the shared field.'
	);
	// A reviewer has nothing open until a check is sent to it.
	expect(await host.memberAssignment(reviewer())).toBeNull();
	await store.setStatus({ projectId: key.projectId, id: reviewer().taskId }, 'done');
	await report();
	await host['dispatchReviews']();
	const run = runs()[0]!,
		check = (await host.memberAssignment(reviewer()))!;
	expect(check.kind).toBe('check');
	expect(check.text).toMatch(
		new RegExp(
			`^Check task ${developer().taskId} of \`Developer\` \\(reviewId ${run.reviewId}, round 1 of 2\\)\\.\\nRead the report with read_report`
		)
	);
	expect(check.text).toContain(`<part_prompt>\n${prompt}\n</part_prompt>`);
	expect(check.text).toContain('<acceptance>');
	// The check prompt is that check: the host marks it with the check's id, so it gets no block.
	expect(check.id).toBe(`check:${run.reviewId}`);
	expect(sent.find((item) => item.taskId === reviewer().taskId)!.assignment).toBe(check.id);
	await verdict(false);
	expect(await host.memberAssignment(reviewer())).toBeNull();
	developer().acceptedAt = new Date().toISOString();
	expect(await host.memberAssignment(developer())).toBeNull();
});

it("builds the foreman's plan digest from its approved plan, the members, open checks and questions; nothing once every part is accepted (spec/crew#assignment-after-compaction)", async () => {
	const { store, host, key, events, developer, report } = await crew();
	expect(await host.planAssignment()).toBeNull();
	// The developer took the plan's first part (create_worker_task records the plan part it gives).
	developer().planPartId = 'p1';
	const parts = [
		{
			id: 'p1',
			title: 'Client details',
			agent: 'Developer',
			prompt: 'Build it.',
			files: [],
			scopes: [],
		},
		{
			id: 'p2',
			title: 'Client list',
			agent: 'Tester',
			prompt: 'List them.',
			files: [],
			scopes: [],
		},
	];
	events.push(
		{
			kind: 'crew.plan.requested',
			plan: { id: 'p', summary: 'Two screens of the client card.', parts },
		},
		{ kind: 'crew.plan.resolved', id: 'p', approved: true, parts: null }
	);
	host['questions'].push({
		id: 'q1',
		workerTaskId: developer().taskId,
		parentTaskId: 'x',
		callId: 'c',
		agent: 'Developer',
		question: 'Which phone format?',
		options: [],
		createdAt: '',
		escalateAt: '',
		state: 'pending',
	});
	await store.setStatus(key, 'working');
	let digest = (await host.planAssignment())!;
	expect(digest.kind).toBe('plan');
	expect(digest.id).toBeUndefined();
	expect(digest.text).toBe(
		[
			'Your approved plan and where each part stands:',
			'<plan_summary>',
			'Two screens of the client card.',
			'</plan_summary>',
			`1. Client details — Developer: working, task ${developer().taskId}`,
			'   Open question q1: Which phone format?',
			'2. Client list — Tester: not started',
			'Read a part in detail with task_status and read_report.',
		].join('\n')
	);
	await report();
	digest = (await host.planAssignment())!;
	expect(digest.text).toContain(
		`1. Client details — Developer: in review, round 1 of 2, task ${developer().taskId}`
	);
	// Every part accepted: no digest. A part with no member yet keeps the plan open.
	developer().acceptedAt = new Date().toISOString();
	expect((await host.planAssignment())!.text).toContain('Developer: accepted');
	events.push({ kind: 'crew.plan.resolved', id: 'p', approved: true, parts: [parts[0]!] });
	expect(await host.planAssignment()).toBeNull();
	// A second plan gives the same developer a new part: its accepted earlier part does not make the new plan done.
	const next = { ...parts[0]!, id: 'p3', title: 'Client notes' };
	events.push(
		{ kind: 'crew.plan.requested', plan: { id: 'q', summary: '', parts: [next] } },
		{ kind: 'crew.plan.resolved', id: 'q', approved: true, parts: null }
	);
	expect((await host.planAssignment())!.text).toContain('1. Client notes — Developer: not started');
});

it("a check-edge reviewer's question goes to the foreman as a reviewer's and stays the foreman's: the developer's limited prompt_task cannot answer it and no plan is sent back (spec/crew#ask-foreman, spec/reviews#reviewer-questions)", async () => {
	const { host, prompts, signal, report, reviewer, developer } = await crew();
	await report();
	const answerPlan = vi.fn(async () => true);
	host['deps'].answerPlan = answerPlan;
	const asked = (await host['registerQuestion'](reviewer(), 'c1', {
		question: 'Is the phone optional?',
	})) as { id: string };
	expect(prompts.at(-1)?.text).toMatch(/^Reviewer `Reviewer · [^`]+` asks \(questionId /);
	expect(prompts.at(-1)?.text).toContain('The reviewer is blocked until you answer.');
	expect(answerPlan).not.toHaveBeenCalled();
	// A developer's question keeps the worker's line.
	await host['registerQuestion'](developer(), 'c2', { question: 'Which phone format?' });
	expect(prompts.at(-1)?.text).toMatch(/^Worker `Developer · Client details` asks/);
	// The answer limited to the task's own reviewers refuses a check-edge reviewer's question.
	await expect(
		host.answerSelfQuestion({ taskId: reviewer().taskId, text: 'yes', questionId: asked.id })
	).rejects.toThrow('prompt_task answers only');
	expect(host['questions'].find((item: { id: string }) => item.id === asked.id)?.state).toBe(
		'pending'
	);
	// The foreman answers it with its own prompt_task.
	await host.tool(
		'prompt_task',
		{ taskId: reviewer().taskId, text: 'Yes, optional.', questionId: asked.id },
		signal
	);
	expect(host['questions'].find((item: { id: string }) => item.id === asked.id)?.state).toBe(
		'answered'
	);
});

// ── a reviewer's turn without a verdict (spec/crew#reviewer, spec/crew#no-verdict) ──

/**
 * A check that reached its reviewer: the open run, the prompts the reviewer's host got, and the reviewer's turns written into its journal
 * as its host writes them.
 */
async function openCheck() {
	const made = await crew();
	const { store, host, sent, key, reviewer, report, runs } = made;
	const reviewerKey = { projectId: key.projectId, id: reviewer().taskId };
	// The reviewer's task has started and waits for a report.
	await store.setStatus(reviewerKey, 'done');
	await report();
	await host['dispatchReviews']();
	const journal = await store.writer(reviewerKey);
	cleanup.push(() => journal.close());
	const toReviewer = () => sent.filter((item) => item.taskId === reviewerKey.id);
	/** One turn of the reviewer; `reason: null` leaves it running. */
	const turn = async (text: string, reason: string | null = 'end_turn') => {
		await journal.append({ kind: 'turn.started', text });
		if (reason) await journal.append({ kind: 'turn.completed', reason });
	};
	const run = runs()[0]!,
		check = toReviewer().at(-1)!;
	expect(check.text).toContain(`(reviewId ${run.reviewId}`);
	expect(run.dispatched).toEqual([reviewer().nodeId]);
	const status = async () => (await store.task(reviewerKey)).status;
	return { ...made, run, check, journal, toReviewer, turn, status };
}

it('reminds a reviewer whose turn ended by itself without a verdict once; a second such turn leaves the check to the person (spec/crew#no-verdict)', async () => {
	const { host, reviewer, run, check, toReviewer, turn, status } = await openCheck();
	const before = toReviewer().length;
	// The reviewer answers with a message and ends its turn: no approve, no submit_review.
	await turn(check.text);
	await host['dispatchReviews']();
	expect(toReviewer()).toHaveLength(before + 1);
	const reminder = toReviewer().at(-1)!;
	// The reminder is not the check again: it carries the check's mark and names the two verdicts of a code review.
	expect(reminder.text).not.toMatch(/^Check task/);
	expect(reminder.text).toContain(`(reviewId ${run.reviewId}`);
	expect(reminder.text).toContain('approve');
	expect(reminder.text).toContain('submit_review');
	expect(reminder.text).not.toContain('submit_plan_review');
	// Recorded with the run, in memory and on disk.
	expect(run.reminded).toEqual([reviewer().nodeId]);
	const saved = (await readDocument(await host['file']('crew-reviews.json'))) as {
		reviews: ReviewRun[];
	};
	expect(saved.reviews.find((item) => item.reviewId === run.reviewId)!.reminded).toEqual([
		reviewer().nodeId,
	]);
	// Until the reminded turn is over nothing more goes out, however often the host looks.
	await host['dispatchReviews']();
	await host['dispatchReviews']();
	expect(toReviewer()).toHaveLength(before + 1);
	expect(await status()).toBe('done');
	// The reminded turn ends by itself too: the reviewer's task waits for the person, and the reviewer gets nothing more.
	await turn(reminder.text);
	await host['dispatchReviews']();
	expect(await status()).toBe('needs-you');
	expect(toReviewer()).toHaveLength(before + 1);
	await host['dispatchReviews']();
	expect(toReviewer()).toHaveLength(before + 1);
	// Silence is never an approval: the check stays open, still this reviewer's.
	expect(run.state).toBe('reviewing');
	expect(run.verdicts).toEqual([]);
	expect(run.dispatched).toEqual([reviewer().nodeId]);
	expect(run.reminded).toEqual([reviewer().nodeId]);
});

it('reminds only when the reviewer does nothing: not while another turn of it runs, and never after its verdict (spec/crew#no-verdict)', async () => {
	const { host, journal, run, check, toReviewer, turn, status, verdict } = await openCheck();
	const before = toReviewer().length;
	await turn(check.text);
	// The person writes in the reviewer's chat: that turn runs.
	await turn('What did you find?', null);
	await host['dispatchReviews']();
	expect(toReviewer()).toHaveLength(before);
	expect(run.reminded ?? []).toEqual([]);
	// It ends, still without a verdict: now the reviewer is reminded.
	await journal.append({ kind: 'turn.completed', reason: 'end_turn' });
	await host['dispatchReviews']();
	expect(toReviewer()).toHaveLength(before + 1);
	const reminder = toReviewer().at(-1)!;
	expect(reminder.text).toContain(`(reviewId ${run.reviewId}`);
	// The reminded turn gives the verdict and ends: the check is closed, the reviewer's task does not go to the person.
	await journal.append({ kind: 'turn.started', text: reminder.text });
	await verdict(true);
	await journal.append({ kind: 'turn.completed', reason: 'end_turn' });
	await host['dispatchReviews']();
	expect(run.state).toBe('approved');
	expect(toReviewer()).toHaveLength(before + 1);
	expect(await status()).toBe('done');
});

it('sends a check whose turn was cancelled to its reviewer again instead of a reminder, three times in all (spec/crew#reviewer)', async () => {
	const { host, run, check, toReviewer, turn, status } = await openCheck();
	const before = toReviewer().length;
	// `Stop now` at the budget, or a stop in the reviewer's chat.
	await turn(check.text, 'cancelled');
	await host['dispatchReviews']();
	expect(toReviewer()).toHaveLength(before + 1);
	const second = toReviewer().at(-1)!;
	expect(second.text).toMatch(/^Check task/);
	expect(second.text).toContain(`(reviewId ${run.reviewId}`);
	expect(await status()).toBe('done');
	await turn(second.text, 'cancelled');
	await host['dispatchReviews']();
	expect(toReviewer()).toHaveLength(before + 2);
	expect(toReviewer().at(-1)!.text).toMatch(/^Check task/);
	expect(await status()).toBe('done');
	// The third send is the last one: after it the reviewer's task waits for the person.
	await turn(toReviewer().at(-1)!.text, 'cancelled');
	await host['dispatchReviews']();
	expect(toReviewer()).toHaveLength(before + 2);
	expect(await status()).toBe('needs-you');
	expect(run.reminded ?? []).toEqual([]);
	expect(run.state).toBe('reviewing');
	expect(run.verdicts).toEqual([]);
});

// ── the task's own review (spec/reviews#loop, spec/reviews#no-result) ──

/**
 * A check of the task's own review that reached its reviewer: the reviewer checks the root itself, and the task's review listens through the
 * host's `self` hooks — here only what a first read of a mid-task review asks, and a record of every `noResult` call.
 */
async function ownCheck() {
	const made = await crew();
	const { store, host, sent, key, reviewer, runs } = made;
	const reviewerKey = { projectId: key.projectId, id: reviewer().taskId };
	await store.setStatus(reviewerKey, 'done');
	const noResult: { run: ReviewRun; reviewer: string }[] = [];
	host['deps'].context.node.checkedBy = [reviewer().nodeId];
	const hooks: Partial<SelfReviewHooks> = {
		id: () => 'task-review-1',
		point: () => 'mid',
		base: () => null,
		guidance: () => '',
		brief: async () => '',
		rounds: () => 0,
		round: async () => {},
		noResult: async (run, name) => {
			noResult.push({ run, reviewer: name });
		},
	};
	host['deps'].self = hooks as SelfReviewHooks;
	await host.checkSelf(0, 'Split the work');
	const journal = await store.writer(reviewerKey);
	cleanup.push(() => journal.close());
	const toReviewer = () => sent.filter((item) => item.taskId === reviewerKey.id);
	const turn = async (text: string) => {
		await journal.append({ kind: 'turn.started', text });
		await journal.append({ kind: 'turn.completed', reason: 'end_turn' });
	};
	const run = runs()[0]!,
		check = toReviewer().at(-1)!;
	// The run is the task's own, not a worker's.
	expect(run.taskId).toBe(host['deps'].key.id);
	expect(check.text).toContain(`(reviewId ${run.reviewId}`);
	expect(run.dispatched).toEqual([reviewer().nodeId]);
	const status = async () => (await store.task(reviewerKey)).status;
	return { ...made, run, check, toReviewer, turn, status, noResult };
}

it("a second silent turn in a task's own review is handed to that review: its reviewer's task does not wait for the person (spec/crew#no-verdict, spec/reviews#no-result)", async () => {
	const { host, reviewer, run, check, toReviewer, turn, status, noResult } = await ownCheck();
	const before = toReviewer().length;
	// The first turn that ends by itself is reminded once, as any reviewer's.
	await turn(check.text);
	await host['dispatchReviews']();
	expect(toReviewer()).toHaveLength(before + 1);
	const reminder = toReviewer().at(-1)!;
	expect(reminder.text).toContain(`(reviewId ${run.reviewId}`);
	expect(run.reminded).toEqual([reviewer().nodeId]);
	expect(noResult).toEqual([]);
	// The reminded turn ends by itself too: the task's review hears it, with the run and the reviewer's name.
	await turn(reminder.text);
	await host['dispatchReviews']();
	expect(noResult).toHaveLength(1);
	expect(noResult[0]!.run.reviewId).toBe(run.reviewId);
	expect(noResult[0]!.reviewer).toBe(reviewer().name);
	// Nothing more goes to the reviewer, and its task is not the person's.
	expect(toReviewer()).toHaveLength(before + 1);
	expect(await status()).toBe('done');
});
