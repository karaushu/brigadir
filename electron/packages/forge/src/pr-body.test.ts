import { describe, expect, it } from 'vitest';
import {
	Forge,
	ForgeError,
	checkRunId,
	pullRequestBodyLimit,
	pullRequestRepository,
	type GhRunner,
} from './index';

const repository = {
	name: 'fixture/repo',
	url: 'https://github.com/fixture/repo',
	defaultBranch: 'main',
};
const ok = (value: unknown) => ({ code: 0, stdout: JSON.stringify(value), stderr: '' });
function recording(answer: (args: string[]) => { code: number; stdout: string; stderr: string }) {
	const calls: { cwd: string; args: string[]; input: string | undefined }[] = [];
	const run: GhRunner = async (cwd, args, input) => {
		calls.push({ cwd, args, input });
		return answer(args);
	};
	return { calls, forge: new Forge(run) };
}

describe('the repository of a pull request link (spec/autonomy#pull-request)', () => {
	it('reads owner and name from a GitHub pull request link', () => {
		expect(pullRequestRepository('https://github.com/fixture/repo/pull/12')).toMatchObject({
			name: 'fixture/repo',
			url: 'https://github.com/fixture/repo',
		});
		expect(pullRequestRepository('https://github.com/my-org/my.repo_2/pull/7/')).toMatchObject({
			name: 'my-org/my.repo_2',
			url: 'https://github.com/my-org/my.repo_2',
		});
	});
	it('another link has no repository', () => {
		for (const url of [
			'',
			'https://github.com/fixture/repo',
			'https://github.com/fixture/repo/issues/12',
			'https://github.com/fixture/repo/pull/abc',
			'http://github.com/fixture/repo/pull/12',
			'not a link',
		])
			expect(pullRequestRepository(url)).toBeNull();
	});
});

describe('the GitHub Actions run of a check (spec/autonomy#ci)', () => {
	it('reads the run id of a check link …/actions/runs/<id>/job/<job>', () => {
		expect(checkRunId('https://github.com/fixture/repo/actions/runs/101/job/9001')).toBe(101);
		expect(checkRunId('https://github.com/fixture/repo/actions/runs/101')).toBe(101);
		expect(checkRunId('https://github.com/fixture/repo/actions/runs/101?pr=12')).toBe(101);
	});
	it('a check outside GitHub Actions has no run to read', () => {
		for (const link of [
			'',
			'https://buildkite.com/org/pipeline/builds/5',
			'https://github.com/fixture/repo/runs/555',
			'https://github.com/fixture/repo/actions/runs/0/job/1',
			'https://github.com/fixture/repo/actions/runs/abc',
		])
			expect(checkRunId(link)).toBeNull();
	});
	it("with a repository, only that repository's Actions runs count", () => {
		expect(
			checkRunId('https://github.com/fixture/repo/actions/runs/101/job/9001', repository)
		).toBe(101);
		for (const link of [
			'https://github.com/someone-else/other/actions/runs/101/job/9001',
			'https://github.com/fixture/repo-fork/actions/runs/101/job/9001',
			'https://buildkite.com/fixture/repo/actions/runs/101',
		])
			expect(checkRunId(link, repository)).toBeNull();
	});
});

