import { expect, test } from '@playwright/test';
import { execFile } from 'node:child_process';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { ElectronApplication, Page } from '@playwright/test';
import { ago, fixturePRs, launchPRFixture } from './pr-fixture';

/** Captures in both themes for a person to look at: `PR_SHOTS=<folder>`, never asserted. */
async function shot(app: ElectronApplication, page: Page, name: string) {
	if (!process.env.PR_SHOTS) return;
	for (const theme of ['light', 'dark'] as const) {
		await app.evaluate(({ nativeTheme }, theme) => {
			nativeTheme.themeSource = theme;
		}, theme);
		await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
		await page.waitForTimeout(400);
		for (let n = 0; n < 4; n++)
			try {
				await page.screenshot({
					path: `${process.env.PR_SHOTS}/${name}-${theme}.png`,
					timeout: 6000,
				});
				break;
			} catch {
				/* a virtual display: the first captures of a window may time out */
			}
	}
}

const language = process.env.PR_SHOTS_UK ? ({ language: 'uk' } as const) : {};
test('the Pull requests section walks a review from the queue to GitHub (spec/pull-requests-and-ci#pr-queue, spec/pull-requests-and-ci#review-form) @area:pr', async ({}, info) => {
	test.setTimeout(180000);
	const { app, close, page, errors, gh } = await launchPRFixture(language);
	try {
		await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(1440, 900));
		await page.locator('[data-rail-section=prs]').click();
		// The first PR that needs the person is open at once, on its Overview.
		const queue = page.locator('[data-sidebar-prs]'),
			pageOf = page.locator('[data-pr-section] [data-pr-overview]');
		const row = queue.locator('[data-queue-group=needs] [data-queue-pr="421"]');
		await expect(row).toBeVisible({ timeout: 30000 });
		await row.click();
		await expect(pageOf).toHaveAttribute('data-pr-overview', '421');
		await expect(page.locator('[data-pr-page=overview]')).toBeVisible();
		await shot(app, page, '1-overview');
		// The code: the files take the queue's place, in the parts the agent named.
		await page.locator('[data-pr-page-tab=code]').click();
		const files = page.locator('[data-pr-files-slot]');
		await expect(files.locator('[data-pr-chapter="2"]')).toBeVisible({ timeout: 60000 });
		await expect(queue).toHaveCount(0);
		await expect(page.locator('[data-pr-code] [role=log]')).toBeVisible();
		await shot(app, page, '2-code');
		await files.locator('[data-back-to-queue]').click();
		await expect(row).toHaveAttribute('aria-pressed', 'true');
		await page.waitForTimeout(500);
		await shot(app, page, '3-summary');
		// A draft written here is on the row, and the review goes out from the one window.
		await page.evaluate(async () => {
			const tree = await window.brigadir.openMainTree('project'),
				{ scopes } = await window.brigadir.readScopePanel(tree.projectId, tree.id),
				scopeId = scopes.find((scope) => scope.name === 'apps/admin')!.id;
			await window.brigadir.addPullRequestDraft(
				tree,
				{ scopeId, number: 421 },
				{
					path: 'src/loyalty/LoyaltyRule.tsx',
					side: 'RIGHT',
					line: 10,
					startLine: null,
					body: 'Hide the badge when free is 0.',
					replyTo: null,
				}
			);
		});
		// The row's native menu (answered here) leads into the same code.
		await app.evaluate(({ Menu }) => {
			const original = Menu.prototype.popup;
			Menu.prototype.popup = function () {
				Menu.prototype.popup = original;
				this.items.find((item) => item.label === 'Continue review…')!.click();
			};
		});
		await row.click({ button: 'right' });
		await expect(page.locator('[data-pr-code="421"]')).toBeVisible();
		await page.locator('[data-review-finish]').click();
		const finish = page.locator('[data-review-send]');
		await expect(finish).toBeEnabled();
		await page.locator('[data-finish-preview]').click();
		await shot(app, page, '4-finish');
		await finish.click();
		await expect(page.locator('[data-pr-page=overview]')).toBeVisible({ timeout: 30000 });
		const writes = (await gh()).writes as { path?: string; body?: any }[];
		expect(writes.find((write) => write.path?.endsWith('/pulls/421/reviews'))?.body).toMatchObject({
			event: 'COMMENT',
			comments: [{ line: 10, body: 'Hide the badge when free is 0.' }],
		});
		await page.locator('[data-pr-page-tab=conversation]').click();
		await shot(app, page, '5-conversation');
		await page.locator('[data-pr-page-tab=checks]').click();
		await shot(app, page, '6-checks');
		expect(errors).toEqual([]);
	} finally {
		await close();
	}
});

