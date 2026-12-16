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
