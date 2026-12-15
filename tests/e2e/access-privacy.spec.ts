import { expect, test, type Browser, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { login } from './helpers.ts';

// Access and privacy (from the F_16 manual-test list). Accounts made here have their own names.

const PASSWORD = 'e2e-password-1';
const PAGES = ['/', '/timeline', '/tasks', '/heatmap', '/log', '/account', '/admin', '/admin/plan', '/admin/export', '/admin/invites', '/feeds', '/snapshots', '/import', '/privacy'];

async function fresh(browser: Browser): Promise<Page> {
	return (await browser.newContext()).newPage();
}
async function fillAccount(page: Page, username: string) {
	await page.getByLabel('Username').fill(username);
	await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
	await page.getByLabel('Repeat password').fill(PASSWORD);
}

test('the privacy notice is readable without signing in', async ({ browser }) => {
	const page = await fresh(browser);
	const res = await page.goto('/privacy');
	expect(res!.status()).toBe(200);
	expect(new URL(page.url()).pathname).toBe('/privacy');
	await expect(page.getByRole('heading', { name: 'Privacy notice' })).toBeVisible();
	await expect(page.getByText("We don't ask for an email address or your real name.")).toBeVisible();
	// other pages are not
	await page.goto('/timeline');
	await expect(page).toHaveURL(/\/login/);
});

async function allowRequests(page: Page, on: boolean) {
	await page.goto('/admin/settings');
	await page.getByLabel(/Show a "Request access" form/).setChecked(on);
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByText('Saved')).toBeVisible();
}

test('request access → an admin approves → the user signs in', async ({ page, browser }) => {
	await login(page);
	await allowRequests(page, true); // off by default
	const visitor = await fresh(browser);
	await visitor.goto('/request-access');
	await fillAccount(visitor, 'e2e-requester');
	await visitor.getByLabel(/Your role on the committee/).fill('APC');
	await visitor.getByRole('button', { name: 'Send request' }).click();
	await visitor.goto('/login');
	await visitor.fill('#username', 'e2e-requester');
	await visitor.fill('#password', PASSWORD);
	await visitor.click('button.primary');
	await expect(visitor.getByRole('alert')).toContainText('waiting for an admin to approve');

	await page.goto('/admin');
	const req = page.locator('tr', { hasText: 'e2e-requester' });
	await expect(req).toContainText('APC');
	await req.getByRole('button', { name: 'Approve' }).click();
	await expect(page.locator('tr', { hasText: 'e2e-requester' }).getByRole('button', { name: 'Approve' })).toHaveCount(0);

	await visitor.click('button.primary');
	await visitor.waitForURL((u) => !u.pathname.startsWith('/login'));
	await allowRequests(page, false);
	const closed = await fresh(browser);
	expect((await closed.goto('/request-access'))!.status(), 'closed again').toBe(404);
});

test('an invite link works once; a revoked link is refused', async ({ page, browser }) => {
	await login(page);
	await page.goto('/admin/invites');
	const make = async (note: string) => {
		await page.getByLabel(/Note for yourself/).fill(note);
		await page.getByRole('button', { name: 'Create invite link' }).click();
		return (await page.locator('.linkbox .link').textContent())!.trim();
	};
	const link = await make('e2e once');
	const guest = await fresh(browser);
	await guest.goto(link);
	await fillAccount(guest, 'e2e-invited');
	await guest.getByRole('button', { name: 'Create account' }).click();
	await guest.waitForURL((u) => !u.pathname.startsWith('/invite'));
	await expect(guest.getByRole('link', { name: 'Timeline' }).first()).toBeVisible();
	// not an admin: the admin pages stay shut, also when the path is written with an escape
	for (const p of ['/admin', '/%61dmin', '/%61dmin/invites', '/%61dmin/export/plan.json']) {
		expect((await guest.request.get(p)).status(), p).toBe(403);
	}
	// the same link again, in another browser
	const second = await fresh(browser);
	await second.goto(link);
	await expect(second.getByRole('heading', { name: 'This link has expired' })).toBeVisible();

	const revoked = await make('e2e revoked');
	const row = page.locator('tr', { hasText: 'e2e revoked' }).first();
	await row.getByRole('button', { name: 'Revoke this invite link' }).click();
	await row.getByRole('button', { name: 'Yes' }).click();
	await expect(row.locator('.tag')).toHaveText('revoked');
	const third = await fresh(browser);
	await third.goto(revoked);
	await expect(third.getByRole('heading', { name: 'This link has expired' })).toBeVisible();
});

test('only the session cookie is set, and no page asks another server for anything', async ({ page }) => {
	const foreign: string[] = [];
	page.on('request', (r) => {
		const u = new URL(r.url());
		if (!['localhost', '127.0.0.1'].includes(u.hostname) && u.protocol !== 'data:' && u.protocol !== 'blob:') foreign.push(r.url());
	});
	await login(page);
	for (const p of PAGES) {
		await page.goto(p);
		await page.waitForLoadState('networkidle');
	}
	expect(foreign).toEqual([]);
	const cookies = await page.context().cookies();
	expect(cookies.map((c) => c.name)).toEqual(['sid']);
	expect(cookies[0]).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Lax' });
});

test('Account → Download my data has no secrets; Delete account signs out for good', async ({ browser }) => {
	// a throwaway account, made through an invite
	const admin = await fresh(browser);
	await login(admin);
	await admin.goto('/admin/invites');
	await admin.getByLabel(/Note for yourself/).fill('e2e delete me');
	await admin.getByRole('button', { name: 'Create invite link' }).click();
	const link = (await admin.locator('.linkbox .link').textContent())!.trim();
	const page = await fresh(browser);
	await page.goto(link);
	await fillAccount(page, 'e2e-leaver');
	await page.getByRole('button', { name: 'Create account' }).click();
	await page.waitForURL((u) => !u.pathname.startsWith('/invite'));
	const sid = (await page.context().cookies()).find((c) => c.name === 'sid')!.value;

	await page.goto('/account');
	const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Download my data' }).click()]);
	expect(d.suggestedFilename()).toMatch(/^my-data-\d{4}-\d{2}-\d{2}\.json$/);
	const text = readFileSync((await d.path())!, 'utf8');
	const data = JSON.parse(text);
	expect(data.account.username).toBe('e2e-leaver');
	expect(data.sessions.length).toBeGreaterThan(0);
	expect(text).not.toContain(sid);
	expect(text).not.toMatch(/argon2|password_hash|id_hash|token/);

	await page.getByRole('button', { name: /Delete my account/ }).click();
	await page.getByLabel('Type your username').fill('e2e-leaver');
	await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
	await page.getByRole('button', { name: 'Delete permanently' }).click();
	await expect(page).toHaveURL(/\/login|\/$/);
	await page.goto('/timeline');
	await expect(page).toHaveURL(/\/login/);
	await page.fill('#username', 'e2e-leaver');
	await page.fill('#password', PASSWORD);
	await page.click('button.primary');
	await expect(page.getByRole('alert')).toContainText('Wrong username or password');
});
