/**
 * Workload heatmap (brief §3a): one row per role, one column per ISO week or per day.
 * A cell holds hours: for each task, its days falling in that column × the hours per day of its
 * workload level (the workload key, set by admins). Every calendar day counts, weekends included, and
 * each role of a task gets its full hours. Milestones are instants, not work, and count 0.
 * Recurring tasks count each occurrence.
 */
import { addDays, isoWeek, maxDate, minDate, spanDays, weekStart, type ISODate } from './dates.ts';
import { occurrences } from './recurrence.ts';
import { WORKLOAD_HOURS, type Task, type WorkloadHours } from './types.ts';

export type Unit = 'day' | 'week';
/** A column of the heatmap: one day, or one ISO week starting on Monday. */
export type Column = { start: ISODate; days: number; label: string; iso: number };
/** @deprecated name kept for callers that only use weeks */
export type Week = Column;
export type HeatCell = { role: string; week: ISODate; hours: number; tasks: { id: string; days: number }[] };
export type Heatmap = { unit: Unit; weeks: Column[]; roles: string[]; cells: Map<string, HeatCell>; max: number };

export const cellKey = (role: string, start: ISODate) => `${role}|${start}`;

export function weeksBetween(from: ISODate, to: ISODate): Column[] {
	const out: Column[] = [];
	for (let w = weekStart(from); w <= to; w = addDays(w, 7)) out.push({ start: w, days: 7, label: `W${isoWeek(w).week}`, iso: isoWeek(w).week });
	return out;
}

export function daysBetween(from: ISODate, to: ISODate): Column[] {
	const out: Column[] = [];
	for (let d = from; d <= to; d = addDays(d, 1)) out.push({ start: d, days: 1, label: String(Number(d.slice(8))), iso: isoWeek(d).week });
	return out;
}

/**
 * Hours per role and column. By week: task-days in the week × hours per day. By day: the hours
 * of the tasks running that day.
 */
export function heatmap(tasks: Task[], roles: string[], from: ISODate, to: ISODate, unit: Unit = 'week', key: WorkloadHours = WORKLOAD_HOURS): Heatmap {
	const cols = unit === 'day' ? daysBetween(from, to) : weeksBetween(from, to);
	const step = unit === 'day' ? 1 : 7;
	const first = cols[0]?.start;
	const cells = new Map<string, HeatCell>();
	let max = 0;
	for (const t of tasks) {
		if (t.kind === 'milestone' || !t.start || !t.end) continue;
		const perDay = key[t.workload];
		for (const o of occurrences(t.start, t.end, t.recurrence)) {
			for (let c0 = unit === 'day' ? o.start : weekStart(o.start); c0 <= o.end; c0 = addDays(c0, step)) {
				const days = spanDays(maxDate(o.start, c0), minDate(o.end, addDays(c0, step - 1)));
				if (days <= 0 || !first || c0 < first || c0 > to) continue;
				for (const r of t.roles) {
					if (!roles.includes(r)) continue;
					const k = cellKey(r, c0);
					const c = cells.get(k) ?? { role: r, week: c0, hours: 0, tasks: [] };
					c.hours += days * perDay;
					c.tasks.push({ id: t.id, days });
					cells.set(k, c);
					max = Math.max(max, c.hours);
				}
			}
		}
	}
	return { unit, weeks: cols, roles, cells, max };
}

/** Bucket 0–5 on a single sequential ramp; 0 means no load. */
export function level(hours: number, max: number): number {
	if (hours <= 0 || max <= 0) return 0;
	return Math.min(5, Math.max(1, Math.ceil((hours / max) * 5)));
}
