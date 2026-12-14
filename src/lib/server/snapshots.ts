/** Snapshots (brief §2): a named copy of all tasks and dependencies. */
import { db, now } from './db.ts';
import { commit, type NewTask, type Op } from './changes.ts';
import { currentPlan, loadPlanData } from './plan.ts';
import { EDITABLE_FIELDS, type Dependency, type Task, type TaskPatch } from '../core/types.ts';

export type SnapshotData = { tasks: NewTask[]; deps: Omit<Dependency, 'id'>[] };
export type SnapshotInfo = { id: number; name: string; createdAt: string; by: string; tasks: number };

const strip = (t: Task): NewTask => {
	const { version: _v, updatedAt: _a, updatedBy: _b, ...rest } = t;
	return rest;
};

export function createSnapshot(userId: number | null, name: string): number {
	const d = loadPlanData();
	if (!d) throw new Error('No plan loaded.');
	const data: SnapshotData = { tasks: d.tasks.map(strip), deps: d.deps.map(({ from, to, lag }) => ({ from, to, lag })) };
	return Number(
		db()
			.prepare('INSERT INTO snapshots (plan_id, name, created_at, created_by, data) VALUES (?, ?, ?, ?, ?)')
			.run(d.plan.id, name.trim().slice(0, 100) || 'Snapshot', now(), userId, JSON.stringify(data)).lastInsertRowid
	);
}

export function listSnapshots(): SnapshotInfo[] {
	return (
		db()
			.prepare(
				`SELECT s.id, s.name, s.created_at, s.created_by, json_array_length(s.data, '$.tasks') n, u.username, u.display_name
         FROM snapshots s LEFT JOIN users u ON u.id = s.created_by ORDER BY s.id DESC`
			)
			.all() as { id: number; name: string; created_at: string; created_by: number | null; n: number; username: string | null; display_name: string | null }[]
	).map((r) => ({ id: r.id, name: r.name, createdAt: r.created_at, by: r.created_by === null ? 'deleted user' : r.display_name || r.username || 'deleted user', tasks: r.n }));
}

export function getSnapshot(id: number): (SnapshotInfo & { data: SnapshotData }) | null {
	const r = db().prepare('SELECT * FROM snapshots WHERE id = ?').get(id) as { id: number; name: string; created_at: string; data: string } | undefined;
	if (!r) return null;
	const info = listSnapshots().find((s) => s.id === id)!;
	return { ...info, data: JSON.parse(r.data) };
}

export function deleteSnapshot(id: number): void {
	db().prepare('DELETE FROM snapshots WHERE id = ?').run(id);
}

/** The operations that turn the current plan into the snapshot. */
export function restoreOps(current: { tasks: Task[]; deps: Dependency[] }, snap: SnapshotData): Op[] {
	const ops: Op[] = [];
	const cur = new Map(current.tasks.map((t) => [t.id, t]));
	const want = new Map(snap.tasks.map((t) => [t.id, t]));
	const key = (d: { from: string; to: string }) => `${d.from}>${d.to}`;
	const wantDeps = new Map(snap.deps.map((d) => [key(d), d]));
	const curDeps = new Map(current.deps.map((d) => [key(d), d]));
	for (const d of current.deps) if (!wantDeps.has(key(d))) ops.push({ op: 'removeDep', from: d.from, to: d.to });
	for (const t of snap.tasks) if (!cur.has(t.id)) ops.push({ op: 'create', task: t });
	for (const t of snap.tasks) {
		const c = cur.get(t.id);
		if (!c) continue;
		const patch: TaskPatch = {};
		for (const f of [...EDITABLE_FIELDS, 'start', 'end'] as const) {
			if (JSON.stringify(c[f] ?? null) !== JSON.stringify(t[f] ?? null)) (patch as Record<string, unknown>)[f] = t[f];
		}
		if (Object.keys(patch).length) ops.push({ op: 'update', id: t.id, patch });
	}
	for (const d of snap.deps) {
		const c = curDeps.get(key(d));
		if (!c) ops.push({ op: 'addDep', from: d.from, to: d.to, lag: d.lag });
		else if (c.lag !== d.lag) ops.push({ op: 'setLag', from: d.from, to: d.to, lag: d.lag });
	}
	for (const t of current.tasks) if (!want.has(t.id)) ops.push({ op: 'delete', id: t.id });
	return ops;
}

/** Restores a snapshot. Takes a snapshot of the current state first. One change-log action, undoable. */
export function restoreSnapshot(userId: number, id: number): { actionId: number; backupId: number; changed: number } {
	const s = getSnapshot(id);
	if (!s) throw new Error('No such snapshot.');
	const backupId = createSnapshot(userId, `Before restoring “${s.name}”`);
	const d = loadPlanData()!;
	const ops = restoreOps(d, s.data);
	const res = commit(userId, 'restore', `Restored snapshot “${s.name}”`, ops);
	return { actionId: res.actionId, backupId, changed: ops.length };
}

/** Removes change-log entries and snapshots older than a date (brief §8; admins call purgeHistory, which also logs it). */
export function purgeBefore(date: string): { actions: number; snapshots: number } {
	if (!currentPlan()) return { actions: 0, snapshots: 0 };
	const iso = `${date}T00:00:00.000Z`;
	return db().transaction(() => ({
		actions: db().prepare('DELETE FROM change_actions WHERE at < ?').run(iso).changes,
		snapshots: db().prepare('DELETE FROM snapshots WHERE created_at < ?').run(iso).changes
	}))();
}
