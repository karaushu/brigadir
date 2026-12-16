import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { t, type AgentProvider } from '@brigadir/core';
import {
	accessSync,
	constants,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	rmSync,
	rmdirSync,
	statSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
export type AdapterCommand = { command: string; args: string[] };
/** Only launch names live here. Modes, models and capabilities always come from ACP. */
const adapters = {
	claude: { binary: 'claude-agent-acp', package: '@agentclientprotocol/claude-agent-acp' },
	codex: { binary: 'codex-acp', package: '@agentclientprotocol/codex-acp' },
} satisfies Record<AgentProvider, { binary: string; package: string }>;
export function adapterCommand(
	provider: AgentProvider,
	searchPath = process.env.PATH ?? ''
): AdapterCommand | null {
	const binary = adapters[provider].binary;
	const local = firstExecutable(
		searchPath
			.split(delimiter)
			.filter(Boolean)
			.map((directory) => resolve(directory, binary))
	);
	if (local) return local;
	const installed = installedAdapter(provider);
	return installed ? { command: installed, args: [] } : null;
}
const npxRoot = () => join(process.env.npm_config_cache ?? join(homedir(), '.npm'), '_npx');
const newer = (a: string, b: string) => {
	const x = a.split(/[.-]/).map(Number),
		y = b.split(/[.-]/).map(Number);
	for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
	return false;
};
/** The highest installed version of the provider's adapter in the npx cache, or null. Read-only and synchronous (a few directories). */
export function installedAdapter(provider: AgentProvider, root = npxRoot()): string | null {
	let best: { bin: string; version: string } | null = null;
	for (const folder of cacheFolders(root)) {
		const installed = adapterIn(folder, provider);
		if (installed && (!best || newer(installed.version, best.version))) best = installed;
	}
	return best?.bin ?? null;
}
function cacheFolders(root: string) {
	try {
		return readdirSync(root, { withFileTypes: true })
			.filter((entry) => entry.isDirectory())
			.map((entry) => join(root, entry.name));
	} catch {
		return [];
	}
}
function adapterIn(folder: string, provider: AgentProvider) {
	const adapter = adapters[provider],
		modules = join(folder, 'node_modules'),
		bin = join(modules, '.bin', adapter.binary);
	try {
		const { version } = JSON.parse(
			readFileSync(join(modules, adapter.package, 'package.json'), 'utf8')
		) as { version?: unknown };
		if (typeof version !== 'string' || !/^\d+\.\d+\.\d+/.test(version) || !completeInstall(modules))
			return null;
		accessSync(bin, constants.X_OK);
		return { bin, version };
	} catch {
		return null;
	}
}
/** spec/agents-and-providers#adapter-launch: every package npm recorded as installed (`node_modules/.package-lock.json`) still has its `package.json`.
 *  An install cut off mid-download leaves a dependency without it — for Claude, a truncated
 *  native `claude` that every spawn rejects (EBADMACHO), while npx keeps reusing the folder as installed. */
function completeInstall(modules: string): boolean {
	try {
		const lock = JSON.parse(readFileSync(join(modules, '.package-lock.json'), 'utf8')) as {
			packages?: Record<string, unknown>;
		};
		if (!lock.packages || typeof lock.packages !== 'object' || Array.isArray(lock.packages))
			return false;
		return Object.keys(lock.packages).every(
			(path) =>
				!path.startsWith('node_modules/') || existsSync(join(modules, '..', path, 'package.json'))
		);
	} catch {
		return false;
	}
}
/** Only npm's requested specs identify the owner. An adapter may also be another tool's dependency. */
function requested(folder: string, name: string) {
	try {
		const manifest = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'));
		const specs: unknown = manifest?._npx?.packages;
		return (
			Array.isArray(specs) &&
			specs.some(
				(spec) => typeof spec === 'string' && (spec === name || spec.startsWith(name + '@'))
			)
		);
	} catch {
		return false;
	}
}
export function adapterRefreshCommand(provider: AgentProvider, root = npxRoot()): AdapterCommand {
	const name = adapters[provider].package;
	for (const folder of cacheFolders(root)) {
		if (requested(folder, name) && !adapterIn(folder, provider))
			rmSync(folder, { recursive: true, force: true });
	}
	return {
		command: 'npx',
		args: ['--yes', `--package=${name}@latest`, '--', 'node', '-e', ''],
	};
}

const installs = new Map<string, Promise<string>>();
/** spec/agents-and-providers#adapter-launch: main and detached task hosts can all need the same download. */
export function installAdapter(provider: AgentProvider, refresh = false): Promise<string> {
	const root = npxRoot(),
		lock = join(dirname(root), `.brigadir-${provider}.lock`);
	const running = installs.get(lock);
	if (running) return running;
	const pending = install(provider, root, lock, refresh).finally(() => installs.delete(lock));
	installs.set(lock, pending);
	return pending;
}
// A PID directory keeps the lock nonempty while its owner is alive, including during sleep.
// A waiter can remove only the dead owner's marker, never a later installer's.
function releaseAbandoned(lock: string) {
	try {
		const [owner] = readdirSync(lock);
		if (owner) {
			if (!/^[1-9]\d*$/.test(owner)) return;
			try {
				process.kill(Number(owner), 0);
				return;
			} catch (error) {
				if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
			}
			rmdirSync(join(lock, owner));
		} else if (Date.now() - statSync(lock).mtimeMs < 30_000) return;
		rmdirSync(lock);
	} catch (error) {
		// Another waiter may already have reclaimed it.
		if (!['ENOENT', 'ENOTEMPTY'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error;
	}
}
async function install(provider: AgentProvider, root: string, lock: string, refresh: boolean) {
	mkdirSync(dirname(root), { recursive: true });
	for (;;) {
		try {
			mkdirSync(lock);
			break;
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
			refresh = false;
			releaseAbandoned(lock);
			await delay(250);
		}
	}
	const owner = join(lock, String(process.pid));
	mkdirSync(owner);
	try {
		if (!refresh) {
			const cached = installedAdapter(provider, root);
			if (cached) return cached;
		}
		const { command, args } = adapterRefreshCommand(provider, root);
		await new Promise<void>((resolve, reject) => {
			const child = spawn(command, args, {
				cwd: dirname(root),
				env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined, npm_config_cache: dirname(root) },
				stdio: ['ignore', 'ignore', 'pipe'],
			});
			let stderr = '';
			child.stderr.setEncoding('utf8').on('data', (text: string) => {
				stderr = (stderr + text).slice(-16_384);
			});
			child.once('error', reject);
			child.once('close', (code, signal) => {
				if (code === 0) resolve();
				else reject(new Error(stderr.trim() || `npx (${signal ?? code})`));
			});
		});
		const bin = installedAdapter(provider, root);
		if (!bin) throw new Error(t('en', 'The agent installation is incomplete.'));
		return bin;
	} finally {
		rmdirSync(owner);
		rmdirSync(lock);
	}
}
/** spec/agents-and-providers#quota-sources: the `codex` CLI the cached codex-acp already depends on (`@openai/codex`), else `codex` from PATH.
 *  Null when neither exists: Codex limits are then simply unknown. */
export function codexCommand(
	searchPath = process.env.PATH ?? '',
	root = npxRoot()
): AdapterCommand | null {
	const adapter = installedAdapter('codex', root);
	const candidates = [
		...(adapter ? [join(dirname(adapter), 'codex')] : []),
		...searchPath
			.split(delimiter)
			.filter(Boolean)
			.map((directory) => resolve(directory, 'codex')),
	];
	return firstExecutable(candidates);
}
/** spec/agents-and-providers#quota-sources: the unmodified `claude` from PATH reads `/usage`, no ACP adapter.
 *  Null without it: the `/usage` windows are then unknown, turns still bring 5h and 7d. */
export function claudeCommand(searchPath = process.env.PATH ?? ''): AdapterCommand | null {
	return firstExecutable(
		searchPath
			.split(delimiter)
			.filter(Boolean)
			.map((directory) => resolve(directory, 'claude'))
	);
}
function firstExecutable(candidates: string[]): AdapterCommand | null {
	for (const command of candidates) {
		try {
			accessSync(command, constants.X_OK);
			return { command, args: [] };
		} catch {
			/* next */
		}
	}
	return null;
}
