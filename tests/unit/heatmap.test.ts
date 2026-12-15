import { describe, expect, it } from 'vitest';
import { cellKey, heatmap, level } from '../../src/lib/core/heatmap.ts';
import { toWorkload, type Task } from '../../src/lib/core/types.ts';

const task = (o: Partial<Task>): Task => ({
	id: 'x', kind: 'task', title: 'X', phaseId: 1, start: '2027-03-01', end: '2027-03-05', notes: null, pcsNote: null,
	workload: 3, track: 'both', done: false, sort: 0, durationLocked: false, pinned: false, visibility: null, aoe: false,
	roles: ['APC'], checklist: [], links: [], recurrence: null, messageTemplate: null, handoff: null, reviewFlags: [], sourceRow: null,
	version: 1, updatedAt: '', updatedBy: null, ...o
});

describe('heatmap hours', () => {
	it('sums task-days per ISO week, times the hours per day of the workload', () => {
		// Mon 1 Mar – Wed 10 Mar 2027: 7 days in W9, 3 days in W10; level 4 = 6 h a day
		const h = heatmap([task({ start: '2027-03-01', end: '2027-03-10', workload: 4 })], ['APC', 'TPC'], '2027-03-01', '2027-03-21');
		expect(h.cells.get(cellKey('APC', '2027-03-01'))!.hours).toBe(42);
		expect(h.cells.get(cellKey('APC', '2027-03-08'))!.hours).toBe(18);
		expect(h.cells.get(cellKey('TPC', '2027-03-01'))).toBeUndefined();
		expect(h.max).toBe(42);
	});
	it('adds up several tasks and roles; level 5 counts 8 h a day; milestones count 0', () => {
		const h = heatmap(
			[
				task({ id: 'a', start: '2027-03-01', end: '2027-03-02', workload: 5, roles: ['APC', 'TPC'] }),
				task({ id: 'b', start: '2027-03-03', end: '2027-03-03' }),
				task({ id: 'm', kind: 'milestone', start: '2027-03-04', end: '2027-03-04' })
			],
			['APC', 'TPC'],
			'2027-03-01',
			'2027-03-07'
		);
		expect(h.cells.get(cellKey('APC', '2027-03-01'))!.hours).toBe(2 * 8 + 1 * 4);
		expect(h.cells.get(cellKey('TPC', '2027-03-01'))!.hours).toBe(16);
	});
	it('counts each occurrence of a recurring task', () => {
		const h = heatmap([task({ start: '2027-03-01', end: '2027-03-01', recurrence: { everyWeeks: 1, until: '2027-03-15' } })], ['APC'], '2027-03-01', '2027-03-21');
		expect([...h.cells.values()].map((c) => c.hours)).toEqual([4, 4, 4]);
	});
	it('uses the key it is given', () => {
		const h = heatmap([task({ start: '2027-03-01', end: '2027-03-02', workload: 5 })], ['APC'], '2027-03-01', '2027-03-07', 'week', { 1: 0, 2: 1, 3: 2, 4: 3, 5: 4.5 });
		expect(h.cells.get(cellKey('APC', '2027-03-01'))!.hours).toBe(9);
	});
	it('reads workload levels and the old words', () => {
		expect([1, 5, '2', 'high', 'very_high', 'normal', 0, 7, null].map(toWorkload)).toEqual([1, 5, 2, 4, 5, 3, 3, 3, 3]);
	});
	it('maps hours onto 5 levels', () => {
		expect([0, 1, 10, 14].map((s) => level(s, 14))).toEqual([0, 1, 4, 5]);
	});
});

import { agenda } from '../../src/lib/core/agenda.ts';
describe('next N days', () => {
	const today = '2027-03-10';
	const ts = [
		task({ id: 'late', start: '2027-03-01', end: '2027-03-09' }),
		task({ id: 'lateDone', start: '2027-03-01', end: '2027-03-09', done: true }),
		task({ id: 'due', start: '2027-03-05', end: '2027-03-12' }),
		task({ id: 'starts', start: '2027-03-20', end: '2027-04-10' }),
		task({ id: 'later', start: '2027-04-01', end: '2027-04-02' }),
		task({ id: 'tpc', start: '2027-03-11', end: '2027-03-11', roles: ['TPC'] })
	];
	it('splits into overdue, due and starting, filtered by role', () => {
		const a = agenda(ts, today, 14, ['APC']);
		expect(a.overdue.map((t) => t.id)).toEqual(['late']);
		expect(a.due.map((t) => t.id)).toEqual(['due']);
		expect(a.starting.map((t) => t.id)).toEqual(['starts']);
		expect(agenda(ts, today, 7, null).starting.map((t) => t.id)).toEqual([]);
		expect(agenda(ts, today, 7, null).due.map((t) => t.id)).toEqual(['tpc', 'due']);
	});
});

describe('heatmap by day', () => {
	it('adds up the hours of the tasks running that day', () => {
		const h = heatmap(
			[task({ id: 'a', start: '2027-03-01', end: '2027-03-03', workload: 4 }), task({ id: 'b', start: '2027-03-03', end: '2027-03-04', workload: 2 })],
			['APC'],
			'2027-03-01',
			'2027-03-05',
			'day'
		);
		expect(h.weeks.map((c) => c.start)).toEqual(['2027-03-01', '2027-03-02', '2027-03-03', '2027-03-04', '2027-03-05']);
		expect(h.weeks.map((c) => h.cells.get(cellKey('APC', c.start))?.hours ?? 0)).toEqual([6, 6, 8, 2, 0]);
		expect(h.max).toBe(8);
	});
});
