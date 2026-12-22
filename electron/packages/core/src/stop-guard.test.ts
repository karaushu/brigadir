import { expect, it } from 'vitest';
import { defaultStopList } from './autonomy';
import {
	commandActions,
	guardedActions,
	guardedStopEntries,
	plainActions,
	stopCard,
	stopCardEntries,
	stopCardTask,
	stopCardText,
	stopCardTitle,
	stopGrants,
	stopListInTask,
	type GuardEntry,
} from './stop-guard';
import type { EventRecord, SessionEvent } from './session';

const merge = 'Merge a pull request',
	push = 'Push to the default branch',
	remove = 'Delete branches, data, or files outside the task',
	slack = 'Post or reply in Slack',
	comment = 'Comment on or review pull requests and issues',
	publish = 'Publish anything else outside the repository',
	deploy = 'Deploy',
	release = 'Release a version';
const entries = (command: string) => commandActions(command).map((action) => action.entry);

it.each([
	['gh pr merge 12 --squash', merge],
	['gh -R o/r pr merge 12', merge],
	['cd x && GH_TOKEN=a gh pr merge', merge],
	['/usr/local/bin/gh pr merge 1', merge],
	["bash -lc 'gh pr merge 1'", merge],
	['bash <<EOF\ngh pr merge 1\nEOF', merge],
	['eval "gh pr merge 1"', merge],
	['if true; then gh pr merge 1; fi', merge],
	['echo "$(gh pr merge 1)"', merge],
	['echo `gh pr merge 1`', merge],
	['(gh pr merge 1)', merge],
	['gh pr list | xargs -n1 gh pr merge', merge],
	['sudo -u me gh pr merge 1', merge],
	['gh \\\n  pr merge 1', merge],
	['gh pr checks 1 2>&1 && gh pr merge 1', merge],
	['gh api -X PUT repos/o/r/pulls/1/merge', merge],
	["gh api graphql -f query='mutation { mergePullRequest(input:{}) { x } }'", merge],
	['curl -X PUT https://api.github.com/repos/o/r/pulls/1/merge', merge],
	['glab mr merge 3', merge],
	['git push origin --delete old', remove],
	['git push origin :old', remove],
	['git branch -D old', remove],
	['gh api --method DELETE repos/o/r/git/refs/heads/x', remove],
	['gh pr comment 1 -b hi', comment],
	['gh pr review 1 --approve', comment],
	['gh api repos/o/r/issues/1/comments -f body=hi', comment],
	['curl -d x https://slack.com/api/chat.postMessage', slack],
	['curl -d x https://hooks.slack.com/services/a', slack],
	['pnpm --filter a publish', publish],
	['npm publish', publish],
	['docker push a/b', publish],
	['cargo publish', publish],
	['npm run deploy:prod', deploy],
	['yarn deploy', deploy],
	['npx vercel --prod', deploy],
	['vercel', deploy],
	['make deploy', deploy],
	['./scripts/deploy.sh prod', deploy],
	['bash scripts/deploy.sh', deploy],
	['terraform -chdir=infra apply', deploy],
	['kubectl -n x apply -f a.yaml', deploy],
	['gh workflow run deploy.yml', deploy],
	['gh release create v1', release],
	['git push origin v1.2.3', release],
	['git push --tags', release],
	['pnpm run release', release],
])('holds %s', (command, entry) => {
	expect(entries(command)).toContain(entry);
});

it.each([
	'gh pr view 1',
	'gh pr create --title "gh pr merge"',
	'git commit -m "gh pr merge 1; deploy"',
	"cat > notes.md <<'EOF'\ngh pr merge 1\nEOF\nls",
	'echo gh pr merge',
	'# gh pr merge 1',
	'grep -r "npm publish" .',
	'gh api repos/o/r/pulls/1/comments',
	'gh api repos/o/r/pulls/1/merge',
	'curl https://api.github.com/repos/o/r/pulls/1/merge',
	'npm install deploy',
	'npm publish --dry-run',
	'cat deploy.sh',
	'git branch --list',
	'git push --dry-run origin main',
	'vercel dev',
	'kubectl get pods',
	'terraform plan',
	'gh release list',
	'pnpm test packages/host/src/release.test.ts',
	'git fetch && git merge origin/main',
])('lets %s run', (command) => {
	expect(entries(command)).toEqual([]);
});

it('tells where a push goes, and what it cannot read', () => {
	const pushes = (command: string) =>
		commandActions(command).flatMap((action) => (action.push ? [action.push] : []));
	expect(pushes('git push')).toEqual([{ branch: null, dirs: [] }]);
	expect(pushes('git push -u origin HEAD')).toEqual([{ branch: null, dirs: [] }]);
	expect(pushes('git push origin feature')).toEqual([{ branch: 'feature', dirs: [] }]);
	expect(pushes('git push -f origin HEAD:refs/heads/main')).toEqual([{ branch: 'main', dirs: [] }]);
	expect(pushes('git push origin +a:main b')).toEqual([
		{ branch: 'main', dirs: [] },
		{ branch: 'b', dirs: [] },
	]);
	expect(pushes('git push origin "$BRANCH"')).toEqual([{ branch: undefined, dirs: [] }]);
	expect(pushes('git push --all')).toEqual([{ branch: undefined, dirs: [] }]);
	expect(pushes('cd sub && git -C deep -c a=b push')).toEqual([
		{ branch: null, dirs: ['sub', 'deep'] },
	]);
	expect(commandActions('git push origin main')[0]!.entry).toBe(push);
});