test('with nothing for the person the section shows what is stuck and a pushed branch without a PR (spec/pull-requests-and-ci#pr-queue-idle) @area:pr', async () => {
	test.setTimeout(120000);
	const { app, close, page, errors, root } = await launchPRFixture({
		...language,
		prs: fixturePRs()
			.filter((pr) => pr.author !== 'me')
			.map((pr) => ({ ...pr, requested: [], updatedAt: ago(pr.number === 421 ? 2900 : 30) })),
	});
	try {
		await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(1440, 900));
		const git = (...args: string[]) =>
			promisify(execFile)('git', args, { cwd: join(root, 'choice/apps/admin') });
		await git('switch', '-c', 'feat/receipt-printer');
		await git('commit', '--allow-empty', '-m', 'Print the receipt');
		await git('push', '-u', 'origin', 'feat/receipt-printer');
		await page.locator('[data-rail-section=prs]').click();
		const idle = page.locator('[data-pr-idle=quiet]');
		await expect(idle).toBeVisible({ timeout: 30000 });
		await expect(idle.locator('[data-idle-create-pr="feat/receipt-printer"]')).toBeVisible({
			timeout: 30000,
		});
		await shot(app, page, '7-idle');
		await idle.locator('[data-idle=stuck]').getByRole('button').first().click();
		await expect(page.locator('[data-pr-section] [data-pr-overview="421"]')).toBeVisible();
		expect(errors).toEqual([]);
	} finally {
		await close();
	}
});

test('a conflict is resolved from the section: the task on the PR branch opens on the Conflicts dialog (spec/pull-requests-and-ci#resolve-conflicts) @area:pr', async () => {
	test.setTimeout(120000);
	const { close, page, errors, root, repo } = await launchPRFixture({
		prs: fixturePRs().map((pr) =>
			pr.number === 421 ? { ...pr, mergeState: 'DIRTY', mergeable: 'CONFLICTING' } : pr
		),
	});
	try {
		// staging adds the file the PR adds too.
		const remote = join(root, 'remotes', join(repo, 'apps/admin').replace(/\W/g, '_') + '.git'),
			clone = join(root, 'clone'),
			git = (...args: string[]) => promisify(execFile)('git', args, { cwd: clone });
		await promisify(execFile)('git', ['clone', '-q', '-b', 'staging', remote, clone]);
		await git('config', 'user.name', 'Fixture');
		await git('config', 'user.email', 'fixture@example.com');
		await mkdir(join(clone, 'src/loyalty'), { recursive: true });
		await writeFile(join(clone, 'src/loyalty/rules.ts'), 'export const everySecond = false;\n');
		await git('add', '.');
		await git('commit', '-qm', 'loyalty: off on staging');
		await git('push', '-q', 'origin', 'staging');
		await page.locator('[data-rail-section=prs]').click();
		await page.locator('[data-queue-group=waiting] [data-queue-pr="421"]').click();
		await page.locator('[data-pr-section] [data-resolve-conflicts]').click();
		await expect(page.locator('[data-conflicts-dialog]')).toBeVisible({ timeout: 60000 });
		await expect(page.locator('[data-pr-section]')).toHaveCount(0);
		expect(errors).toEqual([]);
	} finally {
		await close();
	}
});

test('on an own PR the agent suggests under each thread by a click, and a reply goes to GitHub with its words (spec/pull-requests-and-ci#pr-proposals, spec/pull-requests-and-ci#pr-waiting) @area:pr', async () => {
	test.setTimeout(120000);
	const { app, close, page, errors, gh, root } = await launchPRFixture({
		...language,
		prs: fixturePRs().map((pr) =>
			pr.number === 421
				? {
						...pr,
						author: 'me',
						requested: [],
						reviewDecision: 'CHANGES_REQUESTED',
						threads: [
							{
								path: 'src/loyalty/LoyaltyRule.tsx',
								line: 6,
								comments: [
									{ author: 'olena-p', body: 'This keeps the whole file in memory.', at: ago(60) },
								],
							},
							{
								path: 'src/loyalty/rules.ts',
								line: 1,
								comments: [{ author: 'olena-p', body: 'Why a comma?', at: ago(50) }],
							},
							{
								path: 'src/loyalty/rules.ts',
								line: 1,
								comments: [
									{ author: 'ihor-s', body: 'Name it?', at: ago(50) },
									{ author: 'me', body: 'It is named.', at: ago(40) },
								],
							},
						],
					}
				: pr
		),
	});
	try {
		await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(1440, 900));
		await page.locator('[data-rail-section=prs]').click();
		await page.locator('[data-queue-group=needs] [data-queue-pr="421"]').click();
		const waiting = page.locator('[data-pr-waiting]'),
			cards = waiting.locator('[data-pr-thread]');
		await expect(cards).toHaveCount(2);
		await expect(waiting.locator('[data-pr-proposal]')).toHaveCount(0);
		await shot(app, page, '8-waiting');
		// One click, one call for both threads.
		await waiting.locator('[data-ask-threads]').click();
		await expect(cards.nth(0).locator('[data-pr-proposal=change]')).toBeVisible({ timeout: 30000 });
		await expect(cards.nth(1).locator('[data-pr-proposal=reply]')).toBeVisible();
		await expect(cards.nth(0).locator('[data-fix-thread]')).toBeVisible();
		await expect(cards.nth(1).locator('[data-fix-thread]')).toHaveCount(0);
		await shot(app, page, '8-suggested');
		const file = join(root, 'data/projects/project/pull-requests');
		const saved = (await readdir(file)).find((name) => name.startsWith('proposals-'))!;
		expect(JSON.parse(await readFile(join(file, saved), 'utf8')).proposals.items).toHaveLength(2);
		// The same words stand in the code, on the line of the file not viewed yet.
		await page.locator('[data-pr-page-tab=code]').click();
		await expect(page.locator('[data-pr-code] [data-pr-proposal=reply]')).toBeVisible({
			timeout: 60000,
		});
		await shot(app, page, '8-code');
		await page.locator('[data-pr-page-tab=conversation]').click();
		await expect(page.locator('[data-pr-page=conversation] [data-pr-proposal]')).toHaveCount(2);
		await shot(app, page, '8-conversation');
		await page.locator('[data-pr-page-tab=overview]').click();
		await cards.nth(1).locator('[data-reply-thread]').click();
		await expect(cards.nth(1).locator('textarea')).toHaveValue(/The separator depends/);
		await cards.nth(1).locator('[data-composer-now]').click();
		await expect(cards.nth(1).locator('textarea')).toHaveCount(0);
		expect(JSON.stringify(await gh())).toContain('The separator depends');
		expect(errors).toEqual([]);
	} finally {
		await close();
	}
});

