import { expect, test, type Page } from '@playwright/test';
import { login } from './helpers.ts';

// The P2 bug fixes from the F_16 manual test (items 4–8). These tests only change items and phases they add themselves.

test.use({ locale: 'en-GB' });

const drawer = (page: Page) => page.getByRole('complementary', { name: 'Task details' });

type StoredTask = { id: string; title: string; kind: string; roles: string[]; start: string | null; end: string | null };
/** The item as the server has it. */
const stored = (page: Page, title: string) =>
	page.evaluate(async (t) => {
		const r = await fetch('/api/plan');
		return ((await r.json()) as { data: { tasks: StoredTask[] } }).data.tasks.find((x) => x.title === t) ?? null;
	}, title);

async function openTimeline(page: Page) {
	await login(page, 'e2e-pc');
	await page.goto('/timeline');
	await page.getByRole('button', { name: 'Full', exact: true }).click();
}
async function newItem(page: Page, title: string) {
	await page.getByRole('button', { name: 'Item', exact: true }).click();
	const box = page.getByRole('textbox', { name: 'Rename' });
	await expect(box).toBeFocused();
	await box.fill(title);
	await box.press('Enter');
	await expect(drawer(page).getByRole('textbox', { name: 'Title' })).toHaveValue(title);
}

test('6. "History of this item" lists only that item’s changes', async ({ page }) => {
	await openTimeline(page);
	await newItem(page, 'P2 history item');
	await drawer(page).getByLabel('Notes').fill('A note');
	await drawer(page).getByLabel('Notes').blur();
	await expect.poll(async () => (await stored(page, 'P2 history item'))?.title).toBe('P2 history item');
	const id = (await stored(page, 'P2 history item'))!.id;

	await drawer(page).getByRole('link', { name: /History/ }).click();
	await page.waitForURL(`**/log?task=${id}`);
	await expect(page.getByRole('heading', { level: 1 })).toContainText('History of “P2 history item”');
	// added, dated, named, given a note: four actions, all about this item (the whole log has the seed and more)
	const items = page.locator('.item');
	await expect(items.first()).toContainText('Notes');
	await expect(items).toHaveCount(4);
	await expect(page.locator('.item .sub-grid .t').filter({ hasNotText: 'P2 history item' })).toHaveCount(0);

	await page.getByRole('link', { name: 'Show all changes' }).first().click();
	await page.waitForURL(/\/log$/);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Changes');
	expect(await page.locator('.item').count()).toBeGreaterThan(4);
});

test('5. A new item never gets the id of a deleted one', async ({ page }) => {
	await login(page, 'e2e-pc');
	await page.goto('/tasks');
	const add = page.getByRole('textbox', { name: 'New item in Prepare' });
	await add.fill('P2 id first');
	await add.press('Enter');
	await expect.poll(async () => (await stored(page, 'P2 id first'))?.id).toBeTruthy();
	const first = (await stored(page, 'P2 id first'))!.id;

	await page.getByRole('button', { name: 'Delete P2 id first' }).click();
	await page.locator(`tr[data-task="${first}"]`).getByRole('button', { name: 'Delete' }).click();
	await expect(page.locator(`tr[data-task="${first}"]`)).toHaveCount(0);

	await add.fill('P2 id second');
	await add.press('Enter');
	await expect.poll(async () => (await stored(page, 'P2 id second'))?.id).toBeTruthy();
	const second = (await stored(page, 'P2 id second'))!.id;
	expect(second).not.toBe(first);
	expect(Number(second.slice(1))).toBeGreaterThan(Number(first.slice(1)));
});

