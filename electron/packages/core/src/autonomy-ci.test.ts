import { describe, expect, it } from 'vitest';
import { autonomyCIFixes, isAutonomyRef } from './autonomy';
import { isCrewTurnMarker } from './crew-runtime';
import { isSessionEvent } from './event-validation';
import { ciFixPrompt, type CIJob, type CIRunDetail } from './pull-requests';

const scopeId = '0123456789abcdef';

describe('refs of a pull request and a CI run (spec/autonomy#decisions)', () => {
	const pullRequest = {
		kind: 'pullRequest',
		id: '12',
		scopeId,
		url: 'https://github.com/fixture/repo/pull/12',
	};
	const run = {
		kind: 'run',
		id: '101',
		scopeId,
		pr: 12,
		attempt: 1,
		workflow: 'CI',
		sha: 'abcdef0123456789abcdef0123456789abcdef01',
		url: 'https://github.com/fixture/repo/actions/runs/101',
	};
	it("a pull request's ref carries its repo (scopeId) and link", () => {
		expect(isAutonomyRef(pullRequest)).toBe(true);
		expect(isAutonomyRef({ kind: 'pullRequest', id: '12', scopeId })).toBe(true);
		expect(isAutonomyRef({ kind: 'pullRequest', id: '12', url: pullRequest.url })).toBe(true);
	});
	it("a CI run's ref carries its repo, link, pull request, workflow, attempt (the fix's number of the two) and commit", () => {
		expect(isAutonomyRef(run)).toBe(true);
		expect(isAutonomyRef({ ...run, attempt: 2 })).toBe(true);
		for (const key of ['scopeId', 'pr', 'attempt', 'workflow', 'sha', 'url'] as const) {
			const { [key]: _dropped, ...rest } = run;
			expect(isAutonomyRef(rest)).toBe(true);
		}
	});
	it('the parts are typed: a malformed part is refused', () => {
		for (const patch of [
			{ pr: '12' },
			{ sha: 42 },
			{ sha: '' },
			{ sha: 'not a commit' },
			{ pr: 0 },
			{ attempt: 0 },
			{ attempt: '1' },
			{ workflow: '' },
			{ scopeId: 5 },
			{ url: 42 },
		])
			expect(isAutonomyRef({ ...run, ...patch })).toBe(false);
		expect(isAutonomyRef({ ...pullRequest, url: 7 })).toBe(false);
	});
	it('unknown keys are refused, and the parts of one kind do not fit another', () => {
		expect(isAutonomyRef({ ...run, extra: 'x' })).toBe(false);
		expect(isAutonomyRef({ ...pullRequest, extra: 'x' })).toBe(false);
		// The run's parts are not a pull request's.
		expect(isAutonomyRef({ ...pullRequest, pr: 12 })).toBe(false);
		expect(isAutonomyRef({ ...pullRequest, attempt: 1 })).toBe(false);
		expect(isAutonomyRef({ ...pullRequest, workflow: 'CI' })).toBe(false);
		expect(isAutonomyRef({ ...pullRequest, sha: run.sha })).toBe(false);
		// Neither is a plan's, nor findings a run's.
		expect(isAutonomyRef({ kind: 'plan', id: 'p1', url: pullRequest.url })).toBe(false);
		expect(isAutonomyRef({ kind: 'plan', id: 'p1', scopeId })).toBe(false);
		expect(isAutonomyRef({ ...run, findings: ['f1'] })).toBe(false);
	});
	it('autonomy.decided journals a pull request and a CI run with their refs', () => {
		expect(
			isSessionEvent({
				kind: 'autonomy.decided',
				point: 'pullRequest',
				by: 'agent',
				level: 'full',
				summary: 'pull request #12 opened by Codex',
				ref: pullRequest,
			})
		).toBe(true);
		expect(
			isSessionEvent({
				kind: 'autonomy.decided',
				point: 'ci',
				by: 'agent',
				level: 'medium',
				summary: 'CI fix 1 of 2 · CI',
				ref: run,
			})
		).toBe(true);
	});
});

describe('autonomy.returned (spec/autonomy#decisions, spec/autonomy#data)', () => {
	const returned = {
		kind: 'autonomy.returned',
		point: 'ci',
		level: 'full',
		reason: 'ci-failed',
		ref: {
			kind: 'run',
			id: '103',
			scopeId,
			pr: 12,
			workflow: 'CI',
			url: 'https://github.com/fixture/repo/actions/runs/103',
		},
	};
	it('{point, level, reason, ref?}', () => {
		expect(isSessionEvent(returned)).toBe(true);
		const { ref: _ref, ...withoutRef } = returned;
		expect(isSessionEvent(withoutRef)).toBe(true);
	});
	it('reason is one of no-arbiter, no-plan-review, stop-list, ci-failed', () => {
		for (const reason of ['no-arbiter', 'no-plan-review', 'stop-list', 'ci-failed'])
			expect(isSessionEvent({ ...returned, reason })).toBe(true);
		for (const reason of ['tired', '', null, undefined])
			expect(isSessionEvent({ ...returned, reason })).toBe(false);
	});
	it('a malformed point, level or ref is refused', () => {
		for (const patch of [
			{ point: 'nowhere' },
			{ point: null },
			{ level: 'max' },
			{ level: null },
			{ ref: { kind: 'run' } },
			{ ref: { kind: 'secret', id: 'x' } },
			{ ref: { ...returned.ref, extra: 1 } },
		])
			expect(isSessionEvent({ ...returned, ...patch })).toBe(false);
	});
});

