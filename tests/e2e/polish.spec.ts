import { expect, test, type Page } from '@playwright/test';
import { login } from './helpers.ts';

// P3 fixes from the F_16 manual test (items 17-24, 26, 29, 32). Only items and settings these tests make are changed.

test.use({ locale: 'en-GB' });

const drawer = (page: Page) => page.getByRole('complementary', { name: 'Task details' });
const row = (page: Page, title: string) => page.locator(`.g-row button.t[title^="${title} ·"]`);

test('Tasks view: "N of 58", id prefix, hidden empty phases and an empty state', async ({ page }) => {
	await login(page, 'e2e-pc');
	await page.goto('/tasks');
	const count = page.locator('.toolbar .muted');
	const total = (await count.textContent())!.match(/(\d+) items/)![1];
	const filter = page.getByRole('textbox', { name: 'Filter tasks' });
	await filter.fill('t04');
	await expect(count).toHaveText(new RegExp(`^\\d+ of ${total} items$`));
	const shown = Number((await count.textContent())!.match(/^(\d+)/)![1]);
	expect(shown, 'an id prefix finds items').toBeGreaterThan(0);
	expect(await page.locator('tr[data-task]').count()).toBe(shown);
	expect(await page.locator('tr.ph').count(), 'phases with no match are hidden').toBeLessThan(8);
	await filter.fill('zzzz');
	await expect(page.getByText('No item matches “zzzz”')).toBeVisible();
	await page.getByRole('button', { name: 'Clear the filter' }).click();
	await expect(count).toHaveText(`${total} items`);
});

test('Tasks view: no sideways page scroll at 1440 px', async ({ page }) => {
	await login(page, 'e2e-pc');
	await page.goto('/tasks');
	await page.locator('tr[data-task]').first().waitFor();
	const over = await page.evaluate(() => {
		scrollTo(300, 0);
		return scrollX;
	});
	expect(over, 'the page itself does not scroll sideways').toBe(0);
	const flags = page.locator('tr[data-task] .flags').first();
	expect(await flags.evaluate((e) => e.scrollWidth <= e.clientWidth + 1), 'Flags are not clipped').toBe(true);
	const headerAbove = await page.evaluate(() => document.querySelector('table.tasks thead th')!.getBoundingClientRect().bottom <= document.querySelector('tr[data-task]')!.getBoundingClientRect().top + 1);
	expect(headerAbove, 'the column header sits above the rows, not over them').toBe(true);
});

test('heatmap: empty cells are not clickable, and the filter is in the address', async ({ page }) => {
	await login(page, 'e2e-pc');
	await page.goto('/heatmap');
	await expect(page.locator('.heat button:disabled').first()).toBeVisible();
	const cell = page.locator('.heat button:not(:disabled)').first();
	await cell.click();
	await page.waitForURL(/\/timeline\?.*week=\d{4}-\d{2}-\d{2}/);
	expect(new URL(page.url()).searchParams.get('role')).toBeTruthy();
	await expect(page.getByRole('button', { name: /^Week of / })).toBeVisible();
	await page.reload();
	await expect(page.getByRole('button', { name: /^Week of / }), 'week filter survives a reload').toBeVisible();
	await expect(page.getByRole('button', { name: 'Filter by role' })).not.toContainText('All roles');
	await page.getByRole('button', { name: 'Clear', exact: true }).click();
	await expect.poll(() => new URL(page.url()).searchParams.has('week')).toBe(false);
});

test('Checks closes the open drawer and shows the checks', async ({ page }) => {
	await login(page, 'e2e-pc');
	await page.goto('/timeline');
	await page.getByRole('button', { name: 'Full', exact: true }).click();
	await row(page, 'Rebuttal Due').first().click();
	await page.keyboard.press('Enter');
	await expect(drawer(page)).toBeVisible();
	await page.getByRole('button', { name: /Checks/ }).click();
	await expect(drawer(page)).toHaveCount(0);
	await expect(page.getByRole('button', { name: /Checks/ })).toHaveAttribute('aria-pressed', 'true');
});

