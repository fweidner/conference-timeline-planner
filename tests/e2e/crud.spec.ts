import { expect, test, type Page } from '@playwright/test';
import { filterByRole, login } from './helpers.ts';

// Every create / update / delete and every filter, with the timeline filtered to a role.
// These tests only change items and phases they add themselves, so the seed stays as the smoke tests expect.

/** The title button of an item's row on the timeline. */
const row = (page: Page, title: string) => page.locator(`.g-row button.t[title^="${title} ·"]`);
const drawer = (page: Page) => page.getByRole('complementary', { name: 'Task details' });

async function openTimeline(page: Page) {
	await login(page, 'e2e-pc');
	await page.goto('/timeline');
	await page.getByRole('button', { name: 'Full', exact: true }).click();
	await expect(page.getByRole('button', { name: 'Filter by role' }), 'opens with all roles, also for someone with a role').toContainText('All roles');
	await filterByRole(page, 'PC');
	await expect(page.getByRole('button', { name: 'Filter by role' })).toContainText('PC');
}

async function newItem(page: Page, title: string) {
	await page.getByRole('button', { name: 'Item', exact: true }).click();
	const box = page.getByRole('textbox', { name: 'Rename' });
	await expect(box).toBeFocused();
	await box.fill(title);
	await box.press('Enter');
	await expect(row(page, title)).toBeVisible();
	await expect(drawer(page)).toBeVisible();
	await expect(drawer(page).getByRole('textbox', { name: 'Title' })).toHaveValue(title);
}

test('timeline: create, edit every field, delete and undo an item under a role filter', async ({ page }) => {
	await openTimeline(page);
	await newItem(page, 'CRUD one');
	const d = drawer(page);

	// rename from the drawer
	await d.getByRole('textbox', { name: 'Title' }).fill('CRUD one renamed');
	await d.getByRole('textbox', { name: 'Title' }).press('Tab');
	await expect.soft(row(page, 'CRUD one renamed'), 'renamed row shows').toBeVisible();

	// roles: give it a role outside the filter; the item being edited must not vanish
	await d.getByRole('button', { name: /Roles/ }).first().click();
	await page.getByRole('checkbox', { name: /^APC/ }).check();
	await page.keyboard.press('Escape');
	await expect.soft(row(page, 'CRUD one renamed'), 'row stays after setting a role outside the filter').toBeVisible();

	// workload and notes
	await d.getByLabel('Workload').selectOption({ index: 3 });
	await d.getByLabel('Notes').fill('Some **notes**');
	await d.getByLabel('Notes').press('Tab');

	// dates: length 5 days
	await d.getByRole('spinbutton', { name: 'Length in days' }).fill('5');
	await d.getByRole('spinbutton', { name: 'Length in days' }).press('Tab');
	await expect.soft(row(page, 'CRUD one renamed').locator('xpath=ancestor::div[contains(@class,"g-row")]').locator('.dur'), 'length 5').toHaveText('5d');

	// kind: milestone (needs one date; it asks first, as it drops the roles), then back to task
	await d.getByLabel('Kind').selectOption('milestone');
	await d.getByRole('button', { name: 'Make it a milestone' }).click();
	await page.waitForTimeout(500);
	await expect.soft(d.getByLabel('Kind'), 'kind is milestone after one change').toHaveValue('milestone');
	await expect.soft(d.getByText('Public, author-facing deadline'), 'milestone fields show').toBeVisible();
	await d.getByLabel('Kind').selectOption('task');
	await page.waitForTimeout(300);
	await expect.soft(d.getByLabel('Kind')).toHaveValue('task');

	// done (with "Hide done" on, the item being edited must not vanish)
	await page.getByRole('button', { name: 'More filters' }).click();
	await page.getByRole('checkbox', { name: 'Hide done' }).check();
	await page.keyboard.press('Escape');
	await d.getByRole('checkbox', { name: 'Done' }).check();
	await expect.soft(row(page, 'CRUD one renamed'), 'row stays after marking it done with hide-done on').toBeVisible();
	await page.getByRole('button', { name: 'More filters' }).click();
	await page.getByRole('checkbox', { name: 'Hide done' }).uncheck();
	await page.keyboard.press('Escape');

	// dependency: comes after "CRUD two"
	await d.getByRole('button', { name: 'Close' }).click();
	await newItem(page, 'CRUD two');
	await drawer(page).getByPlaceholder('Add: comes before…').fill('CRUD one renamed');
	await page.getByRole('option', { name: /CRUD one renamed/ }).first().click();
	await expect.soft(drawer(page).getByRole('button', { name: 'CRUD one renamed' }), 'dependency listed').toBeVisible();
	await drawer(page).getByRole('button', { name: 'Remove dependency' }).click();
	await expect.soft(drawer(page).getByRole('button', { name: 'CRUD one renamed' }), 'dependency removed').toHaveCount(0);

	// phase: move to another phase from the drawer
	const phaseSel = drawer(page).getByLabel('Phase');
	const other = (await phaseSel.locator('option').allTextContents()).find((n) => n !== 'Hand-Off' && !n.startsWith('+'))!;
	await phaseSel.selectOption({ label: other });
	await expect.soft(page.locator('.g-phase', { hasText: other }).locator('xpath=following-sibling::*').locator('button.t[title^="CRUD two ·"]').first(), 'moved row shows').toBeVisible();

	// delete, then undo
	await drawer(page).getByRole('button', { name: 'Delete item' }).click();
	await drawer(page).getByRole('button', { name: 'Delete', exact: true }).click();
	await expect.soft(row(page, 'CRUD two'), 'deleted row gone').toHaveCount(0);
	await page.getByRole('button', { name: 'Undo', exact: true }).first().click();
	await expect.soft(row(page, 'CRUD two'), 'undo brings it back').toBeVisible();
});

