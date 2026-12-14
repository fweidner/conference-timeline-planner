/**
 * Every write to tasks and dependencies goes through `commit`: one transaction,
 * one change-log action (with one entry per field), optimistic version checks.
 * `undoLast` reverts the user's last action exactly, if nobody changed those values since.
 */
import { db, now } from './db.ts';
import { COLUMNS, currentPlan, getTask, rowToTask, useTaskId, type TaskRow } from './plan.ts';
import { wouldCreateCycle } from '../core/engine.ts';
import { publish } from './events.ts';
import { isISODate } from '../core/dates.ts';
import { EDITABLE_FIELDS, KINDS, TRACKS, WORKLOAD_DEFAULT, WORKLOADS, type Phase, type Task, type TaskPatch } from '../core/types.ts';

export type NewTask = Omit<Task, 'version' | 'updatedAt' | 'updatedBy'>;

/** The phase fields an edit or an undo can change. */
export type PhasePatch = Partial<Pick<Phase, 'name' | 'color' | 'sort'>>;

export type Op =
	| { op: 'update'; id: string; patch: TaskPatch; version?: number }
	| { op: 'create'; task: NewTask }
	| { op: 'delete'; id: string; version?: number }
	| { op: 'addDep'; from: string; to: string; lag?: number }
	| { op: 'removeDep'; from: string; to: string }
	| { op: 'setLag'; from: string; to: string; lag: number }
	| { op: 'addPhase'; phase: Phase }
	| { op: 'updatePhase'; id: number; patch: PhasePatch }
	| { op: 'deletePhase'; id: number };

/**
 * `phase`: an admin's change to the phases, undoable like any edit.
 * `settings`: plan settings, holidays and other conferences: logged for transparency, never on the undo stack.
 */
export type ActionKind = 'edit' | 'reschedule' | 'create' | 'delete' | 'undo' | 'import' | 'restore' | 'seed' | 'deps' | 'phase' | 'settings';

export class ChangeError extends Error {
	constructor(
		message: string,
		readonly code: 'invalid' | 'not-found' | 'cycle' | 'version' | 'undo-conflict' | 'nothing-to-undo',
		readonly details?: unknown
	) {
		super(message);
	}
}

/** Thrown when a save is based on an outdated version (brief §3a). */
export class VersionConflict extends ChangeError {
	constructor(readonly stale: { id: string; yours: number; theirs: Task; by: string | null }[]) {
		super('Someone else changed this in the meantime.', 'version', stale);
	}
}

export type CommitResult = { actionId: number; tasks: Task[]; removed: string[] };

// ---------------------------------------------------------------------------
// validation

const ok = (b: boolean, msg: string) => {
	if (!b) throw new ChangeError(msg, 'invalid');
};