describe('the ci-fix turn marker (spec/autonomy#data)', () => {
	it('carries its attempt and its pull request', () => {
		expect(isCrewTurnMarker({ kind: 'ci-fix', attempt: 1, pr: 12 })).toBe(true);
		expect(isCrewTurnMarker({ kind: 'ci-fix', attempt: autonomyCIFixes, pr: 12 })).toBe(true);
		for (const marker of [
			{ kind: 'ci-fix' },
			{ kind: 'ci-fix', attempt: 1 },
			{ kind: 'ci-fix', pr: 12 },
			{ kind: 'ci-fix', attempt: 0, pr: 12 },
			{ kind: 'ci-fix', attempt: -1, pr: 12 },
			{ kind: 'ci-fix', attempt: 1.5, pr: 12 },
			{ kind: 'ci-fix', attempt: '1', pr: 12 },
			{ kind: 'ci-fix', attempt: 1, pr: 0 },
			{ kind: 'ci-fix', attempt: 1, pr: '12' },
			{ kind: 'ci-fix', attempt: 1, pr: 12, extra: true },
		])
			expect(isCrewTurnMarker(marker)).toBe(false);
	});
	it('a host prompt that hands CI runs to the agent journals as a turn with the marker', () => {
		expect(
			isSessionEvent({
				kind: 'turn.started',
				text: 'Fix it',
				crew: { kind: 'ci-fix', attempt: 1, pr: 12 },
			})
		).toBe(true);
		expect(
			isSessionEvent({ kind: 'turn.started', text: 'Fix it', crew: { kind: 'ci-fix', attempt: 1 } })
		).toBe(false);
	});
	it('two tries per pull request', () => {
		expect(autonomyCIFixes).toBe(2);
	});
});

describe('the text of «Agent fixes it» (spec/pull-requests-and-ci#ci-failed-step, spec/autonomy#ci)', () => {
	const job: CIJob = {
		id: 9001,
		name: 'unit tests',
		state: 'fail',
		seconds: 40,
		link: 'https://github.com/fixture/repo/actions/runs/101/job/9001',
		steps: [
			{ number: 1, name: 'Checkout', state: 'pass', seconds: 1 },
			{ number: 4, name: 'Run vitest', state: 'fail', seconds: 30 },
		],
	};
	const detail: CIRunDetail = {
		run: {
			id: 101,
			workflow: 'Build and test',
			number: 77,
			title: 'A change',
			branch: 'feature',
			sha: 'abcdef0123456789abcdef0123456789abcdef01',
			actor: 'someone',
			mine: false,
			state: 'fail',
			createdAt: '2026-12-01T00:00:00Z',
			seconds: 60,
			link: 'https://github.com/fixture/repo/actions/runs/101',
		},
		jobs: [job],
		deploy: null,
		annotation: { jobId: 9001, message: 'expected 2 to be 3' },
	};
	const push = "Fix it, then commit and push to the pull request's branch.";
	it('the agent gets workflow, job, step and annotation in English and reads the log itself', () => {
		const { text } = ciFixPrompt(detail, job, job.steps[1]!, 'agent');
		expect(text).toContain('Build and test');
		expect(text).toContain('unit tests');
		expect(text).toContain('Run vitest');
		expect(text).toContain('expected 2 to be 3');
		expect(text).toContain('gh run view 101 --log-failed');
	});
	it("with the run's repository the command reads the run there, and the agent's text links the run", () => {
		const { text } = ciFixPrompt(detail, job, job.steps[1]!, 'agent', 'fixture/repo');
		expect(text).toContain('gh run view 101 --repo fixture/repo --log-failed');
		expect(text).toContain('https://github.com/fixture/repo/actions/runs/101');
		expect(ciFixPrompt(detail, job, job.steps[1]!, 'person', 'fixture/repo').text).toContain(
			'gh run view 101 --repo fixture/repo --log-failed'
		);
	});
	it("at an autonomy level that gives ci to the agent, the text adds the push to the pull request's branch", () => {
		expect(ciFixPrompt(detail, job, job.steps[1]!, 'agent').text).toContain(push);
	});
	it("the person's hand-off does not tell the agent to push", () => {
		const prompt = ciFixPrompt(detail, job, job.steps[1]!, 'person');
		expect(prompt.text).not.toContain(push);
		expect(prompt.text).toContain('Build and test');
		expect(prompt.text).toContain('unit tests');
		expect(prompt.text).toContain('Run vitest');
		expect(prompt.text).toContain('--log-failed');
		// The annotation reaches the agent with the hand-off's context block.
		expect(`${prompt.text}\n${prompt.body}`).toContain('expected 2 to be 3');
		expect(ciFixPrompt(detail, job, job.steps[1]!).text).toBe(prompt.text);
	});
	it('without a failed step the prompt still names the run and the job', () => {
		const { text } = ciFixPrompt(detail, job, null, 'agent');
		expect(text).toContain('Build and test');
		expect(text).toContain('unit tests');
		expect(text).toContain(push);
	});
});
