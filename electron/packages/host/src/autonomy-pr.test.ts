import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	isSessionEvent,
	type AutonomyAnswerer,
	type AutonomyPoint,
	type CIRunDetail,
	type EventRecord,
	type PRCheck,
	type PRRef,
	type ReviewComment,
	type Scope,
	type SessionEvent,
	type TaskReview,
} from '@brigadir/core';
import {
	AutonomyPullRequests,
	decisionsSection,
	reviewSection,
	sectionsEnd,
	sectionsStart,
	withSections,
	type AutonomyForge,
	type AutonomyPullRequestDeps,
} from './autonomy-pr';
import { idleBlocker, type IdleState } from './idle';

const idle: IdleState = {
	terminal: false,
	busy: false,
	starting: false,
	saving: false,
	inputs: 0,
	queued: 0,
	quota: false,
	consoles: false,
	visible: false,
	crew: 'none',
};

const scopeA = '0123456789abcdef',
	scopeB = 'fedcba9876543210',
	scopeC = 'aaaaaaaaaaaaaaaa';
const push = "Fix it, then commit and push to the pull request's branch.";
const pullRequest = (number: number, state: PRRef['state'] = 'OPEN'): PRRef => ({
	number,
	url: `https://github.com/fixture/repo/pull/${number}`,
	title: 'A change',
	state,
	head: 'feature',
	base: 'main',
});
const scope = (id: string, path: string): Scope => ({
	id,
	path,
	name: path.slice(1),
	kind: 'root',
	branch: 'feature',
	selected: true,
});
const runLink = (run: number, job = 1) =>
	`https://github.com/fixture/repo/actions/runs/${run}/job/${job}`;
const failed = (run: number, name = `check ${run}`): PRCheck => ({
	name,
	bucket: 'fail',
	link: runLink(run),
});

/** A fake GitHub: descriptions by number, drafts, the checks of the head and the runs' details. */
function fakeForge() {
	const state = {
		bodies: new Map<number, string>(),
		drafts: new Set<number>(),
		checks: [] as PRCheck[],
		/** The checks of one pull request, when it differs from `checks`. */
		checksOf: new Map<number, PRCheck[]>(),
		workflows: new Map<number, string>(),
		/** The commit each run is of; by default every run is of its own commit. */
		shas: new Map<number, string>(),
		/** Pull requests GitHub reports in another state, and ones it cannot read now. */
		prStates: new Map<number, PRRef['state']>(),
		unreadable: new Set<number>(),
		/** Reads of a run's detail that fail before one succeeds. */
		ciRunFailures: 0,
		/** markReady calls that fail before one succeeds. */
		readyFailures: 0,
		details: 0,
		detailReads: [] as number[],
		edits: [] as { number: number; body: string }[],
		ready: [] as string[],
	};
	const detail = (runId: number): CIRunDetail => ({
		run: {
			id: runId,
			workflow: state.workflows.get(runId) ?? 'Build',
			number: runId,
			title: 'A change',
			branch: 'feature',
			sha: state.shas.get(runId) ?? String(runId).padStart(40, '0'),
			actor: 'someone',
			mine: false,
			state: 'fail',
			createdAt: '2026-12-01T00:00:00Z',
			seconds: 10,
			link: `https://github.com/fixture/repo/actions/runs/${runId}`,
		},
		jobs: [
			{
				id: 1,
				name: 'test',
				state: 'fail',
				seconds: 10,
				link: runLink(runId),
				steps: [{ number: 3, name: 'Run tests', state: 'fail', seconds: 5 }],
			},
		],
		deploy: null,
		annotation: null,
	});
	const forge = {
		details: async (_cwd: string, _repository: unknown, number: number) => {
			state.details++;
			state.detailReads.push(number);
			if (state.unreadable.has(number)) throw new Error('GitHub status could not be read.');
			return {
				pr: pullRequest(number, state.prStates.get(number) ?? 'OPEN'),
				mergeable: 'MERGEABLE',
				checks: [...(state.checksOf.get(number) ?? state.checks)],
			};
		},
		ciRun: async (_cwd: string, _repository: unknown, runId: number) => {
			if (state.ciRunFailures > 0) {
				state.ciRunFailures--;
				throw new Error('HTTP 502');
			}
			return detail(runId);
		},
		pullRequest: async () => null,
		repository: async () => {
			throw new Error('not used');
		},
		pullRequestBody: async (_cwd: string, _repository: unknown, number: number) => ({
			id: `PR_${number}`,
			body: state.bodies.get(number) ?? '',
			draft: state.drafts.has(number),
			head: null,
		}),
		editPullRequestBody: async (
			_cwd: string,
			_repository: unknown,
			number: number,
			body: string
		) => {
			state.edits.push({ number, body });
			state.bodies.set(number, body);
		},
		markReady: async (_cwd: string, id: string) => {
			if (state.readyFailures > 0) {
				state.readyFailures--;
				throw new Error('HTTP 502');
			}
			state.ready.push(id);
		},
	} as unknown as AutonomyForge;
	return { forge, github: state };
}