test('moving a pinned, public deadline says so in the Resolve dialog', async ({ page }) => {
	await login(page, 'e2e-pc');
	await page.goto('/timeline');
	await page.getByRole('button', { name: 'Full', exact: true }).click();
	await row(page, 'Rebuttal Due').first().click();
	await page.keyboard.press('Enter');
	const date = drawer(page).getByLabel('Date', { exact: true });
	const was = await date.inputValue();
	const d = new Date(was + 'T00:00:00Z');
	d.setUTCDate(d.getUTCDate() + 2);
	await date.fill(d.toISOString().slice(0, 10));
	await date.press('Enter');
	const dialog = page.getByRole('dialog');
	await expect(dialog).toContainText('is itself a pinned, public deadline');
	await dialog.getByRole('button', { name: 'Cancel' }).click();
	await expect(date).toHaveValue(was);
});

test('a long title wraps in the drawer instead of being cut off', async ({ page }) => {
	await login(page, 'e2e-pc');
	await page.goto('/timeline');
	await page.getByRole('button', { name: 'Full', exact: true }).click();
	await page.getByRole('button', { name: 'Item', exact: true }).click();
	const box = page.getByRole('textbox', { name: 'Rename' });
	await box.fill('Polish long title');
	await box.press('Enter');
	const title = drawer(page).getByRole('textbox', { name: 'Title' });
	await title.fill('Polish long title with many words that cannot fit on a single line of the drawer, so it must wrap and not be cut off in the middle of a word');
	await title.press('Tab');
	await expect.poll(() => title.evaluate((e) => e.clientHeight)).toBeGreaterThan(40);
	expect(await title.evaluate((e) => e.scrollHeight <= e.clientHeight + 1), 'nothing is hidden').toBe(true);
	await title.fill('Polish long title');
	await title.press('Enter'); // Enter saves, no new line
	await expect(title).toHaveValue('Polish long title');
});

test('removing an invite or a holiday asks first; default holidays can be restored', async ({ page }) => {
	await login(page);
	// invite
	await page.goto('/admin/invites');
	await page.getByLabel(/Note for yourself/).fill('polish test');
	await page.getByRole('button', { name: 'Create invite link' }).click();
	const inv = page.locator('tr', { hasText: 'polish test' }).first();
	await inv.getByRole('button', { name: 'Revoke this invite link' }).click();
	await expect(inv).toContainText('It cannot be undone');
	await inv.getByRole('button', { name: 'No' }).click();
	await expect(inv.locator('.tag')).toHaveText('open');
	await inv.getByRole('button', { name: 'Revoke this invite link' }).click();
	await inv.getByRole('button', { name: 'Yes' }).click();
	await expect(inv.locator('.tag')).toHaveText('revoked');

	// holidays
	await page.goto('/admin/plan');
	const rows = page.locator('h2:has-text("Holidays") ~ table tbody tr');
	const n = await rows.count();
	expect(n).toBeGreaterThan(1);
	const first = rows.first();
	const name = (await first.locator('td').first().textContent())!.replace(/approx\.$/, '').trim();
	await first.getByRole('button', { name: new RegExp(`^Remove ${name.slice(0, 8)}`) }).click();
	await first.getByRole('button', { name: 'No' }).click();
	await expect(rows).toHaveCount(n);
	await first.getByRole('button', { name: new RegExp(`^Remove ${name.slice(0, 8)}`) }).click();
	await first.getByRole('button', { name: 'Yes' }).click();
	await expect(rows).toHaveCount(n - 1);
	await page.getByRole('button', { name: 'Restore default holidays' }).click();
	await expect(rows).toHaveCount(n);
});

test('the pen on a timeline row opens the details of that row', async ({ page }) => {
	await login(page, 'e2e-pc');
	await page.goto('/timeline');
	await page.getByRole('button', { name: 'Full', exact: true }).click();
	const rows = page.locator('.g-row');
	const title = async (i: number) => (await rows.nth(i).locator('button.t').textContent())!;
	const pen = (i: number) => rows.nth(i).locator('.editbtn');
	const field = drawer(page).getByRole('textbox', { name: 'Title' });
	await expect(drawer(page)).toHaveCount(0);
	// between the checkbox and the title
	const x = async (sel: string) => (await rows.nth(0).locator(sel).boundingBox())!.x;
	expect(await x('input[type=checkbox]')).toBeLessThan(await x('.editbtn'));
	expect(await x('.editbtn')).toBeLessThan(await x('button.t'));
	await pen(0).click();
	await expect(field).toHaveValue(await title(0));
	await expect(rows.nth(0)).toHaveAttribute('aria-selected', 'true');
	// by keyboard: the focused pen wins over the selected row
	await pen(1).focus();
	await page.keyboard.press('Enter');
	await expect(field).toHaveValue(await title(1));
});