/** Checks a patch's types and enums. Dates must be valid and ordered. */
export function checkPatch(patch: TaskPatch, base?: Pick<Task, 'kind' | 'start' | 'end'> & Partial<Pick<Task, 'roles' | 'workload' | 'messageTemplate'>>): void {
	const allowed = new Set<string>([...EDITABLE_FIELDS, 'start', 'end']);
	for (const k of Object.keys(patch)) ok(allowed.has(k), `Unknown field: ${k}`);
	if ('title' in patch) ok(typeof patch.title === 'string' && patch.title.trim().length > 0 && patch.title.length <= 300, 'A title is required (at most 300 characters).');
	if ('kind' in patch) ok(KINDS.includes(patch.kind!), 'Invalid kind.');
	if ('workload' in patch) ok(WORKLOADS.includes(patch.workload!), 'Workload must be a level from 1 to 5.');
	if ('track' in patch) ok(TRACKS.includes(patch.track!), 'Invalid track.');
	if ('visibility' in patch) ok(patch.visibility === null || patch.visibility === 'public' || patch.visibility === 'internal', 'Invalid visibility.');
	if ('roles' in patch) ok(Array.isArray(patch.roles) && patch.roles.every((r) => typeof r === 'string'), 'Invalid roles.');
	if ('checklist' in patch)
		ok(Array.isArray(patch.checklist) && patch.checklist.every((c) => typeof c.text === 'string' && typeof c.done === 'boolean'), 'Invalid checklist.');
	if ('links' in patch) {
		ok(Array.isArray(patch.links), 'Invalid links.');
		for (const l of patch.links!) ok(typeof l.label === 'string' && /^(https?:\/\/|mailto:)/i.test(l.url), `Links must start with http(s):// (${l.url}).`);
	}
	for (const f of ['start', 'end'] as const) if (f in patch) ok(patch[f] === null || isISODate(patch[f]), `Invalid ${f} date.`);
	const start = 'start' in patch ? patch.start : base?.start;
	const end = 'end' in patch ? patch.end : base?.end;
	ok((start === null) === (end === null) || start === undefined || end === undefined, 'Set both dates or neither.');
	if (start && end) ok(start <= end, 'The start must not be after the end.');
	const kind = patch.kind ?? base?.kind;
	if (kind === 'milestone' && start && end) ok(start === end, 'A milestone has a single date.');
	// a milestone is a date, not work: no roles, no workload, no message
	if (kind === 'milestone') {
		const roles = 'roles' in patch ? patch.roles : base?.roles;
		const workload = 'workload' in patch ? patch.workload : base?.workload;
		const template = 'messageTemplate' in patch ? patch.messageTemplate : base?.messageTemplate;
		ok(!roles?.length, 'A milestone has no roles.');
		ok(workload === undefined || workload === WORKLOAD_DEFAULT, 'A milestone has no workload.');
		ok(!template, 'A milestone has no message template.');
	}
}

// ---------------------------------------------------------------------------
// low-level row operations (inside a transaction)

const sameJSON = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

function writeFields(id: string, fields: Record<string, unknown>, userId: number | null, at: string): void {
	const sets: string[] = [];
	const vals: unknown[] = [];
	for (const [k, v] of Object.entries(fields)) {
		const c = COLUMNS[k];
		if (!c) throw new ChangeError(`Unknown field: ${k}`, 'invalid');
		sets.push(`${c.col} = ?`);
		vals.push(c.enc(v));
	}
	db()
		.prepare(`UPDATE tasks SET ${sets.join(', ')}, version = version + 1, updated_at = ?, updated_by = ? WHERE id = ?`)
		.run(...vals, at, userId, id);
}

function insertTask(planId: number, t: NewTask, userId: number | null, at: string, version = 1): void {
	const cols = Object.keys(COLUMNS);
	const names = cols.map((k) => COLUMNS[k].col);
	const vals = cols.map((k) => COLUMNS[k].enc((t as Record<string, unknown>)[k]));
	db()
		.prepare(
			`INSERT INTO tasks (id, plan_id, ${names.join(', ')}, version, created_at, updated_at, updated_by)
       VALUES (?, ?, ${names.map(() => '?').join(', ')}, ?, ?, ?, ?)`
		)
		.run(t.id, planId, ...vals, version, at, at, userId);
}

const getRow = (id: string) => db().prepare('SELECT * FROM tasks WHERE id = ?').get(id) as TaskRow | undefined;
const depsOf = (id: string) =>
	db().prepare('SELECT from_task AS "from", to_task AS "to", lag FROM dependencies WHERE from_task = ? OR to_task = ?').all(id, id) as {
		from: string;
		to: string;
		lag: number;
	}[];
const allDeps = () => db().prepare('SELECT from_task AS "from", to_task AS "to" FROM dependencies').all() as { from: string; to: string }[];

