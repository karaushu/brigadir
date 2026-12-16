import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { PermissionDenied } from '@brigadir/transport';
import { botTools } from './bot-tools';

let root: string, project: string, sibling: string, data: string;
beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), 'bot-projects-'));
	project = join(root, 'scout');
	sibling = project + '-private';
	data = join(root, 'data');
	for (const dir of [project, sibling, data]) {
		await mkdir(dir);
		await writeFile(join(dir, 'file'), 'one\ntwo');
	}
	await symlink(sibling, join(project, 'out'));
	await symlink(data, join(project, 'memory'));
	await symlink('file', join(project, 'in'));
});
afterEach(async () => rm(root, { recursive: true, force: true }));

function tools(roots = [project]) {
	const access = botTools(project, async () => roots.map((path) => ({ path })), data);
	return {
		...access,
		ask: (category: string, input: unknown, paths: string[] = []) =>
			access.requestPermission({
				id: 'p',
				options: [{ id: 'yes', name: 'Allow', kind: 'allow_once' }],
				tool: {
					id: 't',
					category,
					input: JSON.stringify(input),
					locations: paths.map((path) => ({ path, line: null })),
				},
			}),
	};
}

it('checks every file, search root, list and location after resolving symlinks', async () => {
	const { ask, readTextFile } = tools();
	expect(await readTextFile('in', 2, 1)).toBe('two');
	expect(await ask('read', { file_path: 'in' })).toBe('yes');
	expect(await ask('search', { path: '.', pattern: 'abc' })).toBe('yes');
	expect(await ask('list', {}, [project])).toBe('yes');
	for (const path of [
		'out/file',
		'../scout-private/file',
		join(sibling, 'file'),
		'missing',
		'memory/file',
	]) {
		await expect(readTextFile(path)).rejects.toThrow(PermissionDenied);
		await expect(ask('search', { paths: ['file', path] })).rejects.toThrow(/projects/);
		await expect(ask('read', { filePath: 'file' }, [path])).rejects.toThrow(/projects/);
		await expect(ask('list', { directory: path })).rejects.toThrow(/projects/);
	}
	await expect(ask('read', {})).rejects.toThrow(PermissionDenied);
	await expect(ask('fetch', { url: 'file:///etc/hosts' })).rejects.toThrow(PermissionDenied);
	await expect(ask('search', { glob: '../**' })).rejects.toThrow(PermissionDenied);
	await expect(ask('search', { path: '.', follow: true })).rejects.toThrow(PermissionDenied);
});

it('blocks the data tree even under an allowed root, including recursive searches of its parent', async () => {
	const { ask } = tools([root, data]);
	await expect(ask('read', { path: join(data, 'file') })).rejects.toThrow(PermissionDenied);
	await expect(ask('search', { path: root })).rejects.toThrow(PermissionDenied);
	await expect(ask('execute', { command: 'cat memory/file' })).rejects.toThrow(PermissionDenied);
});

it('allows simple reads across granted projects and rejects unsafe arguments, syntax, commands and cwd', async () => {
	const { ask } = tools();
	const run = (command: string | string[], cwd = project) => ask('execute', { command, cwd });
	expect(await run('ls -la')).toBe('yes');
	expect(await run(['bash', '-lc', 'cat in file'])).toBe('yes');
	expect(await run(['head', '-n', '2', 'file'])).toBe('yes');
	expect(await run('rg -n foo .')).toBe('yes');
	expect(
		await tools([project, sibling]).ask('execute', { command: ['cat', join(sibling, 'file')] })
	).toBe('yes');
	await expect(run('pwd', sibling)).rejects.toThrow(PermissionDenied);
	for (const command of [
		'cat file out/file',
		'cat ~/.brigadir/bots/other/memory.json',
		'cat file > x',
		'pwd; ls',
		'rm file',
		'cat $(pwd)/file',
		'cat *',
		'ls -L out',
		'rg --pre=script foo',
		'grep -f out/file file',
		['bash', '-lc', 'cat file && cat out/file'],
		['cat', 'file', join(sibling, 'file')],
		['node', '-e', '1'],
	])
		await expect(run(command)).rejects.toThrow(PermissionDenied);
});

