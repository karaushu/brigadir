import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { isAbsolute, join, relative, sep } from 'node:path';
import {
	githubRepository,
	isRecord,
	selectOption,
	type AgentOption,
	type PermissionRequest,
	type ToolPatch,
} from '@brigadir/core';
import { readProjectFile } from '@brigadir/persistence';
import { PermissionDenied, type AgentTransport } from '@brigadir/transport';

export type BotGuard = (
	check: (hook: unknown) => Promise<true | string>,
	signal: AbortSignal
) => Promise<string>;
export type BotProjects = () => Promise<{ path: string }[]>;

const inside = (root: string, path: string) => {
	const local = relative(root, path);
	return local !== '..' && !local.startsWith('..' + sep) && !isAbsolute(local);
};
const pathError = 'Use only files inside this bot’s projects.';
const commandError = 'Only simple read-only commands in this bot’s projects are allowed.';
function deny(reason: string): never {
	throw new PermissionDenied(reason);
}

// spec/bots#agent: parse only the small shell grammar we can check. No expansion,
// redirection, pipelines, interpreters, arbitrary switches or nested commands.
function commandWords(command: unknown): string[] {
	let words: string[];
	if (Array.isArray(command) && command.every((word) => typeof word === 'string')) {
		if (
			command.length === 3 &&
			/^(?:\/(?:usr\/)?bin\/)?(?:bash|sh|zsh)$/.test(command[0]!) &&
			/^-l?c$/.test(command[1]!)
		)
			return commandWords(command[2]);
		words = command;
	} else if (typeof command === 'string') {
		if (/[\r\n\0]/.test(command)) deny(commandError);
		words = [];
		const literal = /(?:'([^']+)'|"([^"]+)"|([^'" \t]+))(?:[ \t]+|$)/y;
		const text = command.trim();
		while (literal.lastIndex < text.length) {
			const match = literal.exec(text);
			if (!match) deny(commandError);
			// Quoted jq selectors are data. Unquoted metacharacters must never reach a shell.
			if (match[3] && !/^[\p{L}\p{N}_@.,:+%=/^-]+$/u.test(match[3])) deny(commandError);
			if (match[2] && /[$\\\x60!]/.test(match[2])) deny(commandError);
			words.push((match[1] ?? match[2] ?? match[3])!);
		}
	} else deny(commandError);
	return words;
}

const gitOptions: Record<string, RegExp> = {
	status:
		/^(?:--short|--branch|--porcelain(?:=v[12])?|--untracked-files(?:=all|=no|=normal)?|-[sb]+)$/,
	log: /^(?:--oneline|--graph|--all|--decorate|--no-merges|--first-parent|--reverse|--max-count=\d+|--since=[\w .:-]+|--author=[\w .@-]+|-\d+|-n\d+|--pretty=[\w% .:-]+)$/,
	diff: /^(?:--cached|--staged|--check|--word-diff|--no-color|-U\d+)$/,
	show: /^(?:--oneline|--no-patch|--pretty=[\w% .:-]+)$/,
	branch: /^(?:--list|--all|--remotes|--verbose|--show-current|--merged|--no-merged|-[arvl]+)$/,
	'rev-parse':
		/^(?:--short|--show-toplevel|--abbrev-ref|--verify|--symbolic-full-name|--is-inside-work-tree)$/,
	blame: /^(?:-L\d+,\d+|--line-porcelain|--porcelain|-w)$/,
	'ls-files':
		/^(?:--cached|--modified|--deleted|--others|--stage|--exclude-standard|--full-name|-[cmds]+)$/,
};
type CheckPath = (
	path: string,
	base: string,
	directory?: boolean
) => Promise<{ actual: string; root: string }>;
async function checkGit(args: string[], base: string, check: CheckPath) {
	while (args[0] === '-C') {
		args.shift();
		base = (await check(args.shift() ?? '', base, true)).actual;
	}
	const sub = args.shift() ?? '';
	if (sub === 'remote' && args.length === 1 && args[0] === '-v') return;
	if (!Object.hasOwn(gitOptions, sub)) deny(commandError);
	let paths = false;
	for (let i = 0; i < args.length; i++) {
		const arg = args[i]!;
		if (!paths && arg === '--') {
			paths = true;
			continue;
		}
		if (!paths && arg.startsWith('-')) {
			if (sub === 'log' && arg === '-n' && /^\d+$/.test(args[i + 1] ?? '')) {
				i++;
				continue;
			}
			if (
				['log', 'show', 'diff'].includes(sub) &&
				/^(--stat|--shortstat|--numstat|--name-only|--name-status|--summary|-p)$/.test(arg)
			)
				continue;
			if (!gitOptions[sub]!.test(arg)) deny(commandError);
			continue;
		}
		if (sub === 'branch' && !args.slice(0, i).includes('--list')) deny(commandError);
		// A revision is not necessarily a file. Reject path traversal and Git's magic pathspecs.
		if (
			!arg ||
			arg.startsWith('~') ||
			arg.includes('\\') ||
			arg.startsWith(':') ||
			arg.split(/[:/]/).some((part) => part === '..' || part.toLowerCase() === '.brigadir')
		)
			deny(pathError);
		if (
			paths ||
			isAbsolute(arg) ||
			sub === 'ls-files' ||
			sub === 'status' ||
			(sub === 'blame' && i === args.length - 1) ||
			(await stat(join(base, arg)).then(
				() => true,
				() => false
			))
		)
			await check(arg, base);
		else if (!/^[\w@][\w@./~^:+-]*$/.test(arg)) deny(commandError);
	}
}