/** A phase as the change log records it. */
export function phaseRow(id: number): Phase | null {
	const r = db().prepare('SELECT id, name, color, sort, is_handoff FROM phases WHERE id = ?').get(id) as
		| { id: number; name: string; color: number; sort: number; is_handoff: number }
		| undefined;
	return r ? { id: r.id, name: r.name, color: r.color, sort: r.sort, isHandoff: !!r.is_handoff } : null;
}
/** The phase that already has this name (case and spaces at either end ignored), other than `except`. */
export function phaseNamed(name: string, except?: number): Phase | null {
	const key = name.trim().toLocaleLowerCase();
	const r = (db().prepare('SELECT id, name FROM phases').all() as { id: number; name: string }[]).find(
		(p) => p.id !== except && p.name.trim().toLocaleLowerCase() === key
	);
	return r ? phaseRow(r.id) : null;
}
const nameFree = (name: string, except?: number) => {
	const other = phaseNamed(name, except);
	ok(!other, `There is already a phase called “${other?.name}”.`);
};
const tasksInPhase = (id: number) => (db().prepare('SELECT COUNT(*) n FROM tasks WHERE phase_id = ?').get(id) as { n: number }).n;
const needPhase = (id: unknown) => {
	if (typeof id !== 'number' || !phaseRow(id)) throw new ChangeError('That phase no longer exists.', 'not-found');
};
/** The name a deleted phase had, from the log (null if the log does not say). */
function deletedPhaseName(id: number): string | null {
	const r = db()
		.prepare(
			`SELECT old_value FROM change_entries WHERE field = '__phase' AND new_value = 'null' AND json_extract(old_value, '$.id') = ? ORDER BY id DESC LIMIT 1`
		)
		.get(id) as { old_value: string } | undefined;
	return r ? (JSON.parse(r.old_value) as Phase).name : null;
}

/**
 * The id for a new phase: never one that a deleted phase had while the log still mentions it,
 * so undoing an old change can't put a task into a different phase that happens to have the same id.
 */
export function nextPhaseId(): number {
	const r = db()
		.prepare(
			`SELECT MAX(m) m FROM (SELECT MAX(id) m FROM phases
         UNION ALL SELECT MAX(json_extract(old_value, '$.id')) FROM change_entries WHERE field = '__phase')`
		)
		.get() as { m: number | null };
	return (r.m ?? 0) + 1;
}

const userLabel = (id: number | null): string | null => {
	if (id === null) return null;
	const u = db().prepare('SELECT username, display_name FROM users WHERE id = ?').get(id) as { username: string; display_name: string | null } | undefined;
	return u ? u.display_name || u.username : 'deleted user';
};

function strip(t: Task): NewTask {
	const { version: _v, updatedAt: _a, updatedBy: _b, ...rest } = t;
	return rest;
}

// ---------------------------------------------------------------------------
// commit

export function commit(userId: number | null, kind: ActionKind, summary: string, ops: Op[]): CommitResult {
	const res = commitTx(userId, kind, summary, ops);
	if (res.actionId || res.removed.length) {
		publish({ type: 'change', by: userId, actionId: res.actionId, tasks: res.tasks.map((t) => t.id), removed: res.removed, summary });
	}
	return res;
}

