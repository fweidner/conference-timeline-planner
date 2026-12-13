import { dow, toDay, type ISODate } from './dates.ts';

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const WEEKDAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const parts = (s: ISODate) => {
	const d = new Date(toDay(s) * 864e5);
	return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), w: dow(s) };
};

/** "Mon 15 Mar", "15 Mar 2027", "Monday 15 March 2027". */
export function fmtDate(s: ISODate | null | undefined, o: { weekday?: boolean; year?: boolean; long?: boolean } = {}): string {
	if (!s) return '—';
	const p = parts(s);
	if (o.long) return `${WEEKDAYS_LONG[p.w]} ${p.d} ${MONTHS_LONG[p.m]} ${p.y}`;
	return `${o.weekday ? WEEKDAYS[p.w] + ' ' : ''}${p.d} ${MONTHS[p.m]}${o.year ? ' ' + p.y : ''}`;
}

/** "15–19 Mar", "29 Mar – 2 Apr", or one date for a single day. */
export function fmtRange(a: ISODate | null, b: ISODate | null, o: { year?: boolean } = {}): string {
	if (!a || !b) return 'unscheduled';
	if (a === b) return fmtDate(a, { weekday: true, year: o.year });
	const pa = parts(a), pb = parts(b);
	const y = o.year ? ` ${pb.y}` : '';
	if (pa.y === pb.y && pa.m === pb.m) return `${pa.d}–${pb.d} ${MONTHS[pb.m]}${y}`;
	return `${pa.d} ${MONTHS[pa.m]}${pa.y !== pb.y && o.year ? ' ' + pa.y : ''} – ${pb.d} ${MONTHS[pb.m]}${y}`;
}

/** "today", "tomorrow", "in 12 days", "yesterday", "3 days overdue" / "3 days ago". */
export function countdown(target: ISODate, today: ISODate, past: 'overdue' | 'ago' = 'overdue'): string {
	const n = toDay(target) - toDay(today);
	if (n === 0) return 'today';
	if (n === 1) return 'tomorrow';
	if (n > 1) return `in ${n} days`;
	if (n === -1) return past === 'overdue' ? '1 day overdue' : 'yesterday';
	return past === 'overdue' ? `${-n} days overdue` : `${-n} days ago`;
}

export const plural = (n: number, one: string, many = one + 's'): string => `${n} ${n === 1 ? one : many}`;
