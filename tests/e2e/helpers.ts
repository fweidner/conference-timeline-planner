import type { Page } from '@playwright/test';

export async function login(page: Page) {
	await page.goto('/login');
	await page.fill('#username', 'e2e-admin');
	await page.fill('#password', 'e2e-password-1');
	await page.click('button.primary');
	await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}
