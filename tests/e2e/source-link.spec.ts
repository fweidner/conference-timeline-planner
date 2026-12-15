import { expect, test } from '@playwright/test';
import { login } from './helpers.ts';

const REPO = 'https://github.com/fweidner/conference-timeline-planner';

test('the source code is linked under the sign-in form and in the account menu', async ({ page }) => {
	await page.goto('/login');
	await expect(page.getByRole('link', { name: 'Source on GitHub' })).toHaveAttribute('href', REPO);
	await page.screenshot({ path: 'test-results/source-login.png' });
	await login(page);
	await page.locator('.whobtn').click();
	await expect(page.getByRole('menuitem', { name: 'Source on GitHub' })).toHaveAttribute('href', REPO);
	await page.screenshot({ path: 'test-results/source-menu.png', clip: { x: 1040, y: 0, width: 400, height: 320 } });
});