function commitTx(userId: number | null, kind: ActionKind, summary: string, ops: Op[]): CommitResult {
	const plan = currentPlan();
	if (!plan) throw new ChangeError('No plan loaded.', 'not-found');
	const at = now();
	return db().transaction((): CommitResult => {
		// version checks first, so nothing is written when any of them fails
		const stale: VersionConflict['stale'] = [];
		for (const o of ops) {
			if ((o.op === 'update' || o.op === 'delete') && o.version !== undefined) {
				const r = getRow(o.id);
				if (r && r.version !== o.version) stale.push({ id: o.id, yours: o.version, theirs: rowToTask(r), by: userLabel(r.updated_by) });
			}
		}
		if (stale.length) throw new VersionConflict(stale);

		const actionId = Number(
			db()
				.prepare('INSERT INTO change_actions (plan_id, user_id, at, kind, summary) VALUES (?, ?, ?, ?, ?)')
				.run(plan.id, userId, at, kind, summary.slice(0, 300)).lastInsertRowid
		);
		const entry = db().prepare('INSERT INTO change_entries (action_id, task_id, field, old_value, new_value) VALUES (?, ?, ?, ?, ?)');
		const log = (taskId: string | null, field: string, oldV: unknown, newV: unknown) =>
			entry.run(actionId, taskId, field, oldV === undefined ? null : JSON.stringify(oldV), newV === undefined ? null : JSON.stringify(newV));
		const touched = new Set<string>();
		const removed: string[] = [];

		for (const o of ops) {
			switch (o.op) {
				case 'update': {
					const r = getRow(o.id);
					if (!r) throw new ChangeError(`No task ${o.id}.`, 'not-found');
					const cur = rowToTask(r);
					checkPatch(o.patch, cur);
					if ('phaseId' in o.patch && o.patch.phaseId !== cur.phaseId) needPhase(o.patch.phaseId);
					const changed: Record<string, unknown> = {};
					for (const [k, v] of Object.entries(o.patch)) {
						const old = (cur as Record<string, unknown>)[k];
						if (sameJSON(old, v)) continue;
						changed[k] = v;
						log(o.id, k, old, v);
					}
					if (Object.keys(changed).length) {
						writeFields(o.id, changed, userId, at);
						touched.add(o.id);
					}
					break;
				}
				case 'create': {
					checkPatch(
						Object.fromEntries(Object.entries(o.task).filter(([k]) => k !== 'id' && k !== 'sourceRow')) as TaskPatch,
						undefined
					);
					if (getRow(o.task.id)) throw new ChangeError(`Task ${o.task.id} exists.`, 'invalid');
					needPhase(o.task.phaseId);
					insertTask(plan.id, o.task, userId, at);
					useTaskId(plan.id, o.task.id);
					log(o.task.id, '__task', null, o.task);
					touched.add(o.task.id);
					break;
				}
				case 'delete': {
					const r = getRow(o.id);
					if (!r) throw new ChangeError(`No task ${o.id}.`, 'not-found');
					for (const d of depsOf(o.id)) log(null, '__dep', d, null);
					log(o.id, '__task', strip(rowToTask(r)), null);
					db().prepare('DELETE FROM tasks WHERE id = ?').run(o.id);
					useTaskId(plan.id, o.id);
					removed.push(o.id);
					touched.delete(o.id);
					break;
				}
				case 'addDep': {
					if (!getRow(o.from) || !getRow(o.to)) throw new ChangeError('Both tasks must exist.', 'not-found');
					if (wouldCreateCycle(allDeps(), o.from, o.to)) {
						throw new ChangeError('That dependency would create a cycle.', 'cycle', { from: o.from, to: o.to });
					}
					const lag = Math.trunc(o.lag ?? 0);
					const r = db()
						.prepare('INSERT OR IGNORE INTO dependencies (plan_id, from_task, to_task, lag) VALUES (?, ?, ?, ?)')
						.run(plan.id, o.from, o.to, lag);
					if (r.changes) log(null, '__dep', null, { from: o.from, to: o.to, lag });
					break;
				}
				case 'removeDep': {
					const d = db().prepare('SELECT lag FROM dependencies WHERE from_task = ? AND to_task = ?').get(o.from, o.to) as { lag: number } | undefined;
					if (!d) break;
					db().prepare('DELETE FROM dependencies WHERE from_task = ? AND to_task = ?').run(o.from, o.to);
					log(null, '__dep', { from: o.from, to: o.to, lag: d.lag }, null);
					break;
				}
				case 'setLag': {
					const d = db().prepare('SELECT lag FROM dependencies WHERE from_task = ? AND to_task = ?').get(o.from, o.to) as { lag: number } | undefined;
					if (!d) throw new ChangeError('No such dependency.', 'not-found');
					const lag = Math.trunc(o.lag);
					if (d.lag === lag) break;
					db().prepare('UPDATE dependencies SET lag = ? WHERE from_task = ? AND to_task = ?').run(lag, o.from, o.to);
					log(null, '__dep', { from: o.from, to: o.to, lag: d.lag }, { from: o.from, to: o.to, lag });
					break;
				}
				case 'addPhase': {
					const p = o.phase;
					ok(Number.isInteger(p.id) && p.id > 0, 'Invalid phase id.');
					ok(typeof p.name === 'string' && p.name.trim().length > 0, 'A phase needs a name.');
					if (phaseRow(p.id)) throw new ChangeError(`Phase ${p.id} exists.`, 'invalid');
					nameFree(p.name);
					db()
						.prepare('INSERT INTO phases (id, plan_id, name, color, sort, is_handoff) VALUES (?, ?, ?, ?, ?, ?)')
						.run(p.id, plan.id, p.name, p.color, p.sort, p.isHandoff ? 1 : 0);
					log(null, '__phase', null, phaseRow(p.id));
					break;
				}
				case 'updatePhase': {
					const cur = phaseRow(o.id);
					if (!cur) throw new ChangeError('That phase no longer exists.', 'not-found');
					if ('name' in o.patch) {
						ok(typeof o.patch.name === 'string' && o.patch.name.trim().length > 0, 'A phase needs a name.');
						nameFree(o.patch.name!, o.id);
					}
					const next = { ...cur, ...o.patch };
					if (sameJSON(cur, next)) break;
					db().prepare('UPDATE phases SET name = ?, color = ?, sort = ? WHERE id = ?').run(next.name, next.color, next.sort, o.id);
					log(null, '__phase', cur, next);
					break;
				}
				case 'deletePhase': {
					const cur = phaseRow(o.id);
					if (!cur) throw new ChangeError('That phase no longer exists.', 'not-found');
					const n = tasksInPhase(o.id);
					ok(n === 0, `Move or delete its ${n} item(s) first.`);
					db().prepare('DELETE FROM phases WHERE id = ?').run(o.id);
					log(null, '__phase', cur, null);
					break;
				}
			}
		}
		const count = (db().prepare('SELECT COUNT(*) n FROM change_entries WHERE action_id = ?').get(actionId) as { n: number }).n;
		if (count === 0) db().prepare('DELETE FROM change_actions WHERE id = ?').run(actionId);
		return {
			actionId: count ? actionId : 0,
			tasks: [...touched].map((id) => getTask(id)!).filter(Boolean),
			removed
		};
	})();
}

