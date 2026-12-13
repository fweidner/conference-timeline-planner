import { addDays, type ISODate } from './dates.ts';
import type { Task, Track } from './types.ts';

export type Filters = {
	roles: string[];
	phases: number[];
	track: Track | null;
	visibility: 'public' | 'internal' | null;
	hideDone: boolean;
	when: 'overdue' | 'week' | null;
	/** From a heatmap cell: only tasks overlapping this ISO week (Monday). */
	week?: ISODate | null;
};

export const NO_FILTERS: Filters = { roles: [], phases: [], track: null, visibility: null, hideDone: false, when: null, week: null };

export const activeFilterCount = (f: Filters): number =>
	(f.roles.length ? 1 : 0) + (f.phases.length ? 1 : 0) + (f.track ? 1 : 0) + (f.visibility ? 1 : 0) + (f.hideDone ? 1 : 0) + (f.when ? 1 : 0) + (f.week ? 1 : 0);

export function matches(t: Task, f: Filters, today: ISODate): boolean {
	if (f.roles.length && !t.roles.some((r) => f.roles.includes(r))) return false;
	if (f.phases.length && !f.phases.includes(t.phaseId)) return false;
	if (f.track && t.track !== 'both' && t.track !== f.track) return false;
	if (f.visibility) {
		const v = t.kind === 'milestone' ? (t.visibility ?? 'internal') : 'internal';
		if (v !== f.visibility) return false;
	}
	if (f.hideDone && t.done) return false;
	if (f.when === 'overdue' && !(t.end && t.end < today && !t.done)) return false;
	if (f.when === 'week') {
		const wEnd = addDays(today, 6);
		const overdue = t.end && t.end < today && !t.done;
		const inWeek = t.start && t.end && t.start <= wEnd && t.end >= today;
		if (!overdue && !inWeek) return false;
	}
	if (f.week) {
		const wEnd = addDays(f.week, 6);
		if (!(t.start && t.end && t.start <= wEnd && t.end >= f.week)) return false;
	}
	return true;
}
