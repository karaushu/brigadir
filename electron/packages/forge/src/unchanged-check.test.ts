import { beforeEach, expect, it } from 'vitest';
import { Forge, ForgeError, forgetGitHubLimits, type GhResult, type GhRunner } from './index';

/**
 * spec/pull-requests-and-ci#unchanged-check: a REST read goes out as `gh api -i [-H 'If-None-Match: <etag>'] <path>`; `gh` prints the status line
 * and the headers before the body and exits 1 on a `304`, which returns the last answer of that path. `changed()` asks GitHub whether a path's
 * answer still has a known tag. The fake runner is a small GitHub: each path has a body and a tag.
 */
const repository = {
	name: 'acme/repo',
	url: 'https://github.com/acme/repo',
	defaultBranch: 'main',
};
const sha = 'a'.repeat(40);
const workflowRun = (id: number, status = 'completed', conclusion: string | null = 'success') => ({
	id,
	run_number: id,
	name: 'CI',
	display_title: `Run ${id}`,
	head_branch: 'main',
	head_sha: sha,
	html_url: `https://github.com/acme/repo/actions/runs/${id}`,
	status,
	conclusion,
	actor: { login: 'octo' },
	created_at: '2026-12-17T10:00:00Z',
	run_started_at: '2026-12-17T10:00:00Z',
	updated_at: '2026-12-17T10:01:00Z',
});
type Page = { etag?: string; body?: unknown; status?: number; error?: string };
/** The headers `gh api -i` prints, with `\r\n` line ends unless told otherwise. */
const head = (status: string, headers: string[], newline = '\r\n') =>
	`HTTP/2.0 ${status}${newline}${headers.join(newline)}${newline}${newline}`;
function github(pages: Record<string, Page>) {
	const calls: string[][] = [];
	const run: GhRunner = async (_, args): Promise<GhResult> => {
		calls.push(args);
		expect(args.slice(0, 2)).toEqual(['api', '-i']);
		const path = args.at(-1)!,
			tag = args.includes('-H')
				? args[args.indexOf('-H') + 1]!.replace(/^If-None-Match: /, '')
				: null,
			page = pages[path];
		if (!page || page.status === 404)
			return {
				code: 1,
				stdout: `${head('404 Not Found', ['Content-Type: application/json'])}{"message":"Not Found"}`,
				stderr: 'gh: Not Found (HTTP 404)',
			};
		if (page.error) return { code: 1, stdout: '', stderr: page.error };
		if (page.etag && tag === page.etag)
			return {
				code: 1,
				stdout: head('304 Not Modified', [`Etag: ${page.etag}`]),
				stderr: 'gh: HTTP 304',
			};
		return {
			code: 0,
			stdout: `${head('200 OK', page.etag ? [`Etag: ${page.etag}`, 'Content-Type: application/json'] : ['Content-Type: application/json'])}${JSON.stringify(page.body)}`,
			stderr: '',
		};
	};
	/** The `If-None-Match` each call to `path` sent, or null. */
	const sent = (path: string) =>
		calls
			.filter((args) => args.at(-1) === path)
			.map((args) => (args.includes('-H') ? args[args.indexOf('-H') + 1]! : null));
	return { calls, run, sent };
}
beforeEach(() => forgetGitHubLimits());

const runsPath = 'repos/acme/repo/actions/runs?per_page=30&branch=main';

it('a REST read is sent with the tag of its last answer; a 304 returns the same answer and a 200 with a new tag replaces it', async () => {
	const pages: Record<string, Page> = {
		[runsPath]: { etag: '"v1"', body: { workflow_runs: [workflowRun(1)] } },
	};
	const gh = github(pages),
		forge = new Forge(gh.run);
	const first = await forge.ciRuns('/tmp', repository, { branch: 'main' }, 'octo');
	expect(first.map((run) => run.id)).toEqual([1]);
	expect(gh.calls[0]).toEqual(['api', '-i', runsPath]);
	// Unchanged: GitHub answers 304 with no body; the last parsed answer comes back.
	const second = await forge.ciRuns('/tmp', repository, { branch: 'main' }, 'octo');
	expect(second).toEqual(first);
	expect(gh.calls[1]).toEqual(['api', '-i', '-H', 'If-None-Match: "v1"', runsPath]);
	// Changed: a new body with a new tag; the next read asks with that tag and a 304 returns the new answer.
	pages[runsPath] = {
		etag: '"v2"',
		body: { workflow_runs: [workflowRun(2, 'in_progress', null), workflowRun(1)] },
	};
	const third = await forge.ciRuns('/tmp', repository, { branch: 'main' }, 'octo');
	expect(third.map((run) => [run.id, run.state])).toEqual([
		[2, 'running'],
		[1, 'pass'],
	]);
	const fourth = await forge.ciRuns('/tmp', repository, { branch: 'main' }, 'octo');
	expect(fourth).toEqual(third);
	expect(gh.sent(runsPath)).toEqual([
		null,
		'If-None-Match: "v1"',
		'If-None-Match: "v1"',
		'If-None-Match: "v2"',
	]);
});

