import { expect, test, type Page } from '@playwright/test';
import { login } from './helpers.ts';

/** All hours on the Workload view, read from the cells' labels ("APC, week 15–21 Mar: 48 h"). */
const total = async (page: Page) => {
	const labels = await page.locator('.heat button.cell').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? ''));
	return labels.reduce((sum, l) => sum + Number(/: ([\d.]+) h$/.exec(l)?.[1]), 0);
};

test('an admin edits the workload key; the Workload view follows, also where it is open already', async ({ page, browser }) => {
	const other = await (await browser.newContext()).newPage();
	await login(other, 'e2e-pc');
	await other.goto('/heatmap');
	await expect(other.getByText('3 · Medium 4 h')).toBeVisible();
	const before = await total(other);
	expect(before).toBeGreaterThan(0);

	await login(page);
	await page.goto('/admin/plan');
	const form = page.locator('form[action="?/workload"]');
	const save = () => form.getByRole('button', { name: 'Save' }).click();
	const medium = form.getByLabel('3 · Medium');
	for (const [label, h] of [['1 · Light', '1'], ['2 · Low', '2'], ['3 · Medium', '4'], ['4 · High', '6'], ['5 · Very high', '8']]) {
		await expect(form.getByLabel(label)).toHaveValue(h);
	}

	await medium.fill('7.5');
	await save();
	await expect(other.getByText('3 · Medium 7.5 h'), 'live, without a reload').toBeVisible();
	expect(await total(other)).toBeGreaterThan(before);
	await page.reload();
	await expect(medium).toHaveValue('7.5');

	await medium.fill('4');
	await save();
	await expect(other.getByText('3 · Medium 4 h')).toBeVisible();
	expect(await total(other)).toBe(before);
	await page.goto('/log');
	await expect(page.getByText('Changed the workload key: 3 · Medium from 7.5 to 4 h per day')).toBeVisible();
	await other.context().close();
});
