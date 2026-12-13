import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { freshDb } from './helpers.ts';
import { seedPlan, type HolidayFile, type SeedFile } from '../../src/lib/server/seed.ts';
import { createUser } from '../../src/lib/server/users.ts';
import { commit, listLog, undoLast } from '../../src/lib/server/changes.ts';
import { loadPlanData } from '../../src/lib/server/plan.ts';
import { createSnapshot, listSnapshots, purgeBefore, restoreSnapshot } from '../../src/lib/server/snapshots.ts';
import { db } from '../../src/lib/server/db.ts';
import type { Task } from '../../src/lib/core/types.ts';

const seed = JSON.parse(readFileSync('seed/ismar2027.json', 'utf8')) as SeedFile;
const holidays = JSON.parse(readFileSync('seed/holidays.json', 'utf8')) as HolidayFile;
const visible = (tasks: Task[]) => tasks.map(({ version: _v, updatedAt: _a, updatedBy: _b, ...t }) => t);
const deps = () => loadPlanData()!.deps.map((d) => `${d.from}>${d.to}:${d.lag}`).sort();

let u: number;
beforeEach(async () => {
	freshDb();
	seedPlan(seed, holidays);
	u = await createUser({ username: 'alice', password: 'longenough1' });
});

describe('snapshots', () => {
	it('restore brings back tasks and dependencies exactly, after saving the current state', () => {
		const before = visible(loadPlanData()!.tasks);
		const beforeDeps = deps();
		const id = createSnapshot(u, 'Draft A');
		commit(u, 'edit', 'x', [
			{ op: 'update', id: 't004', patch: { title: 'Changed', start: '2026-12-20', end: '2026-12-20' } },
			{ op: 'delete', id: 't003' },
			{ op: 'removeDep', from: 't004', to: 't002' }
		]);
		const r = restoreSnapshot(u, id);
		expect(visible(loadPlanData()!.tasks)).toEqual(before);
		expect(deps()).toEqual(beforeDeps);
		expect(listSnapshots().map((s) => s.name)).toEqual(['Before restoring “Draft A”', 'Draft A']);
		expect(listLog({ limit: 1 })[0]).toMatchObject({ kind: 'restore', id: r.actionId });
	});
	it('a restore is one undo step', () => {
		const id = createSnapshot(u, 'A');
		commit(u, 'edit', 'x', [{ op: 'update', id: 't004', patch: { title: 'Changed' } }]);
		const changed = visible(loadPlanData()!.tasks);
		restoreSnapshot(u, id);
		undoLast(u);
		expect(visible(loadPlanData()!.tasks)).toEqual(changed);
	});
	it('archive and purge removes old log entries and snapshots', () => {
		createSnapshot(u, 'old');
		db().prepare(`UPDATE snapshots SET created_at = '2027-01-01T00:00:00.000Z'`).run();
		db().prepare(`UPDATE change_actions SET at = '2027-01-01T00:00:00.000Z'`).run();
		expect(purgeBefore('2027-12-01')).toEqual({ actions: 1, snapshots: 1 });
		expect(listSnapshots()).toEqual([]);
	});
});
