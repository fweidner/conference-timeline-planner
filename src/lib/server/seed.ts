/** Loads seed/ismar2027.json and seed/holidays.json into an empty database. */
import { db, now } from './db.ts';
import { addDays, isISODate } from '../core/dates.ts';
import { PHASE_COLORS, toWorkload } from '../core/types.ts';
import { dependencyViolations, findCycle } from '../core/engine.ts';

export const ROLE_COLORS: Record<string, string> = {
	TPC: '#0072B2',
	APC: '#E69F00',
	PC: '#009E73',
	TVCG: '#CC79A7',
	STC: '#56B4E9',
	SPC: '#D55E00',
	AUT: '#882255'
};
const EXTRA_ROLE_COLORS = ['#F0E442', '#000000'];

type SeedTask = {
	id: string;
	source_row: number | null;
	phase: string;
	title: string;
	roles: string[];
	start: string | null;
	end: string | null;
	done: boolean;
	depends_on: string[];
	notes: string | null;
	pcs_note: string | null;
	/** 1-5 (older seeds: 'normal' | 'high' | 'very_high') */
	workload: number | string;
	track: 'conference' | 'journal' | 'both';
	review_flags: string[];
	kind: 'task' | 'milestone' | 'buffer';
	pinned: boolean;
	duration_locked: boolean;
	handoff: unknown;
	message_template: unknown;
	checklist: unknown[];
	links: unknown[];
	recurrence: unknown;
	visibility?: 'public' | 'internal';
	aoe?: boolean;
	offset_start: number | null;
	offset_end: number | null;
};

export type SeedFile = {
	schema: number;
	conference: { name: string; anchor: { id: string; label: string; date: string }; dates: { start: string; end: string } | null };
	roles: { code: string; name: string; description?: string }[];
	phases: string[];
	tasks: SeedTask[];
};

export type HolidayFile = {
	holidays: { name: string; tradition: string; start: string; end: string; approximate: boolean; kind: 'holiday' | 'observance'; note?: string }[];
};

export type SeedReport = { tasks: number; deps: number; holidays: number; warnings: string[] };

/** Checks the seed before loading it: dates, offsets from the anchor, references, cycles. */
export function checkSeed(seed: SeedFile): string[] {
	const w: string[] = [];
	const ids = new Set(seed.tasks.map((t) => t.id));
	const anchor = seed.conference.anchor.date;
	for (const t of seed.tasks) {
		if (!seed.phases.includes(t.phase)) w.push(`${t.id}: unknown phase "${t.phase}"`);
		if ((t.start === null) !== (t.end === null)) w.push(`${t.id}: only one date set`);
		if (t.start && (!isISODate(t.start) || !isISODate(t.end))) w.push(`${t.id}: invalid date`);
		if (t.start && t.end && t.start > t.end) w.push(`${t.id}: start after end`);
		if (t.start && t.offset_start !== null && addDays(anchor, t.offset_start) !== t.start) w.push(`${t.id}: offset_start does not match its date`);
		for (const d of t.depends_on) if (!ids.has(d)) w.push(`${t.id}: depends on unknown ${d}`);
		for (const r of t.roles) if (!seed.roles.some((x) => x.code === r)) w.push(`${t.id}: unknown role ${r}`);
		if (t.kind === 'milestone' && t.roles.length) w.push(`${t.id}: a milestone has no roles`);
	}
	const deps = seed.tasks.flatMap((t) => t.depends_on.map((p) => ({ from: p, to: t.id, lag: 0 })));
	const cyc = findCycle(deps);
	if (cyc) w.push(`dependency cycle: ${cyc.join(' → ')}`);
	for (const v of dependencyViolations(seed.tasks, deps)) w.push(`dependency ${v.from} → ${v.to} violated by ${v.days} day(s)`);
	return w;
}

export function planExists(): boolean {
	return !!db().prepare('SELECT 1 FROM plans').get();
}

/** Deletes the plan and everything in it (tasks, log, snapshots). Accounts stay. */
export function resetPlan(): void {
	db().prepare('DELETE FROM plans').run();
}

