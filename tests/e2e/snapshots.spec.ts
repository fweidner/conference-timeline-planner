import { expect, test, type Page } from '@playwright/test';
import { login } from './helpers.ts';

// Snapshots: compare and restore. The test works on items it makes; the restore puts the plan back to the
// snapshot it takes itself, so the rest of the seed is untouched.

type T = { id: string; title: string; start: string | null; end: string | null };
const tasks = (page: Page) => page.evaluate(async () => ((await (await fetch('/api/plan')).json()) as { data: { tasks: T[] } }).data.tasks);
const byTitle = async (page: Page, title: string) => (await tasks(page)).find((t) => t.title === title) ?? null;

async function addItem(page: Page, title: string, start: string) {
	await page.goto('/tasks');
	const add = page.getByRole('textbox', { name: /^New item in / }).first();
	await add.fill(title);
	await add.press('Enter');
	await expect.poll(() => byTitle(page, title)).not.toBeNull();
	const id = (await byTitle(page, title))!.id;
	const cell = page.locator(`tr[data-task="${id}"]`).getByRole('textbox', { name: 'Start' });
	await cell.fill(start);
	await cell.press('Enter');
	await expect.poll(async () => (await byTitle(page, title))?.start).toBe(start);
	return id;
}

test('compare shows ghost bars and counts; restore makes a backup, returns exactly, and is one undo step', async ({ page }) => {
	await login(page);
	const moved = await addItem(page, 'Snap moved', '2027-02-01');
	const removed = await addItem(page, 'Snap removed', '2027-02-02');

	await page.goto('/snapshots');
	await page.getByLabel('Name').fill('E2E snap');
	await page.getByRole('button', { name: 'Save snapshot' }).click();
	const snap = page.locator('tr', { hasText: 'E2E snap' }).first();
	await expect(snap).toBeVisible();
	const atSnapshot = await tasks(page);

	// after the snapshot: one moved (earlier, so it stays valid), one deleted, one added
	await page.goto('/tasks');
	const cell = page.locator(`tr[data-task="${moved}"]`).getByRole('textbox', { name: 'Start' });
	await cell.fill('2027-01-25');
	await cell.press('Enter');
	await expect.poll(async () => (await byTitle(page, 'Snap moved'))?.start).toBe('2027-01-25');
	const r = page.locator(`tr[data-task="${removed}"]`);
	await r.getByRole('button', { name: /^Delete / }).click();
	await r.getByRole('button', { name: 'Delete', exact: true }).click();
	await expect(r).toHaveCount(0);
	await addItem(page, 'Snap added', '2027-02-03');
	const afterChanges = await tasks(page);

	// compare
	await page.goto('/snapshots');
	await snap.getByRole('link', { name: 'Compare' }).click();
	await page.waitForURL(/\/timeline\?compare=\d+/);
	const banner = page.getByRole('status').filter({ hasText: 'Comparing with snapshot' });
	await expect(banner).toContainText('“E2E snap”');
	await expect(banner).toContainText('1 moved, 1 added, 1 removed');
	await page.getByRole('button', { name: 'Full', exact: true }).click();
	const ghost = page.locator(`.g-row:has(button.t[title^="Snap moved ·"]) .ghostbar`);
	await expect(ghost).toHaveCount(1);
	await expect(ghost).toHaveAttribute('title', /^Before: (Mon )?1 Feb/);
	await banner.getByRole('link', { name: 'Stop comparing' }).click();
	await expect(banner).toHaveCount(0);

	// restore
	await page.goto('/snapshots');
	await snap.getByRole('button', { name: /Restore/ }).click();
	await snap.getByRole('button', { name: 'Restore now' }).click();
	await expect(page.locator('tr', { hasText: 'Before restoring “E2E snap”' }), 'a backup is saved first').toHaveCount(1);
	const restored = await tasks(page);
	const dates = (ts: T[]) => ts.map((t) => `${t.id} ${t.title} ${t.start} ${t.end}`).sort();
	expect(dates(restored), 'the plan is the snapshot again').toEqual(dates(atSnapshot));

	// one undo step brings back the state before the restore
	await page.goto('/log');
	await page.getByRole('button', { name: /^Undo “Restored snapshot “E2E snap”/ }).click();
	await expect(page.getByText(/^Undone: Restored snapshot/)).toBeVisible();
	expect(dates(await tasks(page))).toEqual(dates(afterChanges));

	// deleting a snapshot asks first
	await page.goto('/snapshots');
	const backup = page.locator('tr', { hasText: 'Before restoring “E2E snap”' }).first();
	await backup.getByRole('button', { name: /^Delete / }).click();
	await backup.getByRole('button', { name: 'No' }).click();
	await expect(backup).toBeVisible();
});
