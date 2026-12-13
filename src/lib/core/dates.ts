/**
 * Calendar dates as `YYYY-MM-DD` strings, with no time zone. Arithmetic works on
 * "day numbers" (days since 1970-01-01, UTC), so there is no DST drift.
 */
export type ISODate = string;

const RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isISODate(s: unknown): s is ISODate {
	if (typeof s !== 'string') return false;
	const m = RE.exec(s);
	if (!m) return false;
	const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
	return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

export function toDay(s: ISODate): number {
	const m = RE.exec(s);
	if (!m) throw new Error(`Not a date: ${s}`);
	return Date.UTC(+m[1], +m[2] - 1, +m[3]) / 864e5;
}

export const fromDay = (n: number): ISODate => new Date(n * 864e5).toISOString().slice(0, 10);
export const addDays = (s: ISODate, n: number): ISODate => fromDay(toDay(s) + n);
/** b − a in days. */
export const diffDays = (a: ISODate, b: ISODate): number => toDay(b) - toDay(a);
/** Inclusive length in days (a single-day task has length 1). */
export const spanDays = (start: ISODate, end: ISODate): number => toDay(end) - toDay(start) + 1;
/** 0 = Sunday … 6 = Saturday */
export const dow = (s: ISODate | number): number =>
	new Date((typeof s === 'number' ? s : toDay(s)) * 864e5).getUTCDay();
export const isWeekend = (s: ISODate | number): boolean => {
	const d = dow(s);
	return d === 0 || d === 6;
};

/** ISO-8601 week number and its year. */
export function isoWeek(s: ISODate | number): { year: number; week: number } {
	const n = typeof s === 'number' ? s : toDay(s);
	const d = new Date(n * 864e5);
	const day = (d.getUTCDay() + 6) % 7; // Monday = 0
	d.setUTCDate(d.getUTCDate() - day + 3); // Thursday of this week
	const year = d.getUTCFullYear();
	const jan4 = new Date(Date.UTC(year, 0, 4));
	const week = 1 + Math.round(((d.getTime() - jan4.getTime()) / 864e5 - 3 + ((jan4.getUTCDay() + 6) % 7)) / 7);
	return { year, week };
}

/** Monday of the ISO week containing s. */
export const weekStart = (s: ISODate): ISODate => addDays(s, -((dow(s) + 6) % 7));

/** Today's calendar date in the local time zone of the running process / browser. */
export function todayLocal(now = new Date()): ISODate {
	const y = now.getFullYear();
	const m = String(now.getMonth() + 1).padStart(2, '0');
	const d = String(now.getDate()).padStart(2, '0');
	return `${y}-${m}-${d}`;
}

export const overlaps = (a1: ISODate, a2: ISODate, b1: ISODate, b2: ISODate): boolean => a1 <= b2 && b1 <= a2;
export const minDate = (a: ISODate, b: ISODate): ISODate => (a < b ? a : b);
export const maxDate = (a: ISODate, b: ISODate): ISODate => (a > b ? a : b);
