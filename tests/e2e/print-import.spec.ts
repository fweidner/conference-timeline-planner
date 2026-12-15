import { expect, test, type Page } from '@playwright/test';
import { filterByRole, login } from './helpers.ts';

// Print (A4 / A3 landscape) and spreadsheet import (from the F_16 manual-test list).

const printable = (mm: number) => Math.floor(((mm - 16) * 96) / 25.4); // landscape width at 96 dpi, 8 mm margins

async function timelineFilteredToPC(page: Page) {
	await login(page, 'e2e-pc');
	await page.goto('/timeline');
	await page.getByRole('button', { name: 'Full', exact: true }).click();
	await page.getByRole('button', { name: 'Quarter', exact: true }).click();
	await filterByRole(page, 'PC');
	await expect(page.getByRole('button', { name: 'Filter by role' })).toContainText('PC');
	await page.locator('.g-row').first().waitFor();
	await page.evaluate(() => {
		window.print = () => {}; // no print dialog in the test
	});
}

for (const [size, mm] of [['A4', 297], ['A3', 420]] as const) {
	test(`print ${size} landscape: legend, same rows and zoom, nothing past the right edge`, async ({ page }) => {
		await timelineFilteredToPC(page);
		const rowsOnScreen = await page.locator('.g-row').count();
		await page.getByRole('button', { name: 'Print or import' }).click();
		await page.getByRole('button', { name: new RegExp(`^${size} landscape`) }).click();
		await page.setViewportSize({ width: printable(mm), height: 1000 });
		await page.emulateMedia({ media: 'print' });
		await expect(page.locator('.plegend')).toBeVisible();
		await expect(page.locator('.toolbar.no-print')).toBeHidden();
		await expect(page.locator('.phase-actions').first(), 'no + or ⋯ buttons on paper').toBeHidden();
		expect(await page.locator('.g-row').count(), 'the filters are kept').toBe(rowsOnScreen);
		const overflow = await page.evaluate((w) => {
			const out: string[] = [];
			for (const el of document.querySelectorAll('.g-inner, .g-row, .plegend, .g-head')) {
				const r = el.getBoundingClientRect();
				if (r.width && r.right > w + 1) out.push(`${el.className.split(' ')[0]} ${Math.round(r.right)}`);
			}
			return out.slice(0, 5);
		}, printable(mm));
		expect(overflow, 'nothing is cut off at the right').toEqual([]);
		await page.screenshot({ path: `test-results/print-${size}.png`, fullPage: false });
		await page.emulateMedia({ media: 'screen' });
		await expect(page.getByRole('button', { name: 'Quarter', exact: true }), 'the zoom is kept').toHaveAttribute('aria-pressed', 'true');
	});
}

test('import the synthetic sheet: mapping, problems, new phases; one undo removes items and phases', async ({ page }) => {
	await login(page);
	const plan = () => page.evaluate(async () => ((await (await fetch('/api/plan')).json()) as { data: { tasks: unknown[]; phases: { name: string }[] } }).data);
	const before = await plan();
	await page.goto('/import');
	await page.locator('input[type=file]').setInputFiles('tests/fixtures/timeline-synthetic.xlsx');
	// step 2: the header row is found and the known columns are mapped
	await expect(page.getByLabel('Column for Title')).not.toHaveValue('');
	await expect(page.getByLabel('Column for Start date')).not.toHaveValue('');
	await page.getByRole('button', { name: /^Review / }).click();
	// step 3: problems are listed, new phases named
	await expect(page.getByRole('heading', { name: /^Problems/ })).toBeVisible();
	const importBtn = page.getByRole('button', { name: /^Import \d+ items?$/ });
	const n = Number((await importBtn.textContent())!.match(/\d+/)![0]);
	expect(n).toBeGreaterThan(0);
	const newPhases = await page.locator('.summary .tag', { hasText: 'new phases:' }).count();
	await importBtn.click();
	await page.waitForURL(/\/tasks/);
	await expect(page.locator('.toasts')).toContainText(`Imported ${n} item`);
	const after = await plan();
	expect(after.tasks.length).toBe(before.tasks.length + n);
	if (newPhases) expect(after.phases.length).toBeGreaterThan(before.phases.length);

	// one undo removes every imported item and the phases the import made
	await page.locator('button[title^="Undo your last change"]').click();
	await expect(page.locator('.toasts')).toContainText('Undone: Imported');
	const undone = await plan();
	expect(undone.tasks.length).toBe(before.tasks.length);
	expect(undone.phases.map((p) => p.name)).toEqual(before.phases.map((p) => p.name));
});