const open: AutonomyPullRequests[] = [];
afterEach(() => {
	for (const item of open.splice(0)) item.close();
	vi.useRealTimers();
});

function setup(
	options: {
		answers?: Partial<Record<AutonomyPoint, AutonomyAnswerer>>;
		prs?: Record<string, PRRef>;
		scopes?: Scope[];
		/** The repos the task changed; by default every repo of the setup. */
		changed?: string[];
	} = {}
) {
	const { forge, github } = fakeForge();
	const records: EventRecord[] = [];
	const prompts: { text: string; attempt: number; pr: number }[] = [];
	const scopes = options.scopes ?? [scope(scopeA, '/repo')];
	const state = {
		busy: false,
		answers: { pullRequest: 'agent', ci: 'agent', ...options.answers } as Partial<
			Record<AutonomyPoint, AutonomyAnswerer>
		>,
		prs: options.prs ?? { [scopeA]: pullRequest(12) },
		review: null as TaskReview | null,
		findings: [] as ReviewComment[],
		/** Prompts the host cannot queue before one is taken. */
		promptFailures: 0,
		recordedPrs: [] as { scopeId: string; pr: PRRef }[],
	};
	let host: AutonomyPullRequests;
	/** As the host does: the journal gets the event, then the watch observes it. */
	const journal = async (event: SessionEvent) => {
		records.push({
			schemaVersion: 1,
			seq: records.length + 1,
			at: new Date().toISOString(),
			event,
		});
		host.observe(event);
	};
	const deps: AutonomyPullRequestDeps = {
		forge,
		records: () => records,
		emit: journal,
		pullRequests: () => state.prs,
		scopes: () => scopes,
		answer: async (point) => state.answers[point] ?? 'you',
		level: () => 'full',
		agentName: () => 'Codex',
		busy: () => state.busy,
		stopping: () => false,
		review: () => state.review,
		findings: async () => state.findings,
		// As the host's forge refresh: the task's pull requests hold the new state.
		record: async (scopeId, pr) => {
			state.recordedPrs.push({ scopeId, pr });
			state.prs = { ...state.prs, [scopeId]: pr };
		},
		changed: async () => new Set(options.changed ?? scopes.map((item) => item.id)),
		// The host's prompt starts a turn with the ci-fix marker.
		prompt: async (text, marker) => {
			if (state.promptFailures > 0) {
				state.promptFailures--;
				throw new Error('The prompt could not be queued.');
			}
			prompts.push({ text, ...marker });
			await journal({ kind: 'turn.started', text, crew: { kind: 'ci-fix', ...marker } });
		},
	};
	host = new AutonomyPullRequests(deps);
	open.push(host);
	const of = <K extends SessionEvent['kind']>(kind: K) =>
		records
			.map(({ event }) => event)
			.filter((event): event is Extract<SessionEvent, { kind: K }> => event.kind === kind);
	return { host, github, records, prompts, state, journal, of };
}

const decision = (summary: string, by: 'host' | 'arbiter' | 'agent' = 'host'): SessionEvent => ({
	kind: 'autonomy.decided',
	point: 'plan',
	by,
	level: 'full',
	summary,
	ref: { kind: 'plan', id: 'p1' },
});

// ── spec/autonomy#pull-request: the pull request the agent opened ────────────

