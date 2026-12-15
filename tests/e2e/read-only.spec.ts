import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { login } from './helpers.ts';

// Read-only accounts: an admin sets the access level, the pages lose their edit controls, and the server refuses changes.

const PASSWORD = 'e2e-password-1';

/** A new account, made through an invite link, signed in in its own browser. */
async function invited(admin: Page, browser: Browser, username: string): Promise<Page> {
	await admin.goto('/admin/invites');
	await admin.getByLabel(/Note for yourself/).fill(username);
	await admin.getByRole('button', { name: 'Create invite link' }).click();
	const link = (await admin.locator('.linkbox .link').textContent())!.trim();
	const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
	await page.goto(link);
	await page.getByLabel('Username').fill(username);
	await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
	await page.getByLabel('Repeat password').fill(PASSWORD);
	await page.getByRole('button', { name: 'Create account' }).click();
	await page.waitForURL((u) => !u.pathname.startsWith('/invite'));
	return page;
}
async function setAccess(admin: Page, username: string, label: 'Read-only' | 'Editor' | 'Admin') {
	await admin.goto('/admin');
	await admin.getByLabel(`Access of ${username}`).selectOption({ label });
	await expect(admin.getByText(`Access of ${username}: ${label}`)).toBeVisible();
}
/** Sends a request from inside the page, as a script of this account could. Returns the status. */
const send = (page: Page, method: string, url: string, body?: unknown) =>
	page.evaluate(
		async ([method, url, body]) => {
			const form = typeof body === 'string';
			const r = await fetch(url as string, {
				method: method as string,
				headers: { 'content-type': form ? 'application/x-www-form-urlencoded' : 'application/json', accept: 'application/json' },
				body: body === undefined ? undefined : form ? (body as string) : JSON.stringify(body)
			});
			return r.status;
		},
		[method, url, body] as const
	);
const planOf = async (page: Page) => (await (await page.request.get('/api/plan')).json()).data;

test('an admin makes an account read-only and back; open pages follow without a reload', async ({ page, browser }) => {
	await login(page);
	const viewer = await invited(page, browser, 'e2e-viewer');
	await viewer.goto('/timeline');
	await viewer.getByRole('button', { name: 'Full', exact: true }).click();
	await expect(viewer.getByRole('button', { name: 'Item', exact: true })).toBeVisible();

	await setAccess(page, 'e2e-viewer', 'Read-only');
	await expect(viewer.getByRole('banner').getByText('Read-only')).toBeVisible();
	await expect(viewer.getByRole('button', { name: 'Item', exact: true })).toHaveCount(0);
	await expect(viewer.getByRole('button', { name: 'Undo' })).toHaveCount(0);
	await expect(viewer.locator('.g-row').getByRole('checkbox')).toHaveCount(0);
	await page.reload();
	await expect(page.getByLabel('Access of e2e-viewer')).toHaveValue('read');
	await expect(page.getByLabel('Access of e2e-admin'), 'not your own').toBeDisabled();

	await setAccess(page, 'e2e-viewer', 'Editor');
	await expect(viewer.getByRole('button', { name: 'Item', exact: true })).toBeVisible();
	await expect(viewer.getByRole('banner').getByText('Read-only')).toHaveCount(0);
});

