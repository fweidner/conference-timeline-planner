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

export type OccurrenceScope = 'one' | 'following' | 'all';
type Series = { id: string; start: ISODate; end: ISODate; recurrence: Recurrence };

/**
 * Moving one occurrence of a series by `days` (brief §2: "this one / this and following / all").
 * Returns the new state of the series and, for 'one' and 'following', the new task's dates and recurrence.
 */
export function moveOccurrence(
	t: Series,
	occStart: ISODate,
	days: number,
	scope: OccurrenceScope
): { series: { start: ISODate; end: ISODate; recurrence: Recurrence | null }; split: { start: ISODate; end: ISODate; recurrence: Recurrence | null } | null } {
	const len = spanDays(t.start, t.end);
	const rec = t.recurrence;
	if (scope === 'all') {
		return {
			series: {
				start: addDays(t.start, days),
				end: addDays(t.end, days),
				recurrence: { ...rec, until: addDays(rec.until, days), exceptions: rec.exceptions?.map((d) => addDays(d, days)) }
			},
			split: null
		};
	}
	const newStart = addDays(occStart, days);
	const newOcc = { start: newStart, end: addDays(newStart, len - 1) };
	if (scope === 'one') {
		return {
			series: { start: t.start, end: t.end, recurrence: { ...rec, exceptions: [...(rec.exceptions ?? []), occStart].sort() } },
			split: { ...newOcc, recurrence: null }
		};
	}
	// this and following: the series ends before this occurrence; a new series starts at the moved one
	const isFirst = occStart === t.start;
	const tail: Recurrence = {
		everyWeeks: rec.everyWeeks,
		until: addDays(rec.until, days),
		exceptions: (rec.exceptions ?? []).filter((d) => d > occStart).map((d) => addDays(d, days))
	};
	if (isFirst) return { series: { ...newOcc, recurrence: tail }, split: null };
	return {
		series: { start: t.start, end: t.end, recurrence: { ...rec, until: addDays(occStart, -1), exceptions: (rec.exceptions ?? []).filter((d) => d < occStart) } },
		split: { ...newOcc, recurrence: tail }
	};
}