test('one agent answers and reviews a PR in the column beside its page, and is no task of its own (spec/pull-requests-and-ci#pr-agent, spec/pull-requests-and-ci#pr-agent-column) @area:pr', async () => {
	test.setTimeout(240000);
	const { app, close, page, errors, root } = await launchPRFixture(language);
	const agents = async () => {
		const dir = join(root, 'data/projects/project/tasks'),
			found: any[] = [];
		for (const id of await readdir(dir))
			try {
				const { task } = JSON.parse(await readFile(join(dir, id, 'task.json'), 'utf8'));
				if (task.prReview) found.push(task);
			} catch {
				/* not written yet */
			}
		return found;
	};
	try {
		await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(1560, 940));
		await page.locator('[data-rail-section=prs]').click();
		await page.locator('[data-queue-group=needs] [data-queue-pr="421"]').click();
		const column = page.locator('[data-pr-agent="421"]'),
			toggle = page.locator('[data-pr-agent-toggle]');
		// No agent yet: the column waits to be opened and offers where to begin.
		await expect(toggle).toHaveAttribute('aria-pressed', 'false');
		await toggle.click();
		await expect(column.locator('[data-pr-agent-action]')).toHaveCount(3);
		await shot(app, page, '9-agent-start');
		await column.locator('textarea').fill('Is the badge right?');
		await column.locator('textarea').press('Enter');
		await expect(column.locator('[data-pr-agent-start]')).toHaveCount(0, { timeout: 60000 });
		await expect(column.getByText('Is the badge right?').first()).toBeVisible({ timeout: 60000 });
		await expect(column.locator('[data-pr-review-again]')).toBeVisible({ timeout: 90000 });
		await shot(app, page, '9-agent-chat');
		expect(await agents()).toMatchObject([
			{ prReview: { number: 421, mode: 'review' }, launch: { isolation: 'worktree' } },
		]);
		// A review from the same place goes into the same chat.
		await column.locator('[data-pr-review-again]').click();
		await expect(page.locator('[data-review-launch]')).toBeVisible();
		await shot(app, page, '9-agent-launch');
		await page.keyboard.press('Control+Enter');
		await expect(page.locator('[data-review-launch]')).toHaveCount(0, { timeout: 60000 });
		await expect(column.getByText(/pull request #421/).first()).toBeVisible({
			timeout: 60000,
		});
		expect(await agents()).toHaveLength(1);
		// The chat stands beside the code too and has a full view of its own.
		await page.locator('[data-pr-page-tab=code]').click();
		await expect(page.locator('[data-pr-code] [role=log]')).toBeVisible({ timeout: 60000 });
		await shot(app, page, '9-agent-code');
		await column.locator('header button').nth(-2).click();
		await page.getByRole('menuitem').first().click();
		await expect(page.locator('[data-task-repo-line]')).toBeVisible({ timeout: 30000 });
		await expect(page.locator('[data-sidebar-prs]')).toBeVisible();
		await shot(app, page, '9-agent-full');
		await page
			.locator('[data-task-repo-line]')
			.getByRole('button', { name: 'PR #421', exact: true })
			.click();
		await expect(column).toBeVisible();
		// What the agent left for the person opens in the code.
		await column.getByRole('button', { name: /^(Continue review|Продовжити ревʼю)$/ }).click();
		await expect(page.locator('[data-pr-code="421"]')).toBeVisible();
		// Hidden, it stays with its PR; Tasks has no row for it.
		await column.locator('[data-pr-agent-hide]').click();
		await expect(column).toHaveCount(0);
		await shot(app, page, '9-agent-hidden');
		const id = (await agents())[0].id;
		await page.locator('[data-rail-section=tasks]').click();
		await expect(page.locator('[data-sidebar-list]')).toBeVisible();
		await expect(page.locator(`[data-sidebar-list] [data-task-id="${id}"]`)).toHaveCount(0);
		expect(errors).toEqual([]);
	} finally {
		await close();
	}
});
