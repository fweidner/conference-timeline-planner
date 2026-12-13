import { addDays, dow, isoWeek, maxDate, minDate, toDay, weekStart, type ISODate } from '../core/dates.ts';
import { MONTHS } from '../core/format.ts';
import type { PlanData } from '../core/types.ts';

export type Zoom = 'week' | 'month' | 'quarter' | 'fit';
/** Item column on the timeline: default, narrowest and widest width in px. */
export const LABEL_DEFAULT = 360;
export const LABEL_MIN = 220;
export const LABEL_MAX = 760;
export const ZOOM_PX: Record<Exclude<Zoom, 'fit'>, number> = { week: 26, month: 8, quarter: 3 };
export const ZOOMS: { id: Zoom; label: string }[] = [
	{ id: 'week', label: 'Week' },
	{ id: 'month', label: 'Month' },
	{ id: 'quarter', label: 'Quarter' },
	{ id: 'fit', label: 'Fit plan' }
];

/** The plan's date range, padded and starting on a Monday. */
export function planRange(d: PlanData, today: ISODate): { from: ISODate; to: ISODate } {
	const ds = d.tasks.flatMap((t) => (t.start && t.end ? [t.start, t.end] : []));
	if (d.plan.confStart) ds.push(d.plan.confStart, d.plan.confEnd ?? d.plan.confStart);
	if (!ds.length) ds.push(today);
	ds.sort();
	let from = ds[0];
	const to = ds[ds.length - 1];
	from = minDate(from, maxDate(today, from)); // keep the plan start; today may be before it
	return { from: weekStart(addDays(from, -7)), to: addDays(to, 21) };
}

export type Scale = ReturnType<typeof makeScale>;

export function makeScale(from: ISODate, to: ISODate, px: number) {
	const f = toDay(from);
	const days = toDay(to) - f + 1;
	const x = (d: ISODate) => (toDay(d) - f) * px;
	const months: { x: number; w: number; label: string; year: number | null }[] = [];
	const weeks: { x: number; w: number; label: string; week: number; date: ISODate }[] = [];
	for (let n = f; n <= f + days - 1; n++) {
		const dt = new Date(n * 864e5);
		if (dt.getUTCDate() === 1 || n === f) {
			const next = Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 1) / 864e5;
			months.push({
				x: (n - f) * px,
				w: (Math.min(next, f + days) - n) * px,
				label: px < 4 ? MONTHS[dt.getUTCMonth()].slice(0, 3) : MONTHS[dt.getUTCMonth()],
				year: dt.getUTCMonth() === 0 || n === f ? dt.getUTCFullYear() : null
			});
		}
		if (dow(n) === 1) {
			const iso = isoWeek(n).week;
			weeks.push({
				x: (n - f) * px,
				w: 7 * px,
				label: px >= 12 ? `W${iso} · ${dt.getUTCDate()}` : px >= 5 ? String(dt.getUTCDate()) : '',
				week: iso,
				date: new Date(n * 864e5).toISOString().slice(0, 10)
			});
		}
	}
	/** Offset of the first Saturday, for the weekend background pattern. */
	const satOffset = ((6 - dow(f) + 7) % 7) * px;
	return {
		from,
		to,
		px,
		days,
		width: days * px,
		x,
		w: (s: ISODate, e: ISODate) => (toDay(e) - toDay(s) + 1) * px,
		dateAt: (xx: number): ISODate => addDays(from, Math.floor(xx / px)),
		months,
		weeks,
		satOffset
	};
}
