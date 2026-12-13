import { expect, test } from '@playwright/test';
import { login } from './helpers.ts';

test('log in, drag a bar, resolve with shift, undo, export xlsx', async ({ page }) => {
	await login(page);
	await page.goto('/timeline');
	await page.getByRole('button', { name: 'Full', exact: true }).click();
	await page.getByRole('button', { name: 'Week', exact: true }).click();

	const label = (id: string) => page.locator(`#row-${id} .bar`).first().getAttribute('aria-label');
	// "Check IEEE Latex/Word Templates" (t004) is followed by "Release CfP" (t002)
	const bar = page.locator('#row-t004 .bar').first();
	await bar.scrollIntoViewIfNeeded();
	expect(await label('t004')).toContain('Mon 21 Dec');
	expect(await label('t002')).toContain('Wed 23 Dec');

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
	await expect.poll(() => label('t004')).toContain('Thu 24 Dec');
	await expect.poll(() => label('t002')).toContain('Sat 26 Dec');

	// undo with the keyboard restores both
	await page.locator('h1, .toolbar').first().click({ position: { x: 5, y: 5 } }).catch(() => {});
	await page.keyboard.press('Control+z');
	await expect.poll(() => label('t004')).toContain('Mon 21 Dec');
	await expect.poll(() => label('t002')).toContain('Wed 23 Dec');

	// export xlsx
	await page.goto('/tasks');
	const [download] = await Promise.all([page.waitForEvent('download'), page.locator('a[href="/export/plan.xlsx"]').click()]);
	expect(download.suggestedFilename()).toMatch(/\.xlsx$/);
	const path = await download.path();
	const { readFileSync } = await import('node:fs');
	expect(readFileSync(path!).subarray(0, 2).toString()).toBe('PK'); // a zip container
});