describe('reading and writing the description (spec/autonomy#pull-request)', () => {
	it('reads the body, the draft flag and the node id of a pull request', async () => {
		const { calls, forge } = recording(() =>
			ok({ id: 'PR_node', body: 'Agent text', isDraft: true, headRefOid: 'abc' })
		);
		expect(await forge.pullRequestBody('/repo', repository, 12)).toMatchObject({
			id: 'PR_node',
			body: 'Agent text',
			draft: true,
		});
		expect(calls[0]?.cwd).toBe('/repo');
		expect(calls[0]?.args.slice(0, 5)).toEqual(['pr', 'view', '12', '--repo', repository.url]);
	});
	it('also reads the state, null when GitHub does not say it (spec/pull-requests-and-ci#review-posting)', async () => {
		const { calls, forge } = recording(() =>
			ok({ id: 'PR_node', body: '', isDraft: false, headRefOid: 'abcdef1', state: 'OPEN' })
		);
		expect(await forge.pullRequestBody('/repo', repository, 12)).toEqual({
			id: 'PR_node',
			body: '',
			draft: false,
			head: 'abcdef1',
			state: 'OPEN',
		});
		const fields = calls[0]!.args[calls[0]!.args.indexOf('--json') + 1]!.split(',');
		expect(fields).toEqual(expect.arrayContaining(['headRefOid', 'state']));
		const { forge: older } = recording(() => ok({ id: 'PR_node', body: '', isDraft: false }));
		expect(await older.pullRequestBody('/repo', repository, 12)).toMatchObject({
			head: null,
			state: null,
		});
	});
	it('a malformed answer or number is an error', async () => {
		const { forge } = recording(() => ok({ id: 'PR_node', isDraft: false }));
		await expect(forge.pullRequestBody('/repo', repository, 12)).rejects.toThrow();
		const { calls, forge: other } = recording(() => ok({}));
		await expect(other.pullRequestBody('/repo', repository, 0)).rejects.toThrow(ForgeError);
		expect(calls).toHaveLength(0);
	});
	it('gh pr edit --body: the whole description goes over stdin, never as an argument', async () => {
		const { calls, forge } = recording(() => ({ code: 0, stdout: '', stderr: '' }));
		const body =
			'Agent text $(literal)\n\n<!-- brigadir:autonomy -->\n## Review\n<!-- /brigadir:autonomy -->\n';
		await forge.editPullRequestBody('/repo', repository, 12, body);
		expect(calls).toHaveLength(1);
		const args = calls[0]!.args;
		expect(args.slice(0, 2)).toEqual(['pr', 'edit']);
		expect(args).toContain('12');
		expect(args[args.indexOf('--repo') + 1]).toBe(repository.url);
		expect(args[args.indexOf('--body-file') + 1]).toBe('-');
		expect(args).not.toContain(body);
		expect(calls[0]!.input).toBe(body);
	});
	it("refuses a description past GitHub's 65,536 characters without calling gh", async () => {
		expect(pullRequestBodyLimit).toBe(65_536);
		const { calls, forge } = recording(() => ({ code: 0, stdout: '', stderr: '' }));
		await forge.editPullRequestBody('/repo', repository, 12, 'x'.repeat(65_536));
		expect(calls).toHaveLength(1);
		await expect(
			forge.editPullRequestBody('/repo', repository, 12, 'x'.repeat(65_537))
		).rejects.toThrow(ForgeError);
		expect(calls).toHaveLength(1);
	});
	it('a failed edit is an error', async () => {
		const { forge } = recording(() => ({ code: 1, stdout: '', stderr: 'HTTP 403' }));
		await expect(forge.editPullRequestBody('/repo', repository, 12, 'text')).rejects.toThrow('403');
	});
});

describe('a line comment names the comment it made (spec/pull-requests-and-ci#review-posting)', () => {
	const input = {
		commitId: 'abcdef1',
		path: 'src/a.ts',
		line: 9,
		side: 'RIGHT' as const,
		startLine: 7,
		body: 'Null check is missing\n\n— agent review (Brigadir)',
	};
	it('posts one REST comment on the head and returns its id and link', async () => {
		const { calls, forge } = recording(() =>
			ok({ id: 4242, html_url: 'https://github.com/fixture/repo/pull/12#discussion_r4242' })
		);
		expect(await forge.lineComment('/repo', repository, 12, input)).toEqual({
			id: 4242,
			url: 'https://github.com/fixture/repo/pull/12#discussion_r4242',
		});
		expect(calls).toHaveLength(1);
		expect(calls[0]!.args).toEqual([
			'api',
			'--method',
			'POST',
			'repos/fixture/repo/pulls/12/comments',
			'--input',
			'-',
		]);
		const sent = JSON.parse(calls[0]!.input!) as Record<string, unknown>;
		expect(sent).toMatchObject({
			commit_id: 'abcdef1',
			path: 'src/a.ts',
			line: 9,
			body: input.body,
		});
	});
	it('an answer without id or link gives nulls, not an error', async () => {
		const { forge } = recording(() => ok({ id: 'x', html_url: 5 }));
		expect(await forge.lineComment('/repo', repository, 12, input)).toEqual({
			id: null,
			url: null,
		});
		const { forge: bare } = recording(() => ok([]));
		expect(await bare.lineComment('/repo', repository, 12, input)).toEqual({ id: null, url: null });
	});
	it('a refused post is an error', async () => {
		const { forge } = recording(() => ({
			code: 1,
			stdout: '',
			stderr:
				'HTTP 422: Validation Failed (pull_request_review_thread.line must be part of the diff)',
		}));
		await expect(forge.lineComment('/repo', repository, 12, input)).rejects.toThrow();
	});
});