describe('the pull request the agent opened (spec/autonomy#pull-request)', () => {
	it('a new open pull request the app did not open journals autonomy.decided', async () => {
		const { host, of } = setup({ answers: { ci: 'you' } });
		await host.recorded(scopeA, pullRequest(12), null);
		const decided = of('autonomy.decided');
		expect(decided).toEqual([
			{
				kind: 'autonomy.decided',
				point: 'pullRequest',
				by: 'agent',
				level: 'full',
				summary: 'pull request #12 opened by Codex',
				ref: {
					kind: 'pullRequest',
					id: '12',
					scopeId: scopeA,
					url: 'https://github.com/fixture/repo/pull/12',
				},
			},
		]);
		expect(isSessionEvent(decided[0])).toBe(true);
	});
	it('one the agent opened as a draft is marked ready when the host records it', async () => {
		const { host, github } = setup({ answers: { ci: 'you' } });
		github.drafts.add(12);
		await host.recorded(scopeA, pullRequest(12), null);
		expect(github.ready).toEqual(['PR_12']);
	});
	it('a pull request opened ready is left as it is', async () => {
		const { host, github } = setup({ answers: { ci: 'you' } });
		await host.recorded(scopeA, pullRequest(12), null);
		expect(github.ready).toEqual([]);
	});
	it('no decision while the level gives the pull request to the person', async () => {
		const { host, github, of } = setup({ answers: { pullRequest: 'you', ci: 'you' } });
		github.drafts.add(12);
		await host.recorded(scopeA, pullRequest(12), null);
		expect(of('autonomy.decided')).toEqual([]);
		expect(github.ready).toEqual([]);
	});
	it("no decision for the person's own pull request from the app", async () => {
		const { host, github, of } = setup({ answers: { ci: 'you' } });
		github.drafts.add(12);
		await host.recorded(scopeA, pullRequest(12), null, true);
		expect(of('autonomy.decided')).toEqual([]);
		expect(github.ready).toEqual([]);
	});
	it('no decision for a pull request already known, or one not open', async () => {
		const { host, of } = setup({ answers: { ci: 'you' } });
		await host.recorded(scopeA, pullRequest(12), pullRequest(12));
		await host.recorded(scopeA, pullRequest(13, 'MERGED'), null);
		await host.recorded(scopeA, pullRequest(14, 'CLOSED'), null);
		expect(of('autonomy.decided')).toEqual([]);
	});
	it('only a pull request on a repo the task changed is the agent’s', async () => {
		const { host, github, of } = setup({
			answers: { ci: 'you' },
			prs: { [scopeA]: pullRequest(12), [scopeB]: pullRequest(13) },
			scopes: [scope(scopeA, '/a'), scope(scopeB, '/b')],
			changed: [scopeB],
		});
		github.drafts.add(12);
		await host.recorded(scopeA, pullRequest(12), null);
		expect(of('autonomy.decided')).toEqual([]);
		expect(github.ready).toEqual([]);
		await host.recorded(scopeB, pullRequest(13), null);
		expect(of('autonomy.decided')).toMatchObject([
			{ summary: 'pull request #13 opened by Codex', ref: { id: '13', scopeId: scopeB } },
		]);
	});
	it('a failed try to mark the draft ready is repeated with the next description write', async () => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
		const { host, github } = setup({ answers: { ci: 'you' } });
		github.drafts.add(12);
		github.readyFailures = 1;
		await host.recorded(scopeA, pullRequest(12), null);
		expect(github.ready).toEqual([]);
		await host.settled();
		expect(github.ready).toEqual(['PR_12']);
	});
	it('one decision per pull request, even when it is recorded again', async () => {
		const { host, of } = setup({ answers: { ci: 'you' } });
		await host.recorded(scopeA, pullRequest(12), null);
		await host.recorded(scopeA, pullRequest(12), null);
		expect(of('autonomy.decided')).toHaveLength(1);
	});
});

// ── spec/autonomy#pull-request: the description's sections ───────────────────