test('a read-only account sees everything and can change nothing', async ({ page, browser }) => {
	await login(page);
	const viewer = await invited(page, browser, 'e2e-reader');
	await setAccess(page, 'e2e-reader', 'Read-only');

	// the server refuses every kind of change, whatever the page shows
	await viewer.goto('/tasks');
	const before = await planOf(viewer);
	const [a, b] = before.tasks.filter((t: { start: string | null }) => t.start);
	const phase = before.phases[0].id;
	const refused: [string, string, unknown?][] = [
		['POST', '/api/tasks', { task: { title: 'No', phaseId: phase } }],
		['PATCH', `/api/tasks/${a.id}`, { patch: { title: 'No' }, version: a.version }],
		['DELETE', `/api/tasks/${a.id}?version=${a.version}`],
		['POST', '/api/reschedule', { edit: { type: 'unschedule', taskId: a.id }, resolution: { mode: 'only' }, versions: {} }],
		['POST', '/api/recurrence', { taskId: a.id, occStart: a.start, days: 1, scope: 'all', version: a.version }],
		['POST', '/api/deps', { action: 'add', from: a.id, to: b.id }],
		['POST', '/api/undo'],
		['POST', '/api/import/commit', {}],
		['POST', '/api/phases', { name: 'No' }],
		['PATCH', `/api/phases/${phase}`, { name: 'No' }],
		['POST', '/snapshots?/create', 'name=No'],
		['POST', '/snapshots?/restore', 'id=1'],
		['POST', '/snapshots?/delete', 'id=1'],
		['POST', '/admin?/setAccess', 'id=1&access=admin'],
		['POST', '/%61pi/undo']
	];
	for (const [m, u, body] of refused) expect(await send(viewer, m, u, body), `${m} ${u}`).toBe(403);
	expect(await planOf(viewer)).toEqual(before);
	expect((await viewer.request.get('/import')).status()).toBe(403);
	// its own preferences still save
	expect(await send(viewer, 'POST', '/api/prefs', { zoom: 'month' })).toBe(200);

	// Tasks: values as text, nothing to add, delete or undo
	const row = viewer.locator(`tr[data-task="${a.id}"]`);
	await expect(row).toContainText(a.title);
	await expect(viewer.locator('table.tasks').locator('input:enabled, select:enabled, textarea:enabled')).toHaveCount(0);
	for (const name of [/^Delete/, 'Undo']) await expect(viewer.getByRole('button', { name })).toHaveCount(0);
	await expect(viewer.getByRole('link', { name: 'Import' })).toHaveCount(0);

	// the drawer opens, with its fields switched off
	await row.getByRole('button', { name: /^Open details/ }).click();
	const drawer = viewer.getByRole('complementary', { name: 'Task details' });
	await expect(drawer.getByLabel('Title')).toHaveValue(a.title);
	await expect(drawer.locator('input:enabled, select:enabled, textarea:enabled')).toHaveCount(0);
	await expect(drawer.getByRole('button', { name: /Delete|Unschedule|Dismiss|Write a message/ })).toHaveCount(0);
	expect((await new AxeBuilder({ page: viewer }).analyze()).violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? ''))).toEqual([]);

	// the timeline: an eye instead of the pen, and a drag moves nothing
	await viewer.goto('/timeline');
	await viewer.getByRole('button', { name: 'Full', exact: true }).click();
	await viewer.getByRole('button', { name: /^Details of/ }).first().click();
	await expect(drawer).toBeVisible();
	await drawer.getByRole('button', { name: 'Close' }).click();
	const bar = viewer.locator('.g-row .bar').first();
	await bar.scrollIntoViewIfNeeded();
	const box = (await bar.boundingBox())!;
	await viewer.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
	await viewer.mouse.down();
	await viewer.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2, { steps: 5 });
	await viewer.mouse.up();
	await viewer.keyboard.press('Control+z');
	await expect(viewer.getByRole('dialog')).toHaveCount(0);
	expect(await planOf(viewer)).toEqual(before);

	// Snapshots and Upcoming tasks
	await viewer.goto('/snapshots');
	await expect(viewer.getByRole('button', { name: /Save snapshot|Restore|Delete/ })).toHaveCount(0);
	await viewer.goto('/');
	await expect(viewer.locator('.agenda input[type="checkbox"]:enabled')).toHaveCount(0);

	// its own calendar feed still works
	await viewer.goto('/feeds');
	await expect(viewer.getByRole('button', { name: /Create/ }).first()).toBeEnabled();
	expect(await send(viewer, 'POST', '/feeds?/create', 'name=Mine&visibility=both&scope=all')).toBe(200);
});
