import { describe, expect, it } from 'vitest';
import { validate } from '../../src/lib/core/validate.ts';
import { matches, NO_FILTERS } from '../../src/lib/core/filters.ts';
import { occurrences } from '../../src/lib/core/recurrence.ts';
import type { Task } from '../../src/lib/core/types.ts';

const task = (o: Partial<Task>): Task => ({
	id: 'x', kind: 'task', title: 'X', phaseId: 1, start: '2027-03-01', end: '2027-03-05', notes: null, pcsNote: null,
	workload: 'normal', track: 'both', done: false, sort: 0, durationLocked: false, pinned: false, visibility: null, aoe: false,
	roles: ['TPC'], checklist: [], links: [], recurrence: null, messageTemplate: null, handoff: null, reviewFlags: [], sourceRow: null,
	version: 1, updatedAt: '', updatedBy: null, ...o
});
const hol = { id: 1, name: 'Easter', tradition: 'Christian', start: '2027-03-26', end: '2027-03-29', approximate: false, kind: 'holiday' as const, note: null };
const rules = (tasks: Task[], extra: Partial<Parameters<typeof validate>[0]> = {}) =>
	validate({ tasks, deps: [], holidays: [hol], conferences: [], ...extra }).map((i) => `${i.taskId}:${i.rule}`);

describe('validation rules', () => {
	it('start after end', () => expect(rules([task({ start: '2027-03-05', end: '2027-03-01' })])).toContain('x:order'));
	it('dependency violated', () => {
		const a = task({ id: 'a', start: '2027-03-01', end: '2027-03-10' });
		const b = task({ id: 'b', start: '2027-03-05', end: '2027-03-12' });
		expect(rules([a, b], { deps: [{ from: 'a', to: 'b', lag: 0 }] })).toContain('b:dependency');
	});
	it('milestones and short tasks on weekends, long tasks not', () => {
		expect(rules([task({ kind: 'milestone', start: '2027-05-16', end: '2027-05-16' })])).toContain('x:weekend');
		expect(rules([task({ start: '2027-05-14', end: '2027-05-15' })])).toContain('x:weekend');
		expect(rules([task({ start: '2027-05-14', end: '2027-05-18' })])).not.toContain('x:weekend');
	});
	it('holidays only from enabled traditions', () => {
		const t = task({ kind: 'milestone', start: '2027-03-29', end: '2027-03-29' });
		expect(rules([t])).toContain('x:holiday');
		expect(rules([t], { traditionsOff: ['Christian'] })).not.toContain('x:holiday');
	});
	it('public deadline within ±3 days of another conference deadline', () => {
		const t = task({ kind: 'milestone', visibility: 'public', start: '2027-03-15', end: '2027-03-15' });
		const c = (start: string) => [{ id: 1, name: 'Conf A', type: 'submission' as const, start, end: start, url: null, note: null }];
		expect(rules([t], { conferences: c('2027-03-12') })).toContain('x:clash');
		expect(rules([t], { conferences: c('2027-03-11') })).not.toContain('x:clash');
		expect(rules([{ ...t, visibility: 'internal' }], { conferences: c('2027-03-15') })).not.toContain('x:clash');
	});
	it('no role, unscheduled, hand-off without date', () => {
		expect(rules([task({ roles: [] })])).toContain('x:norole');
		expect(rules([task({ start: null, end: null })])).toContain('x:unscheduled');
		expect(rules([task({ start: null, end: null, handoff: { direction: 'in', counterpart: 'Reg', what: '' } })])).toEqual(['x:handoff']);
	});
	it('template placeholders pointing to a missing item', () => {
		const t = task({ messageTemplate: { subject: 'Deadline {{date:t034}}', body: 'See {{title:gone}}' } });
		const r = rules([t, task({ id: 't034' })]);
		expect(r.filter((x) => x === 'x:placeholder')).toHaveLength(1);
	});
});

describe('filters', () => {
	const today = '2027-03-10';
	it('roles, track, visibility, done', () => {
		expect(matches(task({}), { ...NO_FILTERS, roles: ['APC'] }, today)).toBe(false);
		expect(matches(task({ track: 'both' }), { ...NO_FILTERS, track: 'journal' }, today)).toBe(true);
		expect(matches(task({ track: 'conference' }), { ...NO_FILTERS, track: 'journal' }, today)).toBe(false);
		expect(matches(task({ kind: 'milestone', visibility: 'public' }), { ...NO_FILTERS, visibility: 'public' }, today)).toBe(true);
		expect(matches(task({}), { ...NO_FILTERS, visibility: 'public' }, today)).toBe(false);
		expect(matches(task({ done: true }), { ...NO_FILTERS, hideDone: true }, today)).toBe(false);
	});
	it('only overdue / this week', () => {
		expect(matches(task({ end: '2027-03-09' }), { ...NO_FILTERS, when: 'overdue' }, today)).toBe(true);
		expect(matches(task({ end: '2027-03-09', done: true }), { ...NO_FILTERS, when: 'overdue' }, today)).toBe(false);
		expect(matches(task({ start: '2027-03-15', end: '2027-03-20' }), { ...NO_FILTERS, when: 'week' }, today)).toBe(true);
		expect(matches(task({ start: '2027-03-17', end: '2027-03-20' }), { ...NO_FILTERS, when: 'week' }, today)).toBe(false);
	});
});

describe('recurrence', () => {
	it('expands every N weeks until the end date, skipping exceptions', () => {
		const occ = occurrences('2027-04-05', '2027-04-05', { everyWeeks: 1, until: '2027-04-26', exceptions: ['2027-04-19'] });
		expect(occ.map((o) => o.start)).toEqual(['2027-04-05', '2027-04-12', '2027-04-26']);
		expect(occurrences('2027-04-05', '2027-04-06', { everyWeeks: 2, until: '2027-04-20' }).map((o) => `${o.start}..${o.end}`)).toEqual([
			'2027-04-05..2027-04-06',
			'2027-04-19..2027-04-20'
		]);
	});
});

import { moveOccurrence } from '../../src/lib/core/recurrence.ts';
describe('editing one occurrence', () => {
	const s = { id: 'nl', start: '2027-04-05', end: '2027-04-05', recurrence: { everyWeeks: 1, until: '2027-05-03' } };
	const occ = (x: { start: string; end: string; recurrence: Parameters<typeof occurrences>[2] }) => occurrences(x.start, x.end, x.recurrence).map((o) => o.start);
	it('this one: removes it from the series and makes a single task', () => {
		const r = moveOccurrence(s, '2027-04-19', 1, 'one');
		expect(occ(r.series)).toEqual(['2027-04-05', '2027-04-12', '2027-04-26', '2027-05-03']);
		expect(r.split).toEqual({ start: '2027-04-20', end: '2027-04-20', recurrence: null });
	});
	it('this and following: splits the series', () => {
		const r = moveOccurrence(s, '2027-04-19', 1, 'following');
		expect(occ(r.series)).toEqual(['2027-04-05', '2027-04-12']);
		expect(occ(r.split!)).toEqual(['2027-04-20', '2027-04-27', '2027-05-04']);
	});
	it('all: moves the whole series', () => {
		const r = moveOccurrence(s, '2027-04-19', -1, 'all');
		expect(occ(r.series)).toEqual(['2027-04-04', '2027-04-11', '2027-04-18', '2027-04-25', '2027-05-02']);
		expect(r.split).toBeNull();
	});
});
