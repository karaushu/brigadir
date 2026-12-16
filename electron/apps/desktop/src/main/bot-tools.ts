import { realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { isAbsolute, join, relative, sep } from 'node:path';
import {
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
function operands(command: unknown): string[] {
	let words: string[];
	if (Array.isArray(command) && command.every((word) => typeof word === 'string')) {
		if (
			command.length === 3 &&
			/^(?:\/(?:usr\/)?bin\/)?(?:bash|sh|zsh)$/.test(command[0]!) &&
			/^-l?c$/.test(command[1]!)
		)
			return operands(command[2]);
		words = command;
	} else if (typeof command === 'string') {
		if (!/^[\p{L}\p{N}_@.,:+%=/ '"\t-]+$/u.test(command)) deny(commandError);
		words = [];
		const literal = /(?:'([^']+)'|"([^"]+)"|([^'" \t]+))(?:[ \t]+|$)/y;
		const text = command.trim();
		while (literal.lastIndex < text.length) {
			const match = literal.exec(text);
			if (!match) deny(commandError);
			words.push((match[1] ?? match[2] ?? match[3])!);
		}
	} else deny(commandError);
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
		return check;
	}
	async function authorize(tool: ToolPatch) {
		const check = await scope();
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
			paths.push(...operands(input.command ?? input.cmd));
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
			const check = await scope();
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
