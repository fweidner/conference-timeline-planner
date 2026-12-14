import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { freshDb } from './helpers.ts';
import { db } from '../../src/lib/server/db.ts';
import { seedPlan, type HolidayFile, type SeedFile } from '../../src/lib/server/seed.ts';
import { createUser } from '../../src/lib/server/users.ts';
import { getTask, loadPlanData } from '../../src/lib/server/plan.ts';
import { addPhase, deleteHoliday, deletePhase, movePhase, updatePhase } from '../../src/lib/server/planadmin.ts';
import { ChangeError, commit, lastUndoable, listLog, nextPhaseId, undoLast, type NewTask } from '../../src/lib/server/changes.ts';

const seed = JSON.parse(readFileSync('seed/ismar2027.json', 'utf8')) as SeedFile;
const holidays = JSON.parse(readFileSync('seed/holidays.json', 'utf8')) as HolidayFile;

const phases = () => loadPlanData()!.phases.filter((p) => !p.isHandoff);
/** The order of the five test phases A–E, added after the seed's phases. */
const order = () => phases().map((p) => p.name).filter((n) => /^[A-E]$/.test(n));
const idOf = (name: string) => phases().find((p) => p.name === name)!.id;

let u: number;
beforeEach(async () => {
	freshDb();
	seedPlan(seed, holidays);
	u = await createUser({ username: 'alice', password: 'longenough1', isAdmin: true });
	for (const n of ['A', 'B', 'C', 'D', 'E']) addPhase(u, n);
});

describe('movePhase', () => {
	it('swaps with the neighbour', () => {
		movePhase(u, idOf('C'), -1);
		expect(order()).toEqual(['A', 'C', 'B', 'D', 'E']);
		movePhase(u, idOf('C'), 1);
		expect(order()).toEqual(['A', 'B', 'C', 'D', 'E']);
	});
	it('does nothing past either end', () => {
		const first = phases()[0].id;
		movePhase(u, first, -1);
		movePhase(u, idOf('E'), 1);
		expect(phases()[0].id).toBe(first);
		expect(phases().at(-1)!.name).toBe('E');
	});
	it('moves past a given phase, keeping the ones in between in order', () => {
		movePhase(u, idOf('E'), -1, idOf('B'));
		expect(order()).toEqual(['A', 'E', 'B', 'C', 'D']);
		movePhase(u, idOf('A'), 1, idOf('C'));
		expect(order()).toEqual(['E', 'B', 'C', 'A', 'D']);
	});
	it('refuses to move past a phase in the other direction', () => {
		expect(() => movePhase(u, idOf('B'), -1, idOf('D'))).toThrow();
		expect(order()).toEqual(['A', 'B', 'C', 'D', 'E']);
	});
});

