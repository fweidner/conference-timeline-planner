import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { freshDb } from './helpers.ts';
import { seedPlan, type HolidayFile, type SeedFile } from '../../src/lib/server/seed.ts';
import { loadPlanData } from '../../src/lib/server/plan.ts';
import { splitDuplicates, type Draft } from '../../src/lib/core/importer.ts';
import { planReimportUpdates } from '../../src/lib/core/reimport.ts';
import type { PlanData, Task } from '../../src/lib/core/types.ts';

const seed = JSON.parse(readFileSync('seed/ismar2027.json', 'utf8')) as SeedFile;
const holidays = JSON.parse(readFileSync('seed/holidays.json', 'utf8')) as HolidayFile;

let d: PlanData;
beforeEach(() => {
	freshDb();
	seedPlan(seed, holidays);
	d = loadPlanData()!;
});

/** The row the tool's own export would write for an item, with some values changed. */
function row(id: string, o: Partial<Draft> = {}): Draft {
	const t = d.tasks.find((x) => x.id === id)!;
	return {
		row: 2, id, kind: t.kind, title: t.title, phase: d.phases.find((p) => p.id === t.phaseId)!.name, roles: [...t.roles], start: t.start, end: t.end,
		done: t.done, notes: t.notes, pcsNote: t.pcsNote, workload: t.workload, visibility: t.visibility, pinned: t.pinned, aoe: t.aoe, durationLocked: t.durationLocked, ...o
	};
}
const run = (rows: Draft[], tasks: Task[] = d.tasks) => {
	const { duplicates } = splitDuplicates(rows, tasks, d.phases);
	return planReimportUpdates(duplicates, { tasks, deps: d.deps, phases: d.phases, anchorTaskId: d.plan.anchorTaskId });
};

describe('re-import with updates', () => {
	it('an unchanged export updates nothing', () => {
		const r = run(d.tasks.map((t) => row(t.id)));
		expect(r.updates).toEqual([]);
		expect(r.unchanged).toBe(d.tasks.length);
	});

	it('applies changed fields and lists them', () => {
		const r = run([row('t005', { title: 'Get PCS access (renamed)', notes: 'from the sheet', done: true, roles: ['APC', 'PC'], workload: 4 })]);
		expect(r.updates).toHaveLength(1);
		expect(r.updates[0].patch).toEqual({ title: 'Get PCS access (renamed)', notes: 'from the sheet', done: true, roles: ['APC', 'PC'], workload: 4 });
		expect(r.updates[0].changes.map((c) => c.field)).toEqual(['Title', 'Done', 'Notes', 'Roles', 'Workload']);
		expect(r.updates[0].dates).toBeNull();
	});

	it('moves only the item itself through the engine, and reports dependencies it leaves broken', () => {
		const t011 = d.tasks.find((t) => t.id === 't011')!; // depends on t008
		const r = run([row('t008', { start: '2027-01-14', end: '2027-01-16' })]);
		expect(r.updates[0].dates).toEqual({ start: '2027-01-14', end: '2027-01-16' });
		expect(r.updates.map((u) => u.taskId)).toEqual(['t008']); // its successor is not shifted
		expect(r.broken.map((v) => `${v.from}>${v.to}`)).toContain('t008>t011');
		expect(d.tasks.find((t) => t.id === 't011')).toEqual(t011);
	});

	it('never moves a pinned deadline or the anchor, and never unschedules', () => {
		const pinned = d.tasks.find((t) => t.pinned && t.id !== d.plan.anchorTaskId)!;
		const r1 = run([row(pinned.id, { start: '2027-06-01', end: '2027-06-01' })]);
		expect(r1.updates[0].dates).toBeNull();
		expect(r1.updates[0].notApplied[0]).toMatch(/pinned, so it is never moved by an import/);

		const unpinnedAnchor = d.tasks.map((t) => (t.id === d.plan.anchorTaskId ? { ...t, pinned: false } : t));
		const r2 = run([row(d.plan.anchorTaskId!, { start: '2027-03-20', end: '2027-03-20' })], unpinnedAnchor);
		expect(r2.updates[0].notApplied[0]).toMatch(/the anchor/);

		const r3 = run([row('t005', { start: null, end: null })]);
		expect(r3.updates[0].dates).toBeNull();
		expect(r3.updates[0].notApplied[0]).toMatch(/never unschedules/);
	});

	it('does not change the kind, and a new phase name is created, not guessed', () => {
		const r = run([row('t005', { kind: 'buffer', phase: 'Brand new phase' })]);
		expect(r.updates[0].notApplied[0]).toMatch(/^kind task → buffer/);
		expect(r.updates[0].patch.kind).toBeUndefined();
		expect(r.updates[0].newPhase).toBe('Brand new phase');
		const moved = run([row('t005', { phase: 'call for papers' })]);
		expect(moved.updates[0].patch.phaseId).toBe(d.phases.find((p) => p.name === 'Call for Papers')!.id);
	});

	it('a date the engine refuses is listed, not applied', () => {
		const r = run([row('t005', { start: '2027-01-10', end: '2027-01-05' })]);
		// the importer swaps such dates; here they come in as given, so the engine refuses them
		expect(r.updates[0].dates).toBeNull();
		expect(r.updates[0].notApplied[0]).toMatch(/^dates .*→/);
	});
});
