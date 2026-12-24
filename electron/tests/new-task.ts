import { expect, type Locator, type Page } from '@playwright/test';

/** The page of a new or edited task (spec/tasks#new-task-page). */
export const taskPage = (page: Page, name = 'New task') =>
	page.getByRole('region', { name, exact: true });
/** Its settings column, once it is open (spec/tasks#new-task-settings). */
export const launchOptions = (sheet: Locator) =>
	sheet.getByRole('complementary', { name: 'Launch options', exact: true });
export async function openLaunchOptions(sheet: Locator) {
	await sheet.locator('[data-all-settings]').click();
	await expect(launchOptions(sheet)).toBeVisible();
}
/** `How to start` ▸ `Add to backlog`: creates the task without starting it (spec/tasks#new-task-start). */
export async function addToBacklog(sheet: Locator) {
	await sheet.getByRole('button', { name: 'How to start', exact: true }).click();
	await sheet
		.page()
		.getByRole('menuitem', { name: /^Add to backlog/ })
		.click();
}
