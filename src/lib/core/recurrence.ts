import { addDays, spanDays, toDay, type ISODate } from './dates.ts';
import type { Recurrence } from './types.ts';

export type Occurrence = { index: number; start: ISODate; end: ISODate };

/**
 * Occurrences of a recurring task: the first is the task's own dates, then every N weeks,
 * as long as an occurrence starts on or before `until`. Exceptions are skipped.
 */
export function occurrences(start: ISODate | null, end: ISODate | null, rec: Recurrence | null, cap = 200): Occurrence[] {
	if (!start || !end) return [];
	if (!rec || rec.everyWeeks < 1) return [{ index: 0, start, end }];
	const len = spanDays(start, end);
	const skip = new Set(rec.exceptions ?? []);
	const out: Occurrence[] = [];
	for (let i = 0; i < cap; i++) {
		const s = addDays(start, i * rec.everyWeeks * 7);
		if (toDay(s) > toDay(rec.until)) break;
		if (!skip.has(s)) out.push({ index: i, start: s, end: addDays(s, len - 1) });
	}
	return out;
}
