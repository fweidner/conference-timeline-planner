import { expect, test, type Page } from '@playwright/test';
import { login } from './helpers.ts';

// The P2 bug fixes from the F_16 manual test (items 4–8). These tests only change items and phases they add themselves.

test.use({ locale: 'en-GB' });

const drawer = (page: Page) => page.getByRole('complementary', { name: 'Task details' });

type StoredTask = { id: string; title: string; kind: string; roles: string[]; start: string | null; end: string | null };
/** The item as the server has it. */
const stored = (page: Page, title: string) =>
	page.evaluate(async (t) => {
		const r = await fetch('/api/plan');
		return ((await r.json()) as { data: { tasks: StoredTask[] } }).data.tasks.find((x) => x.title === t) ?? null;
	}, title);

async function openTimeline(page: Page) {
	await login(page, 'e2e-pc');
	await page.goto('/timeline');
	await page.getByRole('button', { name: 'Full', exact: true }).click();
}
async function newItem(page: Page, title: string) {
	await page.getByRole('button', { name: 'Item', exact: true }).click();
	const box = page.getByRole('textbox', { name: 'Rename' });
	await expect(box).toBeFocused();
	await box.fill(title);
	await box.press('Enter');
	await expect(drawer(page).getByRole('textbox', { name: 'Title' })).toHaveValue(title);
}

test('6. "History of this item" lists only that item’s changes', async ({ page }) => {
	await openTimeline(page);
	await newItem(page, 'P2 history item');
	await drawer(page).getByLabel('Notes').fill('A note');
	await drawer(page).getByLabel('Notes').blur();
	await expect.poll(async () => (await stored(page, 'P2 history item'))?.title).toBe('P2 history item');
	const id = (await stored(page, 'P2 history item'))!.id;

	await drawer(page).getByRole('link', { name: /History/ }).click();
	await page.waitForURL(`**/log?task=${id}`);
	await expect(page.getByRole('heading', { level: 1 })).toContainText('History of “P2 history item”');
	// added, dated, named, given a note: four actions, all about this item (the whole log has the seed and more)
	const items = page.locator('.item');
	await expect(items.first()).toContainText('Notes');
	await expect(items).toHaveCount(4);
	await expect(page.locator('.item .sub-grid .t').filter({ hasNotText: 'P2 history item' })).toHaveCount(0);

	await page.getByRole('link', { name: 'Show all changes' }).first().click();
	await page.waitForURL(/\/log$/);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Changes');
	expect(await page.locator('.item').count()).toBeGreaterThan(4);
});

test('5. A new item never gets the id of a deleted one', async ({ page }) => {
	await login(page, 'e2e-pc');
	await page.goto('/tasks');
	const add = page.getByRole('textbox', { name: 'New item in Prepare' });
	await add.fill('P2 id first');
	await add.press('Enter');
	await expect.poll(async () => (await stored(page, 'P2 id first'))?.id).toBeTruthy();
	const first = (await stored(page, 'P2 id first'))!.id;

	await page.getByRole('button', { name: 'Delete P2 id first' }).click();
	await page.locator(`tr[data-task="${first}"]`).getByRole('button', { name: 'Delete' }).click();
	await expect(page.locator(`tr[data-task="${first}"]`)).toHaveCount(0);

	await add.fill('P2 id second');
	await add.press('Enter');
	await expect.poll(async () => (await stored(page, 'P2 id second'))?.id).toBeTruthy();
	const second = (await stored(page, 'P2 id second'))!.id;
	expect(second).not.toBe(first);
	expect(Number(second.slice(1))).toBeGreaterThan(Number(first.slice(1)));
});
