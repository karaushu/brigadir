import { expect, test } from '@playwright/test';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fixturePRs, launchPRFixture } from './pr-fixture';
import { repoPRs, repoRow } from './repos';

/** spec/pull-requests-and-ci#review-drafts: a review task opens its PR in its own repos, and the review drafts belong to the PR, not to a task. */
const reviewTasks = async (root: string) => {
	const dir = join(root, 'data/projects/project/tasks'),
		found: any[] = [];
	for (const id of await readdir(dir)) {
		try {
			const task = JSON.parse(await readFile(join(dir, id, 'task.json'), 'utf8')).task;
			if (task.prReview) found.push(task);
		} catch {
			/* not written yet */
		}
	}
	return found;
};
test('Review with an agent from a worktree task opens the PR in the new task, and Back shows the list (spec/pull-requests-and-ci#review-drafts) @area:pr', async () => {
	test.setTimeout(240000);
	// #419 gets a head branch the remote has: a review fetches it.
	const { close, page, errors, root } = await launchPRFixture({
		prs: fixturePRs().map((pr) =>
			pr.number === 419 ? { ...pr, head: 'feat/loyalty-admin', base: 'staging' } : pr
		),
	});
	try {
		// A worktree review task of #421: its apps/admin repo has another id than the main tree's.
		await repoPRs(page, 'apps/admin');
		await page.locator('[data-pr-row="421"]').click();
		await page.getByRole('button', { name: 'Review with an agent…', exact: true }).click();
		const launch = page.locator('[data-review-launch]');
		await launch.getByRole('radio', { name: 'In a worktree', exact: true }).click();
		await page.keyboard.press('Meta+Enter');
		await page
			.getByRole('status')
			.filter({ hasText: 'started' })
			.getByRole('button', { name: 'Open', exact: true })
			.click();
		await expect
			.poll(
				async () =>
					(await reviewTasks(root)).find((task) => task.prReview.number === 421)?.preparation
						?.state,
				{ timeout: 90000 }
			)
			.toBe('ready');
		// Its snapshot holds the worktree's repo ids; the PR panel reads them from there.
		const worktreeReview = (await reviewTasks(root)).find((task) => task.prReview.number === 421)!;
		await expect
			.poll(
				async () =>
					readFile(
						join(root, 'data/projects/project/tasks', worktreeReview.id, 'snapshots.json'),
						'utf8'
					).then(
						(text) =>
							JSON.parse(text).scopes.some(
								(scope: { name: string; id: string }) =>
									scope.name === 'apps/admin' && scope.id !== worktreeReview.launch.scopes[0].id
							),
						() => false
					),
				{ timeout: 90000 }
			)
			.toBe(true);
		await page
			.locator('aside')
			.getByRole('button', { name: /Review #421/ })
			.filter({ has: page.locator('[class*=taskCopy]') })
			.click();
		// Window focus re-reads the PR list (spec/pull-requests-and-ci#reading-and-refresh): now with the worktree's repo ids.
		await page.evaluate(() => window.dispatchEvent(new Event('focus')));
		await expect((await repoRow(page, 'apps/admin')).locator('[data-repo-prs]')).toBeVisible();
		await page.keyboard.press('Escape');
		// From that task, a quick review of another PR (#419): the clicked ref carries the worktree's repo id.
		await page.locator('[data-pr-panel="detail"] button[aria-label="Back to the list"]').click();
		await page.locator('[data-pr-row="419"]').click();
		await page.getByRole('button', { name: 'Review with an agent…', exact: true }).click();
		await launch.getByRole('radio', { name: 'Quickly', exact: true }).click();
		await page.keyboard.press('Meta+Enter');
		await page
			.getByRole('status')
			.filter({ hasText: 'Review #419' })
			.getByRole('button', { name: 'Open', exact: true })
			.click();
		const detail = page.locator('[data-pr-panel="detail"][data-pr-number="419"]');
		await expect(detail).toBeVisible();
		await expect(detail.getByText('Loading the PR from GitHub…', { exact: true })).toHaveCount(0);
		await expect(detail.getByText('The PR could not be read.', { exact: true })).toHaveCount(0);
		await expect(detail.locator('[data-pr-review-footer]')).toBeVisible();
		await detail.getByRole('button', { name: 'Back to the list', exact: true }).click();
		await expect(page.locator('[data-pr-row="419"]')).toBeVisible();
		await expect(page.getByText('No open PRs', { exact: true })).toHaveCount(0);
		expect(errors).toEqual([]);
	} finally {
		await close();
	}
});

test('a draft written in the main tree is in a task of the project; my own PR cannot request changes (spec/pull-requests-and-ci#review-drafts) @area:pr', async () => {
	test.setTimeout(180000);
	const { close, page, errors, root } = await launchPRFixture();
	try {
		// The main tree writes the draft; the task the fixture opened shows it.
		const tree = await page.evaluate(() => window.brigadir.openMainTree('project'));
		const scopes = await page.evaluate(
				(task) => window.brigadir.readScopePanel(task.projectId, task.id),
				tree
			),
			admin = scopes.scopes.find((scope) => scope.name === 'apps/admin')!;
		await page.evaluate(
			({ tree, scopeId }) =>
				window.brigadir.addPullRequestDraft(
					tree as never,
					{ scopeId, number: 419 },
					{
						path: 'src/orders/csv.ts',
						side: 'RIGHT',
						line: 12,
						startLine: null,
						body: 'Quote the names.',
						replyTo: null,
					}
				),
			{ tree, scopeId: admin.id }
		);
		await page.evaluate(
			({ tree, scopeId }) =>
				window.brigadir.setPullRequestReview(
					tree as never,
					{ scopeId, number: 419 },
					{ event: 'REQUEST_CHANGES' }
				),
			{ tree, scopeId: admin.id }
		);
		const file = join(root, 'data/projects/project/pull-requests', `review-${admin.id}-419.json`);
		expect(JSON.parse(await readFile(file, 'utf8')).review.drafts).toHaveLength(1);
		await repoPRs(page, 'apps/admin');
		await page.locator('[data-pr-row="419"]').click();
		await expect(page.locator('[data-pr-draft-row]')).toContainText('Quote the names.');
		// The decision saved before is not one GitHub takes on my own PR: the review shows it off and falls back to a comment.
		const footer = page.locator('[data-pr-review-footer]');
		await footer.getByRole('button', { name: 'Continue review', exact: true }).click();
		await page.locator('[data-pr-code="419"] [data-review-finish]').click();
		const verdict = page.locator('[data-pr-finish="419"]');
		await expect(verdict.getByRole('radio', { name: 'Request changes' })).toBeDisabled();
		await expect(verdict.getByRole('radio', { name: 'Comment' })).toBeChecked();
		await expect
			.poll(async () => JSON.parse(await readFile(file, 'utf8')).review.event)
			.toBe('COMMENT');
		expect(errors).toEqual([]);
	} finally {
		await close();
	}
});
