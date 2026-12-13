import type { Page } from '@playwright/test';

export async function login(page: Page, username = 'e2e-admin') {
	await page.goto('/login');
	await page.fill('#username', username);
	await page.fill('#password', 'e2e-password-1');
	await page.click('button.primary');
	await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}
