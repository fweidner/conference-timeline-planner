import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { freshDb } from './helpers.ts';
import { seedPlan, type HolidayFile, type SeedFile } from '../../src/lib/server/seed.ts';
import { createUser } from '../../src/lib/server/users.ts';
import { commit } from '../../src/lib/server/changes.ts';
import { createFeed, renderFeed, revokeFeed } from '../../src/lib/server/feeds.ts';
import { applyReschedule } from '../../src/lib/server/reschedule.ts';
import { loadPlanData } from '../../src/lib/server/plan.ts';

const seed = JSON.parse(readFileSync('seed/ismar2027.json', 'utf8')) as SeedFile;
const holidays = JSON.parse(readFileSync('seed/holidays.json', 'utf8')) as HolidayFile;
const filter = { roles: [], visibility: 'both', scope: 'all' } as const;

let uid: number;
let token: string;
beforeEach(async () => {
	freshDb();
	seedPlan(seed, holidays);
	uid = await createUser({ username: 'alice', password: 'longenough1' });
	token = createFeed(uid, 'All', { ...filter, roles: [] }).token;
});

const event = (ics: string, uidPrefix: string) => ics.split('BEGIN:VEVENT').find((e) => e.includes(`UID:${uidPrefix}.`)) ?? '';

describe('calendar feeds follow the plan', () => {
	it('the same plan gives the same ETag', () => {
		expect(renderFeed(token)!.etag).toBe(renderFeed(token)!.etag);
	});
	it('a moved item shows its new dates, a higher SEQUENCE and a new ETag', () => {
		const before = renderFeed(token)!;
		expect(event(before.ics, 't023')).toContain('DTSTART;VALUE=DATE:20270209');
		const versions = Object.fromEntries(loadPlanData()!.tasks.map((t) => [t.id, t.version]));
		const out = applyReschedule(uid, { edit: { type: 'move', taskId: 't023', start: '2027-02-12' }, resolution: { mode: 'shift' }, versions });
		expect(out.status).toBe('applied');
		const after = renderFeed(token)!;
		expect(event(after.ics, 't023')).toContain('DTSTART;VALUE=DATE:20270212');
		expect(event(after.ics, 't023')).toMatch(/SEQUENCE:[1-9]/);
		expect(after.etag).not.toBe(before.etag);
	});
	it('a deleted item disappears; a revoked feed is gone', () => {
		commit(uid, 'delete', 'del', [{ op: 'delete', id: 't023' }]);
		expect(event(renderFeed(token)!.ics, 't023')).toBe('');
		const tmp = createFeed(uid, 'Tmp', { ...filter, roles: [] });
		expect(renderFeed(tmp.token)).not.toBeNull();
		revokeFeed(tmp.id, uid, false);
		expect(renderFeed(tmp.token)).toBeNull();
	});
});
