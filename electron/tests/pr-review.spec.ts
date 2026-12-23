import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { launchPRFixture } from './pr-fixture';
import { repoPRs } from './repos';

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