// ---------------------------------------------------------------------------
// undo

type EntryRow = { id: number; task_id: string | null; field: string; old_value: string | null; new_value: string | null };
const parse = (s: string | null) => (s === null ? null : JSON.parse(s));

/** The id of the user's last action that can still be undone, or null. */
export function lastUndoable(userId: number): { id: number; summary: string; at: string } | null {
	return (
		(db()
			.prepare(
				`SELECT id, summary, at FROM change_actions
         WHERE user_id = ? AND undone_at IS NULL AND kind NOT IN ('undo', 'seed', 'settings') ORDER BY id DESC LIMIT 1`
			)
			.get(userId) as { id: number; summary: string; at: string } | undefined) ?? null
	);
}

/**
 * Reverts the user's last action. Refuses (and changes nothing) if any value it touched
 * has been changed since, so an undo never overwrites someone else's work.
 */
export function undoLast(userId: number): CommitResult & { undoneId: number; summary: string } {
	const last = lastUndoable(userId);
	if (!last) throw new ChangeError('Nothing to undo.', 'nothing-to-undo');
	const entries = db().prepare('SELECT * FROM change_entries WHERE action_id = ? ORDER BY id').all(last.id) as EntryRow[];

	return db().transaction(() => {
		const conflicts: string[] = [];
		// a task can go back into a phase only if the phase is there, or this undo brings it back
		const phaseGone = (pid: number) =>
			!phaseRow(pid) && !entries.some((x) => x.field === '__phase' && parse(x.new_value) === null && parse(x.old_value)?.id === pid);
		const goneMsg = (title: string, pid: number) => {
			const name = deletedPhaseName(pid);
			return `“${title}” was in ${name ? `the phase “${name}”, which` : 'a phase that'} has been deleted since.`;
		};
		for (const e of entries) {
			const nv = parse(e.new_value);
			if (e.field === '__task') {
				const exists = e.task_id ? getRow(e.task_id) : undefined;
				if (nv !== null && !exists) conflicts.push(`“${nv.title}” was deleted since.`);
				if (nv === null && exists) conflicts.push(`“${exists.title}” was re-created since.`);
				const ov = parse(e.old_value) as NewTask | null;
				if (nv === null && ov && phaseGone(ov.phaseId)) conflicts.push(goneMsg(ov.title, ov.phaseId));
			} else if (e.field === '__phase') {
				const ov = parse(e.old_value) as Phase | null;
				const cur = phaseRow((nv ?? ov).id);
				if (nv && !ov) {
					// undoing an add removes the phase: it must still be there, and empty once this undo has removed the
					// items the same action created (an import adds phases and their items together)
					const removedHere = entries.filter((x) => x.field === '__task' && x.task_id && parse(x.old_value) === null && parse(x.new_value) !== null).map((x) => x.task_id!);
					const others = removedHere.length
						? (db().prepare(`SELECT COUNT(*) FROM tasks WHERE phase_id = ? AND id NOT IN (${removedHere.map(() => '?').join(',')})`).pluck().get(cur?.id, ...removedHere) as number)
						: cur ? tasksInPhase(cur.id) : 0;
					if (!cur) conflicts.push(`The phase “${nv.name}” was deleted since.`);
					else if (others) conflicts.push(`The phase “${cur.name}” has items now.`);
				} else if (ov && !nv) {
					if (cur) conflicts.push(`Another phase now has the id of “${ov.name}”.`);
					else if (phaseNamed(ov.name)) conflicts.push(`Another phase is called “${phaseNamed(ov.name)!.name}” now.`);
				} else if (ov && nv) {
					if (!cur) conflicts.push(`The phase “${nv.name}” was deleted since.`);
					else if (phaseFields.some((k) => ov[k] !== nv[k] && cur[k] !== nv[k])) conflicts.push(`The phase “${cur.name}” was changed since.`);
					else if (ov.name !== nv.name && phaseNamed(ov.name, cur.id)) conflicts.push(`Another phase is called “${phaseNamed(ov.name, cur.id)!.name}” now.`);
				}
			} else if (e.field === '__dep') {
				// dependency changes are re-applied leniently below
			} else if (e.task_id) {
				const r = getRow(e.task_id);
				if (!r) {
					// task deleted in the same action is handled by the __task entry
					if (!entries.some((x) => x.field === '__task' && x.task_id === e.task_id)) conflicts.push(`A task was deleted since.`);
					continue;
				}
				const cur = (rowToTask(r) as Record<string, unknown>)[e.field];
				if (!sameJSON(cur, nv)) conflicts.push(`“${r.title}”: ${e.field} was changed since by ${userLabel(r.updated_by) ?? 'someone'}.`);
				else if (e.field === 'phaseId' && phaseGone(parse(e.old_value))) conflicts.push(goneMsg(r.title, parse(e.old_value)));
			}
		}
		if (conflicts.length) throw new ChangeError(`Can't undo: ${conflicts.slice(0, 3).join(' ')}`, 'undo-conflict', conflicts);

		const ops: Op[] = [];
		// reverse order: re-create deleted tasks before their dependencies, remove deps before tasks
		for (const e of [...entries].reverse()) {
			const ov = parse(e.old_value);
			const nv = parse(e.new_value);
			if (e.field === '__task') {
				if (nv && !ov) ops.push({ op: 'delete', id: e.task_id! });
				else if (ov && !nv) ops.push({ op: 'create', task: ov as NewTask });
			} else if (e.field === '__dep') {
				if (nv && !ov) ops.push({ op: 'removeDep', from: nv.from, to: nv.to });
				else if (ov && !nv) ops.push({ op: 'addDep', from: ov.from, to: ov.to, lag: ov.lag });
				else if (ov && nv) ops.push({ op: 'setLag', from: ov.from, to: ov.to, lag: ov.lag });
			} else if (e.field === '__phase') {
				if (nv && !ov) ops.push({ op: 'deletePhase', id: nv.id });
				else if (ov && !nv) ops.push({ op: 'addPhase', phase: ov as Phase });
				else if (ov && nv) {
					const patch = Object.fromEntries(phaseFields.filter((k) => ov[k] !== nv[k]).map((k) => [k, ov[k]])) as PhasePatch;
					ops.push({ op: 'updatePhase', id: nv.id, patch });
				}
			} else if (e.task_id) {
				ops.push({ op: 'update', id: e.task_id, patch: { [e.field]: ov } as TaskPatch });
			}
		}
		// group field updates per task so each task gets one version bump
		const merged: Op[] = [];
		const byTask = new Map<string, TaskPatch>();
		for (const o of ops) {
			if (o.op === 'update') {
				const p = byTask.get(o.id);
				if (p) Object.assign(p, o.patch);
				else {
					const patch = { ...o.patch };
					byTask.set(o.id, patch);
					merged.push({ op: 'update', id: o.id, patch });
				}
			} else merged.push(o);
		}
		// creates must come before updates and dependency re-adds
		merged.sort((a, b) => rank(a) - rank(b));
		const res = commit(userId, 'undo', `Undo: ${last.summary}`, merged);
		db().prepare('UPDATE change_actions SET undone_at = ? WHERE id = ?').run(now(), last.id);
		if (res.actionId) db().prepare('UPDATE change_actions SET undo_of = ? WHERE id = ?').run(last.id, res.actionId);
		return { ...res, undoneId: last.id, summary: last.summary };
	})();
}

