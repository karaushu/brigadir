import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron as electron, expect, test } from '@playwright/test';
import { taskPage } from './new-task';

/** spec/team: two agents in processes of their own agree on a plan with the person's word, and the writer starts with it. */
test('two agents agree on a plan and the writer starts with it', async () => {
	const desktop = resolve('apps/desktop'),
		executablePath = createRequire(join(desktop, 'package.json'))('electron') as string,
		root = await mkdtemp(join(tmpdir(), 'brigadir-team-')),
		repo = join(root, 'repository'),
		data = join(root, 'data'),
		project = join(data, 'projects/project');
	await mkdir(repo);
	const git = (...args: string[]) =>
		execFileSync('git', ['-c', 'user.name=F', '-c', 'user.email=f@e.invalid', ...args], {
			cwd: repo,
		});
	git('init', '-q', '-b', 'main');
	git('commit', '-q', '--allow-empty', '-m', 'Start');
	await mkdir(join(project, 'tasks'), { recursive: true });
	await writeFile(
		join(project, 'project.json'),
		JSON.stringify({ schemaVersion: 1, project: { id: 'project', name: 'repository', path: repo } })
	);
	await writeFile(
		join(data, 'settings.json'),
		JSON.stringify({ schemaVersion: 1, settings: { appearance: 'light', language: 'en' } })
	);
	const env: Record<string, string> = {
		...(process.env as Record<string, string>),
		BRIGADIR_DATA_DIR: data,
		BRIGADIR_TEST_AGENT: resolve('packages/transport/fixtures/agent.mjs'),
		BRIGADIR_TEST_TEAM: resolve('packages/transport/fixtures/team-agent.mjs'),
	};
	delete env.ELECTRON_RUN_AS_NODE;
	const app = await electron.launch({
		executablePath,
		args: [desktop, `--user-data-dir=${join(root, 'profile')}`],
		env,
	});
	try {
		const page = await app.firstWindow();
		await page.getByRole('button', { name: 'New task · repository', exact: true }).click();
		const sheet = taskPage(page);
		await sheet.getByRole('textbox', { name: 'Message', exact: true }).click();
		await page.keyboard.type('Push many repos from one window');
		await sheet.locator('[data-add-agent]').click();
		await page.locator('[data-team-add]').getByRole('button', { name: 'Add', exact: true }).click();
		await expect(sheet.locator('[data-team-pick]')).toHaveCount(1);
		await sheet.getByRole('button', { name: 'Start', exact: true }).click();
		const decision = page.locator('[data-team-decision]');
		await expect(decision).toBeVisible({ timeout: 30_000 });
		await decision.getByRole('button', { name: 'Pull first, then push' }).click();
		await expect(page.locator('[data-team-talk=agreed]')).toBeVisible({ timeout: 30_000 });
		const [id] = await readdir(join(project, 'tasks'));
		await expect
			.poll(
				async () =>
					(await readFile(join(project, 'tasks', id!, 'events.jsonl'), 'utf8').catch(() => ''))
						.split('\n')
						.filter((line) => line.includes('turn.started')),
				{ timeout: 15_000 }
			)
			.toEqual([expect.stringContaining('Shared plan')]);
	} finally {
		await app.close();
	}
});
