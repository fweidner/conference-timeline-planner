import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { freshDb } from './helpers.ts';
import { seedPlan, type HolidayFile, type SeedFile } from '../../src/lib/server/seed.ts';
import { db } from '../../src/lib/server/db.ts';
import { loadPlanData } from '../../src/lib/server/plan.ts';
import { createUser } from '../../src/lib/server/users.ts';
import { commit, lastUndoable, listLog } from '../../src/lib/server/changes.ts';
import { setRoleColor } from '../../src/lib/server/planadmin.ts';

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

describe('the authors are AUT', () => {
	it('the seed has the role, on the two periods in which authors work', () => {
		const d = loadPlanData()!;
		expect(d.roles.find((x) => x.code === 'AUT')).toMatchObject({ name: 'Authors', color: '#882255' });
		expect(d.tasks.filter((t) => t.roles.includes('AUT')).map((t) => t.id).sort()).toEqual(['t020', 't082']);
	});
	it('migration 010 adds it to an existing plan once, after the other roles, as in the seed', () => {
		const d = db();
		const seeded = loadPlanData()!.roles.find((r) => r.code === 'AUT');
		d.prepare(`DELETE FROM roles WHERE code = 'AUT'`).run();
		d.exec(sql('010_role_authors.sql'));
		d.exec(sql('010_role_authors.sql'));
		const roles = loadPlanData()!.roles;
		expect(roles.filter((r) => r.code === 'AUT')).toEqual([seeded]);
		expect(roles.at(-1)!.code).toBe('AUT');
	});
	it('the importer reads "AUT" and "Authors", and leaves them out of a plan without the role', async () => {
		const { parseRoles } = await import('../../src/lib/core/importer.ts');
		const known = loadPlanData()!.roles.map((r) => r.code);
		expect(parseRoles('AUT', known)).toEqual({ roles: ['AUT'], unknown: [] });
		expect(parseRoles('Authors + PC', known).roles.sort()).toEqual(['AUT', 'PC']);
		expect(parseRoles('Authors', ['PC'])).toEqual({ roles: [], unknown: [] });
	});
});

describe('role colours', () => {
	const color = (code: string) => loadPlanData()!.roles.find((r) => r.code === code)!.color;
	it('an admin changes one role; the log says who and what, and Ctrl+Z skips it', async () => {
		const u = await createUser({ username: 'admin', password: 'longenough1', isAdmin: true });
		const others = loadPlanData()!.roles.filter((r) => r.code !== 'TPC');
		setRoleColor(u, 'TPC', '#f0e442');
		expect(color('TPC')).toBe('#F0E442');
		expect(loadPlanData()!.roles.filter((r) => r.code !== 'TPC')).toEqual(others);
		setRoleColor(u, 'TPC', '#123abc');
		expect(listLog({ limit: 2 }).map((a) => [a.user, a.summary])).toEqual([
			['admin', 'Changed the colour of role TPC from yellow to #123ABC'],
			['admin', 'Changed the colour of role TPC from blue to yellow']
		]);
		expect(lastUndoable(u)).toBeNull();
	});
	it('the same colour again changes and logs nothing', async () => {
		const u = await createUser({ username: 'admin', password: 'longenough1', isAdmin: true });
		const n = listLog({ limit: 100 }).length;
		setRoleColor(u, 'TPC', color('TPC').toLowerCase());
		expect(listLog({ limit: 100 })).toHaveLength(n);
	});
	it('refuses anything that is not a #RRGGBB colour, and unknown roles', async () => {
		const u = await createUser({ username: 'admin', password: 'longenough1', isAdmin: true });
		for (const bad of ['', 'red', '#12345', '#1234567', '#12345g', '#123456;background:url(//x)', '#123456\n']) {
			expect(() => setRoleColor(u, 'TPC', bad), bad).toThrow('Invalid colour.');
		}
		expect(() => setRoleColor(u, 'NOPE', '#123456')).toThrow('no longer exists');
		expect(color('TPC')).toBe('#0072B2');
	});
});

describe('the supercommittee in the views', () => {
	const SPC_TASKS = ['n006', 'n008']; // before the rebuttal, and the discussion (post-rebuttal reviews and meta-reviews)
	it('has its two checks in the plan, after the PC invites its members', () => {
		const d = loadPlanData()!;
		expect(d.tasks.filter((t) => t.roles.includes('SPC')).map((t) => t.id).sort()).toEqual(SPC_TASKS);
		for (const id of SPC_TASKS) expect(d.deps.some((x) => x.from === 'n005' && x.to === id)).toBe(true);
	});
	it('shows on the Workload view in the weeks of its checks, and nowhere else', async () => {
		const { heatmap, cellKey } = await import('../../src/lib/core/heatmap.ts');
		const d = loadPlanData()!;
		const h = heatmap(d.tasks, d.roles.map((r) => r.code), '2027-01-01', '2027-07-31');
		expect(h.roles).toContain('SPC');
		const busy = h.weeks.filter((w) => (h.cells.get(cellKey('SPC', w.start))?.score ?? 0) > 0).map((w) => w.start);
		expect(busy).toEqual(['2027-05-17', '2027-06-07']);
	});
	it('the role filter shows its checks (and the milestones everyone sees)', async () => {
		const { matches, NO_FILTERS } = await import('../../src/lib/core/filters.ts');
		const d = loadPlanData()!;
		const shown = d.tasks.filter((t) => matches(t, { ...NO_FILTERS, roles: ['SPC'] }, '2027-01-01'));
		expect(shown.filter((t) => t.kind !== 'milestone').map((t) => t.id).sort()).toEqual(SPC_TASKS);
	});
	it('a calendar feed for SPC carries its checks', async () => {
		const { createFeed, renderFeed } = await import('../../src/lib/server/feeds.ts');
		const u = await createUser({ username: 'spc', password: 'longenough1' });
		const { token } = createFeed(u, 'SPC', { roles: ['SPC'], visibility: 'both', scope: 'all' });
		const ics = renderFeed(token)!.ics;
		for (const id of SPC_TASKS) expect(ics).toContain(`UID:${id}.`);
		expect(ics).not.toContain('UID:t011.');
	});
});
