// The open drawer follows a click on another item, in the Tasks view and on the timeline.
import { expect, test, type Page } from '@playwright/test';
import { login } from './helpers.ts';

const drawer = (page: Page) => page.getByRole('complementary', { name: 'Task details' });
const title = (page: Page) => drawer(page).getByRole('textbox', { name: 'Title' });
const listRow = (page: Page, id: string) => page.locator(`tr[data-task="${id}"]`);
const chartRow = (page: Page, id: string) => page.locator(`#row-${id}`);

/** Three dated tasks of the plan (not milestones), in chart order, with their stored notes. */
const tasks = (page: Page) =>
	page.evaluate(async () => {
		const { data } = (await (await fetch('/api/plan')).json()) as { data: { tasks: { id: string; title: string; kind: string; start: string | null; notes: string | null; recurrence: unknown; messageTemplate: unknown }[] } };
		return data.tasks.filter((t) => t.kind === 'task' && t.start && !t.recurrence && !t.messageTemplate).slice(0, 3);
	});

async function openTimeline(page: Page) {
	await login(page);
	await page.goto('/timeline');
	await page.getByRole('button', { name: 'Full', exact: true }).click();
	await page.getByRole('button', { name: 'Fit plan' }).click();
}

test('Tasks view: a click on another row shows that item; its buttons do not', async ({ page }) => {
	await login(page);
	await page.goto('/tasks');
	const [a, b, c] = await tasks(page);
	await listRow(page, b.id).locator('input.title').click();
	await expect(drawer(page), 'a closed drawer stays closed').toHaveCount(0);

	await listRow(page, a.id).getByRole('button', { name: /^Open details/ }).click();
	await expect(title(page)).toHaveValue(a.title);
	await listRow(page, b.id).locator('input.title').click();
	await expect(title(page)).toHaveValue(b.title);
	await expect(listRow(page, b.id).locator('input.title'), 'the clicked field keeps the focus').toBeFocused();
	await listRow(page, c.id).locator('.id').click();
	await expect(title(page)).toHaveValue(c.title);

	await listRow(page, a.id).getByRole('button', { name: /^Roles/ }).click();
	await expect(page.getByRole('group', { name: 'Roles' })).toBeVisible();
	await expect(title(page)).toHaveValue(c.title);
});

test('timeline: a click on a title or a bar, and the arrow keys, update the open drawer', async ({ page }) => {
	await openTimeline(page);
	const [a, b, c] = await tasks(page);
	await chartRow(page, a.id).locator('button.t').click();
	await expect(drawer(page), 'a closed drawer stays closed').toHaveCount(0);
	await chartRow(page, a.id).getByRole('button', { name: /^Edit / }).click();
	await expect(title(page)).toHaveValue(a.title);
	await chartRow(page, b.id).locator('button.t').click();
	await expect(title(page)).toHaveValue(b.title);
	await chartRow(page, c.id).locator('.bar').first().click();
	await expect(title(page)).toHaveValue(c.title);
	await page.keyboard.press('ArrowUp');
	await expect(title(page)).not.toHaveValue(c.title);
});

test('typed text is saved to its own item, and a delete question does not carry over', async ({ page }) => {
	await openTimeline(page);
	const [a, b] = await tasks(page);
	await chartRow(page, a.id).getByRole('button', { name: /^Edit / }).click();
	await drawer(page).getByRole('button', { name: 'Delete item' }).click();
	await drawer(page).getByLabel('Notes').fill('Only for the first item');
	// saving is slow: the next item must not show the text meanwhile
	await page.route('**/api/tasks/*', async (r) => {
		await new Promise((f) => setTimeout(f, 500));
		await r.continue();
	});
	await chartRow(page, b.id).locator('button.t').click();
	await expect(title(page)).toHaveValue(b.title);
	await expect(drawer(page).getByLabel('Notes')).toHaveValue(b.notes ?? '');
	await expect(drawer(page).getByRole('button', { name: 'Delete item' })).toBeVisible();
	await expect.poll(async () => (await tasks(page)).find((t) => t.id === a.id)?.notes).toBe('Only for the first item');
	expect((await tasks(page)).find((t) => t.id === b.id)?.notes).toBe(b.notes);
});

test('an unsaved message stays with its item', async ({ page }) => {
	await openTimeline(page);
	const [a, b] = await tasks(page);
	await chartRow(page, a.id).getByRole('button', { name: /^Edit / }).click();
	await drawer(page).locator('.tpl').getByRole('button').first().click();
	await drawer(page).getByLabel('Subject').fill('Half-written');
	await chartRow(page, b.id).locator('button.t').click();
	await expect(title(page)).toHaveValue(b.title);
	await expect(drawer(page).getByLabel('Subject')).toHaveCount(0);
	await expect(page.locator('.toasts')).toContainText('unsaved message');
	await chartRow(page, a.id).locator('button.t').click();
	await expect(drawer(page).getByLabel('Subject')).toHaveValue('Half-written');
});
