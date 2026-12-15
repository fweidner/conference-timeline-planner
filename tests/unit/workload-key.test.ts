import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { freshDb } from './helpers.ts';
import { seedPlan, type HolidayFile, type SeedFile } from '../../src/lib/server/seed.ts';
import { loadPlanData } from '../../src/lib/server/plan.ts';
import { createUser } from '../../src/lib/server/users.ts';
import { lastUndoable, listLog } from '../../src/lib/server/changes.ts';
import { setWorkloadHours } from '../../src/lib/server/planadmin.ts';

const seed = JSON.parse(readFileSync('seed/ismar2027.json', 'utf8')) as SeedFile;
const holidays = JSON.parse(readFileSync('seed/holidays.json', 'utf8')) as HolidayFile;
const DEFAULT = { 1: 1, 2: 2, 3: 4, 4: 6, 5: 8 };
let admin: number;

beforeEach(async () => {
	freshDb();
	seedPlan(seed, holidays);
	admin = await createUser({ username: 'admin', password: 'longenough1', isAdmin: true });
});

describe('the workload key', () => {
	it('starts at 1, 2, 4, 6 and 8 hours per day', () => {
		expect(loadPlanData()!.workloadHours).toEqual(DEFAULT);
	});
	it('is saved and logged with what changed, off the undo stack', () => {
		setWorkloadHours(admin, { ...DEFAULT, 4: 5.5 });
		expect(loadPlanData()!.workloadHours).toEqual({ ...DEFAULT, 4: 5.5 });
		expect(JSON.stringify(listLog())).toContain('Changed the workload key: 4 · High from 6 to 5.5 h per day');
		expect(lastUndoable(admin)).toBeNull();
	});
	it('saving the same key logs nothing', () => {
		setWorkloadHours(admin, { ...DEFAULT });
		expect(JSON.stringify(listLog())).not.toContain('workload key');
	});
	it.each([-1, 24.5, 1.3, NaN, Infinity])('refuses %s hours and keeps the key', (h) => {
		expect(() => setWorkloadHours(admin, { ...DEFAULT, 3: h })).toThrow(/3 · Medium/);
		expect(loadPlanData()!.workloadHours).toEqual(DEFAULT);
	});
});
