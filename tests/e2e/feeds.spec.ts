import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { login } from './helpers.ts';

// iCal feeds, fetched as a calendar app does: no cookie, only the secret address.

const unfold = (ics: string) => ics.replace(/\r\n[ \t]/g, '');
const events = (ics: string) => unfold(ics).split('BEGIN:VEVENT').slice(1).map((e) => e.split('END:VEVENT')[0]);
const prop = (ev: string, name: string) => ev.match(new RegExp(`^${name}[;:](.*)$`, 'm'))?.[1] ?? null;

async function newFeed(page: Page, name: string, roles: string[] | 'keep') {
	await page.goto('/feeds');
	await page.getByLabel('Name').fill(name);
	if (roles !== 'keep') for (const box of await page.locator('fieldset input[name=roles]').all()) await box.setChecked(roles.includes((await box.getAttribute('value'))!));
	await page.getByRole('button', { name: 'Create feed' }).click();
	return (await page.locator('.linkbox .link').textContent())!.trim();
}
async function calendarApp(browser: Browser): Promise<APIRequestContext> {
	return (await browser.newContext()).request; // no session cookie
}
const itemEvent = (ics: string, title: string) => events(ics).find((e) => prop(e, 'SUMMARY')?.startsWith(title)) ?? null;

test('a feed by role holds that role’s items and the deadlines, in a valid calendar', async ({ page, browser }) => {
	await login(page, 'e2e-pc');
	const link = await newFeed(page, 'E2E PC dates', 'keep'); // the user's own role (PC) is ticked
	expect(link).toMatch(/^http:\/\/localhost:\d+\/feeds\/[\w-]{20,}\.ics$/);
	const app = await calendarApp(browser);
	const res = await app.get(link);
	expect(res.status()).toBe(200);
	expect(res.headers()['content-type']).toMatch(/^text\/calendar/);
	const ics = await res.text();

	// RFC 5545 basics that calendar apps rely on
	expect(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:')).toBe(true);
	expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
	for (const line of ics.split('\r\n')) expect(Buffer.byteLength(line), line).toBeLessThanOrEqual(75);
	const evs = events(ics);
	expect(evs.length).toBeGreaterThan(10);
	for (const e of evs) for (const p of ['UID', 'DTSTAMP', 'DTSTART', 'DTEND', 'SUMMARY']) expect(prop(e, p), `${p} in ${prop(e, 'SUMMARY')}`).not.toBeNull();
	expect(new Set(evs.map((e) => prop(e, 'UID'))).size, 'UIDs are unique').toBe(evs.length);

	// only PC tasks, and every deadline
	for (const e of evs) {
		const milestone = prop(e, 'CATEGORIES') === 'Milestone';
		expect(milestone || /Roles: .*\bPC\b/.test(prop(e, 'DESCRIPTION') ?? ''), prop(e, 'SUMMARY')!).toBe(true);
	}
	const paper = itemEvent(ics, 'Paper Submission')!;
	expect(prop(paper, 'SUMMARY')).toBe('Paper Submission (AoE)');
	expect(prop(paper, 'DTSTART')).toBe('VALUE=DATE:20270315');
	expect(prop(paper, 'DESCRIPTION')).toContain('= 11:59 UTC on 2027-03-16');
});

test('a feed follows date changes, answers 304 when nothing changed, and stops when revoked', async ({ page, browser }) => {
	await login(page, 'e2e-pc');
	// an item of our own, so the seed stays as other tests expect
	await page.goto('/tasks');
	const add = page.getByRole('textbox', { name: /^New item in / }).first();
	await add.fill('E2E feed item');
	await add.press('Enter');
	const idOf = () =>
		page.locator('tr[data-task]').evaluateAll((els) => els.find((e) => (e.querySelector('input[aria-label=Title]') as HTMLInputElement).value === 'E2E feed item')?.getAttribute('data-task') ?? null);
	await expect.poll(idOf).not.toBeNull();
	const row = page.locator(`tr[data-task="${await idOf()}"]`);
	const start = row.getByRole('textbox', { name: 'Start' });
	await start.fill('2027-02-01');
	await start.press('Enter');
	await expect.poll(() => row.getByRole('textbox', { name: 'End' }).inputValue()).not.toBe('');

	const link = await newFeed(page, 'E2E all roles', []);
	const app = await calendarApp(browser);
	const first = await app.get(link);
	const ev1 = itemEvent(await first.text(), 'E2E feed item')!;
	expect(prop(ev1, 'DTSTART')).toBe('VALUE=DATE:20270201');
	const etag = first.headers()['etag'];
	expect(etag).toBeTruthy();
	expect((await app.get(link, { headers: { 'If-None-Match': etag } })).status(), 'unchanged plan').toBe(304);

	await page.goto('/tasks');
	await start.fill('2027-01-28'); // earlier: the item is one day long, so a later start would end before it starts
	await start.press('Enter');
	await expect.poll(async () => prop(itemEvent(await (await app.get(link)).text(), 'E2E feed item')!, 'DTSTART')).toBe('VALUE=DATE:20270128');
	const second = await app.get(link, { headers: { 'If-None-Match': etag } });
	expect(second.status(), 'changed plan').toBe(200);
	const ev2 = itemEvent(await second.text(), 'E2E feed item')!;
	expect(Number(prop(ev2, 'SEQUENCE'))).toBeGreaterThan(Number(prop(ev1, 'SEQUENCE')));
	expect(prop(ev2, 'UID')).toBe(prop(ev1, 'UID'));

	// revoke (it asks first)
	await page.goto('/feeds');
	const feedRow = page.locator('tr', { hasText: 'E2E all roles' }).first();
	await feedRow.getByRole('button', { name: 'Revoke E2E all roles' }).click();
	await feedRow.getByRole('button', { name: 'Yes' }).click();
	await expect(feedRow.locator('.tag')).toHaveText('revoked');
	expect((await app.get(link)).status()).toBe(404);
	expect((await app.get(link.replace(/[\w-]{20,}\.ics$/, 'not-a-real-token.ics'))).status()).toBe(404);
});

test('the public feed has public deadlines only, with no roles or notes', async ({ page, browser }) => {
	await login(page);
	await page.goto('/feeds');
	await page.getByRole('button', { name: 'Create a public feed' }).click();
	const link = (await page.locator('.linkbox .link').textContent())!.trim();
	const ics = await (await (await calendarApp(browser)).get(link)).text();
	const evs = events(ics);
	expect(evs.length).toBeGreaterThan(0);
	const plan = (await page.evaluate(async () => (await (await fetch('/api/plan')).json()).data)) as { tasks: { title: string; kind: string; visibility: string | null; start: string | null }[] };
	const publicTitles = plan.tasks.filter((t) => t.kind === 'milestone' && t.visibility === 'public' && t.start).map((t) => t.title).sort();
	expect(evs.map((e) => prop(e, 'SUMMARY')!.replace(/ \(AoE\)$/, '')).sort()).toEqual(publicTitles);
	expect(ics).not.toMatch(/Roles:|CATEGORIES|Phase:/);
});