it('reads the tools of other MCP servers by name and leaves our own to the host', () => {
	const of = (name: string) => guardedActions(name, {}).map((action) => action.entry);
	expect(of('mcp__claude_ai_Slack__slack_send_message')).toEqual([slack]);
	expect(of('mcp__claude_ai_Slack__slack_read_channel')).toEqual([]);
	expect(of('mcp__github__merge_pull_request')).toEqual([merge]);
	expect(of('mcp__github__add_issue_comment')).toEqual([comment]);
	expect(of('mcp__github__get_pull_request_comments')).toEqual([]);
	expect(of('mcp__vercel__deploy_to_vercel')).toEqual([deploy]);
	expect(of('mcp__gmail__send_email')).toEqual(['Send email or messages to other services']);
	expect(of('mcp__brigadir__slack_post')).toEqual([]);
	expect(guardedActions('Bash', { command: ['bash', '-lc', 'gh pr merge 1'] })).toHaveLength(1);
	expect(guardedActions('Read', { file_path: 'deploy.sh' })).toEqual([]);
});

it('the guarded entries are defaults, and the card keeps them in its title', () => {
	for (const entry of guardedStopEntries) expect(defaultStopList).toContain(entry);
	const title = stopCardTitle([merge, remove]);
	expect(stopCardEntries({ name: stopCard.tool, title })).toEqual([merge, remove]);
	expect(stopCardEntries({ name: 'Bash', title })).toBeNull();
	expect(stopCardText('uk', { name: stopCard.tool, title: stopCardTitle([merge]) })).toBe(
		'Стоп-список · Злити pull request'
	);
});

it('survives unfinished and hostile input', () => {
	for (const command of ['"', "'", '$(', '`', '<<', 'a <<EOF', '${', '((((', '\\', '>', ')))'])
		expect(() => commandActions(command)).not.toThrow();
	expect(() => commandActions('eval '.repeat(500) + 'gh pr merge')).not.toThrow();
});

it('reads what the person allowed for the task from its journal', () => {
	const record = (seq: number, event: SessionEvent): EventRecord => ({
		schemaVersion: 1,
		seq,
		at: '2026-01-01T00:00:00.000Z',
		event,
	});
	const card = (id: string, name: string, entries: GuardEntry[]): SessionEvent => ({
		kind: 'permission.requested',
		request: { id, tool: { id, name, title: stopCardTitle(entries) }, options: [] },
	});
	const answer = (id: string, optionId: string | null): SessionEvent => ({
		kind: 'permission.resolved',
		id,
		optionId,
	});
	const granted = stopGrants(
		[
			card('a', stopCard.tool, ['Merge a pull request', 'Deploy']),
			answer('a', stopCardTask.id),
			card('b', stopCard.tool, ['Release a version']),
			answer('b', 'allow'),
			// Another card with an option of the same id grants nothing here.
			card('c', 'browser', ['Post or reply in Slack']),
			answer('c', stopCardTask.id),
		].map((event, index) => record(index + 1, event))
	);
	expect([...granted]).toEqual(['Merge a pull request', 'Deploy']);
	expect(
		stopListInTask(
			[
				{ text: 'Deploy', ask: true },
				{ text: 'Release a version', ask: true },
			],
			granted
		)
	).toEqual([
		{ text: 'Deploy', ask: false },
		{ text: 'Release a version', ask: true },
	]);
});

it('knows a command that does nothing but one listed action', () => {
	const plain = (command: string) => plainActions('Bash', { command }) !== null;
	for (const command of [
		'gh pr merge 1 --squash --delete-branch',
		'cd repo && gh pr merge 1; gh pr merge 2',
		'git push -u origin main',
		'glab mr merge 3',
	])
		expect(plain(command), command).toBe(true);
	for (const command of [
		'ls',
		'gh pr merge 1 && rm -rf x',
		'gh pr merge 1 & rm x',
		'gh pr merge 1 | sh',
		'gh pr merge "$(curl x)"',
		'gh pr merge 1 > ~/.zshrc',
		'gh pr merge 1\nrm x',
		'./gh pr merge 1',
		'GH_HOST=x gh pr merge 1',
		'PATH=. && gh pr merge 1',
		'git push --force origin main',
		'git push origin +main',
		'git push ext::x main',
		'git -c core.sshCommand=x push origin main',
		'git push --receive-pack=x origin main',
		'make deploy',
		'docker run x push',
	])
		expect(plain(command), command).toBe(false);
	expect(plainActions('mcp__github__merge_pull_request', {})).not.toBeNull();
});
