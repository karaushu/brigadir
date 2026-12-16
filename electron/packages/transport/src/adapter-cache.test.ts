import { afterEach, expect, it, vi } from 'vitest';
import { access, chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { isSessionEvent, type AgentEvent } from '@brigadir/core';
import { AgentTransport } from './transport';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { adapterCommand, adapterRefreshCommand, installedAdapter } from './adapter';
const roots: string[] = [];
const pkg = '@agentclientprotocol/claude-agent-acp';
afterEach(async () => {
	vi.useRealTimers();
	vi.unstubAllEnvs();
	for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});
async function install(root: string, hash: string, version: string, executable = true) {
	const modules = join(root, hash, 'node_modules'),
		bin = join(modules, '.bin', 'claude-agent-acp');
	await mkdir(join(modules, '@agentclientprotocol/claude-agent-acp'), { recursive: true });
	await mkdir(join(modules, '.bin'), { recursive: true });
	await writeFile(join(root, hash, 'package.json'), JSON.stringify({ _npx: { packages: [pkg] } }));
	await writeFile(
		join(modules, '@agentclientprotocol/claude-agent-acp/package.json'),
		JSON.stringify({ version })
	);
	await writeFile(bin, '#!/bin/sh\n');
	await chmod(bin, executable ? 0o755 : 0o644);
	await writeFile(
		join(modules, '.package-lock.json'),
		JSON.stringify({
			packages: { 'node_modules/@agentclientprotocol/claude-agent-acp': { version } },
		})
	);
	return bin;
}
it('runs the newest complete adapter and leaves a cache miss to the installer', async () => {
	const root = await mkdtemp(join(tmpdir(), 'brigadir-npx-'));
	roots.push(root);
	expect(installedAdapter('claude', root)).toBeNull();
	await install(root, 'a', '0.9.12');
	const newest = await install(root, 'b', '0.81.1');
	await install(root, 'c', '0.100.0', false);
	expect(installedAdapter('claude', root)).toBe(newest);
	expect(installedAdapter('codex', root)).toBeNull();
	vi.stubEnv('npm_config_cache', root);
	expect(adapterCommand('claude', '')).toBeNull();
});
it('skips and removes an install npm recorded but did not finish (spec/agents-and-providers#adapter-launch)', async () => {
	const root = await mkdtemp(join(tmpdir(), 'brigadir-npx-'));
	roots.push(root);
	const older = await install(root, 'a', '0.85.0');
	await install(root, 'b', '0.86.0');
	// The refresh was cut off: the lockfile lists the native SDK package, its folder holds only a partial binary.
	const modules = join(root, 'b', 'node_modules'),
		sdk = 'node_modules/@anthropic-ai/claude-agent-sdk-darwin-arm64';
	await mkdir(join(root, 'b', sdk), { recursive: true });
	await writeFile(join(root, 'b', sdk, 'claude'), 'partial');
	await writeFile(
		join(modules, '.package-lock.json'),
		JSON.stringify({
			packages: {
				'node_modules/@agentclientprotocol/claude-agent-acp': { version: '0.86.0' },
				[sdk]: { version: '0.3.287' },
			},
		})
	);
	expect(installedAdapter('claude', root)).toBe(older);
	expect(adapterRefreshCommand('claude', root)).toEqual({
		command: 'npx',
		args: [
			'--yes',
			'--package=@agentclientprotocol/claude-agent-acp@latest',
			'--',
			'node',
			'-e',
			'',
		],
	});
	await expect(access(join(root, 'b'))).rejects.toThrow();
	await access(join(root, 'a'));
	await rm(join(modules, '..', '..', 'a', 'node_modules', '.package-lock.json'));
	expect(installedAdapter('claude', root)).toBeNull();
});

it('only cleans incomplete folders requested for the exact adapter, including versioned specs', async () => {
	const root = await mkdtemp(join(tmpdir(), 'brigadir-npx-'));
	roots.push(root);
	for (const [folder, spec] of Object.entries({
		latest: pkg + '@latest',
		other: '@agentclientprotocol/codex-acp',
		similar: pkg + '-extra',
		unmarked: null,
	})) {
		await install(root, folder, '1.2.3', false);
		await writeFile(
			join(root, folder, 'package.json'),
			JSON.stringify(spec ? { _npx: { packages: [spec] } } : {})
		);
	}
	await rm(join(root, 'latest', 'node_modules'), { recursive: true });
	adapterRefreshCommand('claude', root);
	await expect(access(join(root, 'latest'))).rejects.toThrow();
	for (const folder of ['other', 'similar', 'unmarked']) await access(join(root, folder));
});

async function installer(script: string) {
	const root = await mkdtemp(join(tmpdir(), 'brigadir-installer-'));
	roots.push(root);
	vi.stubEnv('npm_config_cache', root);
	vi.stubEnv('PATH', root);
	await writeFile(join(root, 'npx'), '#!/bin/sh\nset -e\ncd "$npm_config_cache"\n' + script, {
		mode: 0o755,
	});
	return root;
}

it('shares a slow install before starting each installed bin with its own timeout', async () => {
	// A separate module instance has its own in-flight map, like a detached task host.
	vi.resetModules();
	const otherHost = await import('./adapter');
	const root = await installer(`
test ! -d _npx/broken
echo "$@" >> calls
while [ ! -f release ]; do /bin/sleep 0.02; done
/bin/mv staged _npx/complete
`);
	await install(join(root, '_npx'), 'broken', '1.0.0', false);
	const bin = await install(root, 'staged', '1.1.0');
	const fixture = fileURLToPath(new URL('../fixtures/agent.mjs', import.meta.url));
	await writeFile(bin, `#!/bin/sh\nexec "${process.execPath}" "${fixture}" normal\n`);
	const a: AgentEvent[] = [],
		b: AgentEvent[] = [];
	const start = (events: AgentEvent[], signal?: AbortSignal) =>
		AgentTransport.start({
			provider: 'claude',
			cwd: root,
			...(signal ? { signal } : {}),
			onEvent: (event) => {
				events.push(event);
			},
		});
	const cancel = new AbortController();
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
	const pending = Promise.all([start(a), start(b)]);
	const cancelled = start([], cancel.signal);
	await Promise.resolve();
	const refresh = otherHost.installAdapter('claude', true);
	cancel.abort();
	await expect(cancelled).rejects.toThrow();
	vi.advanceTimersByTime(61_000);
	vi.useRealTimers();
	await writeFile(join(root, 'release'), '');
	const sessions = await pending;
	try {
		expect(await refresh).toBe(
			join(root, '_npx', 'complete', 'node_modules', '.bin', 'claude-agent-acp')
		);
		expect(sessions.map((session) => session.id)).toEqual(['fixture-session', 'fixture-session']);
		expect((await readFile(join(root, 'calls'), 'utf8')).trim()).toBe(
			`--yes --package=${pkg}@latest -- node -e`
		);
		for (const events of [a, b]) {
			expect(events.slice(0, 2)).toEqual(
				[true, false].map((active) => ({ kind: 'session.installing', provider: 'claude', active }))
			);
			expect(events.slice(0, 2).every(isSessionEvent)).toBe(true);
			expect(events.some((event) => event.kind === 'session.started')).toBe(true);
		}
	} finally {
		for (const session of sessions) session.close();
		await Promise.all(sessions.map((session) => session.closed));
	}
});

it('reports installer stderr to both waiters and releases a failed install for retry', async () => {
	const root = await installer('echo run >> calls\necho "npm error ENOSPC" >&2\nexit 1\n');
	const start = () => AgentTransport.start({ provider: 'claude', cwd: root, onEvent: () => {} });
	await Promise.all([
		expect(start()).rejects.toThrow('npm error ENOSPC'),
		expect(start()).rejects.toThrow('npm error ENOSPC'),
	]);
	await expect(start()).rejects.toThrow('npm error ENOSPC');
	expect(await readFile(join(root, 'calls'), 'utf8')).toBe('run\nrun\n');
});
