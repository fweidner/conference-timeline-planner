/** Reads and writes the plan. All writes go through changes.ts so they are logged. */
import { db } from './db.ts';
import type {
	Dependency,
	Holiday,
	OtherConference,
	Phase,
	Plan,
	PlanData,
	Role,
	Task
} from '../core/types.ts';
import { toWorkload } from '../core/types.ts';
import { getSettings } from './settings.ts';

export type TaskRow = {
	id: string;
	plan_id: number;
	kind: Task['kind'];
	title: string;
	phase_id: number;
	start: string | null;
	end: string | null;
	notes: string | null;
	pcs_note: string | null;
	workload_level: number;
	track: Task['track'];
	done: number;
	sort: number;
	duration_locked: number;
	pinned: number;
	visibility: Task['visibility'];
	aoe: number;
	roles: string;
	checklist: string;
	links: string;
	recurrence: string | null;
	message_template: string | null;
	handoff: string | null;
	review_flags: string;
	source_row: number | null;
	version: number;
	created_at: string;
	updated_at: string;
	updated_by: number | null;
};

const json = <T>(s: string | null, fallback: T): T => (s ? (JSON.parse(s) as T) : fallback);

export function rowToTask(r: TaskRow): Task {
	return {
		id: r.id,
		kind: r.kind,
		title: r.title,
		phaseId: r.phase_id,
		start: r.start,
		end: r.end,
		notes: r.notes,
		pcsNote: r.pcs_note,
		workload: toWorkload(r.workload_level),
		track: r.track,
		done: !!r.done,
		sort: r.sort,
		durationLocked: !!r.duration_locked,
		pinned: !!r.pinned,
		visibility: r.visibility,
		aoe: !!r.aoe,
		roles: json(r.roles, []),
		checklist: json(r.checklist, []),
		links: json(r.links, []),
		recurrence: json(r.recurrence, null),
		messageTemplate: json(r.message_template, null),
		handoff: json(r.handoff, null),
		reviewFlags: json(r.review_flags, []),
		sourceRow: r.source_row,
		version: r.version,
		updatedAt: r.updated_at,
		updatedBy: r.updated_by
	};
}

/** Task field → column, and how to store the value. */
export const COLUMNS: Record<string, { col: string; enc: (v: unknown) => unknown }> = {
	kind: { col: 'kind', enc: (v) => v },
	title: { col: 'title', enc: (v) => String(v) },
	phaseId: { col: 'phase_id', enc: (v) => Number(v) },
	start: { col: 'start', enc: (v) => v ?? null },
	end: { col: 'end', enc: (v) => v ?? null },
	notes: { col: 'notes', enc: (v) => (v ? String(v) : null) },
	pcsNote: { col: 'pcs_note', enc: (v) => (v ? String(v) : null) },
	workload: { col: 'workload_level', enc: (v) => toWorkload(v) },
	track: { col: 'track', enc: (v) => v },
	done: { col: 'done', enc: (v) => (v ? 1 : 0) },
	sort: { col: 'sort', enc: (v) => Number(v) },
	durationLocked: { col: 'duration_locked', enc: (v) => (v ? 1 : 0) },
	pinned: { col: 'pinned', enc: (v) => (v ? 1 : 0) },
	visibility: { col: 'visibility', enc: (v) => v ?? null },
	aoe: { col: 'aoe', enc: (v) => (v ? 1 : 0) },
	roles: { col: 'roles', enc: (v) => JSON.stringify(v ?? []) },
	checklist: { col: 'checklist', enc: (v) => JSON.stringify(v ?? []) },
	links: { col: 'links', enc: (v) => JSON.stringify(v ?? []) },
	recurrence: { col: 'recurrence', enc: (v) => (v ? JSON.stringify(v) : null) },
	messageTemplate: { col: 'message_template', enc: (v) => (v ? JSON.stringify(v) : null) },
	handoff: { col: 'handoff', enc: (v) => (v ? JSON.stringify(v) : null) },
	reviewFlags: { col: 'review_flags', enc: (v) => JSON.stringify(v ?? []) },
	sourceRow: { col: 'source_row', enc: (v) => v ?? null }
};

export function currentPlan(): Plan | null {
	const r = db().prepare('SELECT * FROM plans ORDER BY id LIMIT 1').get() as
		| { id: number; name: string; anchor_task_id: string | null; conf_start: string | null; conf_end: string | null }
		| undefined;
	return r ? { id: r.id, name: r.name, anchorTaskId: r.anchor_task_id, confStart: r.conf_start, confEnd: r.conf_end } : null;
}

