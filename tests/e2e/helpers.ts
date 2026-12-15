import type { Page } from '@playwright/test';

export async function login(page: Page, username = 'e2e-admin') {
	await page.goto('/login');
	await page.fill('#username', username);
	await page.fill('#password', 'e2e-password-1');
	await page.click('button.primary');
	await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}

/** Filters the timeline to one role (it opens with all roles). */
export async function filterByRole(page: Page, code: string) {
	await page.getByRole('button', { name: 'Filter by role' }).click();
	await page.getByRole('checkbox', { name: new RegExp(`^${code}\\b`) }).check();
	await page.keyboard.press('Escape');
}