describe("the description's sections (spec/autonomy#pull-request)", () => {
	const between = (body: string) =>
		body.slice(body.indexOf(sectionsStart) + sectionsStart.length, body.indexOf(sectionsEnd));
	it('come after the agent’s own text, between the markers', () => {
		const body = withSections('Agent text', '## Review\n\nok');
		expect(body.startsWith('Agent text')).toBe(true);
		expect(body.indexOf(sectionsStart)).toBeGreaterThan(body.indexOf('Agent text'));
		expect(body.indexOf(sectionsEnd)).toBeGreaterThan(body.indexOf(sectionsStart));
		expect(between(body)).toContain('## Review\n\nok');
		expect(sectionsStart).toBe('<!-- brigadir:autonomy -->');
		expect(sectionsEnd).toBe('<!-- /brigadir:autonomy -->');
	});
	it('an edit replaces only what is between the markers', () => {
		const first = withSections('Agent text', 'old sections');
		const next = withSections(first, 'new sections');
		expect(next.startsWith('Agent text')).toBe(true);
		expect(between(next)).toContain('new sections');
		expect(next).not.toContain('old sections');
		expect(next.split(sectionsStart)).toHaveLength(2);
		expect(next.split(sectionsEnd)).toHaveLength(2);
	});
	it('keeps the rest of the description as it is, text after the end marker included', () => {
		const body = `Agent text\n\n${sectionsStart}\nold sections\n${sectionsEnd}\n\nA footer the agent wrote later`;
		const next = withSections(body, 'new sections');
		expect(next.startsWith('Agent text')).toBe(true);
		expect(next).toContain('A footer the agent wrote later');
		expect(next).not.toContain('old sections');
		// The rest stays where it was: the footer still follows the sections.
		expect(next.indexOf('A footer the agent wrote later')).toBeGreaterThan(
			next.indexOf(sectionsEnd)
		);
	});
	it('a start marker without its end loses only the marker, and the sections go after the text', () => {
		const body = `Agent text\n\n${sectionsStart}\nA stray line after the marker`;
		const next = withSections(body, 'new sections');
		expect(next.startsWith('Agent text')).toBe(true);
		expect(next).toContain('A stray line after the marker');
		expect(next.split(sectionsStart)).toHaveLength(2);
		expect(next.split(sectionsEnd)).toHaveLength(2);
		expect(next.indexOf(sectionsStart)).toBeGreaterThan(
			next.indexOf('A stray line after the marker')
		);
		expect(between(next)).toContain('new sections');
	});
	it('the text after the end marker stays in place over edits', () => {
		const body = `Agent text\n\n${sectionsStart}\nold\n${sectionsEnd}\n\nFooter`;
		const once = withSections(body, 'new sections');
		expect(withSections(once, 'new sections')).toBe(once);
		expect(withSections(once, 'newer sections').endsWith('Footer')).toBe(true);
	});
	it('is idempotent: the same sections give the same description', () => {
		const once = withSections('Agent text\n\nmore text', 'sections');
		expect(withSections(once, 'sections')).toBe(once);
		const empty = withSections('', 'sections');
		expect(withSections(empty, 'sections')).toBe(empty);
	});
	it("past GitHub's 65,536 characters the sections lose their last lines", () => {
		const lines = Array.from(
			{ length: 4000 },
			(_, index) => `- line ${String(index).padStart(4, '0')} of the decisions`
		);
		const body = withSections('Agent text', lines.join('\n'));
		expect(body.length).toBeLessThanOrEqual(65_536);
		expect(body.startsWith('Agent text')).toBe(true);
		expect(body).toContain(sectionsStart);
		expect(body).toContain(sectionsEnd);
		expect(body).toContain(lines[0]);
		expect(body).not.toContain(lines[lines.length - 1]);
	});
});

describe('the Review section (spec/autonomy#pull-request)', () => {
	const review = {
		id: 'r1',
		point: 'pre-pr',
		target: { taskId: 't1' },
		startedBy: 'agent',
		who: { kind: 'agent' },
		instructions: '',
		guidance: '',
		startedAt: '2026-12-01T00:00:00Z',
		state: 'passed',
		round: 2,
		passes: 1,
		reviewers: ['Gemini'],
		trees: [],
	} as unknown as TaskReview;
	const finding = (id: string, text: string, marks: Record<string, unknown>): ReviewComment =>
		({
			id,
			version: 1,
			text,
			at: '2026-12-01T00:00:00Z',
			anchor: {
				scopeId: scopeA,
				path: 'src/a.ts',
				side: 'new',
				blob: 'b',
				start: 3,
				end: 3,
				quote: [],
				before: [],
				after: [],
				contextHash: 'h',
				symbolPath: null,
			},
			review: { reviewId: 'r1', round: 1, reviewer: 'Gemini', ...marks },
		}) as unknown as ReviewComment;
	it('names the reviewer, the rounds and the review’s end', () => {
		const text = reviewSection(review, []);
		expect(text).toContain('Review');
		expect(text).toContain('Gemini');
		expect(text).toMatch(/2 rounds?/);
		expect(text).toContain('passed');
	});
	it('each finding with its end: fixed, accepted by the arbiter, accepted, open', () => {
		const text = reviewSection(review, [
			finding('f1', 'Null check is missing', { open: 1, closed: 2 }),
			finding('f2', 'Name is unclear', { accepted: true, acceptedBy: 'arbiter' }),
			finding('f3', 'Prefer a map here', { accepted: true }),
			finding('f4', 'The cache never expires', { open: 2, closed: 1 }),
		]);
		const line = (needle: string) => text.split('\n').find((item) => item.includes(needle)) ?? '';
		expect(line('Null check is missing')).toMatch(/fixed$/);
		expect(line('Name is unclear')).toMatch(/accepted by the arbiter$/);
		expect(line('Prefer a map here')).toMatch(/accepted$/);
		expect(line('Prefer a map here')).not.toContain('arbiter');
		expect(line('The cache never expires')).toMatch(/open$/);
	});
});

