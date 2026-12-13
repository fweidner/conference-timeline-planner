import { expect, test, type Page } from '@playwright/test';
import { login } from './helpers.ts';

// The P1 fixes from the F_16 manual test: a key press never unschedules a date, Escape never drops typed text,
// and deleting a phase can be undone. These tests only change items and phases they add themselves.

// date fields read day, month, year in this order
test.use({ locale: 'en-GB' });

const row = (page: Page, title: string) => page.locator(`.g-row button.t[title^="${title} ·"]`);
const drawer = (page: Page) => page.getByRole('complementary', { name: 'Task details' });
const toasts = (page: Page) => page.locator('.toasts');

/** The item as the server has it. */
const stored = (page: Page, title: string) =>
	page.evaluate(async (t) => {
		const r = await fetch('/api/plan');
		return ((await r.json()) as { data: { tasks: { id: string; title: string; start: string | null; end: string | null; notes: string | null }[] } }).data.tasks.find(
			(x) => x.title === t
		)!;
	}, title);
/** The number of logged actions on one item. */
const actionsOn = (page: Page, id: string) =>
	page.evaluate(async (task) => ((await (await fetch(`/api/log?task=${task}&limit=200`)).json()) as { actions: unknown[] }).actions.length, id);

async function openTimeline(page: Page) {
	await login(page, 'e2e-pc');
	await page.goto('/timeline');
	await page.getByRole('button', { name: 'Full', exact: true }).click();
}
async function openItem(page: Page, title: string) {
	await row(page, title).first().click();
	await page.keyboard.press('Enter');
	await expect(drawer(page).getByRole('textbox', { name: 'Title' })).toHaveValue(title);
}
async function newItem(page: Page, title: string) {
	await page.getByRole('button', { name: 'Item', exact: true }).click();
	const box = page.getByRole('textbox', { name: 'Rename' });
	await expect(box).toBeFocused();
	await box.fill(title);
	await box.press('Enter');
	await expect(drawer(page).getByRole('textbox', { name: 'Title' })).toHaveValue(title);
}

test('Backspace in the date of a pinned, public deadline does not unschedule it', async ({ page }) => {
	await openTimeline(page);
	await openItem(page, 'Rebuttal Due');
	const before = await stored(page, 'Rebuttal Due');
	expect(before.start).toBeTruthy();
	const date = drawer(page).getByLabel('Date', { exact: true });
	await expect(date).toHaveValue(before.start!);

	await date.click();
	await page.keyboard.press('Backspace');
	await page.waitForTimeout(300);
	expect((await stored(page, 'Rebuttal Due')).start, 'still dated while the field is half-cleared').toBe(before.start);
	await expect(page.locator('.tray, [aria-label*="Unscheduled"]').getByText('Rebuttal Due')).toHaveCount(0);

	// leaving the field puts the stored date back and says why
	await drawer(page).getByLabel('Notes').click();
	await expect(date).toHaveValue(before.start!);
	await expect(toasts(page)).toContainText('That date is incomplete');
	expect((await stored(page, 'Rebuttal Due')).start).toBe(before.start);
	await expect(drawer(page).getByRole('button', { name: 'Unschedule' })).toBeVisible();
});

test('Unschedule asks first for a pinned, public deadline, and goes at once for a plain item', async ({ page }) => {
	await openTimeline(page);
	await openItem(page, 'Rebuttal Due');
	const before = await stored(page, 'Rebuttal Due');
	await drawer(page).getByRole('button', { name: 'Unschedule' }).click();
	const ask = drawer(page).getByRole('group', { name: /^Unschedule Rebuttal Due/ });
	await expect(ask).toContainText('is a pinned, public deadline');
	await expect(ask.getByRole('button', { name: 'Keep the date' })).toBeFocused();
	await ask.getByRole('button', { name: 'Keep the date' }).click();
	await expect(ask).toHaveCount(0);
	await expect(drawer(page).getByRole('button', { name: 'Unschedule' })).toBeFocused();
	expect((await stored(page, 'Rebuttal Due')).start).toBe(before.start);

	await drawer(page).getByRole('button', { name: 'Close' }).click();
	await newItem(page, 'Safety unschedule');
	expect((await stored(page, 'Safety unschedule')).start).toBeTruthy();
	await drawer(page).getByRole('button', { name: 'Unschedule' }).click();
	await expect(toasts(page)).toContainText('Moved “Safety unschedule” to the Unscheduled tray');
	await expect(drawer(page).getByText('No dates yet')).toBeVisible();
	expect((await stored(page, 'Safety unschedule')).start).toBeNull();
});

test('a date typed key by key is saved once, on Enter', async ({ page }) => {
	await openTimeline(page);
	await newItem(page, 'Safety typed date');
	const item = await stored(page, 'Safety typed date');
	const n = await actionsOn(page, item.id);
	// a week before its start, so the end stays after it
	const d = new Date(item.start + 'T00:00:00Z');
	d.setUTCDate(d.getUTCDate() - 7);
	const target = d.toISOString().slice(0, 10);
	const start = drawer(page).getByLabel('Start', { exact: true });
	await start.click({ position: { x: 14, y: 12 } }); // the day part
	await page.keyboard.type(target.slice(8, 10) + target.slice(5, 7) + target.slice(0, 4), { delay: 30 });
	await expect(start).toHaveValue(target);
	await page.waitForTimeout(300);
	expect(await actionsOn(page, item.id), 'nothing saved while typing').toBe(n);
	expect((await stored(page, 'Safety typed date')).start).toBe(item.start);

	await page.keyboard.press('Enter');
	await expect.poll(async () => (await stored(page, 'Safety typed date')).start).toBe(target);
	expect(await actionsOn(page, item.id), 'one change').toBe(n + 1);
	await start.blur(); // the blur after Enter saves nothing more
	await page.waitForTimeout(300);
	expect(await actionsOn(page, item.id)).toBe(n + 1);
});

