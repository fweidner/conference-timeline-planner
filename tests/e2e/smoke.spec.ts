import { expect, test } from '@playwright/test';
import { login } from './helpers.ts';

test('log in, drag a bar, resolve with shift, undo, export xlsx', async ({ page }) => {
	await login(page);
	await page.goto('/timeline');
	await page.getByRole('button', { name: 'Full', exact: true }).click();
	await page.getByRole('button', { name: 'Week', exact: true }).click();

	const label = (id: string) => page.locator(`#row-${id} .bar`).first().getAttribute('aria-label');
	// "IPC finalised; send final IPC list to web-chairs" (t023) is followed by "Welcome the IPC" (t024)
	const bar = page.locator('#row-t023 .bar').first();
	await bar.scrollIntoViewIfNeeded();
	expect(await label('t023')).toContain('Tue 9 Feb');
	expect(await label('t024')).toContain('10–18 Feb');

	// drag three days to the right (week zoom: 26 px per day)
	const box = (await bar.boundingBox())!;
	await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
	await page.mouse.down();
	await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2, { steps: 5 });
	await page.mouse.move(box.x + box.width / 2 + 78, box.y + box.height / 2, { steps: 5 });
	await page.mouse.up();

	const dialog = page.getByRole('dialog', { name: 'Resolve change' });
	await expect(dialog).toBeVisible();
	await dialog.getByText('1 · Shift everything after it').click();
	await dialog.getByRole('button', { name: 'Apply' }).click();
	await expect(dialog).toBeHidden();
	await expect.poll(() => label('t023')).toContain('Fri 12 Feb');
	await expect.poll(() => label('t024')).toContain('13–21 Feb');

	// undo with the keyboard restores both
	await page.locator('h1, .toolbar').first().click({ position: { x: 5, y: 5 } }).catch(() => {});
	await page.keyboard.press('Control+z');
	await expect.poll(() => label('t023')).toContain('Tue 9 Feb');
	await expect.poll(() => label('t024')).toContain('10–18 Feb');

	// export xlsx
	await page.goto('/admin/export');
	const [download] = await Promise.all([page.waitForEvent('download'), page.locator('a[href="/admin/export/plan.xlsx"]').click()]);
	expect(download.suggestedFilename()).toMatch(/\.xlsx$/);
	const path = await download.path();
	const { readFileSync } = await import('node:fs');
	expect(readFileSync(path!).subarray(0, 2).toString()).toBe('PK'); // a zip container
});

test('admins add, rename, recolour, reorder and delete phases on the timeline', async ({ page }) => {
	await login(page);
	await page.goto('/timeline');
	await page.getByRole('button', { name: 'Full', exact: true }).click();

	// + Phase adds an empty phase and opens its name for editing
	await page.getByRole('button', { name: 'Phase', exact: true }).click();
	const box = page.getByRole('textbox', { name: 'Phase name' });
	await expect(box).toBeFocused();
	await box.fill('E2E phase');
	await box.press('Enter');
	const header = page.locator('.g-phase', { hasText: 'E2E phase' });
	await expect(header).toBeVisible();
	await expect(header).toContainText('empty');

	// recolour and move up from the ⋯ menu
	const menu = () => header.getByRole('button', { name: 'Phase options for E2E phase' });
	await menu().click();
	await page.getByRole('menuitemradio', { name: 'Colour 2' }).click();
	await menu().click();
	await expect(page.getByRole('menuitemradio', { name: 'Colour 2' })).toHaveAttribute('aria-checked', 'true');
	const before = await header.evaluate((n) => (n as HTMLElement).offsetTop);
	await page.getByRole('menuitem', { name: 'Move up' }).click();
	await expect.poll(() => header.evaluate((n) => (n as HTMLElement).offsetTop)).toBeLessThan(before);

	// an empty phase can be deleted
	await menu().click();
	await page.getByRole('menuitem', { name: 'Delete phase' }).click();
	await expect(header).toHaveCount(0);
});