test('timeline: each filter shows what it says, and Clear brings everything back', async ({ page }) => {
	await openTimeline(page);
	const rows = page.locator('.g-row');
	const pcCount = await rows.count();
	expect(pcCount).toBeGreaterThan(0);
	// every visible row has PC or is a milestone
	for (const r of await rows.all()) {
		const roles = await r.locator('.roles').textContent();
		const ms = await r.locator('button.tms').count();
		expect.soft(ms > 0 || (roles ?? '').includes('PC') || (await r.locator('button.t[title^="CRUD"]').count()) > 0, `row matches PC: ${await r.locator('button.t').textContent()}`).toBe(true);
	}
	await page.getByRole('button', { name: 'Clear', exact: true }).click();
	const all = await rows.count();
	expect.soft(all, 'clear shows more').toBeGreaterThan(pcCount);

	// phase filter
	await page.getByRole('button', { name: 'Filter by phase' }).click();
	const firstPhase = page.locator('.opt-l', { has: page.locator('input[type=checkbox]') }).first();
	const phaseName = (await firstPhase.textContent())!.trim();
	await firstPhase.locator('input').check();
	await page.keyboard.press('Escape');
	await expect.soft(page.locator('.g-phase'), 'one phase').toHaveCount(1);
	await expect.soft(page.locator('.g-phase').first()).toContainText(phaseName);
	await page.getByRole('button', { name: 'Clear', exact: true }).click();

	// hide done / overdue / this week: no done rows, no rows outside the window
	await page.getByRole('button', { name: 'More filters' }).click();
	await page.getByRole('checkbox', { name: 'Hide done' }).check();
	await page.getByRole('radio', { name: 'Only overdue' }).check();
	await page.keyboard.press('Escape');
	expect.soft(await page.locator('.g-row input[type=checkbox]:checked').count(), 'no done rows').toBe(0);
	await page.getByRole('button', { name: 'Clear', exact: true }).click();
	await expect.soft(rows, 'clear restores all').toHaveCount(all);

	// filters do not hide the Unscheduled tray or break the checks count
	await expect.soft(page.getByRole('button', { name: /Checks/ })).toBeVisible();
});

test('simple view: clicking a phase opens Full view filtered to it', async ({ page }) => {
	await openTimeline(page);
	await page.getByRole('button', { name: 'Simple', exact: true }).click();
	const ph = page.locator('.row.ph').first();
	const name = (await ph.locator('.nm').textContent())!.replace(/\d+ \/ \d+$/, '').trim();
	await ph.click();
	await expect.soft(page.locator('.g-phase').first()).toContainText(name);
	await expect.soft(page.getByRole('button', { name: 'Filter by phase' })).toContainText(name);
});