describe('the Decided without you section (spec/autonomy#pull-request, spec/autonomy#decisions)', () => {
	const records = (events: SessionEvent[]): EventRecord[] =>
		events.map((event, index) => ({
			schemaVersion: 1,
			seq: index + 1,
			at: '2026-12-01T00:00:00Z',
			event,
		}));
	it('every decision of the task, oldest first, one line each with who decided', () => {
		const text = decisionsSection(
			records([
				decision('plan approved · after the plan review', 'host'),
				{ kind: 'turn.completed', reason: 'end_turn' } as SessionEvent,
				{
					kind: 'autonomy.decided',
					point: 'codeDisputes',
					by: 'arbiter',
					level: 'full',
					summary: 'fix 2 · accept 1',
					ref: { kind: 'review', id: 'r1', findings: ['f1', 'f2', 'f3'] },
				},
				{
					kind: 'autonomy.decided',
					point: null,
					by: 'agent',
					level: 'full',
					summary: 'Date format of the export',
					ref: {
						kind: 'decision',
						topic: 'Date format of the export',
						decision: 'ISO 8601',
						reason: 'The importer reads it',
					},
				},
			]),
			'Codex'
		);
		expect(text).toContain('Decided without you');
		const lines = text.split('\n');
		const at = (needle: string) => lines.findIndex((line) => line.includes(needle));
		expect(at('plan approved')).toBeGreaterThan(-1);
		expect(at('plan approved')).toBeLessThan(at('fix 2 · accept 1'));
		expect(at('fix 2 · accept 1')).toBeLessThan(at('Date format of the export'));
		expect(lines[at('plan approved')]).toContain('Brigadir');
		expect(lines[at('fix 2 · accept 1')]).toContain('the arbiter');
		expect(lines[at('Date format of the export')]).toContain('Codex');
		expect(text).not.toContain('end_turn');
	});
});

describe('writing the description (spec/autonomy#pull-request)', () => {
	beforeEach(() => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
	});
	const reviewEnded: SessionEvent = {
		kind: 'task-review.finished',
		id: 'r1',
		point: 'pre-pr',
		state: 'passed',
	};
	it('after the review before the pull request ends', async () => {
		const { host, github } = setup({ answers: { ci: 'you' } });
		github.bodies.set(12, 'Agent text');
		host.observe(reviewEnded);
		await host.settled();
		expect(github.edits).toHaveLength(1);
		const body = github.edits[0]!.body;
		expect(github.edits[0]!.number).toBe(12);
		expect(body.startsWith('Agent text')).toBe(true);
		expect(body).toContain(sectionsStart);
		expect(body).toContain('Review');
		expect(body).toContain('Decided without you');
	});
	it('when the pull request is recorded, with its decision', async () => {
		const { host, github } = setup({ answers: { ci: 'you' } });
		github.bodies.set(12, 'Agent text');
		await host.recorded(scopeA, pullRequest(12), null);
		await host.settled();
		expect(github.edits.at(-1)?.body).toContain('pull request #12 opened by Codex');
	});
	it('again when a decision is added', async () => {
		const { host, github, journal } = setup({ answers: { ci: 'you' } });
		github.bodies.set(12, 'Agent text');
		host.observe(reviewEnded);
		await host.settled();
		await journal(decision('model gpt-5.5 · chosen by Brigadir'));
		await host.settled();
		expect(github.edits).toHaveLength(2);
		expect(github.edits[1]!.body).toContain('model gpt-5.5 · chosen by Brigadir');
		expect(github.edits[1]!.body.startsWith('Agent text')).toBe(true);
	});
	it('a burst of changes is one edit', async () => {
		const { github, journal } = setup({ answers: { ci: 'you' } });
		github.bodies.set(12, 'Agent text');
		await journal(decision('first'));
		await journal(decision('second'));
		await journal(decision('third'));
		await vi.advanceTimersByTimeAsync(2_000);
		await new Promise((resolve) => setImmediate(resolve));
		expect(github.edits).toHaveLength(1);
		expect(github.edits[0]!.body).toContain('third');
	});
	it('no edit when the description already says it', async () => {
		const { host, github } = setup({ answers: { ci: 'you' } });
		github.bodies.set(12, 'Agent text');
		host.observe(reviewEnded);
		await host.settled();
		host.observe(reviewEnded);
		await host.settled();
		expect(github.edits).toHaveLength(1);
	});
	it('nothing is written while the level gives the pull request to the person', async () => {
		const { host, github, journal } = setup({ answers: { pullRequest: 'you', ci: 'you' } });
		github.bodies.set(12, 'Agent text');
		host.observe(reviewEnded);
		await journal(decision('plan approved'));
		await host.settled();
		expect(github.edits).toEqual([]);
	});
	it('a mid-task review does not rewrite it', async () => {
		const { host, github } = setup({ answers: { ci: 'you' } });
		github.bodies.set(12, 'Agent text');
		host.observe({ ...reviewEnded, point: 'mid' } as SessionEvent);
		await host.settled();
		expect(github.edits).toEqual([]);
	});
	it('is written to every open pull request of the task', async () => {
		const { host, github } = setup({
			answers: { ci: 'you' },
			prs: {
				[scopeA]: pullRequest(12),
				[scopeB]: pullRequest(13),
				[scopeC]: pullRequest(14, 'MERGED'),
			},
			scopes: [scope(scopeA, '/a'), scope(scopeB, '/b'), scope(scopeC, '/c')],
		});
		host.observe(reviewEnded);
		await host.settled();
		expect(github.edits.map((edit) => edit.number).sort()).toEqual([12, 13]);
	});
});

