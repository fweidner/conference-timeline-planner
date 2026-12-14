/**
 * iCal (RFC 5545) generation for calendar feeds (brief §5). Pure and dependency-free.
 * - Stable UIDs (task id + occurrence + plan), so clients update events instead of duplicating them
 * - Every item is an all-day event; multi-day tasks are all-day spans (DTEND is exclusive)
 * - AoE milestones say so in the title and the description
 */
import { addDays, type ISODate } from './dates.ts';
import { occurrences } from './recurrence.ts';
import type { Task } from './types.ts';

export type FeedFilter = {
	/** empty: all roles */
	roles: string[];
	visibility: 'public' | 'internal' | 'both';
	scope: 'milestones' | 'all';
};

export type FeedOptions = {
	planId: number;
	planName: string;
	calName: string;
	/** public feed: public milestones only, no roles, no notes */
	isPublic: boolean;
	filter: FeedFilter;
	phaseName?: (id: number) => string | undefined;
};

export function feedTasks(tasks: Task[], f: FeedFilter, isPublic: boolean): Task[] {
	return tasks.filter((t) => {
		if (!t.start || !t.end) return false;
		if (isPublic) return t.kind === 'milestone' && t.visibility === 'public';
		if (f.scope === 'milestones' && t.kind !== 'milestone') return false;
		const vis = t.kind === 'milestone' ? (t.visibility ?? 'internal') : 'internal';
		if (f.visibility !== 'both' && vis !== f.visibility) return false;
		if (f.roles.length && t.kind !== 'milestone' && !t.roles.some((r) => f.roles.includes(r))) return false;
		return true;
	});
}

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const ymd = (d: ISODate) => d.replace(/-/g, '');
const stamp = (iso: string) => {
	const d = new Date(iso);
	return isNaN(d.getTime()) ? '19700101T000000Z' : d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
};

/** Folds a content line at 75 octets (UTF-8), continuation lines start with a space. */
export function fold(line: string): string {
	const enc = new TextEncoder();
	if (enc.encode(line).length <= 75) return line;
	const out: string[] = [];
	let cur = '';
	let len = 0;
	for (const ch of line) {
		const n = enc.encode(ch).length;
		if (len + n > (out.length ? 74 : 75)) {
			out.push(cur);
			cur = '';
			len = 0;
		}
		cur += ch;
		len += n;
	}
	out.push(cur);
	return out.join('\r\n ');
}

export function generateICS(tasks: Task[], o: FeedOptions): string {
	const lines = [
		'BEGIN:VCALENDAR',
		'VERSION:2.0',
		'PRODID:-//Conference Timeline Planner//EN',
		'CALSCALE:GREGORIAN',
		'METHOD:PUBLISH',
		`X-WR-CALNAME:${esc(o.calName)}`,
		'X-PUBLISHED-TTL:PT1H',
		'REFRESH-INTERVAL;VALUE=DURATION:PT1H'
	];
	for (const t of feedTasks(tasks, o.filter, o.isPublic)) {
		const occ = occurrences(t.start, t.end, t.recurrence);
		for (const oc of occ) {
			const aoe = t.kind === 'milestone' && t.aoe;
			const title = `${t.title}${aoe ? ' (AoE)' : ''}`;
			const desc: string[] = [];
			// the event stays all-day on the deadline date, as conference calendars show it; the text gives the exact moment
			if (aoe) desc.push(`Deadline: 23:59 Anywhere on Earth (UTC−12) = 11:59 UTC on ${addDays(oc.end, 1)}.`);
			if (!o.isPublic) {
				if (t.roles.length) desc.push(`Roles: ${t.roles.join(', ')}`);
				const ph = o.phaseName?.(t.phaseId);
				if (ph) desc.push(`Phase: ${ph}`);
				if (t.handoff) desc.push(`Hand-off ${t.handoff.direction === 'out' ? 'to' : 'from'} ${t.handoff.counterpart}: ${t.handoff.what}`);
				if (t.notes) desc.push('', t.notes);
			}
			lines.push(
				'BEGIN:VEVENT',
				`UID:${t.id}${occ.length > 1 ? `-${oc.index}` : ''}.p${o.planId}@conference-timeline-planner`,
				`DTSTAMP:${stamp(t.updatedAt)}`,
				`LAST-MODIFIED:${stamp(t.updatedAt)}`,
				`SEQUENCE:${Math.max(0, t.version - 1)}`,
				`DTSTART;VALUE=DATE:${ymd(oc.start)}`,
				`DTEND;VALUE=DATE:${ymd(addDays(oc.end, 1))}`,
				`SUMMARY:${esc(title)}`,
				...(desc.length ? [`DESCRIPTION:${esc(desc.join('\n'))}`] : []),
				...(o.isPublic ? [] : [`CATEGORIES:${esc(t.kind === 'milestone' ? 'Milestone' : t.kind === 'buffer' ? 'Buffer' : 'Task')}`]),
				'TRANSP:TRANSPARENT',
				'STATUS:CONFIRMED',
				'END:VEVENT'
			);
		}
	}
	lines.push('END:VCALENDAR');
	return lines.map(fold).join('\r\n') + '\r\n';
}
