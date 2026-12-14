import { describe, expect, it } from 'vitest';
import { fold, generateICS } from '../../src/lib/core/ics.ts';
import type { Task } from '../../src/lib/core/types.ts';

const task = (o: Partial<Task>): Task => ({
	id: 'x', kind: 'task', title: 'X', phaseId: 1, start: '2027-03-01', end: '2027-03-05', notes: null, pcsNote: null,
	workload: 3, track: 'both', done: false, sort: 0, durationLocked: false, pinned: false, visibility: null, aoe: false,
	roles: ['TPC'], checklist: [], links: [], recurrence: null, messageTemplate: null, handoff: null, reviewFlags: [], sourceRow: null,
	version: 3, updatedAt: '2026-12-13T10:00:00.000Z', updatedBy: null, ...o
});
const tasks = [
	task({ id: 't034', kind: 'milestone', title: 'Paper Submission', start: '2027-03-15', end: '2027-03-15', visibility: 'public', aoe: true, notes: 'internal note' }),
	task({ id: 't040', kind: 'milestone', title: 'Decision Phase1', start: '2027-03-22', end: '2027-03-22', visibility: 'internal', roles: ['TPC'] }),
	task({ id: 't037', title: 'Desk rejects; checks, round 1', start: '2027-03-16', end: '2027-03-19', roles: ['APC'] }),
	task({ id: 't070', title: 'Newsletter', start: '2027-04-05', end: '2027-04-05', recurrence: { everyWeeks: 1, until: '2027-04-19' }, roles: ['TPC'] }),
	task({ id: 'u1', title: 'Unscheduled', start: null, end: null })
];
const opts = { planId: 1, planName: 'ISMAR 2027', calName: 'ISMAR 2027 (TPC)', isPublic: false, phaseName: () => 'Review Process' };
const events = (ics: string) => ics.split('BEGIN:VEVENT').slice(1);
const prop = (ev: string, name: string) => ev.match(new RegExp(`^${name}[;:](.*)$`, 'm'))?.[1];

describe('iCal feeds', () => {
	it('produces all-day events with an exclusive end, CRLF line ends', () => {
		const ics = generateICS(tasks, { ...opts, filter: { roles: [], visibility: 'both', scope: 'all' } });
		expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
		expect(ics).not.toMatch(/[^\r]\n/);
		const desk = events(ics).find((e) => e.includes('t037'))!;
		expect(prop(desk, 'DTSTART')).toBe('VALUE=DATE:20270316');
		expect(prop(desk, 'DTEND')).toBe('VALUE=DATE:20270320');
		expect(prop(desk, 'SUMMARY')).toBe('Desk rejects\\; checks\\, round 1');
	});
	it('has stable UIDs, one per occurrence', () => {
		const f = { roles: [], visibility: 'both' as const, scope: 'all' as const };
		const a = generateICS(tasks, { ...opts, filter: f });
		const b = generateICS(tasks.map((t) => ({ ...t, title: t.title + '!' })), { ...opts, filter: f });
		const uids = (s: string) => events(s).map((e) => prop(e, 'UID'));
		expect(uids(a)).toEqual(uids(b));
		expect(uids(a)).toContain('t034.p1@conference-timeline-planner');
		expect(uids(a).filter((u) => u!.startsWith('t070-'))).toEqual([
			't070-0.p1@conference-timeline-planner',
			't070-1.p1@conference-timeline-planner',
			't070-2.p1@conference-timeline-planner'
		]);
		expect(new Set(uids(a)).size).toBe(uids(a).length);
	});
	it('puts AoE in the title and description', () => {
		const ev = events(generateICS(tasks, { ...opts, filter: { roles: [], visibility: 'public', scope: 'milestones' } }))[0];
		expect(prop(ev, 'SUMMARY')).toBe('Paper Submission (AoE)');
		expect(prop(ev, 'DESCRIPTION')).toContain('23:59 Anywhere on Earth');
		expect(ev.replace(/\r\n /g, '')).toContain('(UTC−12) = 11:59 UTC on 2027-03-16.');
		// all-day on the deadline date itself
		expect(prop(ev, 'DTSTART')).toBe('VALUE=DATE:20270315');
		expect(prop(ev, 'DTEND')).toBe('VALUE=DATE:20270316');
	});
	it('filters by role, visibility and scope', () => {
		const ids = (f: Parameters<typeof generateICS>[1]['filter']) => events(generateICS(tasks, { ...opts, filter: f })).map((e) => prop(e, 'UID')!.split('.')[0]);
		// milestones have no roles and stay in every role filter
		expect(ids({ roles: ['APC'], visibility: 'both', scope: 'all' })).toEqual(['t034', 't040', 't037']);
		expect(ids({ roles: [], visibility: 'internal', scope: 'milestones' })).toEqual(['t040']);
		expect(ids({ roles: ['TPC'], visibility: 'both', scope: 'milestones' })).toEqual(['t034', 't040']);
	});
	it('the public feed has public milestones only, no roles, no notes', () => {
		const ics = generateICS(tasks, { ...opts, isPublic: true, filter: { roles: ['APC'], visibility: 'both', scope: 'all' } });
		expect(events(ics)).toHaveLength(1);
		expect(ics).not.toContain('internal note');
		expect(ics).not.toContain('Roles:');
		expect(ics).not.toContain('CATEGORIES');
	});
	it('folds long lines at 75 octets', () => {
		const long = 'DESCRIPTION:' + 'é'.repeat(100);
		const folded = fold(long).split('\r\n');
		expect(folded.every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
		expect(folded.map((l, i) => (i ? l.slice(1) : l)).join('')).toBe(long);
	});
});