// ── spec/autonomy#ci ─────────────────────────────────────────────────────────

describe('a failed CI check (spec/autonomy#ci)', () => {
	beforeEach(() => {
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
	});
	/** Let the watch's timer fire and its reads finish. */
	const pass = async (ms = 30_000) => {
		await vi.advanceTimersByTimeAsync(ms);
		for (let index = 0; index < 5; index++) await new Promise((resolve) => setImmediate(resolve));
	};
	const runRefs = (events: SessionEvent[]) =>
		events.map((event) =>
			event.kind === 'autonomy.decided' || event.kind === 'autonomy.returned' ? event.ref : null
		);

	it('a failed run prompts the agent once, with the text of Agent fixes it and the push', async () => {
		const { host, github, prompts, of } = setup();
		github.checks = [failed(101), { name: 'lint', bucket: 'pass', link: runLink(100) }];
		host.start();
		await pass();
		expect(prompts).toHaveLength(1);
		expect(prompts[0]!.attempt).toBe(1);
		expect(prompts[0]!.pr).toBe(12);
		expect(prompts[0]!.text).toContain(push);
		// The command names the pull request's repo, and the text links the run.
		expect(prompts[0]!.text).toContain('gh run view 101 --repo fixture/repo --log-failed');
		expect(prompts[0]!.text).toContain('https://github.com/fixture/repo/actions/runs/101');
		const decided = of('autonomy.decided');
		expect(decided).toHaveLength(1);
		expect(decided[0]).toMatchObject({
			point: 'ci',
			by: 'agent',
			level: 'full',
			summary: 'CI fix 1 of 2 · Build',
			ref: {
				kind: 'run',
				id: '101',
				scopeId: scopeA,
				pr: 12,
				attempt: 1,
				workflow: 'Build',
				sha: String(101).padStart(40, '0'),
			},
		});
		expect(isSessionEvent(decided[0])).toBe(true);
		// Once per failed run: later reads of the same failure prompt nothing.
		await pass();
		await pass();
		expect(prompts).toHaveLength(1);
		expect(of('autonomy.decided')).toHaveLength(1);
	});
	it('reads when the pull request is recorded', async () => {
		// The host journals the pull request first, so the task's pull requests already hold it.
		const { host, github, prompts } = setup();
		github.checks = [failed(101)];
		await host.recorded(scopeA, pullRequest(12), null);
		await pass(10_000);
		expect(prompts).toHaveLength(1);
	});
	it('no prompt while any check of the head still runs', async () => {
		const { host, github, prompts } = setup();
		github.checks = [failed(101), { name: 'e2e', bucket: 'pending', link: runLink(102) }];
		host.start();
		await pass();
		expect(prompts).toEqual([]);
		github.checks = [failed(101), { name: 'e2e', bucket: 'pass', link: runLink(102) }];
		await pass();
		expect(prompts).toHaveLength(1);
	});
	it("a check that fails while the agent's turn runs waits for the turn's end", async () => {
		const { host, github, prompts, state } = setup();
		state.busy = true;
		github.checks = [failed(101)];
		host.start();
		await pass();
		expect(prompts).toEqual([]);
		state.busy = false;
		host.observe({ kind: 'turn.completed', reason: 'end_turn' } as SessionEvent);
		await pass();
		expect(prompts).toHaveLength(1);
	});
	it('the runs that failed together go in one prompt and count as one fix', async () => {
		const { host, github, prompts, of } = setup();
		github.workflows.set(101, 'Build').set(202, 'Lint');
		github.shas.set(101, 'a'.repeat(40)).set(202, 'a'.repeat(40));
		github.checks = [failed(101, 'build'), failed(202, 'lint')];
		host.start();
		await pass();
		expect(prompts).toHaveLength(1);
		expect(prompts[0]!.attempt).toBe(1);
		expect(prompts[0]!.text).toContain('gh run view 101');
		expect(prompts[0]!.text).toContain('gh run view 202');
		expect(
			of('autonomy.decided')
				.map((event) => event.summary)
				.sort()
		).toEqual(['CI fix 1 of 2 · Build', 'CI fix 1 of 2 · Lint']);
		expect(
			runRefs(of('autonomy.decided')).every((ref) => ref?.kind === 'run' && ref.attempt === 1)
		).toBe(true);
	});
	it('a check outside GitHub Actions has no run to read and is left to the person', async () => {
		const { host, github, prompts, of } = setup();
		github.checks = [
			{ name: 'buildkite', bucket: 'fail', link: 'https://buildkite.com/org/pipe/builds/5' },
		];
		host.start();
		await pass();
		expect(prompts).toEqual([]);
		expect(of('autonomy.decided')).toEqual([]);
	});
	it('two tries per pull request: a third failing run goes to the person, and nothing more until they answer', async () => {
		const { host, github, prompts, of, journal } = setup();
		github.checks = [failed(101)];
		host.start();
		await pass();
		github.checks = [failed(102)];
		await pass();
		expect(prompts.map((prompt) => prompt.attempt)).toEqual([1, 2]);
		expect(of('autonomy.decided').map((event) => event.summary)).toEqual([
			'CI fix 1 of 2 · Build',
			'CI fix 2 of 2 · Build',
		]);
		// The third failing run: no prompt, the run goes to the person.
		github.checks = [failed(103)];
		await pass();
		expect(prompts).toHaveLength(2);
		const returned = of('autonomy.returned');
		expect(returned).toHaveLength(1);
		expect(returned[0]).toMatchObject({
			point: 'ci',
			level: 'full',
			reason: 'ci-failed',
			ref: { kind: 'run', id: '103', scopeId: scopeA, pr: 12 },
		});
		expect(isSessionEvent(returned[0])).toBe(true);
		// Until the person answers, nothing more: not another failing run, not a turn the agent began itself.
		github.checks = [failed(103), failed(104)];
		await pass();
		await journal({ kind: 'turn.started', text: '', origin: 'agent' });
		await pass();
		expect(prompts).toHaveLength(2);
		expect(of('autonomy.returned')).toHaveLength(1);
		// The person's next message is the answer: two tries again, and the returned run is not prompted.
		github.checks = [failed(103), failed(105)];
		await journal({ kind: 'turn.started', text: 'Try another way' });
		await pass();
		expect(prompts).toHaveLength(3);
		expect(prompts[2]!.attempt).toBe(1);
		expect(prompts[2]!.text).toContain('gh run view 105');
		expect(prompts[2]!.text).not.toContain('gh run view 103');
		expect(of('autonomy.decided').at(-1)?.summary).toBe('CI fix 1 of 2 · Build');
	});
	/** The fix's turn ends, as the host journals it. */
	const turnEnds = (journal: (event: SessionEvent) => Promise<void>) =>
		journal({ kind: 'turn.completed', reason: 'end_turn' } as SessionEvent);
	const passFor = async (ms: number) => {
		for (let spent = 0; spent < ms; spent += 30_000) await pass(30_000);
	};

	it('a prompt the host could not take costs no try, and the run is handed over on the next read', async () => {
		const { host, github, prompts, of, state } = setup();
		state.promptFailures = 1;
		github.checks = [failed(101)];
		host.start();
		await pass();
		expect(prompts).toEqual([]);
		expect(of('autonomy.decided')).toEqual([]);
		await pass();
		expect(prompts).toHaveLength(1);
		expect(prompts[0]!.attempt).toBe(1);
		expect(of('autonomy.decided').map((event) => event.summary)).toEqual(['CI fix 1 of 2 · Build']);
	});
	it('a run GitHub cannot give now counts for nothing and is read again', async () => {
		const { host, github, prompts, of } = setup();
		github.ciRunFailures = 1;
		github.checks = [failed(101)];
		host.start();
		await pass();
		expect(prompts).toEqual([]);
		expect(of('autonomy.decided')).toEqual([]);
		expect(of('autonomy.returned')).toEqual([]);
		await pass();
		expect(prompts).toHaveLength(1);
		expect(prompts[0]!.attempt).toBe(1);
	});
	it('one fix per commit: a run of the same commit that fails later belongs to the same fix', async () => {
		const { host, github, prompts, of } = setup();
		github.shas.set(101, 'b'.repeat(40)).set(106, 'b'.repeat(40));
		github.checks = [failed(101)];
		host.start();
		await pass();
		github.checks = [failed(101), failed(106)];
		await pass();
		const attempts = () =>
			runRefs(of('autonomy.decided')).map((ref) => (ref?.kind === 'run' ? ref.attempt : null));
		expect(attempts()).toEqual([1, 1]);
		// The next commit's failure is the second try, not the third.
		github.checks = [failed(107)];
		await pass();
		expect(attempts()).toEqual([1, 1, 2]);
		expect(of('autonomy.returned')).toEqual([]);
		expect(prompts.at(-1)!.attempt).toBe(2);
	});
	it('a fix that pushes nothing fails: 10 minutes after its turn, the same runs go into the next fix, then to the person', async () => {
		const { host, github, prompts, of, journal } = setup();
		github.checks = [failed(101)];
		host.start();
		await pass();
		expect(prompts.map((prompt) => prompt.attempt)).toEqual([1]);
		await turnEnds(journal);
		// Before 10 minutes the fix may still push.
		await passFor(8 * 60_000);
		expect(prompts).toHaveLength(1);
		await passFor(3 * 60_000);
		expect(prompts.map((prompt) => prompt.attempt)).toEqual([1, 2]);
		expect(prompts[1]!.text).toContain('gh run view 101');
		expect(of('autonomy.decided').map((event) => event.summary)).toEqual([
			'CI fix 1 of 2 · Build',
			'CI fix 2 of 2 · Build',
		]);
		// The second fix pushes nothing either: the run goes to the person.
		await turnEnds(journal);
		await passFor(11 * 60_000);
		expect(prompts).toHaveLength(2);
		expect(of('autonomy.returned')).toMatchObject([
			{ point: 'ci', reason: 'ci-failed', ref: { kind: 'run', id: '101', pr: 12 } },
		]);
	});
	it('a run of another repository’s Actions is not this pull request’s and is left to the person', async () => {
		const { host, github, prompts, of } = setup();
		github.checks = [
			{
				name: 'upstream',
				bucket: 'fail',
				link: 'https://github.com/someone-else/other/actions/runs/555/job/1',
			},
		];
		host.start();
		await pass();
		expect(prompts).toEqual([]);
		expect(of('autonomy.decided')).toEqual([]);
	});
	it('a pull request found merged or closed is recorded as such and no longer read', async () => {
		const { host, github, prompts, state } = setup();
		github.prStates.set(12, 'MERGED');
		github.checks = [failed(101)];
		host.start();
		await pass();
		expect(state.recordedPrs).toMatchObject([
			{ scopeId: scopeA, pr: { number: 12, state: 'MERGED' } },
		]);
		const reads = github.details;
		await passFor(2 * 60_000);
		expect(github.details).toBe(reads);
		expect(prompts).toEqual([]);
	});
	it('one pull request GitHub cannot read does not stop the reads of the others', async () => {
		const { host, github, prompts } = setup({
			prs: { [scopeA]: pullRequest(12), [scopeB]: pullRequest(13) },
			scopes: [scope(scopeA, '/a'), scope(scopeB, '/b')],
		});
		github.unreadable.add(12);
		github.checksOf.set(13, [failed(301)]);
		host.start();
		await pass();
		expect(prompts).toHaveLength(1);
		expect(prompts[0]!.pr).toBe(13);
		expect(github.detailReads).toContain(12);
	});
	it('the watch keeps the host from its idle stop while it looks for runs, and not at a level that gives ci to the person', async () => {
		expect(idleBlocker({ ...idle, ci: true })).toBe('ci');
		expect(idleBlocker({ ...idle, ci: false })).toBeNull();
		const agent = setup();
		agent.github.checks = [{ name: 'e2e', bucket: 'pending', link: runLink(102) }];
		expect(agent.host.watching()).toBe(false);
		agent.host.start();
		expect(agent.host.watching()).toBe(true);
		await pass();
		expect(agent.host.watching()).toBe(true);
		// The run ended green and the window after the last trigger passed: nothing keeps the host up.
		agent.github.checks = [{ name: 'e2e', bucket: 'pass', link: runLink(102) }];
		await passFor(12 * 60_000);
		expect(agent.host.watching()).toBe(false);
		const person = setup({ answers: { ci: 'you' } });
		person.host.start();
		await pass();
		expect(person.host.watching()).toBe(false);
	});
	it('a failure handed to the person waits for them until they answer', async () => {
		const { host, github, journal } = setup();
		host.start();
		github.checks = [failed(101)];
		await pass();
		github.checks = [failed(102)];
		await pass();
		expect(host.waitsForPerson()).toBe(false);
		github.checks = [failed(103)];
		await pass();
		expect(host.waitsForPerson()).toBe(true);
		await journal({ kind: 'turn.started', text: '', origin: 'agent' });
		expect(host.waitsForPerson()).toBe(true);
		await journal({ kind: 'turn.started', text: 'Look at the flaky test' });
		expect(host.waitsForPerson()).toBe(false);
	});
	it('nothing is read while the level gives ci to the person', async () => {
		const { host, github, prompts } = setup({ answers: { ci: 'you' } });
		github.checks = [failed(101)];
		host.start();
		await pass();
		host.observe({ kind: 'turn.completed', reason: 'end_turn' } as SessionEvent);
		await pass();
		expect(github.details).toBe(0);
		expect(prompts).toEqual([]);
	});
});
