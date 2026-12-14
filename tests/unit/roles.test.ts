import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { freshDb } from './helpers.ts';
import { seedPlan, type HolidayFile, type SeedFile } from '../../src/lib/server/seed.ts';
import { db } from '../../src/lib/server/db.ts';
import { loadPlanData } from '../../src/lib/server/plan.ts';
import { createUser } from '../../src/lib/server/users.ts';
import { commit } from '../../src/lib/server/changes.ts';

const seed = JSON.parse(readFileSync('seed/ismar2027.json', 'utf8')) as SeedFile;
const holidays = JSON.parse(readFileSync('seed/holidays.json', 'utf8')) as HolidayFile;
const sql = (name: string) => readFileSync(`migrations/${name}`, 'utf8');

beforeEach(() => {
	freshDb();
	seedPlan(seed, holidays);
});

describe('the steering committee is STC', () => {
	it('the seed uses STC and no longer SC', () => {
		const d = loadPlanData()!;
		expect(d.roles.map((r) => r.code)).toContain('STC');
		expect(d.roles.map((r) => r.code)).not.toContain('SC');
		expect(d.tasks.find((t) => t.id === 'n002')!.roles).toContain('STC');
	});

	it('migration 008 renames SC everywhere it is stored, the change log included', async () => {
		const d = db();
		const u = await createUser({ username: 'alice', password: 'longenough1' });
		// put the database back to how it was before the rename
		d.prepare(`UPDATE roles SET code = 'SC' WHERE code = 'STC'`).run();
		d.prepare(`UPDATE tasks SET roles = '["TPC","SC"]' WHERE id = 'n002'`).run();
		d.prepare(`UPDATE users SET roles = '["SC"]' WHERE id = ?`).run(u);
		d.prepare(`INSERT INTO feeds (user_id, name, token_hash, filter, created_at) VALUES (?, 'f', 'h', '{"roles":["SC","PC"],"visibility":"both","scope":"all"}', 'x')`).run(u);
		d.prepare(`INSERT INTO snapshots (plan_id, name, created_at, data) VALUES (1, 's', 'x', '{"tasks":[{"id":"n002","title":"SC","roles":["SC"]}],"deps":[]}')`).run();
		commit(u, 'edit', 'roles', [{ op: 'update', id: 't005', patch: { roles: ['SC'] } }]);

		d.exec(sql('008_role_stc.sql'));

		expect(d.prepare(`SELECT code FROM roles WHERE code IN ('SC', 'STC')`).pluck().all()).toEqual(['STC']);
		expect(d.prepare(`SELECT roles FROM tasks WHERE id = 'n002'`).pluck().get()).toBe('["TPC","STC"]');
		expect(d.prepare(`SELECT roles FROM tasks WHERE id = 't005'`).pluck().get()).toBe('["STC"]');
		expect(d.prepare('SELECT roles FROM users WHERE id = ?').pluck().get(u)).toBe('["STC"]');
		expect(JSON.parse(d.prepare('SELECT filter FROM feeds').pluck().get() as string).roles).toEqual(['STC', 'PC']);
		expect(JSON.parse(d.prepare(`SELECT data FROM snapshots WHERE name = 's'`).pluck().get() as string).tasks[0].roles).toEqual(['STC']);
		const e = d.prepare(`SELECT new_value FROM change_entries WHERE field = 'roles' ORDER BY id DESC LIMIT 1`).pluck().get();
		expect(e).toBe('["STC"]');
	});
});

describe('the supercommittee is SPC', () => {
	it('the seed has the role, with a name and description', () => {
		const r = loadPlanData()!.roles.find((x) => x.code === 'SPC');
		expect(r).toMatchObject({ name: 'Supercommittee', color: '#D55E00' });
		expect(r!.description).toMatch(/meta-reviews/);
	});
	it('migration 009 adds it to an existing plan once, after the other roles', () => {
		const d = db();
		d.prepare(`DELETE FROM roles WHERE code = 'SPC'`).run();
		d.exec(sql('009_role_spc.sql'));
		d.exec(sql('009_role_spc.sql'));
		const roles = loadPlanData()!.roles;
		expect(roles.filter((r) => r.code === 'SPC')).toHaveLength(1);
		expect(roles.at(-1)!.code).toBe('SPC');
	});
	it('the importer reads "Supercommittee" as SPC and the old "SC" as STC', async () => {
		const { parseRoles } = await import('../../src/lib/core/importer.ts');
		const known = loadPlanData()!.roles.map((r) => r.code);
		expect(parseRoles('Supercommittee, SC', known).roles.sort()).toEqual(['SPC', 'STC']);
	});
});