it("a run's detail reads its run and jobs conditionally; both 304 answer the same detail", async () => {
	const runPath = 'repos/acme/repo/actions/runs/7',
		jobsPath = 'repos/acme/repo/actions/runs/7/jobs?per_page=100',
		deploymentsPath = `repos/acme/repo/deployments?sha=${sha}&per_page=5`;
	const gh = github({
		[runPath]: { etag: 'W/"run"', body: workflowRun(7) },
		[jobsPath]: {
			etag: '"jobs"',
			body: {
				jobs: [
					{
						id: 70,
						name: 'build',
						status: 'completed',
						conclusion: 'success',
						html_url: 'https://github.com/acme/repo/actions/runs/7/job/70',
						steps: [],
					},
				],
			},
		},
		[deploymentsPath]: { etag: '"none"', body: [] },
	});
	const forge = new Forge(gh.run);
	const first = await forge.ciRun('/tmp', repository, 7, 'octo');
	expect(first.run.id).toBe(7);
	const second = await forge.ciRun('/tmp', repository, 7, 'octo');
	expect(second).toEqual(first);
	expect(gh.sent(runPath)).toEqual([null, 'If-None-Match: W/"run"']);
	expect(gh.sent(jobsPath)).toEqual([null, 'If-None-Match: "jobs"']);
	expect(gh.sent(deploymentsPath)).toEqual([null, 'If-None-Match: "none"']);
});

it('an answer without a tag is not kept, and forgetGitHubLimits forgets the tags', async () => {
	const pages: Record<string, Page> = { [runsPath]: { body: { workflow_runs: [workflowRun(1)] } } };
	const gh = github(pages),
		forge = new Forge(gh.run);
	await forge.ciRuns('/tmp', repository, { branch: 'main' }, null);
	await forge.ciRuns('/tmp', repository, { branch: 'main' }, null);
	pages[runsPath] = { etag: '"v1"', body: { workflow_runs: [workflowRun(1)] } };
	await forge.ciRuns('/tmp', repository, { branch: 'main' }, null);
	forgetGitHubLimits();
	await forge.ciRuns('/tmp', repository, { branch: 'main' }, null);
	expect(gh.sent(runsPath)).toEqual([null, null, null, null]);
});

it('a 404 from the runs list is still an empty list, and it keeps no tag', async () => {
	const gh = github({}),
		forge = new Forge(gh.run);
	expect(await forge.ciRuns('/tmp', repository, { branch: 'main' }, null)).toEqual([]);
	expect(await forge.ciRuns('/tmp', repository, { branch: 'main' }, null)).toEqual([]);
	expect(gh.sent(runsPath)).toEqual([null, null]);
	// Another error is not an empty list.
	const failing = github({ [runsPath]: { error: 'gh: Server Error (HTTP 500)' } });
	await expect(
		new Forge(failing.run).ciRuns('/tmp', repository, { branch: 'main' }, null)
	).rejects.toThrow(/HTTP 500/);
});

it('keeps the tags of the 256 paths read last; a 304 makes a path the newest', async () => {
	const pages: Record<string, Page> = {};
	const path = (branch: string) => `repos/acme/repo/actions/runs?per_page=30&branch=${branch}`;
	for (let index = 0; index < 300; index++)
		pages[path(`b${index}`)] = { etag: `"e${index}"`, body: { workflow_runs: [] } };
	const gh = github(pages),
		forge = new Forge(gh.run),
		read = (index: number) => forge.ciRuns('/tmp', repository, { branch: `b${index}` }, null);
	await read(0);
	await read(1);
	for (let index = 2; index < 256; index++) await read(index);
	// 256 known; a 304 on b0 makes it the newest, so the next new path pushes out b1.
	await read(0);
	await read(256);
	await read(0);
	await read(1);
	expect(gh.sent(path('b0'))).toEqual([null, 'If-None-Match: "e0"', 'If-None-Match: "e0"']);
	expect(gh.sent(path('b1'))).toEqual([null, null]);
});