describe('undoing phase changes', () => {
	/** A copy of a seed item, put into a test phase. */
	const item = (id: string, phaseId: number): NewTask => {
		const { version: _v, updatedAt: _a, updatedBy: _b, ...t } = getTask('t005')!;
		return { ...t, id, title: `Item ${id}`, phaseId };
	};
	let bob: number;
	beforeEach(async () => {
		bob = await createUser({ username: 'bob', password: 'longenough1', isAdmin: true });
	});

	it('brings back a deleted phase, then the item deleted from it', () => {
		const c = idOf('C');
		commit(u, 'create', 'add', [{ op: 'create', task: item('x001', c) }]);
		commit(u, 'delete', 'del', [{ op: 'delete', id: 'x001' }]);
		const before = phases();
		deletePhase(u, c);
		expect(order()).toEqual(['A', 'B', 'D', 'E']);
		expect(lastUndoable(u)!.summary).toBe('Deleted phase “C”');
		undoLast(u);
		expect(phases()).toEqual(before);
		undoLast(u);
		expect(getTask('x001')).toMatchObject({ title: 'Item x001', phaseId: c });
	});

	it('undoes a rename, a colour change and a move exactly', () => {
		const before = phases();
		updatePhase(u, idOf('B'), { name: 'Bee' });
		expect(lastUndoable(u)!.summary).toBe('Renamed phase “B” to “Bee”');
		updatePhase(u, idOf('Bee'), { color: (before.find((p) => p.name === 'B')!.color + 1) % 8 });
		movePhase(u, idOf('D'), -1);
		expect(order()).toEqual(['A', 'D', 'C', 'E']); // D moved up past “Bee”, which is not a test-phase name any more
		undoLast(u);
		undoLast(u);
		undoLast(u);
		expect(phases()).toEqual(before);
	});

	it('logs nothing when a phase keeps its name and colour', () => {
		const n = listLog({ limit: 200 }).length;
		const p = phases().find((x) => x.name === 'A')!;
		updatePhase(u, p.id, { name: ' A ', color: p.color });
		expect(listLog({ limit: 200 })).toHaveLength(n);
	});

	it('undoes an add only while the phase is empty', () => {
		const f = addPhase(u, 'F');
		commit(bob, 'create', 'bob adds', [{ op: 'create', task: item('x002', f) }]);
		expect(() => undoLast(u)).toThrow(/“F” has items now/);
		expect(phases().some((p) => p.id === f)).toBe(true);
		commit(bob, 'delete', 'bob deletes', [{ op: 'delete', id: 'x002' }]);
		undoLast(u);
		expect(phases().some((p) => p.id === f)).toBe(false);
	});

	it('refuses to put an item back into a phase someone else deleted, says which, and changes nothing', () => {
		const c = idOf('C');
		commit(u, 'create', 'add', [{ op: 'create', task: item('x003', c) }]);
		commit(u, 'delete', 'del', [{ op: 'delete', id: 'x003' }]);
		deletePhase(bob, c);
		expect(() => undoLast(u)).toThrow(/“Item x003” was in the phase “C”, which has been deleted since/);
		expect(getTask('x003')).toBeNull();
		// the same for an item moved out of the phase
		commit(u, 'create', 'add', [{ op: 'create', task: item('x004', idOf('D')) }]);
		commit(u, 'edit', 'move', [{ op: 'update', id: 'x004', patch: { phaseId: idOf('E') } }]);
		deletePhase(bob, idOf('D'));
		expect(() => undoLast(u)).toThrow(/phase “D”, which has been deleted since/);
		expect(getTask('x004')!.phaseId).toBe(idOf('E'));
	});

	it('refuses to undo a phase change someone else changed again', () => {
		updatePhase(u, idOf('B'), { name: 'Bee' });
		updatePhase(bob, idOf('Bee'), { name: 'Bea' });
		expect(() => undoLast(u)).toThrow(/“Bea” was changed since/);
		// a reorder by someone else does not block undoing a rename
		updatePhase(u, idOf('C'), { name: 'Sea' });
		movePhase(bob, idOf('Sea'), -1);
		undoLast(u);
		expect(phases().some((p) => p.name === 'C')).toBe(true);
	});

	it('a new phase never takes the id of a deleted one', () => {
		const e = idOf('E');
		deletePhase(u, e);
		const f = addPhase(u, 'F');
		expect(f).toBeGreaterThan(e);
		undoLast(u); // F goes
		undoLast(u); // E comes back
		expect(idOf('E')).toBe(e);
	});

	it('an item cannot be saved into a phase that is gone', () => {
		expect(() => commit(u, 'edit', 'x', [{ op: 'update', id: 't005', patch: { phaseId: 9999 } }])).toThrow(/phase no longer exists/);
		expect(() => commit(u, 'create', 'x', [{ op: 'create', task: item('x005', 9999) }])).toThrow(ChangeError);
	});

	it('the log lists phase changes as done, and settings changes never go on the undo stack', () => {
		const added = listLog({ limit: 1 })[0];
		expect(added).toMatchObject({ kind: 'phase', summary: 'Added phase “E”', undone: false });
		expect(added.entries[0]).toMatchObject({ field: '__phase', title: 'E', old: null });
		deleteHoliday(u, loadPlanData()!.holidays[0].id);
		expect(listLog({ limit: 1 })[0]).toMatchObject({ kind: 'settings', summary: 'Removed a holiday', undone: false });
		expect(lastUndoable(u)!.summary).toBe('Added phase “E”');
	});

	it('migration 007 takes the old settings rows off the "undone" list, and leaves real undos alone', () => {
		const d = db();
		const planId = loadPlanData()!.plan.id;
		const at = new Date().toISOString();
		const legacy = Number(
			d.prepare(`INSERT INTO change_actions (plan_id, user_id, at, kind, summary, undone_at) VALUES (?, ?, ?, 'edit', 'Deleted a phase', ?)`).run(planId, u, at, at)
				.lastInsertRowid
		);
		const real = commit(u, 'edit', 'rename', [{ op: 'update', id: 't005', patch: { title: 'Renamed' } }]).actionId;
		undoLast(u);
		d.exec(readFileSync('migrations/007_settings_log.sql', 'utf8'));
		const row = (id: number) => d.prepare('SELECT kind, undone_at FROM change_actions WHERE id = ?').get(id) as { kind: string; undone_at: string | null };
		expect(row(legacy)).toEqual({ kind: 'settings', undone_at: null });
		expect(row(real).kind).toBe('edit');
		expect(row(real).undone_at).not.toBeNull();
	});
});