export function getTask(id: string): Task | null {
	const r = db().prepare('SELECT * FROM tasks WHERE id = ?').get(id) as TaskRow | undefined;
	return r ? rowToTask(r) : null;
}

export function listTasks(planId: number): Task[] {
	return (
		db()
			.prepare(
				`SELECT t.* FROM tasks t JOIN phases p ON p.id = t.phase_id
         WHERE t.plan_id = ? ORDER BY p.sort, t.sort, t.start IS NULL, t.start, t.id`
			)
			.all(planId) as TaskRow[]
	).map(rowToTask);
}

export function listDeps(planId: number): Dependency[] {
	return db()
		.prepare('SELECT id, from_task AS "from", to_task AS "to", lag FROM dependencies WHERE plan_id = ? ORDER BY id')
		.all(planId) as Dependency[];
}

export function listPhases(planId: number): Phase[] {
	return (
		db().prepare('SELECT * FROM phases WHERE plan_id = ? ORDER BY is_handoff, sort, id').all(planId) as {
			id: number;
			name: string;
			color: number;
			sort: number;
			is_handoff: number;
		}[]
	).map((r) => ({ id: r.id, name: r.name, color: r.color, sort: r.sort, isHandoff: !!r.is_handoff }));
}

export function listRoles(planId: number): Role[] {
	return db().prepare('SELECT code, name, description, color, sort FROM roles WHERE plan_id = ? ORDER BY sort').all(planId) as Role[];
}

export function listHolidays(planId: number): Holiday[] {
	return (
		db().prepare('SELECT * FROM holidays WHERE plan_id = ? ORDER BY start, id').all(planId) as (Omit<Holiday, 'approximate'> & {
			approximate: number;
		})[]
	).map((h) => ({ ...h, approximate: !!h.approximate }));
}

export function listConferences(planId: number): OtherConference[] {
	return db().prepare('SELECT id, name, type, start, end, url, note FROM conferences WHERE plan_id = ? ORDER BY start, id').all(planId) as OtherConference[];
}

export function loadPlanData(): PlanData | null {
	const plan = currentPlan();
	if (!plan) return null;
	return {
		plan,
		phases: listPhases(plan.id),
		roles: listRoles(plan.id),
		tasks: listTasks(plan.id),
		deps: listDeps(plan.id),
		holidays: listHolidays(plan.id),
		conferences: listConferences(plan.id),
		workloadHours: getSettings().workloadHours
	};
}

/** The number in a t-id (t087 → 87); 0 for other ids (h001, b001 …). */
const taskSeq = (id: string): number => (/^t\d+$/.test(id) ? Number(id.slice(1)) : 0);

/**
 * A new task id: t + a number this plan has never used (t001 … t999, then t1000 …). Never the id of a deleted item,
 * so a new item never shares a deleted one's history, and undoing the delete never collides with it.
 */
export function nextTaskId(): string {
	const plan = currentPlan();
	const used = plan ? (db().prepare('SELECT task_seq n FROM plans WHERE id = ?').get(plan.id) as { n: number }).n : 0;
	const ids = (db().prepare(`SELECT id FROM tasks WHERE id GLOB 't[0-9]*'`).all() as { id: string }[]).map((r) => taskSeq(r.id));
	const n = Math.max(used, ...ids.filter(Number.isFinite)) + 1;
	return `t${String(n).padStart(3, '0')}`;
}

/** Records that a plan has used a task id (called when an item is created or deleted), so nextTaskId never hands it out again. */
export function useTaskId(planId: number, id: string): void {
	const n = taskSeq(id);
	if (n) db().prepare('UPDATE plans SET task_seq = MAX(task_seq, ?) WHERE id = ?').run(n, planId);
}

export function updatePlan(p: Partial<Omit<Plan, 'id'>>): void {
	const plan = currentPlan();
	if (!plan) return;
	const map: Record<string, string> = { name: 'name', anchorTaskId: 'anchor_task_id', confStart: 'conf_start', confEnd: 'conf_end' };
	for (const [k, v] of Object.entries(p)) {
		if (map[k]) db().prepare(`UPDATE plans SET ${map[k]} = ? WHERE id = ?`).run(v ?? null, plan.id);
	}
}
