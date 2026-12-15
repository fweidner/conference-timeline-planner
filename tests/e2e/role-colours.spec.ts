import { expect, test, type Page } from '@playwright/test';
import { login } from './helpers.ts';

const dot = (page: Page, code: string) =>
	page.locator('.role', { hasText: new RegExp(`^${code}$`) }).first().locator('i').evaluate((e) => getComputedStyle(e).backgroundColor);
const BLUE = 'rgb(0, 114, 178)';
const SKY = 'rgb(86, 180, 233)';
const YELLOW = 'rgb(240, 228, 66)';

test('an admin changes role colours; the chips follow everywhere, also for people who have the plan open', async ({ page, browser }) => {
	// someone else has the task table open
	const other = await (await browser.newContext()).newPage();
	await login(other, 'e2e-pc');
	await other.goto('/tasks');
	await expect.poll(() => dot(other, 'TPC')).toBe(BLUE);

	await login(page);
	await page.goto('/timeline');
	await page.goto('/admin/plan');
	const group = (code: string) => page.getByRole('group', { name: `Colour of ${code}`, exact: true });
	const swatch = (code: string, name: string) => group(code).getByRole('button', { name: `${code}: ${name}`, exact: true });
	// the steering committee has its own colour (it was grey after its code changed from SC)
	await expect.poll(() => dot(page, 'STC')).toBe(SKY);
	await expect(swatch('TPC', 'blue')).toHaveAttribute('aria-pressed', 'true');

	// a swatch
	await swatch('TPC', 'yellow').click();
	await expect(swatch('TPC', 'yellow')).toHaveAttribute('aria-pressed', 'true');
	await expect.poll(() => dot(page, 'TPC')).toBe(YELLOW);
	await expect.poll(() => dot(other, 'TPC'), 'live, without a reload').toBe(YELLOW);
	// still the new colour after moving to another page
	await other.getByRole('link', { name: 'Workload', exact: true }).click();
	await other.waitForURL(/\/heatmap/);
	await expect.poll(() => dot(other, 'TPC')).toBe(YELLOW);

	// any other colour
	await group('TPC').getByLabel('TPC: another colour').fill('#123456');
	await expect.poll(() => dot(page, 'TPC')).toBe('rgb(18, 52, 86)');
	await expect(group('TPC').locator('[aria-pressed="true"]')).toHaveCount(0);

	// two roles with one colour: allowed, and said
	await swatch('TPC', 'green').click();
	await expect(page.getByText('Same colour as PC', { exact: true })).toBeVisible();

	await swatch('TPC', 'blue').click();
	await expect.poll(() => dot(page, 'TPC')).toBe(BLUE);
	await expect(page.getByText(/^Same colour as/)).toHaveCount(0);
	await page.goto('/log');
	await expect(page.getByText('Changed the colour of role TPC from green to blue')).toBeVisible();
	await other.context().close();
});
