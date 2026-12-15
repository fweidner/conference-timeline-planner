import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { login } from './helpers.ts';
import { readXlsx } from '../../src/lib/server/sheets.ts';
import { parseCSV } from '../../src/lib/core/csv.ts';

// Purge, and every export, through the real pages (from the F_16 manual-test list).

type PlanTask = { id: string; title: string; start: string | null; kind: string };
const planTasks = (page: Page) => page.evaluate(async () => ((await (await fetch('/api/plan')).json()) as { data: { tasks: PlanTask[] } }).data.tasks);
const logCount = (page: Page) => page.evaluate(async () => ((await (await fetch('/api/log?limit=200')).json()) as { actions: unknown[] }).actions.length);

async function download(page: Page, href: string) {
	const [d] = await Promise.all([page.waitForEvent('download'), page.locator(`a[href="${href}"]`).click()]);
	return { name: d.suggestedFilename(), body: readFileSync((await d.path())!) };
}

test('Admin → Export: Excel, CSV, JSON and templates download, and hold the whole plan', async ({ page }) => {
	await login(page);
	const tasks = await planTasks(page);
	await page.goto('/admin/export');

	const x = await download(page, '/admin/export/plan.xlsx');
	expect(x.name).toMatch(/^ISMAR-2027-timeline-\d{4}-\d{2}-\d{2}\.xlsx$/);
	const sheets = await readXlsx(x.body.buffer.slice(x.body.byteOffset, x.body.byteOffset + x.body.byteLength) as ArrayBuffer);
	expect(sheets.map((s) => s.name)).toEqual(['How to edit', 'ISMAR 2027 - Timeline', 'Gantt', 'Phases']);
	const timeline = sheets[1].rows;
	expect(timeline.filter((r) => r[1]).length - 1, 'one row per item').toBe(tasks.length);
	const xlsxText = JSON.stringify(timeline);
	for (const t of tasks) expect(xlsxText, t.id).toContain(t.title.replace(/"/g, '\\"'));

	const c = await download(page, '/admin/export/plan.csv');
	expect(c.name).toMatch(/\.csv$/);
	expect(parseCSV(c.body.toString('utf8')).length - 1).toBe(tasks.length);

	const j = await download(page, '/admin/export/plan.json');
	expect(j.name).toMatch(/-backup-\d{4}-\d{2}-\d{2}\.json$/);
	const backup = JSON.parse(j.body.toString('utf8'));
	expect(backup.tasks.map((t: PlanTask) => t.id).sort()).toEqual(tasks.map((t) => t.id).sort());
	expect(j.body.toString('utf8')).not.toMatch(/e2e-admin|e2e-pc|password|token/i);

	const m = await download(page, '/admin/export/templates.md');
	expect(m.name).toMatch(/^message-templates-\d{4}-\d{2}-\d{2}\.md$/);
	expect(m.body.toString('utf8')).toMatch(/^# ISMAR 2027: message templates/);
});

test('re-importing the Excel export creates nothing twice', async ({ page }) => {
	await login(page);
	const before = await planTasks(page);
	await page.goto('/admin/export');
	const x = await download(page, '/admin/export/plan.xlsx');
	await page.goto('/import');
	await page.locator('input[type=file]').setInputFiles({ name: 'export.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: x.body });
	await page.getByRole('button', { name: /^Review / }).click();
	const importBtn = page.getByRole('button', { name: /^Import \d+ item/ });
	await expect(importBtn).toBeVisible();
	const offered = Number((await importBtn.textContent())!.match(/\d+/)![0]);
	expect(offered, 'items the importer offers to add again').toBe(0);
	await expect(page.getByText(/^\d+ items? already in the plan, skipped$/)).toBeVisible();
	await expect(importBtn).toBeDisabled();
	await expect(page.getByText('Every row is already in the plan')).toBeVisible();
	expect((await planTasks(page)).length).toBe(before.length);
});

test('Timeline → Print: A4 and A3 landscape scale the chart to the page width; print hides the controls', async ({ page }) => {
	await login(page, 'e2e-pc');
	await page.goto('/timeline');
	await page.getByRole('button', { name: 'Full', exact: true }).click();
	await page.locator('.g-row').first().waitFor();
	await page.evaluate(() => {
		window.print = () => {}; // no print dialog in the test
	});
	for (const [size, mm] of [['A4', 297], ['A3', 420]] as const) {
		const choice = page.getByRole('button', { name: new RegExp(`^${size} landscape`) });
		if (!(await choice.isVisible())) await page.getByRole('button', { name: 'Print or import' }).click();
		await choice.click();
		const { zoom, chart } = await page.evaluate(() => ({
			zoom: Number(getComputedStyle(document.querySelector('.page')!).getPropertyValue('--print-zoom')),
			chart: (document.querySelector('.g-inner') as HTMLElement).scrollWidth
		}));
		const printable = ((mm - 16) * 96) / 25.4; // landscape width at 96 dpi, 8 mm margins
		expect(zoom, size).toBeGreaterThan(0);
		expect(zoom, size).toBeLessThanOrEqual(1);
		expect(chart * zoom, `${size}: the chart fits the page width`).toBeLessThanOrEqual(printable + 1);
	}
	await page.emulateMedia({ media: 'print' });
	await expect(page.locator('.toolbar.no-print')).toBeHidden();
	const pdf = await page.pdf({ format: 'A4', landscape: true, printBackground: true });
	expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
	await page.emulateMedia({ media: 'screen' });
});

test('purge: refuses without the plan name, removes old log entries, keeps the plan, and logs itself', async ({ page }) => {
	await login(page);
	const before = await planTasks(page);
	await page.goto('/admin/plan');
	const form = page.locator('form.purge');
	await form.getByLabel('Remove everything before').fill('2099-01-01');
	await form.getByLabel(/^Type “ISMAR 2027” to confirm/).fill('ISMAR 2026');
	await form.getByRole('button', { name: 'Purge', exact: true }).click();
	const err = page.getByRole('alert');
	await expect(err).toContainText('Type the plan name (ISMAR 2027) to confirm.');
	await expect(err, 'the refusal is visible where the button was clicked').toBeInViewport();
	expect(await logCount(page), 'nothing removed').toBeGreaterThan(0);

	// a date before everything removes nothing
	await form.getByLabel('Remove everything before').fill('2000-01-01');
	await form.getByLabel(/^Type “ISMAR 2027” to confirm/).fill('ISMAR 2027');
	await form.getByRole('button', { name: 'Purge', exact: true }).click();
	await expect(page.getByRole('status').filter({ hasText: 'Removed 0 change-log entries and 0 snapshots' })).toBeVisible();

	// tomorrow: the whole log so far goes, the plan stays
	const tomorrow = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
	await form.getByLabel('Remove everything before').fill(tomorrow);
	await form.getByLabel(/^Type “ISMAR 2027” to confirm/).fill('ISMAR 2027');
	await form.getByRole('button', { name: 'Purge', exact: true }).click();
	await expect(page.getByRole('status').filter({ hasText: /^Removed [1-9]\d* change-log entries/ })).toBeVisible();
	expect(await logCount(page), 'only the purge itself is left').toBe(1);
	expect((await planTasks(page)).map((t) => [t.id, t.start])).toEqual(before.map((t) => [t.id, t.start]));
	await page.goto('/log');
	await expect(page.locator('.item').first()).toContainText(new RegExp(`e2e-admin \\(you\\) · Purged [1-9]\\d* change-log entries and \\d+ snapshots? from before ${tomorrow}`));
	await expect(page.locator('.item').first()).not.toContainText('undone');
	await expect(page.getByRole('button', { name: /^Undo/ }), 'a purge cannot be undone').toBeDisabled();
});