it('copes with `\\r\\n` headers, a bare `\\n` after the status line, `\\n` only, and any case of the header name', async () => {
	const body = JSON.stringify({ workflow_runs: [workflowRun(3)] });
	for (const stdout of [
		`HTTP/2.0 200 OK\r\nETag: "x"\r\nContent-Type: application/json\r\n\r\n${body}`,
		`HTTP/2.0 200 OK\nEtag: "x"\r\nContent-Type: application/json\r\n\r\n${body}`,
		`HTTP/1.1 200 OK\netag: "x"\nContent-Type: application/json\n\n${body}`,
	]) {
		forgetGitHubLimits();
		const calls: string[][] = [];
		const forge = new Forge(async (_, args) => {
			calls.push(args);
			return calls.length === 1
				? { code: 0, stdout, stderr: '' }
				: {
						code: 1,
						stdout: 'HTTP/2.0 304 Not Modified\nEtag: "x"\r\n\r\n',
						stderr: 'gh: HTTP 304',
					};
		});
		const first = await forge.ciRuns('/tmp', repository, { branch: 'main' }, null);
		expect(first.map((run) => run.id)).toEqual([3]);
		expect(await forge.ciRuns('/tmp', repository, { branch: 'main' }, null)).toEqual(first);
		expect(calls[1]).toEqual(['api', '-i', '-H', 'If-None-Match: "x"', runsPath]);
	}
});

it('an answer with no status line is the whole body (a runner that prints no headers)', async () => {
	const forge = new Forge(async () => ({
		code: 0,
		stdout: JSON.stringify({ login: 'me' }),
		stderr: '',
	}));
	expect(await forge.viewer('/tmp')).toBe('me');
	expect(await forge.viewer('/tmp')).toBe('me');
});

it('changed(): a 304 is unchanged with the same tag; another tag is a change; no known tag asks without If-None-Match and is a change', async () => {
	const path = 'repos/acme/repo/pulls?state=all&sort=updated&direction=desc&per_page=1';
	const pages: Record<string, Page> = { [path]: { etag: '"p1"', body: [{ number: 1 }] } };
	const gh = github(pages),
		forge = new Forge(gh.run);
	expect(await forge.changed('/tmp', path, null)).toEqual({ etag: '"p1"', changed: true });
	expect(await forge.changed('/tmp', path, '"p1"')).toEqual({ etag: '"p1"', changed: false });
	pages[path] = { etag: '"p2"', body: [{ number: 2 }] };
	expect(await forge.changed('/tmp', path, '"p1"')).toEqual({ etag: '"p2"', changed: true });
	expect(gh.sent(path)).toEqual([null, 'If-None-Match: "p1"', 'If-None-Match: "p1"']);
	// An answer without a tag is a change.
	pages[path] = { body: [] };
	expect(await forge.changed('/tmp', path, '"p2"')).toEqual({ etag: null, changed: true });
});

it('changed() throws on an error that is not a 304 (404, 500, no status line)', async () => {
	const path = 'repos/acme/repo/commits/abc1234/status';
	const missing = github({});
	const error = await new Forge(missing.run)
		.changed('/tmp', path, '"s"')
		.catch((caught: unknown) => caught);
	expect(error).toBeInstanceOf(ForgeError);
	expect((error as Error).message).toMatch(/HTTP 404/);
	await expect(
		new Forge(github({ [path]: { error: 'gh: Server Error (HTTP 500)' } }).run).changed(
			'/tmp',
			path,
			'"s"'
		)
	).rejects.toBeInstanceOf(ForgeError);
	// A runner that prints no headers cannot say whether anything changed.
	await expect(
		new Forge(async () => ({ code: 0, stdout: '{"state":"success"}', stderr: '' })).changed(
			'/tmp',
			path,
			null
		)
	).rejects.toBeInstanceOf(ForgeError);
});

it('the paths it asks: the latest PR, and the check suites and combined status of a commit', () => {
	const forge = new Forge(async () => ({ code: 0, stdout: '', stderr: '' }));
	expect(forge.latestPullRequestPath(repository)).toBe(
		'repos/acme/repo/pulls?state=all&sort=updated&direction=desc&per_page=1'
	);
	expect(forge.checksPaths(repository, sha)).toEqual([
		`repos/acme/repo/commits/${sha}/check-suites?per_page=100`,
		`repos/acme/repo/commits/${sha}/status`,
	]);
	expect(() => forge.checksPaths(repository, 'main; rm')).toThrow(ForgeError);
	expect(() => forge.latestPullRequestPath({ ...repository, name: 'no-owner' })).toThrow(
		ForgeError
	);
});
