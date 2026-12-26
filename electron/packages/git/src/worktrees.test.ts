import { afterEach, expect, it } from 'vitest';
import { mkdtemp, mkdir, readFile, realpath, rm, writeFile, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ProcessCoordinator, SessionStore } from '@brigadir/persistence';
import { Worktrees, releaseForeignBranches, type WorktreeState } from './worktrees';
import { Snapshots, readSnapshots } from './snapshots';
import { gitText } from './command';
import { discoverScopes, worktreePaths } from './scopes';
const roots: string[] = [];
afterEach(async () => {
	for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});
async function repository(path: string) {
	await mkdir(path, { recursive: true });
	await gitText(path, ['init', '-b', 'main']);
	await gitText(path, ['config', 'user.name', 'Fixture']);
	await gitText(path, ['config', 'user.email', 'fixture@example.invalid']);
	await writeFile(join(path, 'package.json'), '{}\n');
	await gitText(path, ['add', '.']);
	await gitText(path, ['commit', '-m', 'Initial']);
}
async function setup() {
	const root = await mkdtemp(join(tmpdir(), 'brigadir-worktrees-'));
	roots.push(root);
	const repo = join(root, 'repo');
	await repository(repo);
	const store = await SessionStore.at(join(root, 'data')),
		project = await store.addProject(repo),
		task = await store.createTask(project.id, 'Isolated', 'claude'),
		processes = new ProcessCoordinator(resolve('apps/desktop/out/services/process-owner'));
	return { root, repo, store, task, trees: new Worktrees(store, processes) };
}
it('assembles root, submodule and ignored nested repo before setup, leaves the source index alone, and removes only managed copies', async () => {
	const { root, repo, store, task, trees } = await setup(),
		module = join(root, 'module');
	await repository(module);
	await gitText(repo, ['-c', 'protocol.file.allow=always', 'submodule', 'add', module, 'kit']);
	await writeFile(join(repo, '.gitignore'), 'apps/\n');
	await gitText(repo, ['add', '.']);
	await gitText(repo, ['commit', '-m', 'Submodule']);
	const nested = join(repo, 'apps/admin');
	await repository(nested);
	const before = await gitText(repo, ['status', '--porcelain=v1']),
		events: string[] = [];
	const state = await trees.prepare(
		task,
		{
			branch: 'brigadir/isolated',
			baseRef: 'main',
			setupCommand:
				'test -f kit/package.json && test -f apps/admin/package.json && echo ready > setup.txt',
		},
		(value) => {
			events.push(value.step);
		}
	);
	expect(state.state).toBe('ready');
	expect(state.repositories.map((item) => item.relativePath)).toEqual(['', 'kit', 'apps/admin']);
	expect(await readFile(join(state.root, 'setup.txt'), 'utf8')).toBe('ready\n');
	expect(events.indexOf('kit')).toBeLessThan(events.indexOf('apps/admin'));
	expect(events.lastIndexOf('apps/admin')).toBeLessThan(events.indexOf('setup'));
	expect(await gitText(repo, ['status', '--porcelain=v1'])).toBe(before);
	for (const entry of state.repositories)
		expect(await gitText(join(state.root, entry.relativePath), ['branch', '--show-current'])).toBe(
			'brigadir/isolated'
		);
	expect((await trees.prepare(task, { branch: state.branch, baseRef: state.baseRef })).state).toBe(
		'ready'
	);
	await store.updateTask(task, {
		launch: {
			isolation: 'worktree',
			branch: state.branch,
			baseRef: 'main',
			setupCommand: '',
			scopes: (await discoverScopes(repo)).map(({ id, name, kind }) => ({
				id,
				name,
				kind,
				selected: true,
			})),
		},
	});
	const snapshots = await Snapshots.open(store, task);
	await snapshots.capture('baseline');
	expect(snapshots.current.scopes.map((scope) => [scope.name, scope.kind])).toEqual([
		['.', 'root'],
		['apps/admin', 'nested'],
		['kit', 'submodule'],
	]);
	expect(snapshots.current.checkpoints[0]?.trees).toHaveLength(3);
	await trees.remove(task);
	expect(await trees.read(task)).toBeNull();
	await expect(readFile(join(state.root, 'setup.txt'))).rejects.toThrow();
	for (const entry of state.repositories) {
		expect(await worktreePaths(entry.source)).not.toContain(join(state.root, entry.relativePath));
		expect(
			await gitText(entry.source, ['show-ref', '--verify', `refs/heads/${state.branch}`])
		).toBeTruthy();
	}
	expect(await readFile(join(repo, 'package.json'), 'utf8')).toBe('{}\n');
	expect(await readFile(join(nested, 'package.json'), 'utf8')).toBe('{}\n');
}, 20000);
it('copies ignored .env files of every repo before setup, only when asked, and keeps tracked and existing ones (spec/git#worktree-env)', async () => {
	const { root, repo, store, task, trees } = await setup();
	await writeFile(join(repo, '.gitignore'), '.env*\n!.env.example\nnode_modules/\napps/\n');
	await writeFile(join(repo, '.env.example'), 'TRACKED=1\n');
	await gitText(repo, ['add', '.']);
	await gitText(repo, ['commit', '-m', 'Ignore env']);
	await writeFile(join(repo, '.env'), 'ROOT=1\n');
	await writeFile(join(repo, '.env.local'), 'LOCAL=1\n');
	await writeFile(join(repo, '.envrc'), 'use node\n');
	await mkdir(join(repo, 'web'), { recursive: true });
	await writeFile(join(repo, 'web/.env.development.local'), 'WEB=1\n');
	await mkdir(join(repo, 'node_modules/pkg'), { recursive: true });
	await writeFile(join(repo, 'node_modules/pkg/.env'), 'DEP=1\n');
	const secret = join(root, 'secret.env');
	await writeFile(secret, 'LINKED=1\n');
	await mkdir(join(repo, 'linked'));
	await symlink(secret, join(repo, 'linked/.env'));
	const nested = join(repo, 'apps/admin');
	await repository(nested);
	await writeFile(join(nested, '.gitignore'), '.env.local\n');
	await gitText(nested, ['add', '.']);
	await gitText(nested, ['commit', '-m', 'Ignore']);
	await writeFile(join(nested, '.env.local'), 'ADMIN=1\n');
	const state = await trees.prepare(task, {
		branch: 'brigadir/env',
		baseRef: 'main',
		copyEnvFiles: true,
		setupCommand: 'cat .env apps/admin/.env.local > setup.txt',
	});
	expect(await readFile(join(state.root, 'setup.txt'), 'utf8')).toBe('ROOT=1\nADMIN=1\n');
	for (const [path, text] of <[string, string][]>[
		['.env.local', 'LOCAL=1\n'],
		['.envrc', 'use node\n'],
		['web/.env.development.local', 'WEB=1\n'],
		['linked/.env', 'LINKED=1\n'],
		['.env.example', 'TRACKED=1\n'],
	])
		expect(await readFile(join(state.root, path), 'utf8')).toBe(text);
	await expect(readFile(join(state.root, 'node_modules/pkg/.env'))).rejects.toThrow();
	expect(await gitText(state.root, ['status', '--porcelain=v1'])).toBe('?? setup.txt');
	await writeFile(join(state.root, '.env'), 'EDITED=1\n');
	const { copyEnvFiles } = await import('./worktrees');
	expect(await copyEnvFiles(repo, state.root)).toEqual([]);
	expect(await readFile(join(state.root, '.env'), 'utf8')).toBe('EDITED=1\n');
	const other = await store.createTask(task.projectId, 'Plain', 'claude'),
		plain = await trees.prepare(other, { branch: 'brigadir/no-env', baseRef: 'main' });
	await expect(readFile(join(plain.root, '.env'))).rejects.toThrow();
}, 20000);
it('records setup failure with logs and retries on the same copies and branch', async () => {
	const { repo, store, task, trees } = await setup();
	await expect(
		trees.prepare(task, {
			branch: 'brigadir/retry',
			baseRef: 'main',
			setupCommand: 'echo setup-failed; exit 7',
		})
	).rejects.toThrow('Setup command failed (7)');
	const failed = (await trees.read(task))!;
	expect(failed.state).toBe('failed');
	expect(failed.repositories.every((repo) => repo.ready)).toBe(true);
	expect(await readFile(join(await store.taskDir(task), 'worktree-setup.log'), 'utf8')).toContain(
		'setup-failed'
	);
	const before = await worktreePaths(repo);
	const ready = await trees.prepare(task, {
		branch: failed.branch,
		baseRef: 'main',
		setupCommand: 'echo recovered > ready.txt',
	});
	expect(ready.root).toBe(failed.root);
	expect(await worktreePaths(repo)).toEqual(before);
	expect(await readFile(join(ready.root, 'ready.txt'), 'utf8')).toBe('recovered\n');
	await trees.remove(task);
});
it('validates options and future manifests without changing them, and does not adopt an existing branch or directory', async () => {
	const { repo, store, task, trees } = await setup();
	await expect(trees.prepare(task, { branch: 'bad..branch', baseRef: 'main' })).rejects.toThrow(
		'Invalid worktree options'
	);
	await expect(trees.prepare(task, { branch: 'main', baseRef: 'main' })).rejects.toThrow(
		'already exists'
	);
	const path = join(await store.taskDir(task), 'worktree.json'),
		future = '{"schemaVersion":8,"payload":"keep"}';
	await writeFile(path, future);
	await expect(trees.prepare(task, { branch: 'brigadir/test', baseRef: 'main' })).rejects.toThrow(
		'unsupported_schema'
	);
	await expect(trees.remove(task)).rejects.toThrow();
	expect(await readFile(path, 'utf8')).toBe(future);
	await rm(path);
	const destination = join(store.root, 'worktrees', task.projectId, task.id);
	await mkdir(destination, { recursive: true });
	await writeFile(join(destination, 'mine'), 'keep');
	await expect(trees.prepare(task, { branch: 'brigadir/test', baseRef: 'main' })).rejects.toThrow(
		'already exists without a manifest'
	);
	expect(await readFile(join(destination, 'mine'), 'utf8')).toBe('keep');
	expect(await worktreePaths(repo)).toEqual([await realpath(repo)]);
});
it('keeps a failed partial preparation retryable and refuses a linked destination on cleanup', async () => {
	const { root, repo, task, trees } = await setup();
	// A nested repo with no commit yet: neither the base nor its own default resolves (spec/tasks#sheet-base-ref).
	const nested = join(repo, 'nested');
	await mkdir(nested, { recursive: true });
	await gitText(nested, ['init', '-b', 'main']);
	await gitText(nested, ['config', 'user.name', 'Fixture']);
	await gitText(nested, ['config', 'user.email', 'fixture@example.invalid']);
	await expect(
		trees.prepare(task, { branch: 'brigadir/partial', baseRef: 'main' })
	).rejects.toThrow();
	const failed = (await trees.read(task))!;
	expect(failed.state).toBe('failed');
	expect(failed.repositories[0]!.ready).toBe(true);
	expect(failed.repositories[1]!.ready).toBe(false);
	await writeFile(join(nested, 'package.json'), '{}\n');
	await gitText(nested, ['add', '.']);
	await gitText(nested, ['commit', '-m', 'Initial']);
	expect(
		(await trees.prepare(task, { branch: failed.branch, baseRef: failed.baseRef })).state
	).toBe('ready');
	const external = join(root, 'external');
	await mkdir(external);
	await writeFile(join(external, 'keep'), 'keep');
	// An unexpected link must stop cleanup rather than following it into another directory.
	const destination = join(failed.root, 'nested');
	await gitText(nested, ['worktree', 'remove', '--force', destination]);
	await symlink(external, destination);
	await expect(trees.remove(task)).rejects.toThrow('unsafe_path');
	expect(await readFile(join(external, 'keep'), 'utf8')).toBe('keep');
	await rm(destination);
	await trees.remove(task);
});
it('cancels the supervised setup before retrying the same worktree', async () => {
	const { store, task, trees } = await setup(),
		controller = new AbortController();
	const result = trees.prepare(
		task,
		{
			branch: 'brigadir/cancel',
			baseRef: 'main',
			setupCommand: 'echo started > started; sleep 30',
		},
		() => {},
		controller.signal
	);
	const rejected = expect(result).rejects.toThrow('Setup command failed (125)');
	await expect
		.poll(async () => {
			const state = await trees.read(task);
			return state ? readFile(join(state.root, 'started'), 'utf8').catch(() => null) : null;
		})
		.toBe('started\n');
	controller.abort();
	await rejected;
	const state = (await trees.read(task))!;
	expect(state.state).toBe('failed');
	const processes = new ProcessCoordinator(resolve('apps/desktop/out/services/process-owner'));
	expect(await processes.identity(state.setupOwner!.pid)).toBeNull();
	expect(
		(
			await trees.prepare(task, {
				branch: state.branch,
				baseRef: state.baseRef,
				setupCommand: 'echo resumed',
			})
		).state
	).toBe('ready');
	await trees.remove(task);
});
it('fetches the requested origin base rather than copying the current branch or index', async () => {
	const { root, repo, task, trees } = await setup(),
		remote = join(root, 'remote.git');
	await gitText(root, ['clone', '--bare', repo, remote]);
	await gitText(repo, ['remote', 'add', 'origin', remote]);
	await gitText(repo, ['checkout', '-b', 'author-work']);
	await writeFile(join(repo, 'only-author.txt'), 'author');
	await gitText(repo, ['add', '.']);
	await gitText(repo, ['commit', '-m', 'Author branch']);
	await writeFile(join(repo, 'staged.txt'), 'staged');
	await gitText(repo, ['add', 'staged.txt']);
	const index = await gitText(repo, ['diff', '--cached']);
	const state = await trees.prepare(task, {
		branch: 'brigadir/from-origin',
		baseRef: 'origin/main',
	});
	await expect(readFile(join(state.root, 'only-author.txt'))).rejects.toThrow();
	await expect(readFile(join(state.root, 'staged.txt'))).rejects.toThrow();
	expect(await gitText(repo, ['branch', '--show-current'])).toBe('author-work');
	expect(await gitText(repo, ['diff', '--cached'])).toBe(index);
	await trees.remove(task);
});
it('starts a repo outside the task at its own HEAD with no fetch, where without ownHead it starts from its own default (spec/tasks#worktree-preparation)', async () => {
	const { root, repo, store, task, trees } = await setup();
	await writeFile(join(repo, '.gitignore'), 'apps/\n');
	await gitText(repo, ['add', '.']);
	await gitText(repo, ['commit', '-m', 'Ignore apps']);
	await gitText(root, ['clone', '--bare', repo, join(root, 'remote.git')]);
	await gitText(repo, ['remote', 'add', 'origin', join(root, 'remote.git')]);
	// A nested repo on `master` whose origin has no `main`, with a local commit origin lacks.
	const couriers = join(repo, 'apps/couriers'),
		couriersOrigin = join(root, 'couriers.git');
	await repository(couriers);
	await gitText(couriers, ['branch', '-m', 'master']);
	await gitText(root, ['clone', '--bare', couriers, couriersOrigin]);
	await gitText(couriers, ['remote', 'add', 'origin', couriersOrigin]);
	await gitText(couriers, ['fetch', '--quiet', 'origin']);
	const pushed = await gitText(couriers, ['rev-parse', 'origin/master']);
	await writeFile(join(couriers, 'local.txt'), 'not pushed\n');
	await gitText(couriers, ['add', '.']);
	await gitText(couriers, ['commit', '-m', 'Local only']);
	const head = await gitText(couriers, ['rev-parse', 'HEAD']),
		nested = (await discoverScopes(await realpath(repo))).find(
			(scope) => scope.name === 'apps/couriers'
		)!;
	// An unreachable origin: any fetch there would fail the preparation.
	await gitText(couriers, ['remote', 'set-url', 'origin', join(root, 'missing.git')]);
	const outside = await trees.prepare(task, {
		branch: 'brigadir/outside',
		baseRef: 'origin/main',
		ownHead: [nested.id],
	});
	expect(outside.state).toBe('ready');
	expect(outside.repositories.map((item) => [item.relativePath, item.ready])).toEqual([
		['', true],
		['apps/couriers', true],
	]);
	const copy = join(outside.root, 'apps/couriers');
	expect(await gitText(copy, ['branch', '--show-current'])).toBe('brigadir/outside');
	expect(await gitText(copy, ['rev-parse', 'HEAD'])).toBe(head);
	expect(await readFile(join(copy, 'local.txt'), 'utf8')).toBe('not pushed\n');
	expect(await gitText(couriers, ['rev-parse', 'brigadir/outside'])).toBe(head);
	await trees.remove(task);
	// The same repo in the task, without ownHead: its own default, origin/master, without the local commit.
	await gitText(couriers, ['remote', 'set-url', 'origin', couriersOrigin]);
	const other = await store.createTask(task.projectId, 'In the task', 'claude'),
		inside = await trees.prepare(other, { branch: 'brigadir/inside', baseRef: 'origin/main' });
	expect(inside.state).toBe('ready');
	const insideCopy = join(inside.root, 'apps/couriers');
	expect(await gitText(insideCopy, ['rev-parse', 'HEAD'])).toBe(pushed);
	await expect(readFile(join(insideCopy, 'local.txt'))).rejects.toThrow();
	await trees.remove(other);
}, 20000);
it('starts a submodule outside the task at the commit its parent copy records, or at its own HEAD when that commit is missing (spec/tasks#worktree-preparation)', async () => {
	const { root, repo, store, task, trees } = await setup(),
		module = join(root, 'module');
	await repository(module);
	await gitText(repo, ['-c', 'protocol.file.allow=always', 'submodule', 'add', module, 'skills']);
	await gitText(repo, ['commit', '-m', 'Submodule']);
	const skills = join(repo, 'skills'),
		recorded = await gitText(repo, ['rev-parse', 'HEAD:skills']);
	// The submodule checkout has moved on past the commit the root records.
	await gitText(skills, ['config', 'user.name', 'Fixture']);
	await gitText(skills, ['config', 'user.email', 'fixture@example.invalid']);
	await writeFile(join(skills, 'later.txt'), 'later\n');
	await gitText(skills, ['add', '.']);
	await gitText(skills, ['commit', '-m', 'Later']);
	const head = await gitText(skills, ['rev-parse', 'HEAD']);
	expect(head).not.toBe(recorded);
	const skillsId = (await discoverScopes(await realpath(repo))).find(
		(scope) => scope.name === 'skills'
	)!.id;
	const state = await trees.prepare(task, {
		branch: 'brigadir/skills',
		baseRef: 'main',
		ownHead: [skillsId],
	});
	expect(state.repositories.map((item) => [item.relativePath, item.ready])).toEqual([
		['', true],
		['skills', true],
	]);
	expect(await gitText(join(state.root, 'skills'), ['rev-parse', 'HEAD'])).toBe(recorded);
	expect(await gitText(join(state.root, 'skills'), ['branch', '--show-current'])).toBe(
		'brigadir/skills'
	);
	expect(await gitText(state.root, ['status', '--porcelain'])).toBe('');
	await trees.remove(task);
	// A gitlink to a commit the submodule does not have: its own HEAD instead.
	const missing = 'deadbeef'.repeat(5);
	await gitText(repo, ['update-index', '--cacheinfo', `160000,${missing},skills`]);
	await gitText(repo, ['commit', '-m', 'Unknown gitlink']);
	const other = await store.createTask(task.projectId, 'Fallback', 'claude'),
		fallback = await trees.prepare(other, {
			branch: 'brigadir/skills-fallback',
			baseRef: 'main',
			ownHead: [skillsId],
		});
	expect(fallback.state).toBe('ready');
	expect(await gitText(join(fallback.root, 'skills'), ['rev-parse', 'HEAD'])).toBe(head);
	await trees.remove(other);
}, 20000);
it('copies a repo outside the task as context but never lets it veto: an unavailable one or one holding the branch stays out (spec/tasks#worktree-preparation)', async () => {
	const { repo, task, trees } = await setup();
	await writeFile(join(repo, '.gitignore'), 'apps/\n');
	await gitText(repo, ['add', '.']);
	await gitText(repo, ['commit', '-m', 'Ignore apps']);
	for (const name of ['admin', 'context', 'held']) await repository(join(repo, 'apps', name));
	const found = await discoverScopes(await realpath(repo)),
		id = (name: string) => found.find((scope) => scope.name === name)!.id,
		options = {
			branch: 'brigadir/held',
			baseRef: 'main',
			scopeIds: [id('apps/admin')],
			ownHead: ['0000000000000000', id('apps/context'), id('apps/held')],
		};
	await gitText(join(repo, 'apps/admin'), ['branch', 'brigadir/held']);
	await gitText(join(repo, 'apps/held'), ['branch', 'brigadir/held']);
	// A selected repo holding the branch still refuses the launch.
	await expect(trees.prepare(task, options)).rejects.toThrow('Branch already exists in apps/admin');
	expect(await trees.read(task)).toBeNull();
	await gitText(join(repo, 'apps/admin'), ['branch', '-D', 'brigadir/held']);
	const state = await trees.prepare(task, options);
	expect(state.state).toBe('ready');
	expect(state.repositories.map((item) => item.relativePath)).toEqual([
		'',
		'apps/admin',
		'apps/context',
	]);
	expect(await readFile(join(state.root, 'apps/context/package.json'), 'utf8')).toBe('{}\n');
	await expect(readFile(join(state.root, 'apps/held/package.json'))).rejects.toThrow();
	expect(await worktreePaths(join(repo, 'apps/held'))).toEqual([
		await realpath(join(repo, 'apps/held')),
	]);
	await trees.remove(task);
}, 20000);
it('leaves out a repo outside the task whose copy fails and goes on (spec/tasks#worktree-preparation)', async () => {
	const { repo, task, trees } = await setup();
	await writeFile(join(repo, '.gitignore'), 'apps/\n');
	await gitText(repo, ['add', '.']);
	await gitText(repo, ['commit', '-m', 'Ignore apps']);
	await repository(join(repo, 'apps/context'));
	// No commit: its HEAD is unborn, so it has nothing to copy.
	await mkdir(join(repo, 'apps/empty'), { recursive: true });
	await gitText(join(repo, 'apps/empty'), ['init', '-b', 'main']);
	const found = await discoverScopes(await realpath(repo)),
		empty = found.find((scope) => scope.name === 'apps/empty'),
		context = found.find((scope) => scope.name === 'apps/context')!;
	expect(empty).toBeDefined();
	const state = await trees.prepare(task, {
		branch: 'brigadir/unborn',
		baseRef: 'main',
		scopeIds: [],
		ownHead: [empty!.id, context.id],
	});
	expect(state.state).toBe('ready');
	expect(state.repositories.map((item) => item.relativePath)).toEqual(['', 'apps/context']);
	expect((await trees.read(task))!.repositories.map((item) => item.relativePath)).toEqual([
		'',
		'apps/context',
	]);
	await trees.remove(task);
}, 20000);
it('fetches the base without recursing into submodules, so an unreachable submodule origin does not fail the root (spec/tasks#worktree-preparation)', async () => {
	const { root, repo, task, trees } = await setup(),
		module = join(root, 'module'),
		remote = join(root, 'remote.git');
	await repository(module);
	await gitText(repo, ['-c', 'protocol.file.allow=always', 'submodule', 'add', module, 'skills']);
	await gitText(repo, ['commit', '-m', 'Submodule']);
	await gitText(root, ['clone', '--bare', repo, remote]);
	await gitText(repo, ['remote', 'add', 'origin', remote]);
	await gitText(repo, ['fetch', '--quiet', 'origin']);
	// origin/main moves skills to a commit the local submodule has never fetched.
	await writeFile(join(module, 'later.txt'), 'later\n');
	await gitText(module, ['add', '.']);
	await gitText(module, ['commit', '-m', 'Later']);
	const later = await gitText(module, ['rev-parse', 'HEAD']);
	await gitText(repo, ['update-index', '--cacheinfo', `160000,${later},skills`]);
	await gitText(repo, ['commit', '-m', 'Bump skills']);
	const bumped = await gitText(repo, ['rev-parse', 'HEAD']);
	await gitText(repo, ['push', '--quiet', remote, 'HEAD:main']);
	await gitText(repo, ['reset', '--quiet', '--hard', 'HEAD~1']);
	const skills = join(repo, 'skills'),
		head = await gitText(skills, ['rev-parse', 'HEAD']);
	// A default fetch would also fetch skills from here and fail with `Errors during submodule fetch`.
	await gitText(skills, ['remote', 'set-url', 'origin', join(root, 'missing.git')]);
	const skillsId = (await discoverScopes(await realpath(repo))).find(
		(scope) => scope.name === 'skills'
	)!.id;
	const state = await trees.prepare(task, {
		branch: 'brigadir/no-recurse',
		baseRef: 'origin/main',
		ownHead: [skillsId],
	});
	expect(state.state).toBe('ready');
	expect(await gitText(state.root, ['rev-parse', 'HEAD'])).toBe(bumped);
	// The recorded commit is not in the submodule: its own HEAD.
	expect(await gitText(join(state.root, 'skills'), ['rev-parse', 'HEAD'])).toBe(head);
	await trees.remove(task);
}, 20000);
it('trusts a released branch only in the repos whose copies held it: a repo outside the task with its own branch of that name stays out after removal (spec/tasks#worktree-preparation)', async () => {
	const { repo, store, task, trees } = await setup();
	await writeFile(join(repo, '.gitignore'), 'apps/\n');
	await gitText(repo, ['add', '.']);
	await gitText(repo, ['commit', '-m', 'Ignore apps']);
	const held = join(repo, 'apps/held');
	await repository(held);
	await gitText(held, ['branch', 'brigadir/released']);
	await writeFile(join(held, 'later.txt'), 'later\n');
	await gitText(held, ['add', '.']);
	await gitText(held, ['commit', '-m', 'Later']);
	const original = await gitText(held, ['rev-parse', 'brigadir/released']),
		heldId = (await discoverScopes(await realpath(repo))).find(
			(scope) => scope.name === 'apps/held'
		)!.id,
		options = { branch: 'brigadir/released', baseRef: 'main', scopeIds: [], ownHead: [heldId] };
	const first = await trees.prepare(task, options);
	expect(first.repositories.map((item) => item.relativePath)).toEqual(['']);
	await trees.remove(task);
	const marker = JSON.parse(
		await readFile(join(await store.taskDir(task), 'worktree-released.json'), 'utf8')
	);
	expect(marker).toMatchObject({ branch: 'brigadir/released', sources: [await realpath(repo)] });
	const second = await trees.prepare(task, options);
	expect(second.state).toBe('ready');
	expect(second.repositories.map((item) => item.relativePath)).toEqual(['']);
	expect(await gitText(held, ['rev-parse', 'brigadir/released'])).toBe(original);
	expect(await worktreePaths(held)).toEqual([await realpath(held)]);
	await trees.remove(task);
}, 20000);
it('ignores a failed .env copy into a repo outside the task but fails on the same error in a selected repo (spec/tasks#worktree-preparation)', async () => {
	const { repo, store, task, trees } = await setup();
	await writeFile(join(repo, '.gitignore'), 'apps/\n');
	await gitText(repo, ['add', '.']);
	await gitText(repo, ['commit', '-m', 'Ignore apps']);
	const context = join(repo, 'apps/context');
	await repository(context);
	await writeFile(join(context, '.gitignore'), '.env*\n');
	await writeFile(join(context, 'sub'), 'a tracked file\n');
	await gitText(context, ['add', '.']);
	await gitText(context, ['commit', '-m', 'Tracked sub']);
	// In the source `sub` is now a folder with an ignored .env; the copy has the tracked file `sub`, so the .env cannot land there.
	await rm(join(context, 'sub'));
	await mkdir(join(context, 'sub'));
	await writeFile(join(context, 'sub/.env'), 'SECRET=1\n');
	const contextId = (await discoverScopes(await realpath(repo))).find(
		(scope) => scope.name === 'apps/context'
	)!.id;
	const outside = await trees.prepare(task, {
		branch: 'brigadir/env-outside',
		baseRef: 'main',
		copyEnvFiles: true,
		scopeIds: [],
		ownHead: [contextId],
	});
	expect(outside.state).toBe('ready');
	expect(outside.repositories.map((item) => item.relativePath)).toEqual(['', 'apps/context']);
	await trees.remove(task);
	const selected = await store.createTask(task.projectId, 'Selected', 'claude');
	await expect(
		trees.prepare(selected, {
			branch: 'brigadir/env-selected',
			baseRef: 'main',
			copyEnvFiles: true,
			scopeIds: [contextId],
			ownHead: [],
		})
	).rejects.toThrow();
	expect(await trees.read(selected)).toMatchObject({ state: 'failed', step: 'env' });
	await trees.remove(selected);
}, 20000);
it('takes its branch back after removing copies made before their ready flag reached disk (spec/tasks#delete-task)', async () => {
	const { repo, store, task, trees } = await setup();
	await writeFile(join(repo, '.gitignore'), 'apps/\n');
	await gitText(repo, ['add', '.']);
	await gitText(repo, ['commit', '-m', 'Ignore apps']);
	const admin = join(repo, 'apps/admin');
	await repository(admin);
	const adminId = (await discoverScopes(await realpath(repo))).find(
			(scope) => scope.name === 'apps/admin'
		)!.id,
		options = { branch: 'brigadir/crashed', baseRef: 'main', scopeIds: [adminId] };
	expect((await trees.prepare(task, options)).state).toBe('ready');
	// A crash right after `worktree add`: the copies exist on the task branch, the manifest still says not ready.
	const file = join(await store.taskDir(task), 'worktree.json'),
		manifest = JSON.parse(await readFile(file, 'utf8')) as WorktreeState;
	manifest.state = 'preparing';
	for (const item of manifest.repositories) item.ready = false;
	await writeFile(file, JSON.stringify(manifest));
	await trees.remove(task);
	const marker = JSON.parse(
		await readFile(join(await store.taskDir(task), 'worktree-released.json'), 'utf8')
	);
	expect(marker.branch).toBe('brigadir/crashed');
	expect([...marker.sources].sort()).toEqual([await realpath(admin), await realpath(repo)].sort());
	const again = await trees.prepare(task, options);
	expect(again.state).toBe('ready');
	expect(again.repositories.map((item) => item.relativePath)).toEqual(['', 'apps/admin']);
	await trees.remove(task);
}, 20000);
it('counts uncommitted files per repo without the submodule echo and prepares again on its own released branch (spec/tasks#delete-task)', async () => {
	const { root, repo, store, task, trees } = await setup(),
		module = join(root, 'module');
	await repository(module);
	await gitText(repo, ['-c', 'protocol.file.allow=always', 'submodule', 'add', module, 'kit']);
	await gitText(repo, ['commit', '-m', 'Submodule']);
	expect(await trees.uncommitted(task)).toBeNull();
	const state = await trees.prepare(task, { branch: 'brigadir/released', baseRef: 'main' });
	expect(await trees.uncommitted(task)).toBe(0);
	await writeFile(join(state.root, 'package.json'), '{"changed":true}\n');
	await mkdir(join(state.root, 'new'));
	await writeFile(join(state.root, 'new/a.txt'), 'a');
	await writeFile(join(state.root, 'new/b.txt'), 'b');
	await writeFile(join(state.root, 'kit/package.json'), '{"kit":true}\n');
	expect(await trees.uncommitted(task)).toBe(4);
	await trees.remove(task);
	expect(await trees.uncommitted(task)).toBeNull();
	// The task's own branch is taken again; a branch it never owned is still refused.
	expect((await trees.prepare(task, { branch: 'brigadir/released', baseRef: 'main' })).state).toBe(
		'ready'
	);
	await trees.remove(task);
	await gitText(repo, ['branch', 'brigadir/foreign']);
	await expect(
		trees.prepare(task, { branch: 'brigadir/foreign', baseRef: 'main' })
	).rejects.toThrow('already exists');
	await store.task(task);
}, 20000);
it("lets go of a foreign branch checked out in a task copy and keeps its files, but leaves the task's own branch (spec/tasks#foreign-branch-release)", async () => {
	const base = await mkdtemp(join(tmpdir(), 'brigadir-release-'));
	roots.push(base);
	const repo = join(base, 'repo'),
		root = join(base, 'copy');
	await repository(repo);
	await gitText(repo, ['switch', '-q', '-c', 'stage']);
	await writeFile(join(repo, 'stage.txt'), 'stage\n');
	await gitText(repo, ['add', '.']);
	await gitText(repo, ['commit', '-m', 'Stage']);
	await gitText(repo, ['switch', '-q', 'main']);
	await gitText(repo, ['worktree', 'add', '-q', '-b', 'brigadir/task', root, 'main']);
	const state: WorktreeState = {
		schemaVersion: 1,
		branch: 'brigadir/task',
		baseRef: 'main',
		root,
		repositories: [{ source: repo, relativePath: '', kind: 'root', ready: true }],
		setupCommand: '',
		state: 'ready',
		step: 'ready',
	};
	// On its own branch: nothing to let go.
	expect(await releaseForeignBranches(state)).toEqual([]);
	expect(await gitText(root, ['branch', '--show-current'])).toBe('brigadir/task');
	// The copy is moved to `stage` and edited; the source cannot take `stage` while the copy holds it.
	await gitText(root, ['switch', '-q', 'stage']);
	await writeFile(join(root, 'stage.txt'), 'edited\n');
	await expect(gitText(repo, ['switch', '-q', 'stage'])).rejects.toThrow();
	const stageCommit = await gitText(repo, ['rev-parse', 'stage']);
	expect(await releaseForeignBranches(state)).toEqual(['stage']);
	expect(await gitText(root, ['branch', '--show-current'])).toBe('');
	expect(await gitText(root, ['rev-parse', 'HEAD'])).toBe(stageCommit);
	expect(await readFile(join(root, 'stage.txt'), 'utf8')).toBe('edited\n');
	expect(await gitText(root, ['status', '--porcelain=v1'])).toContain('stage.txt');
	await gitText(repo, ['switch', '-q', 'stage']);
	expect(await gitText(repo, ['branch', '--show-current'])).toBe('stage');
});
// spec/tasks#sheet-base-ref: in a monorepo the one base name is tried in every root during preparation.
async function commitFile(path: string, name: string) {
	await writeFile(join(path, name), `${name}\n`);
	await gitText(path, ['add', '.']);
	await gitText(path, ['commit', '-m', name]);
	return gitText(path, ['rev-parse', 'HEAD']);
}
/** A bare `origin` with every branch of the repo, fetched; no `origin/HEAD` unless a test sets it. */
async function withOrigin(path: string, remote: string) {
	await gitText(path, ['clone', '--bare', '--quiet', path, remote]);
	await gitText(path, ['remote', 'add', 'origin', remote]);
	await gitText(path, ['fetch', '--quiet', 'origin']);
}
const head = (path: string) => gitText(path, ['rev-parse', 'HEAD']);
/** The project root with `origin/main` behind its own checkout, and an ignored nested repo `apps/couriers` on `main`. */
async function couriersMonorepo() {
	const context = await setup();
	await writeFile(join(context.repo, '.gitignore'), 'apps/\n');
	await gitText(context.repo, ['add', '.']);
	await gitText(context.repo, ['commit', '-m', 'Ignore apps']);
	await withOrigin(context.repo, join(context.root, 'repo.git'));
	await commitFile(context.repo, 'root-local.txt');
	const couriers = join(context.repo, 'apps/couriers');
	await repository(couriers);
	return { ...context, couriers };
}
it('starts a nested root whose origin has only master from its own default while the project starts from origin/main (spec/tasks#sheet-base-ref)', async () => {
	const { root, repo, couriers, task, trees } = await couriersMonorepo();
	await gitText(couriers, ['branch', '-m', 'master']);
	await withOrigin(couriers, join(root, 'couriers.git'));
	await commitFile(couriers, 'couriers-local.txt');
	const state = await trees.prepare(task, { branch: 'brigadir/fallback', baseRef: 'origin/main' });
	expect(state.state).toBe('ready');
	expect(state.repositories.map((item) => item.relativePath)).toEqual(['', 'apps/couriers']);
	expect(await head(state.root)).toBe(
		await gitText(repo, ['rev-parse', 'refs/remotes/origin/main'])
	);
	expect(await head(state.root)).not.toBe(await head(repo));
	const copy = join(state.root, 'apps/couriers');
	expect(await head(copy)).toBe(
		await gitText(couriers, ['rev-parse', 'refs/remotes/origin/master'])
	);
	await expect(readFile(join(copy, 'couriers-local.txt'))).rejects.toThrow();
	expect(await gitText(copy, ['branch', '--show-current'])).toBe('brigadir/fallback');
	await trees.remove(task);
}, 20000);
it('fails the preparation when the project root itself lacks the base, even when a nested root has it (spec/tasks#sheet-base-ref)', async () => {
	const { root, store, couriers, task, trees } = await couriersMonorepo();
	await gitText(couriers, ['branch', 'release']);
	await withOrigin(couriers, join(root, 'couriers.git'));
	await expect(
		trees.prepare(task, { branch: 'brigadir/no-release', baseRef: 'origin/release' })
	).rejects.toThrow();
	const failed = (await trees.read(task))!;
	expect(failed.state).toBe('failed');
	expect(failed.repositories.map((item) => item.ready)).toEqual([false, false]);
	// A local base name the root lacks fails the same way: no silent fallback for the project's own repo.
	const local = await store.createTask(task.projectId, 'Local base', 'claude');
	await expect(
		trees.prepare(local, { branch: 'brigadir/no-local', baseRef: 'release' })
	).rejects.toThrow();
	expect((await trees.read(local))!.state).toBe('failed');
}, 20000);
it('keeps the named base in a nested root that has it rather than its own default (spec/tasks#sheet-base-ref)', async () => {
	const { root, couriers, task, trees } = await couriersMonorepo();
	await gitText(couriers, ['branch', 'master']);
	const main = await commitFile(couriers, 'couriers-main.txt');
	await withOrigin(couriers, join(root, 'couriers.git'));
	// The couriers' own default is master: origin/HEAD points there.
	await gitText(couriers, ['remote', 'set-head', 'origin', 'master']);
	await gitText(couriers, ['checkout', '-q', 'master']);
	await commitFile(couriers, 'couriers-local.txt');
	const state = await trees.prepare(task, { branch: 'brigadir/keep', baseRef: 'origin/main' });
	expect(state.state).toBe('ready');
	const copy = join(state.root, 'apps/couriers');
	expect(await head(copy)).toBe(main);
	expect(await readFile(join(copy, 'couriers-main.txt'), 'utf8')).toBe('couriers-main.txt\n');
	await trees.remove(task);
}, 20000);
it('starts a nested root from its local branch of the base name when only its remote lacks it (spec/tasks#sheet-base-ref)', async () => {
	// «whose remote and local refs lack that branch» falls back; this root has `main` locally, its origin only `master`.
	const { root, couriers, task, trees } = await couriersMonorepo();
	await gitText(couriers, ['branch', 'master']);
	const remote = join(root, 'couriers.git');
	await gitText(root, ['init', '--bare', '--quiet', '-b', 'master', remote]);
	await gitText(couriers, ['remote', 'add', 'origin', remote]);
	await gitText(couriers, ['push', '--quiet', 'origin', 'master']);
	await gitText(couriers, ['fetch', '--quiet', 'origin']);
	const main = await commitFile(couriers, 'couriers-main.txt');
	await gitText(couriers, ['checkout', '-q', '-b', 'work']);
	await commitFile(couriers, 'couriers-work.txt');
	const state = await trees.prepare(task, { branch: 'brigadir/local', baseRef: 'origin/main' });
	expect(state.state).toBe('ready');
	expect(await head(join(state.root, 'apps/couriers'))).toBe(main);
	await trees.remove(task);
}, 20000);
it('starts a repo without the PR ref from its HEAD and the PR repo from the ref (spec/pull-requests-and-ci#review-with-agent)', async () => {
	const { repo, couriers, task, trees } = await couriersMonorepo();
	await gitText(couriers, ['checkout', '-q', '-b', 'pr']);
	const pr = await commitFile(couriers, 'couriers-pr.txt');
	await gitText(couriers, ['update-ref', 'refs/brigadir-v2/pr/7', pr]);
	await gitText(couriers, ['checkout', '-q', 'main']);
	await gitText(couriers, ['branch', '-D', 'pr']);
	const state = await trees.prepare(task, {
		branch: 'brigadir/review-7',
		baseRef: 'refs/brigadir-v2/pr/7',
	});
	expect(state.state).toBe('ready');
	// The project root has no PR ref: its own HEAD, not its default `origin/main`.
	expect(await head(state.root)).toBe(await head(repo));
	expect(await head(join(state.root, 'apps/couriers'))).toBe(pr);
	await trees.remove(task);
}, 20000);
it('puts the files of a saved snapshot over the start commits, once, and leaves submodules and nested repos in place (spec/tasks#relay-message)', async () => {
	const { root, repo, store, task, trees } = await setup(),
		module = join(root, 'module');
	await repository(module);
	await writeFile(join(repo, '.gitignore'), 'apps/\n');
	await writeFile(join(repo, 'gone.txt'), 'here\n');
	await gitText(repo, ['-c', 'protocol.file.allow=always', 'submodule', 'add', module, 'kit']);
	await gitText(repo, ['add', '.']);
	await gitText(repo, ['commit', '-m', 'Submodule']);
	const nested = join(repo, 'apps/admin');
	await repository(nested);
	const paths = { '': repo, kit: join(repo, 'kit'), 'apps/admin': nested };
	for (const path of Object.values(paths)) {
		await writeFile(join(path, 'package.json'), '{"then":true}\n');
		await writeFile(join(path, 'made.txt'), 'made\n');
	}
	await rm(join(repo, 'gone.txt'));
	const starts: Record<string, string> = {},
		files: Record<string, string> = {},
		snapshots = await Snapshots.open(store, task),
		saved = (await snapshots.capture('baseline'))!,
		{ scopes } = (await readSnapshots(store, task))!;
	for (const [path, folder] of Object.entries(paths)) {
		const at = await realpath(folder),
			scope = scopes.find((item) => item.path === at)!;
		starts[path] = await gitText(folder, ['rev-parse', 'HEAD']);
		files[path] = saved.trees.find((item) => item.scopeId === scope.id)!.tree;
	}
	await writeFile(join(repo, 'later.txt'), 'later\n');
	await gitText(repo, ['add', 'later.txt']);
	await gitText(repo, ['commit', '-m', 'Later']);
	const options = { branch: 'brigadir/then', baseRef: 'main', starts, files };
	const state = await trees.prepare(task, options);
	expect(state.repositories.map((item) => item.relativePath)).toEqual(['', 'kit', 'apps/admin']);
	for (const [path] of Object.entries(paths)) {
		const copy = join(state.root, path);
		expect(await gitText(copy, ['rev-parse', 'HEAD'])).toBe(starts[path]);
		expect(await readFile(join(copy, 'package.json'), 'utf8')).toBe('{"then":true}\n');
		expect(await readFile(join(copy, 'made.txt'), 'utf8')).toBe('made\n');
	}
	const status = await gitText(state.root, ['status', '--porcelain', '--ignore-submodules=all']);
	expect(status.split('\n').map((line) => line.trim())).toEqual([
		'D gone.txt',
		'M package.json',
		'?? made.txt',
	]);
	// What was done in the folder since stays on another try.
	await writeFile(join(state.root, 'made.txt'), 'changed\n');
	await trees.prepare(task, options);
	expect(await readFile(join(state.root, 'made.txt'), 'utf8')).toBe('changed\n');
}, 20000);
