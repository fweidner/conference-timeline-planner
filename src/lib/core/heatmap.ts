/**
 * Workload heatmap (brief §3a): one row per role, one column per ISO week.
 * A cell's score is the sum of the task-days falling in that week, weighted by
 * workload (normal ×1, high ×2, very high ×3). Milestones are instants, not work,
 * and count 0. Recurring tasks count each occurrence.
 */
import { addDays, isoWeek, maxDate, minDate, spanDays, weekStart, type ISODate } from './dates.ts';
import { occurrences } from './recurrence.ts';
import { WORKLOAD_WEIGHT, type Task } from './types.ts';

export type Week = { start: ISODate; label: string; iso: number };
export type HeatCell = { role: string; week: ISODate; score: number; tasks: { id: string; days: number; weight: number }[] };
export type Heatmap = { weeks: Week[]; roles: string[]; cells: Map<string, HeatCell>; max: number };

export const cellKey = (role: string, week: ISODate) => `${role}|${week}`;

export function weeksBetween(from: ISODate, to: ISODate): Week[] {
	const out: Week[] = [];
	for (let w = weekStart(from); w <= to; w = addDays(w, 7)) out.push({ start: w, label: `W${isoWeek(w).week}`, iso: isoWeek(w).week });
	return out;
}

export function heatmap(tasks: Task[], roles: string[], from: ISODate, to: ISODate): Heatmap {
	const weeks = weeksBetween(from, to);
	const cells = new Map<string, HeatCell>();
	let max = 0;
	for (const t of tasks) {
		if (t.kind === 'milestone' || !t.start || !t.end) continue;
		const weight = WORKLOAD_WEIGHT[t.workload];
		for (const o of occurrences(t.start, t.end, t.recurrence)) {
			for (let w = weekStart(o.start); w <= o.end; w = addDays(w, 7)) {
				const days = spanDays(maxDate(o.start, w), minDate(o.end, addDays(w, 6)));
				if (days <= 0 || w < weeks[0]?.start || w > to) continue;
				for (const r of t.roles) {
					if (!roles.includes(r)) continue;
					const k = cellKey(r, w);
					const c = cells.get(k) ?? { role: r, week: w, score: 0, tasks: [] };
					c.score += days * weight;
					c.tasks.push({ id: t.id, days, weight });
					cells.set(k, c);
					max = Math.max(max, c.score);
				}
			}
		}
	}
	return { weeks, roles, cells, max };
}

/** Bucket 0–5 on a single sequential ramp; 0 means no load. */
export function level(score: number, max: number): number {
	if (score <= 0 || max <= 0) return 0;
	return Math.min(5, Math.max(1, Math.ceil((score / max) * 5)));
}
