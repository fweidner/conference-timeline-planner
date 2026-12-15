// A change made in the Tasks view shows on the timeline: in the same tab, and in another tab of the same user.
import { expect, test, type Page } from '@playwright/test';
import { login } from './helpers.ts';

const link = (page: Page, name: string) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name, exact: true });
const titleBox = (page: Page, id: string) => page.locator(`tr[data-task="${id}"] input.title`);
const row = (page: Page, title: string) => page.locator('.g-row button.t', { hasText: title });
const saved = (page: Page) => page.waitForResponse((r) => r.request().method() === 'PATCH' && r.url().includes('/api/tasks/') && r.ok());

async function openTasks(page: Page) {
	await login(page);
	await page.goto('/timeline');
	await page.getByRole('button', { name: 'Full', exact: true }).click();
	await page.goto('/tasks');
	await expect(titleBox(page, 't020')).toBeVisible();
}

test('an edit made after the pointer passed over the Timeline link shows there', async ({ page }) => {
	await openTasks(page);
	// hovering a link must not fetch the plan ahead: that copy would be shown later, without the edits made since
	await link(page, 'Timeline').hover();
	await page.waitForTimeout(400);
	await page.mouse.move(700, 500);
	const done = saved(page);
	await titleBox(page, 't020').fill('Edited after hover');
	await titleBox(page, 't020').press('Enter');
	await done;
	await link(page, 'Timeline').click();
	await page.waitForURL(/\/timeline/);
	await expect(row(page, 'Edited after hover')).toBeVisible();
});

test('an edit saved by the click on Timeline itself shows there, also when saving is slow', async ({ page }) => {
	await openTasks(page);
	await page.route('**/api/tasks/*', async (r) => {
		await new Promise((f) => setTimeout(f, 600));
		await r.continue();
	});
	const done = saved(page);
	await titleBox(page, 't020').fill('Left by click');
	await link(page, 'Timeline').click();
	await page.waitForURL(/\/timeline/);
	await done;
	await expect(row(page, 'Left by click')).toBeVisible();
});
