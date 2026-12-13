import { addDays, type ISODate } from './dates.ts';
import type { Task } from './types.ts';

export type Agenda = { overdue: Task[]; due: Task[]; starting: Task[] };

/**
 * The "Next N days" sections (brief §3a). Overdue: not done, ended before today.
 * Due: ends in the window. Starting: starts in the window (and isn't already listed as due).
 */
export function agenda(tasks: Task[], today: ISODate, days: number, roles: string[] | null): Agenda {
	const last = addDays(today, days - 1);
	const mine = (t: Task) => !roles || !roles.length || t.kind === 'milestone' || t.roles.some((r) => roles.includes(r)) || (!!t.handoff && t.roles.length === 0);
	const list = tasks.filter((t) => t.start && t.end && mine(t));
	const byEnd = (a: Task, b: Task) => a.end!.localeCompare(b.end!) || a.title.localeCompare(b.title);
	const overdue = list.filter((t) => !t.done && t.end! < today).sort(byEnd);
	const due = list.filter((t) => t.end! >= today && t.end! <= last).sort(byEnd);
	const dueIds = new Set(due.map((t) => t.id));
	const starting = list
		.filter((t) => t.start! >= today && t.start! <= last && !dueIds.has(t.id))
		.sort((a, b) => a.start!.localeCompare(b.start!));
	return { overdue, due, starting };
}