// phases come back before the tasks that go into them, and go after the tasks that leave them
const rank = (o: Op) => ({ removeDep: 0, addPhase: 1, updatePhase: 1, create: 2, update: 3, setLag: 4, addDep: 5, delete: 6, deletePhase: 7 })[o.op];
const phaseFields = ['name', 'color', 'sort'] as const;

// ---------------------------------------------------------------------------
// reading the log

export type LogAction = {
	id: number;
	at: string;
	kind: ActionKind;
	summary: string;
	user: string;
	userId: number | null;
	undone: boolean;
	undoOf: number | null;
	entries: { taskId: string | null; title: string | null; field: string; old: unknown; new: unknown }[];
};

/** An item's title for its history: the current one, or the last one the log recorded if it was deleted. */
export function itemTitle(taskId: string): string | null {
	const t = getRow(taskId);
	if (t) return t.title;
	const r = db()
		.prepare(`SELECT COALESCE(old_value, new_value) v FROM change_entries WHERE task_id = ? AND field = '__task' ORDER BY id DESC LIMIT 1`)
		.get(taskId) as { v: string } | undefined;
	return r ? ((JSON.parse(r.v) as { title?: string }).title ?? null) : null;
}

export function listLog(opts: { limit?: number; before?: number; taskId?: string } = {}): LogAction[] {
	const limit = Math.min(opts.limit ?? 50, 200);
	const where: string[] = [];
	const args: unknown[] = [];
	if (opts.before) {
		where.push('a.id < ?');
		args.push(opts.before);
	}
	if (opts.taskId) {
		// the item's own fields, its creation and deletion, and the dependencies to or from it (logged without a task id)
		where.push(
			`a.id IN (SELECT action_id FROM change_entries WHERE task_id = ?
         OR (field = '__dep' AND ? IN (json_extract(old_value, '$.from'), json_extract(old_value, '$.to'), json_extract(new_value, '$.from'), json_extract(new_value, '$.to'))))`
		);
		args.push(opts.taskId, opts.taskId);
	}
	const actions = db()
		.prepare(
			`SELECT a.*, u.username, u.display_name FROM change_actions a LEFT JOIN users u ON u.id = a.user_id
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY a.id DESC LIMIT ?`
		)
		.all(...args, limit) as {
		id: number;
		at: string;
		kind: ActionKind;
		summary: string;
		user_id: number | null;
		username: string | null;
		display_name: string | null;
		undone_at: string | null;
		undo_of: number | null;
	}[];
	const entries = db().prepare(
		`SELECT e.*, t.title FROM change_entries e LEFT JOIN tasks t ON t.id = e.task_id WHERE e.action_id = ? ORDER BY e.id`
	);
	return actions.map((a) => ({
		id: a.id,
		at: a.at,
		kind: a.kind,
		summary: a.summary,
		user: a.user_id === null ? (a.kind === 'seed' ? 'system' : 'deleted user') : a.display_name || a.username || 'deleted user',
		userId: a.user_id,
		undone: !!a.undone_at,
		undoOf: a.undo_of,
		entries: (entries.all(a.id) as (EntryRow & { title: string | null })[]).map((e) => {
			const ov = parse(e.old_value);
			const nv = parse(e.new_value);
			return {
				taskId: e.task_id,
				title: e.title ?? (e.field === '__task' ? (ov?.title ?? nv?.title ?? null) : e.field === '__phase' ? (nv?.name ?? ov?.name ?? null) : null),
				field: e.field,
				old: ov,
				new: nv
			};
		})
	}));
}