describe('phase names', () => {
	it('refuses a name another phase has, whatever the case or surrounding spaces', () => {
		expect(() => updatePhase(u, idOf('B'), { name: 'a' })).toThrow('There is already a phase called “A”.');
		expect(() => updatePhase(u, idOf('B'), { name: '  Prepare ' })).toThrow(/already a phase called “Prepare”/);
		expect(() => addPhase(u, 'c')).toThrow(/already a phase called “C”/);
		expect(order()).toEqual(['A', 'B', 'C', 'D', 'E']);
	});
	it('lets a phase change the case of its own name', () => {
		updatePhase(u, idOf('B'), { name: 'b' });
		expect(phases().some((p) => p.name === 'b')).toBe(true);
	});
	it('refuses through commit too (import, undo)', () => {
		expect(() => commit(u, 'phase', 'x', [{ op: 'addPhase', phase: { id: 999, name: 'D', color: 0, sort: 99, isHandoff: false } }])).toThrow(ChangeError);
		expect(() => commit(u, 'phase', 'x', [{ op: 'updatePhase', id: idOf('E'), patch: { name: 'd' } }])).toThrow(ChangeError);
	});
	it('an undo that would bring back a name taken since says so and changes nothing', async () => {
		const bob = await createUser({ username: 'bob', password: 'longenough1', isAdmin: true });
		updatePhase(u, idOf('A'), { name: 'Alpha' });
		updatePhase(bob, idOf('B'), { name: 'A' });
		expect(() => undoLast(u)).toThrow(/^Can't undo: Another phase is called “A” now\.$/);
		expect(order()).toEqual(['Alpha', 'A', 'C', 'D', 'E'].filter((n) => /^[A-E]$/.test(n)));
		expect(phases().some((p) => p.name === 'Alpha')).toBe(true);
	});
	it('so does undoing a phase delete when its name was taken since', async () => {
		const bob = await createUser({ username: 'bob', password: 'longenough1', isAdmin: true });
		deletePhase(u, idOf('D'));
		addPhase(bob, 'd');
		expect(() => undoLast(u)).toThrow(/Another phase is called “d” now/);
		expect(order()).toEqual(['A', 'B', 'C', 'E']);
	});
});

describe('undoing an action that added phases and their items together (an import)', () => {
	it('removes the items and the phases in one step', () => {
		const before = loadPlanData()!;
		const id = nextPhaseId();
		const { version: _v, updatedAt: _a, updatedBy: _b, ...base } = getTask('t005')!;
		commit(u, 'import', 'Imported 2 items', [
			{ op: 'addPhase', phase: { id, name: 'Imported', color: 0, sort: 99, isHandoff: false } },
			{ op: 'create', task: { ...base, id: 'x101', title: 'One', phaseId: id } },
			{ op: 'create', task: { ...base, id: 'x102', title: 'Two', phaseId: id } }
		]);
		undoLast(u);
		const after = loadPlanData()!;
		expect(after.phases).toEqual(before.phases);
		expect(after.tasks.map((t) => t.id)).toEqual(before.tasks.map((t) => t.id));
	});
	it('still refuses when someone else has put an item into the new phase since', async () => {
		const bob = await createUser({ username: 'bob2', password: 'longenough1', isAdmin: true });
		const id = nextPhaseId();
		const { version: _v, updatedAt: _a, updatedBy: _b, ...base } = getTask('t005')!;
		commit(u, 'import', 'Imported 1 item', [
			{ op: 'addPhase', phase: { id, name: 'Imported', color: 0, sort: 99, isHandoff: false } },
			{ op: 'create', task: { ...base, id: 'x103', title: 'Mine', phaseId: id } }
		]);
		commit(bob, 'create', 'bob adds', [{ op: 'create', task: { ...base, id: 'x104', title: 'Bob', phaseId: id } }]);
		expect(() => undoLast(u)).toThrow(/“Imported” has items now/);
	});
});