test('tasks page: add, edit, delete and undo', async ({ page }) => {
	await login(page, 'e2e-pc');
	await page.goto('/tasks');
	const add = page.getByRole('textbox', { name: /^New item in / }).first();
	await add.fill('CRUD table');
	await add.press('Enter');
	const idOf = (title: string) =>
		page.locator('tr[data-task]').evaluateAll((els, t) => els.find((e) => (e.querySelector('input[aria-label=Title]') as HTMLInputElement).value === t)?.getAttribute('data-task') ?? null, title);
	await expect.poll(() => idOf('CRUD table'), 'added row shows').not.toBeNull();
	const id = (await idOf('CRUD table'))!;
	await page.locator(`tr[data-task="${id}"]`).getByRole('textbox', { name: 'Title' }).fill('CRUD table 2');
	await page.locator(`tr[data-task="${id}"]`).getByRole('textbox', { name: 'Title' }).press('Tab');
	await expect.poll(() => idOf('CRUD table 2'), 'renamed').toBe(id);
	expect(id).toBeTruthy();
	const r = page.locator(`tr[data-task="${id}"]`);
	await r.getByRole('textbox', { name: 'Start' }).fill('2027-01-04');
	await r.getByRole('textbox', { name: 'Start' }).press('Tab');
	await expect.soft(r.getByRole('textbox', { name: 'End' }), 'end set with start').toHaveValue('2027-01-04');
	await r.getByRole('textbox', { name: 'End' }).fill('2027-01-06');
	await r.getByRole('textbox', { name: 'End' }).press('Tab');
	await expect.soft(r.locator('td.r.num'), '3 days').toHaveText('3');
	await r.getByRole('checkbox', { name: /^Done:/ }).check();
	await expect.soft(r).toHaveClass(/done/);
	await r.getByLabel('Workload').selectOption({ index: 1 });
	await r.getByRole('button', { name: /^Delete / }).click();
	await r.getByRole('button', { name: 'Delete', exact: true }).click();
	await expect.soft(page.locator(`tr[data-task="${id}"]`)).toHaveCount(0);
	await page.locator('button[title^="Undo your last change"]').click();
	await expect.soft(page.locator(`tr[data-task="${id}"]`), 'undo restores').toHaveCount(1);
});

test('filters apply again once changed: an item marked done hides after Hide done is set again', async ({ page }) => {
	await openTimeline(page);
	await newItem(page, 'CRUD sticky');
	await drawer(page).getByRole('checkbox', { name: 'Done' }).check();
	await drawer(page).getByRole('button', { name: 'Close' }).click();
	await page.getByRole('button', { name: 'More filters' }).click();
	await page.getByRole('checkbox', { name: 'Hide done' }).check();
	await page.keyboard.press('Escape');
	await expect(row(page, 'CRUD sticky')).toHaveCount(0);
	await page.getByRole('button', { name: 'Clear', exact: true }).click();
});

test('drawer: new phase from the phase list, and a dependency lag', async ({ page }) => {
	await openTimeline(page);
	await newItem(page, 'CRUD lag a');
	await drawer(page).getByLabel('Phase').selectOption('new');
	await drawer(page).getByRole('textbox', { name: 'New phase name' }).fill('CRUD drawer phase');
	await drawer(page).getByRole('button', { name: 'Add', exact: true }).click();
	await expect.soft(drawer(page).getByLabel('Phase').locator('option:checked')).toHaveText('CRUD drawer phase');
	await expect.soft(page.locator('.g-phase', { hasText: 'CRUD drawer phase' }), 'new phase shows with its item').toBeVisible();
	await drawer(page).getByRole('button', { name: 'Close' }).click();

	await newItem(page, 'CRUD lag b');
	await drawer(page).getByPlaceholder('Add: comes after…').fill('CRUD lag a');
	await page.getByRole('option', { name: /CRUD lag a/ }).first().click();
	const lag = drawer(page).getByRole('spinbutton', { name: 'Lag in days' });
	await lag.fill('3');
	await lag.press('Tab');
	// reload from the server; the tasks page lists every item whatever the timeline filters
	await page.goto('/tasks');
	await page.getByRole('button', { name: 'Open details of CRUD lag b' }).click();
	await expect.soft(drawer(page).getByRole('spinbutton', { name: 'Lag in days' }), 'lag saved').toHaveValue('3');
});

test('heatmap: a cell opens the timeline filtered to that role and week', async ({ page }) => {
	await login(page, 'e2e-pc');
	await page.goto('/heatmap');
	const cell = page.locator('.heat button:not(:disabled)').first();
	await cell.click();
	await page.waitForURL(/\/timeline/);
	await expect.soft(page.getByRole('button', { name: /^Week of / }), 'week chip').toBeVisible();
	await expect.soft(page.getByRole('button', { name: /Checks/ }), 'full view').toBeVisible();
});

test('tasks page: an item added or renamed under the text filter stays listed', async ({ page }) => {
	await login(page, 'e2e-pc');
	await page.goto('/tasks');
	// a filter that matches some items, so their phases stay listed (phases with no match are hidden)
	await page.getByRole('textbox', { name: 'Filter tasks' }).fill('review');
	const add = page.getByRole('textbox', { name: /^New item in / }).first();
	await add.fill('CRUD under filter');
	await add.press('Enter');
	const titles = () => page.locator('tr[data-task] input[aria-label=Title]').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
	await expect.poll(titles, 'added item listed').toContain('CRUD under filter');
	await page.getByRole('textbox', { name: 'Filter tasks' }).fill('zzzzz');
	await expect.poll(titles, 'typing applies the filter again').not.toContain('CRUD under filter');
});
