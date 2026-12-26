import { _electron as electron, expect, test } from '@playwright/test';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';
const desktop = resolve('apps/desktop'),
	executablePath = createRequire(join(desktop, 'package.json'))('electron') as string,
	env = Object.fromEntries(
		Object.entries(process.env).filter(
			(entry): entry is [string, string] =>
				typeof entry[1] === 'string' && entry[0] !== 'ELECTRON_RUN_AS_NODE'
		)
	);
// spec/tasks#hand-over: real hosts — the old one stops, the next one starts a new session of the other agent in the same journal.
test('a task cut by the limit goes on with another agent in the same chat @area:tasks', async ({}, info) => {
	test.setTimeout(60000);
	const root = await mkdtemp(join(tmpdir(), 'brigadir-hand-over-ui-')),
		repo = join(root, 'repo'),
		data = join(root, 'data'),
		dir = join(data, 'projects/project/tasks/task'),
		key = { projectId: 'project', id: 'task' };
	await mkdir(repo);
	await mkdir(dir, { recursive: true });
	await writeFile(
		join(dir, 'task.json'),
		JSON.stringify({
			schemaVersion: 1,
			task: { ...key, title: 'Payments', status: 'done', provider: 'claude' },
		})
	);
	await writeFile(
		join(dir, '../../project.json'),
		JSON.stringify({ schemaVersion: 1, project: { id: 'project', name: 'repo', path: repo } })
	);
	await writeFile(
		join(data, 'settings.json'),
		JSON.stringify({ schemaVersion: 1, settings: { language: 'uk', appearance: 'light' } })
	);
	const app = await electron.launch({
		executablePath,
		args: [desktop, `--user-data-dir=${join(root, 'profile')}`],
		env: {
			...env,
			BRIGADIR_DATA_DIR: data,
			BRIGADIR_TEST_AGENT: resolve('packages/transport/fixtures/agent.mjs'),
		},
	});
	const page = await app.firstWindow(),
		read = () =>
			page.evaluate(
				async (key) => (await window.brigadir.readSession(key)).records.map((r) => r.event),
				key
			),
		shot = async (name: string) => {
			for (const theme of ['light', 'dark'] as const) {
				await app.evaluate(({ nativeTheme }, theme) => {
					nativeTheme.themeSource = theme;
				}, theme);
				await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
				await page.screenshot({
					path: info.outputPath(`${name}-${theme}.png`),
					animations: 'disabled',
				});
			}
		};
	try {
		const errors: string[] = [];
		page.on('pageerror', (error) => errors.push(error.message));
		await page
			.locator('aside')
			.getByRole('button', { name: /Payments/ })
			.click();
		await page.evaluate((key) => window.brigadir.startSession(key), key);
		const message = page.getByRole('textbox', { name: 'Повідомлення', exact: true });
		await expect(message).toHaveAttribute('aria-busy', 'false');
		await message.fill('limit-unknown');
		await message.press('Enter');
		await expect
			.poll(async () => (await read()).some((e) => e.kind === 'message.delta'))
			.toBe(true);
		await message.fill('from the person');
		await message.press('Enter');
		await expect
			.poll(async () => (await read()).some((e) => e.kind === 'prompt.queued'))
			.toBe(true);
		await page.evaluate((key) => window.brigadir.sendCommand(key, { kind: 'cancel' }), key);
		await page.locator('[data-limit-card] [data-hand-over]').click();
		const card = page.locator('[data-hand-over-card]');
		await expect(card.locator('[data-hand-over-agent="codex"]')).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(card).toHaveCount(0);
		await expect(page.locator('[data-limit-card] [data-hand-over]')).toBeFocused();
		await page.locator('[data-limit-card] [data-hand-over]').click();
		await shot('card');
		await card.getByRole('button', { name: 'Передати', exact: true }).click();
		await expect(page.locator('[data-agent-line="codex"]')).toBeVisible({ timeout: 30000 });
		await expect(card).toHaveCount(0);
		await expect
			.poll(async () => {
				const events = await read(),
					at = events.findIndex((e) => e.kind === 'agent.changed');
				return events
					.slice(at)
					.flatMap((e) => (e.kind === 'turn.started' ? [e.crew?.kind ?? e.text] : []));
			})
			.toEqual(['hand-over', 'from the person']);
		await expect(message).toBeEnabled();
		expect(JSON.parse(await readFile(join(dir, 'task.json'), 'utf8')).task.provider).toBe('codex');
		await shot('after');
		expect(errors).toEqual([]);
	} finally {
		await page
			.evaluate((key) => window.brigadir.sendCommand(key, { kind: 'shutdown' }), key)
			.catch(() => {});
		await app.close();
		await rm(root, { recursive: true, force: true });
	}
});