test('arrow keys in a date save once, on leaving; a refused date does not stay in the field', async ({ page }) => {
	await openTimeline(page);
	await newItem(page, 'Safety arrows');
	const item = await stored(page, 'Safety arrows');
	const n = await actionsOn(page, item.id);
	const end = drawer(page).getByLabel('End', { exact: true });
	await end.click({ position: { x: 14, y: 12 } }); // the day part
	await page.keyboard.press('ArrowUp');
	await page.keyboard.press('ArrowUp');
	await page.waitForTimeout(300);
	expect(await actionsOn(page, item.id), 'nothing saved per arrow key').toBe(n);
	await drawer(page).getByLabel('Notes').click();
	await expect.poll(() => actionsOn(page, item.id), 'one change on leaving').toBe(n + 1);
	const moved = (await stored(page, 'Safety arrows')).end!;
	expect(moved > item.end!).toBe(true);

	// an end before the start is refused: the field shows the stored end again, not the refused one
	await end.fill('2020-01-01');
	await expect(toasts(page)).toContainText('would end before it starts');
	await expect(end).toHaveValue(moved);
	expect((await stored(page, 'Safety arrows')).end).toBe(moved);
});

test('Tasks view: Backspace or emptying a date cell does not unschedule the item', async ({ page }) => {
	await login(page, 'e2e-pc');
	await page.goto('/tasks');
	const add = page.getByRole('textbox', { name: /^New item in / }).first();
	await add.fill('Safety table date');
	await add.press('Enter');
	await expect.poll(async () => (await stored(page, 'Safety table date'))?.id).toBeTruthy();
	const item = await stored(page, 'Safety table date');
	const cell = page.locator(`tr[data-task="${item.id}"]`).getByRole('textbox', { name: 'Start' });
	await cell.fill('2027-02-01');
	await cell.press('Enter');
	await expect.poll(async () => (await stored(page, 'Safety table date')).start).toBe('2027-02-01');

	await cell.click();
	await page.keyboard.press('Backspace');
	await page.getByRole('heading', { name: 'Tasks' }).click();
	await expect(cell).toHaveValue('2027-02-01');
	await cell.fill('');
	await page.getByRole('heading', { name: 'Tasks' }).click();
	await expect(cell).toHaveValue('2027-02-01');
	await expect(toasts(page)).toContainText('To remove it, open the item');
	expect((await stored(page, 'Safety table date')).start).toBe('2027-02-01');
});

test('Escape keeps what was typed in Notes and Title', async ({ page }) => {
	await openTimeline(page);
	await newItem(page, 'Safety escape');
	await drawer(page).getByLabel('Notes').fill('Typed, then Escape');
	await page.keyboard.press('Escape');
	await expect(drawer(page)).toHaveCount(0);
	await expect.poll(async () => (await stored(page, 'Safety escape')).notes).toBe('Typed, then Escape');

	await openItem(page, 'Safety escape');
	await expect(drawer(page).getByLabel('Notes')).toHaveValue('Typed, then Escape');
	await drawer(page).getByRole('textbox', { name: 'Title' }).fill('Safety escape renamed');
	await page.keyboard.press('Escape');
	await expect(drawer(page)).toHaveCount(0);
	await expect(row(page, 'Safety escape renamed')).toBeVisible();
});

test('deleting a phase and then its last item can be undone, one step at a time', async ({ page }) => {
	await login(page);
	await page.goto('/tasks');
	await page.getByRole('button', { name: 'Phase', exact: true }).click();
	const box = page.getByRole('textbox', { name: 'Phase name' });
	await expect(box).toBeFocused();
	await box.fill('Safety phase');
	await box.press('Enter');
	const header = page.locator('tr.ph', { hasText: 'Safety phase' });
	await expect(header).toBeVisible();
	const add = page.getByRole('textbox', { name: 'New item in Safety phase' });
	await add.fill('Safety phase item');
	await add.press('Enter');
	await expect.poll(async () => (await stored(page, 'Safety phase item'))?.id).toBeTruthy();
	const id = (await stored(page, 'Safety phase item')).id;
	const r = page.locator(`tr[data-task="${id}"]`);

	await r.getByRole('button', { name: /^Delete / }).click();
	await r.getByRole('button', { name: 'Delete', exact: true }).click();
	await expect(r).toHaveCount(0);
	await header.getByRole('button', { name: 'Phase options for Safety phase' }).click();
	await page.getByRole('menuitem', { name: 'Delete phase' }).click();
	await expect(header).toHaveCount(0);

	await page.getByRole('heading', { name: 'Tasks' }).click();
	await page.keyboard.press('Control+z');
	await expect(toasts(page)).toContainText('Undone: Deleted phase “Safety phase”');
	await expect(header).toBeVisible();
	await page.keyboard.press('Control+z');
	await expect(toasts(page)).toContainText('Undone: Deleted “Safety phase item”');
	await expect(r).toHaveCount(1);
	await expect(page.locator('tbody', { has: header }).locator(`tr[data-task="${id}"]`), 'back in its phase').toHaveCount(1);

	// the Changes page marks only what was undone
	await page.goto('/log');
	await expect(page.locator('.item', { hasText: /\(you\) · Deleted phase “Safety phase”/ }).first()).toContainText('undone');
	await expect(page.locator('.item', { hasText: 'Renamed phase “New phase” to “Safety phase”' }).first()).not.toContainText('undone');
});
