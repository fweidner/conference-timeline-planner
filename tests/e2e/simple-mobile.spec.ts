import { expect, test, type Page } from '@playwright/test';
import { login } from './helpers.ts';

// Simple view and the small-screen layout (brief: read-only on mobile, a list grouped by phase with dates;
// editing from 1024 px up).

type P = { tasks: { title: string; phaseId: number; start: string | null; done: boolean; kind: string }[]; phases: { id: number; name: string }[] };
const planData = (page: Page) => page.evaluate(async () => ((await (await fetch('/api/plan')).json()) as { data: P }).data);
const sidewaysScroll = (page: Page) =>
	page.evaluate(() => {
		scrollTo(400, 0);
		const x = scrollX;
		scrollTo(0, 0);
		return x;
	});

test('Simple view: every phase with its done count; a phase opens Full view filtered; it prints on A4', async ({ page }) => {
	await login(page);
	await page.goto('/timeline');
	await page.getByRole('button', { name: 'Simple', exact: true }).click();
	const d = await planData(page);
	const expected = d.phases.map((p) => {
		const all = d.tasks.filter((t) => t.phaseId === p.id);
		return `${p.name} ${all.filter((t) => t.done).length} / ${all.length}`;
	});
	const shown = (await page.locator('.row.ph .nm').allTextContents()).map((t) => t.replace(/\s+/g, ' ').replace(/(\S)(\d+ \/ \d+)$/, '$1 $2').trim());
	expect(shown).toEqual(expected);

	// prints on one A4 landscape width (10 mm margins), without the buttons
	await page.setViewportSize({ width: Math.floor(((297 - 20) * 96) / 25.4), height: 900 });
	await page.emulateMedia({ media: 'print' });
	await expect(page.locator('.checks.no-print')).toBeHidden();
	expect(await sidewaysScroll(page), 'nothing past the page width').toBe(0);
	await page.emulateMedia({ media: 'screen' });
	await page.setViewportSize({ width: 1440, height: 900 });

	const first = page.locator('.row.ph').first();
	const name = (await first.locator('.nm').textContent())!.replace(/\d+ \/ \d+$/, '').trim();
	await first.click();
	await expect(page.locator('.g-phase')).toHaveCount(1);
	await expect(page.getByRole('button', { name: 'Filter by phase' })).toContainText(name);
	await page.getByRole('button', { name: 'Clear', exact: true }).click();
});

test('Simple view shows what was just changed in Full view: a new phase, and an undated item ticked done', async ({ page }) => {
	await login(page);
	await page.goto('/timeline');
	await page.getByRole('button', { name: 'Full', exact: true }).click();

	// a phase without items
	await page.getByRole('button', { name: 'Phase', exact: true }).click();
	const name = page.getByRole('textbox', { name: 'Phase name' });
	await name.fill('Fresh phase');
	await name.press('Enter');
	await expect(page.locator('.g-phase', { hasText: 'Fresh phase' })).toBeVisible();
	await page.getByRole('button', { name: 'Simple', exact: true }).click();
	const fresh = page.locator('.row.ph', { hasText: 'Fresh phase' });
	await expect(fresh).toContainText('0 / 0');
	await expect(fresh).toContainText('No dates yet');
	await fresh.click();
	await expect(page.locator('.g-phase')).toHaveCount(1);
	await expect(page.locator('.g-phase')).toContainText('Fresh phase');
	await page.getByRole('button', { name: 'Clear', exact: true }).click();

	// an item in the Unscheduled tray
	const doneCounts = async () => {
		const texts = await page.locator('.row.ph .prog').allTextContents();
		return texts.reduce((n, t) => n + Number(t.split('/')[0]), 0);
	};
	await page.getByRole('button', { name: 'Simple', exact: true }).click();
	const before = await doneCounts();
	await page.getByRole('button', { name: 'Full', exact: true }).click();
	await page.locator('.tray .item').first().dblclick();
	const saved = page.waitForResponse((r) => r.request().method() === 'PATCH' && r.ok());
	await page.getByRole('complementary', { name: 'Task details' }).getByRole('checkbox', { name: 'Done' }).check();
	await saved;
	await page.getByRole('button', { name: 'Simple', exact: true }).click();
	await expect.poll(doneCounts).toBe(before + 1);
});

test('phone (390 px): the timeline is a read-only list by phase with dates; nothing scrolls sideways; the menus fit', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await login(page);
	await page.goto('/timeline');
	const list = page.locator('.mobile');
	await expect(list).toBeVisible();
	await expect(page.locator('.g-row')).toHaveCount(0);
	await expect(list).toContainText('Read-only on small screens');
	const d = await planData(page);
	const groups = await list.locator('h2').allTextContents();
	for (const p of d.phases.filter((ph) => d.tasks.some((t) => t.phaseId === ph.id && t.start))) expect(groups.join('|')).toContain(p.name);
	const first = list.locator('.it').first();
	await expect(first.locator('.date')).not.toBeEmpty();
	await expect(first.locator('.title')).not.toBeEmpty();
	// read-only: no inputs other than the Hide done filter
	expect(await list.locator('input:not([type=checkbox]), select, textarea').count()).toBe(0);

	// the account menu opens inside the screen
	await page.getByRole('button', { expanded: false }).filter({ has: page.locator('.avatar') }).click();
	const menu = page.getByRole('menu');
	await expect(menu).toBeVisible();
	const box = (await menu.boundingBox())!;
	expect(box.x).toBeGreaterThanOrEqual(0);
	expect(box.x + box.width).toBeLessThanOrEqual(390);
	await page.keyboard.press('Escape');

	for (const p of ['/', '/timeline', '/tasks', '/heatmap', '/log', '/account', '/feeds', '/snapshots', '/privacy', '/admin']) {
		await page.goto(p);
		await page.waitForLoadState('networkidle');
		expect(await sidewaysScroll(page), `${p} scrolls sideways`).toBe(0);
	}
});

test('tablet (800 px): the chart shows, read-only, without page-level sideways scroll', async ({ page }) => {
	await page.setViewportSize({ width: 800, height: 1100 });
	await login(page);
	await page.goto('/timeline');
	await page.getByRole('button', { name: 'Full', exact: true }).click();
	await expect(page.locator('.g-row').first()).toBeVisible();
	await expect(page.getByText('Read-only on small screens: editing needs a window at least 1024 px wide.')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Item', exact: true })).toHaveCount(0);
	expect(await sidewaysScroll(page)).toBe(0);
});

test('phone: the Changes page fits, even with long entries and field changes', async ({ page }) => {
	await login(page);
	// a change with a long, unbroken summary and several field changes
	const id = await page.evaluate(async () => (await (await fetch('/api/tasks', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ task: { title: 'Phone-log-item-with-a-very-long-unbroken-title-that-goes-on-and-on', phaseId: 1 } }) })).json()).tasks[0].id);
	await page.evaluate(async (id) => fetch(`/api/tasks/${id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ patch: { notes: 'x'.repeat(80), done: true }, summary: 'Edited Phone-log-item-with-a-very-long-unbroken-title-that-goes-on-and-on (notes, done)' }) }), id);
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/log');
	await page.waitForLoadState('networkidle');
	const x = await page.evaluate(() => { scrollTo(400, 0); return scrollX; });
	expect(x).toBe(0);
	await expect(page.getByRole('button', { name: /^Undo/ })).toBeInViewport();
});