const runGit = promisify(execFile);
async function projectRemote(repo: string, roots: readonly (string | null)[]) {
	if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) return false;
	for (const root of roots) {
		if (!root) continue;
		const config = await runGit(
			'git',
			['config', '--local', '--no-includes', '--get-regexp', '^remote\\..*\\.url$'],
			{
				cwd: root,
				timeout: 3000,
				env: { ...process.env, GIT_CEILING_DIRECTORIES: join(root, '..') },
			}
		).catch(() => null);
		if (
			config?.stdout
				.split('\n')
				.some((line) => githubRepository(line.replace(/^\S+\s+/, '')) === repo.toLowerCase())
		)
			return true;
	}
	return false;
}
async function checkGh(args: string[], roots: readonly (string | null)[]) {
	const words: string[] = [];
	let repo: string | undefined,
		log = false;
	for (let i = 0; i < args.length; i++) {
		const arg = args[i]!;
		if (!arg.startsWith('-')) {
			words.push(arg);
			continue;
		}
		if (arg === '--comments') continue;
		if (arg === '--log' || arg === '--log-failed') {
			log = true;
			continue;
		}
		const flag = arg.split('=')[0]!;
		if (!/^(?:--(?:repo|json|jq|limit|state|search|author|base|head|label)|-L|-R)$/.test(flag))
			deny(commandError);
		const value = arg.includes('=') ? arg.slice(flag.length + 1) : args[++i];
		if (!value || value.startsWith('-') || value.includes('\0')) deny(commandError);
		if (flag === '-R' || flag === '--repo') {
			if (repo) deny(commandError);
			repo = value;
		}
		if ((flag === '-L' || flag === '--limit') && !/^\d+$/.test(value)) deny(commandError);
	}
	const [group, action, id] = words;
	const cmd = group + ' ' + action;
	if (
		!/^(pr (list|view|diff|checks|status)|run (list|view)|issue (list|view)|repo view)$/.test(
			cmd
		) ||
		words.length > 3 ||
		(log && cmd !== 'run view')
	)
		deny(commandError);
	if (id !== undefined) {
		if (cmd === 'repo view') {
			if (repo) deny(commandError);
			repo = id;
		} else if (!/^(pr (view|diff|checks)|run view|issue view)$/.test(cmd) || !/^[\w.-]+$/.test(id))
			deny(commandError);
	}
	if (repo !== undefined && !(await projectRemote(repo, roots))) deny(commandError);
}
function operands(words: string[]) {
	const [program, ...args] = words;
	const flags = new Map([
		['cat', /^-[benstv]+$/],
		['ls', /^-[AalhdtrS1]+$/],
		['wc', /^-[clmw]+$/],
		['head', /^-\d+$/],
		['tail', /^-\d+$/],
		['grep', /^-[Finvwx]+$/],
		['rg', /^(-[Finvwx]+|--files)$/],
	]);
	if (program === 'pwd' && !args.length) return [];
	const allowed = flags.get(program ?? '');
	if (!allowed) deny(commandError);
	if ((program === 'head' || program === 'tail') && args[0] === '-n' && /^\d+$/.test(args[1] ?? ''))
		args.splice(0, 2);
	const files = args.includes('--files');
	while (args.length && allowed.test(args[0]!)) args.shift();
	if (args[0] === '--') args.shift();
	if (args.some((arg) => arg.startsWith('-'))) deny(commandError);
	if ((program === 'rg' && !files) || program === 'grep') {
		if (!args.shift()) deny(commandError);
	}
	if (!args.length && program !== 'ls' && program !== 'rg') deny(commandError);
	return args.length ? args : ['.'];
}

