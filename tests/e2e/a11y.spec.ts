import { expect, test } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';
import { login } from './helpers.ts';

const PAGES = ['/', '/timeline', '/tasks', '/heatmap', '/log', '/account', '/admin', '/admin/plan', '/admin/export', '/feeds', '/snapshots', '/import', '/privacy'];

for (const colorScheme of ['light', 'dark'] as const) {
	test.describe(`WCAG 2.1 AA (${colorScheme})`, () => {
		test.use({ colorScheme });
		test('sign-in page', async ({ page }) => {
			await page.goto('/login');
			const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
			expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
		});
		test('app pages', async ({ page }) => {
			await login(page);
			for (const path of PAGES) {
				await page.goto(path);
				await page.waitForLoadState('networkidle').catch(() => {});
				const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
				expect(r.violations.map((v) => `${path} ${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
			}
		});
	});
}
