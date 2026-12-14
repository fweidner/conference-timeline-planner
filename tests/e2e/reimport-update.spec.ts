import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import ExcelJS from 'exceljs';
import { login } from './helpers.ts';

// Re-importing an edited export with "update": the changed values apply to the existing item (dates through the
// engine), nothing is added twice, and one undo reverts it. Works on an item it makes itself.

type T = { id: string; title: string; start: string | null; end: string | null; notes: string | null };
const byTitle = (page: Page, title: string) =>
	page.evaluate(async (t) => ((await (await fetch('/api/plan')).json()) as { data: { tasks: T[] } }).data.tasks.find((x) => x.title === t) ?? null, title);
const count = (page: Page) => page.evaluate(async () => ((await (await fetch('/api/plan')).json()) as { data: { tasks: unknown[] } }).data.tasks.length);

test('re-import with update applies the edited row, adds nothing, and is one undo step', async ({ page }) => {
	await login(page);
	await page.goto('/tasks');
	const add = page.getByRole('textbox', { name: /^New item in / }).first();
	await add.fill('Reimport item');
	await add.press('Enter');
	await expect.poll(() => byTitle(page, 'Reimport item')).not.toBeNull();
	const id = (await byTitle(page, 'Reimport item'))!.id;
	const start = page.locator(`tr[data-task="${id}"]`).getByRole('textbox', { name: 'Start' });
	await start.fill('2027-02-01');
	await start.press('Enter');
	await expect.poll(async () => (await byTitle(page, 'Reimport item'))?.start).toBe('2027-02-01');
	const total = await count(page);

	// export, then edit this item's row the way someone would in Excel
	await page.goto('/admin/export');
	const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('a[href="/admin/export/plan.xlsx"]').click()]);
	const wb = new ExcelJS.Workbook();
	await wb.xlsx.load(readFileSync((await dl.path())!) as unknown as ArrayBuffer);
	const ws = wb.worksheets[0];
	const head = (ws.getRow(1).values as unknown[]).map(String);
	const col = (name: string) => head.indexOf(name);
	let edited = false;
	ws.eachRow((r, n) => {
		if (n === 1 || String(r.getCell(col('Id')).value) !== id) return;
		r.getCell(col('Tasks')).value = 'Reimport item (edited)';
		r.getCell(col('Comments')).value = 'Changed in the sheet';
		r.getCell(col('Start Date')).value = new Date('2027-02-03T00:00:00Z');
		r.getCell(col('End Date')).value = new Date('2027-02-04T00:00:00Z');
		edited = true;
	});
	expect(edited).toBe(true);
	const buffer = Buffer.from(await wb.xlsx.writeBuffer());

	await page.goto('/import');
	await page.locator('input[type=file]').setInputFiles({ name: 'edited.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer });
	await page.getByRole('button', { name: /^Review / }).click();
	const box = page.getByRole('checkbox', { name: /^Update 1 item the plan already has/ });
	await expect(box).not.toBeChecked();
	await box.check();
	const changes = page.locator('.upd table');
	await expect(changes).toContainText('Reimport item (edited)');
	await expect(changes).toContainText('2027-02-03 – 2027-02-04');
	await page.getByRole('button', { name: 'Update 1 item' }).click();
	await page.waitForURL(/\/tasks/);
	await expect(page.locator('.toasts')).toContainText('Updated 1 item');

	const after = (await byTitle(page, 'Reimport item (edited)'))!;
	expect(after).toMatchObject({ id, start: '2027-02-03', end: '2027-02-04', notes: 'Changed in the sheet' });
	expect(await count(page), 'nothing added').toBe(total);

	await page.locator('button[title^="Undo your last change"]').click();
	await expect(page.locator('.toasts')).toContainText('Undone: Updated 1 item from edited.xlsx');
	expect(await byTitle(page, 'Reimport item')).toMatchObject({ id, start: '2027-02-01', notes: null });
});