export function seedPlan(seed: SeedFile, holidays: HolidayFile): SeedReport {
	if (planExists()) throw new Error('A plan already exists. Use --reset to replace it (this deletes the change log and snapshots).');
	const warnings = checkSeed(seed);
	const at = now();
	let depCount = 0;
	db().transaction(() => {
		const planId = Number(
			db()
				.prepare('INSERT INTO plans (name, anchor_task_id, conf_start, conf_end, created_at) VALUES (?, ?, ?, ?, ?)')
				.run(seed.conference.name, seed.conference.anchor.id, seed.conference.dates?.start ?? null, seed.conference.dates?.end ?? null, at)
				.lastInsertRowid
		);
		seed.roles.forEach((r, i) =>
			db()
				.prepare('INSERT INTO roles (code, plan_id, name, description, color, sort) VALUES (?, ?, ?, ?, ?, ?)')
				.run(r.code, planId, r.name, r.description ?? null, ROLE_COLORS[r.code] ?? EXTRA_ROLE_COLORS[i % EXTRA_ROLE_COLORS.length], i)
		);
		const phaseIds = new Map<string, number>();
		seed.phases.forEach((name, i) => {
			const isHandoff = /^hand-?offs?$/i.test(name) ? 1 : 0;
			const id = Number(
				db().prepare('INSERT INTO phases (plan_id, name, color, sort, is_handoff) VALUES (?, ?, ?, ?, ?)').run(planId, name, i % PHASE_COLORS, i, isHandoff).lastInsertRowid
			);
			phaseIds.set(name, id);
		});
		const ins = db().prepare(
			`INSERT INTO tasks (id, plan_id, kind, title, phase_id, start, end, notes, pcs_note, workload_level, track, done, sort,
         duration_locked, pinned, visibility, aoe, roles, checklist, links, recurrence, message_template, handoff,
         review_flags, source_row, version, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
		);
		const sortInPhase = new Map<string, number>();
		for (const t of seed.tasks) {
			const sort = sortInPhase.get(t.phase) ?? 0;
			sortInPhase.set(t.phase, sort + 1);
			ins.run(
				t.id,
				planId,
				t.kind,
				t.title,
				phaseIds.get(t.phase),
				t.start,
				t.end,
				t.notes,
				t.pcs_note,
				toWorkload(t.workload),
				t.track,
				t.done ? 1 : 0,
				sort,
				t.duration_locked ? 1 : 0,
				t.pinned ? 1 : 0,
				t.kind === 'milestone' ? (t.visibility ?? 'internal') : null,
				t.aoe ? 1 : 0,
				JSON.stringify(t.roles),
				JSON.stringify(t.checklist ?? []),
				JSON.stringify(t.links ?? []),
				t.recurrence ? JSON.stringify(t.recurrence) : null,
				t.message_template ? JSON.stringify(t.message_template) : null,
				t.handoff ? JSON.stringify(t.handoff) : null,
				JSON.stringify(t.review_flags ?? []),
				t.source_row,
				at,
				at
			);
		}
		const dep = db().prepare('INSERT OR IGNORE INTO dependencies (plan_id, from_task, to_task, lag) VALUES (?, ?, ?, 0)');
		for (const t of seed.tasks) for (const p of t.depends_on) depCount += dep.run(planId, p, t.id).changes;
		const hol = db().prepare(
			'INSERT INTO holidays (plan_id, name, tradition, start, end, approximate, kind, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
		);
		for (const h of holidays.holidays) hol.run(planId, h.name, h.tradition, h.start, h.end, h.approximate ? 1 : 0, h.kind, h.note ?? null);
		db()
			.prepare(`INSERT INTO change_actions (plan_id, user_id, at, kind, summary) VALUES (?, NULL, ?, 'seed', ?)`)
			.run(planId, at, `Plan loaded from seed (${seed.tasks.length} items)`);
	})();
	return { tasks: seed.tasks.length, deps: depCount, holidays: holidays.holidays.length, warnings };
}
