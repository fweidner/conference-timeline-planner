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

test('admins add, rename, reorder and delete phases in the Tasks view', async ({ page }) => {
	await login(page);
	await page.goto('/tasks');

	await page.getByRole('button', { name: 'Phase', exact: true }).click();
	const box = page.getByRole('textbox', { name: 'Phase name' });
	await expect(box).toBeFocused();
	await box.fill('E2E tasks phase');
	await box.press('Enter');
	const header = page.locator('tr.ph', { hasText: 'E2E tasks phase' });
	await expect(header).toBeVisible();

	// rename by double-click
	await header.getByText('E2E tasks phase').dblclick();
	await box.fill('E2E tasks renamed');
	await box.press('Enter');
	const renamed = page.locator('tr.ph', { hasText: 'E2E tasks renamed' });
	await expect(renamed).toBeVisible();

	const menu = () => renamed.getByRole('button', { name: 'Phase options for E2E tasks renamed' });
	const before = await renamed.evaluate((n) => (n as HTMLElement).offsetTop);
	await menu().click();
	await page.getByRole('menuitem', { name: 'Move up' }).click();
	await expect.poll(() => renamed.evaluate((n) => (n as HTMLElement).offsetTop)).toBeLessThan(before);

	await menu().click();
	await page.getByRole('menuitem', { name: 'Delete phase' }).click();
	await expect(renamed).toHaveCount(0);
});

test('a new item and a new phase stay visible while a role filter hides them', async ({ page }) => {
	await login(page);
	await page.goto('/timeline');
	await page.getByRole('button', { name: 'Full', exact: true }).click();
	// filter to a role, as a user with roles gets by default
	await page.getByRole('button', { name: 'Filter by role' }).click();
	await page.getByRole('checkbox', { name: /^PC/ }).check();
	await page.keyboard.press('Escape');

	await page.getByRole('button', { name: 'Item', exact: true }).click();
	const item = page.getByRole('textbox', { name: 'Rename' });
	await expect(item).toBeFocused();
	await item.fill('E2E filtered item');
	await item.press('Enter');
	await expect(page.locator('.g-row, [id^="row-"]', { hasText: 'E2E filtered item' }).first()).toBeVisible();

	await page.getByRole('button', { name: 'Phase', exact: true }).click();
	const box = page.getByRole('textbox', { name: 'Phase name' });
	await expect(box).toBeFocused();
	await box.fill('E2E filtered phase');
	await box.press('Enter');
	await expect(page.locator('.g-phase', { hasText: 'E2E filtered phase' })).toBeVisible();
});

test('moving a phase up skips phases the filters hide', async ({ page }) => {
	await login(page);
	await page.goto('/timeline');
	await page.getByRole('button', { name: 'Full', exact: true }).click();
	const addPhase = async (name: string) => {
		await page.getByRole('button', { name: 'Phase', exact: true }).click();
		const box = page.getByRole('textbox', { name: 'Phase name' });
		await expect(box).toBeFocused();
		await box.fill(name);
		await box.press('Enter');
		await expect(page.locator('.g-phase', { hasText: name })).toBeVisible();
	};
	await addPhase('E2E hidden');
	// reload: the empty phase is no longer "just added", so a filter hides it
	await page.reload();
	await page.getByRole('button', { name: 'Filter by role' }).click();
	await page.getByRole('checkbox', { name: /^PC/ }).check();
	await page.keyboard.press('Escape');
	await expect(page.locator('.g-phase', { hasText: 'E2E hidden' })).toHaveCount(0);

	await addPhase('E2E mover');
	const headers = page.locator('.g-phase');
	const names = async () => (await headers.allTextContents()).map((t) => t.trim());
	const before = await names();
	const i = before.findIndex((n) => n.includes('E2E mover'));
	expect(i).toBeGreaterThan(0);
	await page.locator('.g-phase', { hasText: 'E2E mover' }).getByRole('button', { name: 'Phase options for E2E mover' }).click();
	await page.getByRole('menuitem', { name: 'Move up' }).click();
	await expect.poll(async () => (await names()).findIndex((n) => n.includes('E2E mover'))).toBe(i - 1);
});
