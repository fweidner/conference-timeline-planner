import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { freshDb } from './helpers.ts';
import { seedPlan, type HolidayFile, type SeedFile } from '../../src/lib/server/seed.ts';
import { createUser } from '../../src/lib/server/users.ts';
import { ChangeError, commit, listLog, undoLast, VersionConflict } from '../../src/lib/server/changes.ts';
import { getTask, loadPlanData } from '../../src/lib/server/plan.ts';
import { applyReschedule } from '../../src/lib/server/reschedule.ts';
import { deleteUser } from '../../src/lib/server/users.ts';
import type { Task } from '../../src/lib/core/types.ts';

const seed = JSON.parse(readFileSync('seed/ismar2027.json', 'utf8')) as SeedFile;
const holidays = JSON.parse(readFileSync('seed/holidays.json', 'utf8')) as HolidayFile;

/** User-visible state: everything except version bookkeeping. */
const visible = (tasks: Task[]) => tasks.map(({ version: _v, updatedAt: _a, updatedBy: _b, ...t }) => t);
const versions = () => Object.fromEntries(loadPlanData()!.tasks.map((t) => [t.id, t.version]));

let alice: number;
let bob: number;
beforeEach(async () => {
	freshDb();
	seedPlan(seed, holidays);
	alice = await createUser({ username: 'alice', password: 'longenough1' });
	bob = await createUser({ username: 'bob', password: 'longenough1', isAdmin: true });
});

describe('the seed', () => {
	it('loads every item, dependency and holiday', () => {
		const d = loadPlanData()!;
		expect(d.tasks).toHaveLength(59);
		expect(d.deps).toHaveLength(46);
		expect(d.holidays).toHaveLength(13);
		expect(d.plan.anchorTaskId).toBe('t034');
		expect(d.tasks.filter((t) => t.pinned)).toHaveLength(5);
		expect(d.tasks.filter((t) => !t.start).map((t) => t.id).sort()).toEqual(['b001', 'h004', 't086']);
		expect(d.phases.at(-1)).toMatchObject({ name: 'Hand-offs', isHandoff: true });
	});
});

describe('version checks', () => {
	it('a stale save is rejected and nothing is written', () => {
		const t = getTask('h001')!;
		commit(alice, 'edit', 'a', [{ op: 'update', id: 'h001', patch: { title: 'Alice' }, version: t.version }]);
		expect(() => commit(bob, 'edit', 'b', [{ op: 'update', id: 'h001', patch: { title: 'Bob' }, version: t.version }])).toThrow(VersionConflict);
		expect(getTask('h001')!.title).toBe('Alice');
	});
	it('the conflict says who changed it', () => {
		const t = getTask('h001')!;
		commit(alice, 'edit', 'a', [{ op: 'update', id: 'h001', patch: { done: true }, version: t.version }]);
		try {
			commit(bob, 'edit', 'b', [{ op: 'update', id: 'h001', patch: { done: false }, version: t.version }]);
		} catch (e) {
			expect((e as VersionConflict).stale[0]).toMatchObject({ id: 'h001', by: 'alice' });
		}
	});
	it('rejects invalid values', () => {
		expect(() => commit(alice, 'edit', 'x', [{ op: 'update', id: 'h001', patch: { workload: 'extreme' as never } }])).toThrow(ChangeError);
		expect(() => commit(alice, 'edit', 'x', [{ op: 'update', id: 'h001', patch: { workload: 6 as never } }])).toThrow(ChangeError);
		expect(() => commit(alice, 'edit', 'x', [{ op: 'update', id: 'h001', patch: { title: '  ' } }])).toThrow(ChangeError);
	});
});

describe('dependencies', () => {
	it('rejects cycles when they are created', () => {
		// t002 (Release CfP) depends on t004; t004 → t002 → … adding t002 → t004 closes a cycle
		expect(() => commit(alice, 'deps', 'x', [{ op: 'addDep', from: 't002', to: 'h001' }])).toThrow(/cycle/);
	});
});

describe('rescheduling and undo', () => {
	it('a shift is one log entry and one undo step, and undo restores exactly the previous state', () => {
		const before = visible(loadPlanData()!.tasks);
		// move "Release CfP" 3 days later and shift everything after it
		const out = applyReschedule(alice, {
			edit: { type: 'move', taskId: 't002', start: '2026-12-26' },
			resolution: { mode: 'shift' },
			versions: versions()
		});
		expect(out.status).toBe('applied');
		const moved = out.status === 'applied' ? out.tasks.length : 0;
		expect(moved).toBeGreaterThan(1);
		const log = listLog({ limit: 5 });
		expect(log[0]).toMatchObject({ kind: 'reschedule', user: 'alice' });
		expect(log[0].entries.length).toBe(moved * 2); // start + end per task
		expect(visible(loadPlanData()!.tasks)).not.toEqual(before);

		undoLast(alice);
		expect(visible(loadPlanData()!.tasks)).toEqual(before);
		expect(listLog({ limit: 1 })[0]).toMatchObject({ kind: 'undo', undoOf: log[0].id });
	});

	it('undo applies to my last action, not to someone else’s', () => {
		commit(alice, 'edit', 'alice edits', [{ op: 'update', id: 'h001', patch: { title: 'A' } }]);
		commit(bob, 'edit', 'bob edits', [{ op: 'update', id: 't005', patch: { title: 'B' } }]);
		const r = undoLast(alice);
		expect(r.summary).toBe('alice edits');
		expect(getTask('h001')!.title).toBe('Public deadline list to web chairs for the CfP page');
		expect(getTask('t005')!.title).toBe('B');
	});

	it('refuses to undo over someone else’s later change', () => {
		commit(alice, 'edit', 'alice edits', [{ op: 'update', id: 'h001', patch: { title: 'A' } }]);
		commit(bob, 'edit', 'bob edits', [{ op: 'update', id: 'h001', patch: { title: 'B' } }]);
		expect(() => undoLast(alice)).toThrow(/changed since by bob/);
		expect(getTask('h001')!.title).toBe('B');
	});

	it('undoes a delete, including its dependencies', () => {
		const before = loadPlanData()!;
		commit(alice, 'delete', 'del', [{ op: 'delete', id: 't002' }]);
		expect(getTask('t002')).toBeNull();
		undoLast(alice);
		const after = loadPlanData()!;
		expect(visible(after.tasks)).toEqual(visible(before.tasks));
		const deps = (d: typeof before) => d.deps.map((x) => `${x.from}>${x.to}:${x.lag}`).sort();
		expect(deps(after)).toEqual(deps(before));
	});

	it('a stale preview is not applied; the fresh analysis comes back instead', () => {
		const v = versions();
		commit(bob, 'edit', 'bob', [{ op: 'update', id: 't003', patch: { done: true } }]); // t003 follows t002
		const out = applyReschedule(alice, {
			edit: { type: 'move', taskId: 't002', start: '2026-12-26' },
			resolution: { mode: 'shift' },
			versions: v
		});
		expect(out.status).toBe('stale');
	});

	it('a deleted account’s entries are attributed to "deleted user"', () => {
		commit(alice, 'edit', 'alice edits', [{ op: 'update', id: 'h001', patch: { title: 'A' } }]);
		deleteUser(alice);
		expect(listLog({ limit: 1 })[0].user).toBe('deleted user');
	});
});