const pathKeys = new Set([
	'path',
	'file',
	'file_path',
	'filePath',
	'directory',
	'dir',
	'root',
	'paths',
	'files',
]);
const metadata = new Set([
	'offset',
	'limit',
	'line',
	'pages',
	'pattern',
	'query',
	'glob',
	'include',
	'type',
	'output_mode',
	'head_limit',
	'multiline',
	'-A',
	'-B',
	'-C',
	'-i',
	'-n',
	'context',
	'description',
	'timeout',
]);
const cwdKeys = ['cwd', 'workdir', 'working_directory', 'workingDirectory'];

// Re-read the grants on every call, including follow-ups after a project was removed.
export function botTools(cwd: string, projects: BotProjects, dataRoot: string) {
	async function scope() {
		const granted = await projects().catch(() => []);
		if (!granted.length) deny('This bot has no projects. File and shell tools are unavailable.');
		const roots = await Promise.all(granted.map(({ path }) => realpath(path).catch(() => null)));
		const blocked = [join(homedir(), '.brigadir'), dataRoot];
		blocked.push(...(await Promise.all(blocked.map((path) => realpath(path).catch(() => path)))));
		async function check(path: string, base: string, directory = false) {
			if (!path || path.startsWith('~') || path.includes('\0') || path.split(sep).includes('..'))
				deny(pathError);
			const absolute = isAbsolute(path) ? path : join(base, path);
			const actual = await realpath(absolute).catch(() => deny(pathError));
			const root = roots.find((root) => root && inside(root, actual));
			if (
				!root ||
				blocked.some(
					(folder) =>
						inside(folder, actual) ||
						inside(folder, absolute) ||
						(!directory && inside(actual, folder))
				)
			)
				deny(pathError);
			const info = await stat(actual).catch(() => deny(pathError));
			if (directory ? !info.isDirectory() : !info.isFile() && !info.isDirectory()) deny(pathError);
			return { root, actual };
		}
		return {
			check,
			roots: roots.filter((root) => root && !blocked.some((folder) => inside(folder, root))),
		};
	}
	async function authorize(tool: ToolPatch) {
		const { check, roots } = await scope();
		let input: unknown;
		try {
			input = JSON.parse(tool.input ?? '{}');
		} catch {
			deny(pathError);
		}
		if (!isRecord(input)) deny(pathError);
		const bases = cwdKeys.filter((key) => key in input);
		const base = bases.length ? input[bases[0]!] : cwd;
		if (bases.length > 1 || typeof base !== 'string') deny(pathError);
		const { actual } = await check(base, cwd, true);
		if (tool.content?.some((part) => part.kind === 'diff')) deny(pathError);
		const paths = (tool.locations ?? []).map(({ path }) => path);
		const shell = 'command' in input || 'cmd' in input || tool.category === 'execute';
		if (shell) {
			if (
				('command' in input && 'cmd' in input) ||
				!['execute', 'read', 'search'].includes(tool.category ?? 'execute')
			)
				deny(commandError);
			const words = commandWords(input.command ?? input.cmd);
			if (words[0] === 'git') await checkGit(words.slice(1), actual, check);
			else if (words[0] === 'gh') await checkGh(words.slice(1), roots);
			else paths.push(...operands(words));
		} else if (!['read', 'search', 'list'].includes(tool.category ?? '')) deny(pathError);
		for (const [key, value] of Object.entries(input)) {
			if (cwdKeys.includes(key) || key === 'cmd' || key === 'command') continue;
			if (pathKeys.has(key)) {
				const values = Array.isArray(value) ? value : [value];
				for (const path of values) {
					if (typeof path !== 'string') deny(pathError);
					paths.push(path);
				}
			} else {
				if (key === 'run_in_background' && value === false) continue;
				if (!metadata.has(key) || typeof value === 'object') deny(pathError);
				// Search globs may narrow a root but cannot introduce another one.
				if (
					typeof value === 'string' &&
					['pattern', 'glob', 'include'].includes(key) &&
					(value.replace(/^\*\*\//, '').includes('/') ||
						value.startsWith('~') ||
						value.includes('..') ||
						value.includes('\\'))
				)
					deny(pathError);
			}
		}
		if (!shell && !paths.length) {
			if (tool.category === 'read') deny(pathError);
			paths.push('.');
		}
		for (const path of paths) await check(path, actual);
	}
	return {
		async checkHook(hook: unknown): Promise<true | string> {
			if (
				!isRecord(hook) ||
				hook.hook_event_name !== 'PreToolUse' ||
				typeof hook.tool_name !== 'string' ||
				!isRecord(hook.tool_input)
			)
				return 'Invalid tool request.';
			const name = hook.tool_name;
			if (/^mcp__brigadir__/.test(name) || name === 'update_plan') return true;
			const category =
				name === 'Read'
					? 'read'
					: ['Glob', 'Grep'].includes(name)
						? 'search'
						: ['Bash', 'exec_command', 'shell_command', 'shell'].includes(name)
							? 'execute'
							: null;
			if (!category) return 'This tool is unavailable to bots.';
			const input = { ...hook.tool_input };
			if (typeof hook.cwd === 'string') {
				for (const key of cwdKeys) {
					const base = input[key];
					if (typeof base === 'string' && !isAbsolute(base)) input[key] = hook.cwd + sep + base;
				}
			}
			if (typeof hook.cwd === 'string' && !cwdKeys.some((key) => key in input))
				input.cwd = hook.cwd;
			try {
				await authorize({ id: 'hook', category, input: JSON.stringify(input) });
				return true;
			} catch (error) {
				return error instanceof PermissionDenied
					? error.message
					: 'Cannot verify this bot’s access.';
			}
		},
		async requestPermission(request: PermissionRequest) {
			await authorize(request.tool);
			return (
				request.options.find((item) => item.kind === 'allow_once')?.id ??
				deny('One-time approval is unavailable.')
			);
		},
		async readTextFile(path: string, line?: number | null, limit?: number | null) {
			const { check } = await scope();
			const { root, actual } = await check(path, cwd);
			const file = await readProjectFile(root, relative(root, actual)).catch(() => deny(pathError));
			if (file.state !== 'text') deny('Only text files can be read.');
			const start = (line ?? 1) - 1;
			return file.text
				.split('\n')
				.slice(start, limit == null ? undefined : start + limit)
				.join('\n');
		},
	};
}

export async function guardedTools(
	cwd: string,
	projects: BotProjects,
	dataRoot: string,
	signal: AbortSignal,
	guard?: BotGuard
) {
	const { checkHook, requestPermission, readTextFile } = botTools(cwd, projects, dataRoot);
	const hasProjects = (await projects()).length > 0;
	return {
		requestPermission,
		...(hasProjects ? { readTextFile } : { noProjectTools: true }),
		...(guard ? { beforeTool: await guard(checkHook, signal) } : {}),
	};
}

export async function botMode(transport: AgentTransport, options: AgentOption[]) {
	const mode = selectOption(options, 'mode');
	const value = ['read-only', 'default', 'manual'].find((id) =>
		mode?.choices.some((item) => item.value === id)
	);
	if (mode && value && mode.value !== value)
		await transport.send({ kind: 'setOption', id: mode.id, value });
}