test('7. A phase can’t be renamed to a name another phase has', async ({ page }) => {
	await login(page, 'e2e-pc');
	await page.goto('/tasks');
	await page.getByRole('button', { name: 'Phase', exact: true }).click();
	const box = page.getByRole('textbox', { name: 'Phase name' });
	await expect(box).toBeFocused();

	// typing a taken name (any case) says so at once; Enter keeps the box open
	await box.fill('prepare');
	await expect(box).toHaveAttribute('aria-invalid', 'true');
	await expect(page.getByRole('alert')).toHaveText('There is already a phase called “Prepare”.');
	await box.press('Enter');
	await expect(box).toBeFocused();
	await box.fill('P2 unique phase');
	await expect(page.getByRole('alert')).toHaveCount(0);
	await box.press('Enter');
	const header = page.locator('tr.ph', { hasText: 'P2 unique phase' });
	await expect(header).toBeVisible();

	// leaving the box with a taken name keeps the old name and says why
	await header.getByRole('button', { name: 'Phase options for P2 unique phase' }).click();
	await page.getByRole('menuitem', { name: 'Rename' }).click();
	await expect(box).toBeFocused();
	await box.fill('Submission');
	await page.getByRole('heading', { name: 'Tasks' }).click();
	await expect(page.locator('.toasts')).toContainText('The name stays “P2 unique phase”: there is already a phase called “Submission”.');
	await expect(header).toBeVisible();
	await expect(page.locator('tr.ph').getByText('Submission', { exact: true })).toHaveCount(1);

	// the server refuses it too
	const status = await page.evaluate(async () => {
		const plan = (await (await fetch('/api/plan')).json()) as { data: { phases: { id: number; name: string }[] } };
		const id = plan.data.phases.find((p) => p.name === 'P2 unique phase')!.id;
		const r = await fetch(`/api/phases/${id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'SUBMISSION' }) });
		return { status: r.status, body: await r.json() };
	});
	expect(status.status).toBe(400);
	expect(status.body.error).toBe('There is already a phase called “Submission”.');

	// a second new phase gets a free default name
	await page.getByRole('button', { name: 'Phase', exact: true }).click();
	await expect(box).toHaveValue('New phase');
	await box.press('Enter');
	await page.getByRole('button', { name: 'Phase', exact: true }).click();
	await expect(box).toHaveValue('New phase 2');
	await box.press('Escape');
	// tidy up: the two empty phases go
	await page.evaluate(async () => {
		const plan = (await (await fetch('/api/plan')).json()) as { data: { phases: { id: number; name: string }[] } };
		for (const p of plan.data.phases.filter((x) => /^New phase( 2)?$/.test(x.name))) await fetch(`/api/phases/${p.id}`, { method: 'DELETE' });
	});
});

test('7. The drawer’s new phase box refuses a taken name', async ({ page }) => {
	await openTimeline(page);
	await newItem(page, 'P2 phase name item');
	await drawer(page).getByLabel('Phase').selectOption('new');
	const box = drawer(page).getByRole('textbox', { name: 'New phase name' });
	await box.fill('call for papers');
	await expect(drawer(page).getByRole('alert')).toContainText('There is already a phase called “Call for Papers”');
	await expect(drawer(page).getByRole('button', { name: 'Add', exact: true })).toBeDisabled();
	await box.press('Enter');
	await expect(box).toBeVisible();
});

test('8. The dependency editor says when a new link or lag leaves a dependency broken', async ({ page }) => {
	await openTimeline(page);
	await newItem(page, 'P2 dep item');
	const toasts = page.locator('.toasts');

	// "comes after" a much later item: the dates stay, and the toast says the link is broken
	await drawer(page).getByPlaceholder('Add: comes after…').fill('Paper Submission');
	await page.getByRole('option', { name: /Paper Submission/ }).first().click();
	await expect(toasts).toContainText(/Linked · 1 dependency left broken \(see Checks\): “P2 dep item” starts \d+ d before “Paper Submission” ends/);
	await drawer(page).getByRole('button', { name: 'Remove dependency' }).click();

	// a fine link says nothing (the hand-off of the deadline list is on 22 Dec, before the new item); a lag of 400 days breaks it
	await drawer(page).getByPlaceholder('Add: comes after…').fill('Public deadline list');
	await page.getByRole('option', { name: /Public deadline list/ }).first().click();
	await expect(drawer(page).getByRole('button', { name: /Public deadline list/ })).toBeVisible();
	await expect(toasts.getByText(/left broken/)).toHaveCount(0);
	const lag = drawer(page).getByRole('spinbutton', { name: 'Lag in days' });
	await lag.fill('400');
	await lag.press('Tab');
	await expect(toasts).toContainText(/Lag saved · 1 dependency left broken \(see Checks\): “P2 dep item” starts \d+ d before “Public deadline list to web chairs for the CfP page” ends \+ 400 d lag/);

	// its Undo puts the lag back
	await toasts.getByRole('button', { name: 'Undo' }).last().click();
	await expect(lag).toHaveValue('0');
});

test('4. Making a task a milestone asks first and names the roles it removes; Undo brings them back', async ({ page }) => {
	await openTimeline(page);
	await newItem(page, 'P2 kind item');
	const d = drawer(page);
	// the timeline is still scrolling to the new item, and a scroll closes the role picker: open it until it stays
	await expect(async () => {
		if (!(await page.getByRole('group', { name: 'Roles' }).isVisible())) await d.getByRole('button', { name: /^Roles/ }).click();
		await page.getByRole('checkbox', { name: /^PC/ }).check({ timeout: 1000 });
		await page.getByRole('checkbox', { name: /^APC/ }).check({ timeout: 1000 });
	}).toPass();
	await page.keyboard.press('Escape');
	await expect.poll(async () => (await stored(page, 'P2 kind item'))?.roles).toEqual(['PC', 'APC']);

	// Keep: nothing changes, focus goes back to Kind
	await d.getByLabel('Kind', { exact: true }).selectOption('milestone');
	const ask = d.getByRole('group', { name: 'Make P2 kind item a milestone?' });
	await expect(ask).toContainText('removes its roles PC and APC');
	await expect(ask.getByRole('button', { name: 'Keep it a task' })).toBeFocused();
	await ask.getByRole('button', { name: 'Keep it a task' }).click();
	await expect(ask).toHaveCount(0);
	await expect(d.getByLabel('Kind', { exact: true })).toHaveValue('task');
	await expect(d.getByLabel('Kind', { exact: true })).toBeFocused();
	expect((await stored(page, 'P2 kind item'))!).toMatchObject({ kind: 'task', roles: ['PC', 'APC'] });

	// Make it a milestone: the roles go, and the log says which
	await d.getByLabel('Kind', { exact: true }).selectOption('milestone');
	await ask.getByRole('button', { name: 'Make it a milestone' }).click();
	await expect.poll(async () => (await stored(page, 'P2 kind item'))?.kind).toBe('milestone');
	expect((await stored(page, 'P2 kind item'))!.roles).toEqual([]);

	// Undo (the date change to one day stays a separate step) brings the roles back
	await page.getByRole('button', { name: /Undo/ }).first().click();
	await expect.poll(async () => (await stored(page, 'P2 kind item'))?.kind).toBe('task');
	expect((await stored(page, 'P2 kind item'))!.roles).toEqual(['PC', 'APC']);
	const id = (await stored(page, 'P2 kind item'))!.id;
	await page.goto(`/log?task=${id}`);
	await expect(page.locator('.item.undone', { hasText: '· Made “P2 kind item” a milestone (removed its roles PC and APC)' })).toHaveCount(1);
});

test('4. The Tasks view asks too before a milestone drops roles', async ({ page }) => {
	await login(page, 'e2e-pc');
	await page.goto('/tasks');
	const add = page.getByRole('textbox', { name: 'New item in Prepare' });
	await add.fill('P2 kind row');
	await add.press('Enter');
	await expect.poll(async () => (await stored(page, 'P2 kind row'))?.id).toBeTruthy();
	const id = (await stored(page, 'P2 kind row'))!.id;
	const r = page.locator(`tr[data-task="${id}"]`);
	// a scroll closes the role picker: open it until it stays
	await expect(async () => {
		if (!(await page.getByRole('group', { name: 'Roles' }).isVisible())) await r.getByRole('button', { name: /^Roles/ }).click();
		await page.getByRole('checkbox', { name: /^PC/ }).check({ timeout: 1000 });
	}).toPass();
	await page.keyboard.press('Escape');
	await expect.poll(async () => (await stored(page, 'P2 kind row'))?.roles).toEqual(['PC']);

	await r.getByLabel('Kind', { exact: true }).selectOption('milestone');
	const ask = page.getByRole('group', { name: 'Make P2 kind row a milestone?' });
	await expect(ask).toContainText('removes its role PC');
	await expect(r.getByLabel('Kind', { exact: true })).toHaveValue('task');
	await ask.getByRole('button', { name: 'Make it a milestone' }).click();
	await expect.poll(async () => (await stored(page, 'P2 kind row'))?.kind).toBe('milestone');
	await expect(r.getByLabel('Kind', { exact: true })).toBeFocused();
});