it('revokes file and shell access on a live session with no remaining projects', async () => {
	const roots = [project];
	const { ask, readTextFile } = tools(roots);
	expect(await ask('read', { path: 'file' })).toBe('yes');
	roots.pop();
	await expect(readTextFile('file')).rejects.toThrow(/no projects/);
	for (const category of ['read', 'search', 'list', 'execute'])
		await expect(ask(category, { command: 'pwd' })).rejects.toThrow(/no projects/);
});

it('checks pre-tool calls without an approval prompt and fails closed on unknown tools', async () => {
	const { checkHook } = tools();
	const hook = (tool_name: string, tool_input: unknown, cwd = project) =>
		checkHook({ hook_event_name: 'PreToolUse', tool_name, tool_input, cwd });
	expect(await hook('Read', { file_path: 'in' })).toBe(true);
	expect(await hook('Bash', { command: 'cat in' })).toBe(true);
	expect(await hook('exec_command', { cmd: 'ls', workdir: sibling })).toMatch(/projects/);
	expect(await hook('Bash', { command: 'cat memory/file' })).toMatch(/projects/);
	expect(await hook('Read', { file_path: 'file' }, sibling)).toMatch(/projects/);
	expect(await hook('Glob', { pattern: '*.ts', path: 'out' })).toMatch(/projects/);
	expect(await hook('Edit', { file_path: 'file' })).toMatch(/unavailable/);
	expect(await hook('mcp__brigadir__ask_task', {})).toBe(true);
});

it('checks read-only Git forms, paths and flags per subcommand', async () => {
	const run = (command: string) => tools().ask('execute', { command });
	for (const command of [
		'status -sb',
		'log --oneline -n 3',
		'show HEAD:file',
		'diff --stat',
		'branch',
		'branch -a',
		'branch --list main',
		'rev-parse HEAD',
		'blame file',
		'ls-files',
		'remote -v',
		'-C . status',
	])
		expect(await run('git ' + command)).toBe('yes');
	for (const command of [
		'-c alias.x=status x',
		'--git-dir=. status',
		'--work-tree=. status',
		'-C ' + sibling + ' status',
		'-C memory log',
		'add file',
		'branch new',
		'branch -D main',
		'branch -m old new',
		'remote add origin x',
		'log -o file',
		'diff --output=file',
		'show --exec=x',
		'log --upload-pack=test',
		'diff --no-index file out/file',
		'blame out/file',
		'log -- memory/file',
		'status --porcelain -- ../outside',
		'rev-parse --parseopt',
		'show HEAD:.brigadir/data',
	])
		await expect(run('git ' + command), command).rejects.toThrow(PermissionDenied);
});
it('checks GitHub reads and binds explicit repositories to granted GitHub remotes', async () => {
	const { execFileSync } = await import('node:child_process');
	execFileSync('git', ['init', '-q', project]);
	execFileSync('git', ['-C', project, 'remote', 'add', 'origin', 'git@github.com:Acme/Scout.git']);
	const run = (command: string | string[]) => tools().ask('execute', { command });
	for (const command of [
		'pr list --state open --search review-requested:@me -L 20',
		'pr view 42 --comments',
		'pr diff 42',
		"pr list --json number --jq '.[].number'",
		"pr list --search 'is:open review-requested:@me'",
		'pr checks',
		'pr status --json number --jq .number',
		'run view 123 --log',
		'run view 123 --log-failed',
		'run list --limit 3',
		'issue list --label bug --author me',
		'issue view 2',
		'repo view',
		'-R acme/scout pr list --base main --head fix',
		'pr list --repo=Acme/Scout',
	])
		expect(await run('gh ' + command)).toBe('yes');
	for (const command of [
		'api user',
		'pr list --web',
		'pr merge 42',
		'repo delete',
		'issue close 2',
		'run rerun 2',
		'pr list -R acme/private',
		'pr list --repo other/scout',
		'repo view acme/private',
		'pr view https://github.com/acme/private/pull/42',
		'run view --log --output=file',
		'pr list --search --web',
		'pr list --repo=acme/scout --repo=acme/other',
	])
		await expect(run('gh ' + command), command).rejects.toThrow(PermissionDenied);
});
