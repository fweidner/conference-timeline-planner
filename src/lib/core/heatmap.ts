/**
 * Workload heatmap (brief §3a): one row per role, one column per ISO week or per day.
 * A cell's score is the sum of the task-days falling in that column, weighted by
 * the workload level (1 very light … 3 normal … 5 very high). Milestones are instants, not work,
 * and count 0. Recurring tasks count each occurrence.
 */
import { addDays, isoWeek, maxDate, minDate, spanDays, weekStart, type ISODate } from './dates.ts';
import { occurrences } from './recurrence.ts';
import type { Task } from './types.ts';

export type Unit = 'day' | 'week';
/** A column of the heatmap: one day, or one ISO week starting on Monday. */
export type Column = { start: ISODate; days: number; label: string; iso: number };
/** @deprecated name kept for callers that only use weeks */
export type Week = Column;
export type HeatCell = { role: string; week: ISODate; score: number; tasks: { id: string; days: number; weight: number }[] };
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
 * Scores per role and column. By week: task-days in the week × level. By day: the sum of
 * the levels of the tasks running that day.
 */
export function heatmap(tasks: Task[], roles: string[], from: ISODate, to: ISODate, unit: Unit = 'week'): Heatmap {
	const cols = unit === 'day' ? daysBetween(from, to) : weeksBetween(from, to);
	const step = unit === 'day' ? 1 : 7;
	const first = cols[0]?.start;
	const cells = new Map<string, HeatCell>();
	let max = 0;
	for (const t of tasks) {
		if (t.kind === 'milestone' || !t.start || !t.end) continue;
		const weight = t.workload;
		for (const o of occurrences(t.start, t.end, t.recurrence)) {
			for (let c0 = unit === 'day' ? o.start : weekStart(o.start); c0 <= o.end; c0 = addDays(c0, step)) {
				const days = spanDays(maxDate(o.start, c0), minDate(o.end, addDays(c0, step - 1)));
				if (days <= 0 || !first || c0 < first || c0 > to) continue;
				for (const r of t.roles) {
					if (!roles.includes(r)) continue;
					const k = cellKey(r, c0);
					const c = cells.get(k) ?? { role: r, week: c0, score: 0, tasks: [] };
					c.score += days * weight;
					c.tasks.push({ id: t.id, days, weight });
					cells.set(k, c);
					max = Math.max(max, c.score);
				}
			}
		}
	}
	return { unit, weeks: cols, roles, cells, max };
}

/** Bucket 0–5 on a single sequential ramp; 0 means no load. */
export function level(score: number, max: number): number {
	if (score <= 0 || max <= 0) return 0;
	return Math.min(5, Math.max(1, Math.ceil((score / max) * 5)));
}
