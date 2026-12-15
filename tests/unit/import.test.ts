import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readXlsx, writeCSV, EXPORT_HEADERS } from '../../src/lib/server/sheets.ts';
import { writeXlsx } from '../../src/lib/server/workbook.ts';
import { convertRows, findHeaderRow, guessMapping, parseDate, splitDuplicates, type Draft } from '../../src/lib/core/importer.ts';
import { parseCSV } from '../../src/lib/core/csv.ts';
import { WORKLOAD_HOURS, type PlanData } from '../../src/lib/core/types.ts';

const ROLES = ['TPC', 'APC', 'PC', 'TVCG', 'STC'];
const load = async () => {
	const buf = readFileSync('tests/fixtures/timeline-synthetic.xlsx');
	const [sheet] = await readXlsx(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
	const headerRow = findHeaderRow(sheet.rows);
	const mapping = guessMapping(sheet.rows[headerRow].map((c) => String(c ?? '')));
	return { sheet, headerRow, mapping, ...convertRows(sheet.rows, mapping, { headerRow, roles: ROLES, defaultPhase: 'Imported' }) };
};

describe('dates', () => {
	it('reads serials, ISO, d.m.y, d/m/y and month names', () => {
		expect(parseDate(46097)).toEqual({ date: '2026-03-16' });
		expect(parseDate('2026-03-16')).toEqual({ date: '2026-03-16' });
		expect(parseDate('16.03.2026')).toEqual({ date: '2026-03-16' });
		expect(parseDate('16/03/2026')).toEqual({ date: '2026-03-16' });
		expect(parseDate('16 Mar 2026')).toEqual({ date: '2026-03-16' });
		expect(parseDate('Monday, March 16, 2026')).toEqual({ date: '2026-03-16' });
		expect(parseDate(new Date(Date.UTC(2026, 2, 16)))).toEqual({ date: '2026-03-16' });
		expect(parseDate('####')).toHaveProperty('error');
		expect(parseDate('31/02/2026')).toHaveProperty('error');
	});
});

describe('xlsx import of last year’s layout (synthetic fixture)', () => {
	it('finds the header row under a title row and maps every known column', async () => {
		const { headerRow, mapping } = await load();
		expect(headerRow).toBe(1);
		expect(mapping).toEqual({ phase: 0, title: 1, roles: 2, start: 3, end: 4, done: 5, notes: 6, pcsNote: 7, workload: 8, kind: null, visibility: null, pinned: null, aoe: null, locked: null, id: null });
	});
	it('converts rows: phases carried down merged cells, deadlines become milestones, roles mapped', async () => {
		const { items } = await load();
		const by = (t: string) => items.find((i) => i.title === t)!;
		expect(items).toHaveLength(9);
		expect(by('Release call')).toMatchObject({ phase: 'Call for Papers', start: '2025-12-24', end: '2025-12-24', done: true, roles: ['TPC'] });
		expect(by('Send reminders')).toMatchObject({ phase: 'Committee', roles: ['TPC'], start: '2026-01-19', end: '2026-01-20' });
		expect(by('Abstracts')).toMatchObject({ kind: 'milestone', roles: [], start: '2026-03-09', pcsNote: 'Phase: Submission' });
		expect(by('Papers')).toMatchObject({ kind: 'milestone', start: '2026-03-16', end: '2026-03-16' });
		expect(by('Assign reviewers')).toMatchObject({ roles: ['PC', 'APC'], workload: 4, notes: 'APC: high workload APC' });
		expect(by('Meeting with all chairs')).toMatchObject({ roles: ['TPC', 'APC', 'TVCG'], workload: 5 });
		expect(by('Some task without dates')).toMatchObject({ start: null, end: null });
	});
	it('lists what it could not parse instead of dropping it', async () => {
		const { problems } = await load();
		const msgs = problems.map((p) => `${p.row}:${p.field}`);
		expect(msgs).toContain('3:start'); // ####
		expect(msgs).toContain('11:roles'); // Gremlins
		expect(msgs).toContain('11:start'); // no dates
		expect(msgs).toContain('12:title'); // row without a title
		expect(problems.find((p) => p.row === 3)!.message).toMatch(/####/);
	});
});

describe('export', () => {
	const data: PlanData = {
		plan: { id: 1, name: 'Test', anchorTaskId: 'm1', confStart: null, confEnd: null },
		phases: [{ id: 1, name: 'Phase A', color: 0, sort: 0, isHandoff: false }],
		roles: [{ code: 'TPC', name: 'TPC', description: null, color: '#000', sort: 0 }],
		deps: [],
		holidays: [],
		conferences: [], workloadHours: WORKLOAD_HOURS,
		tasks: [
			{ id: 'm1', kind: 'milestone', title: 'Papers', phaseId: 1, start: '2027-03-15', end: '2027-03-15', notes: 'a, "b"', pcsNote: null, workload: 3, track: 'both', done: false, sort: 0, durationLocked: false, pinned: true, visibility: 'public', aoe: true, roles: [], checklist: [], links: [], recurrence: null, messageTemplate: null, handoff: null, reviewFlags: [], sourceRow: null, version: 1, updatedAt: '', updatedBy: null }
		]
	};
	it('writes the committee’s columns plus the planner’s own, and re-imports', async () => {
		const buf = await writeXlsx(data);
		const [, sheet] = await readXlsx(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer);
		expect(sheet.name).toBe('Test - Timeline');
		expect(sheet.rows[0]).toEqual(EXPORT_HEADERS);
		const mapping = guessMapping(sheet.rows[0].map(String));
		const { items, problems } = convertRows(sheet.rows, mapping, { headerRow: 0, roles: ['TPC'], defaultPhase: 'x' });
		expect(problems).toEqual([]);
		expect(items[0]).toMatchObject({ kind: 'milestone', title: 'Papers', start: '2027-03-15', roles: [], phase: 'Phase A', visibility: 'public', pinned: true, aoe: true });
		expect(sheet.rows[1].slice(10)).toEqual(['m1', null, 'public', true, true, null]);
	});
	it('writes CSV that parses back', () => {
		const rows = parseCSV(writeCSV(data));
		expect(rows[0]).toEqual(EXPORT_HEADERS);
		expect(rows[1].slice(0, 4)).toEqual(['Phase A', 'Deadline: Papers', '2027-03-15', '2027-03-15']);
		expect(rows[1][5]).toBe('a, "b"');
	});
});

describe('re-importing: rows the plan already has are skipped', () => {
	const phases = [{ id: 1, name: 'Phase A' }];
	const existing = [{ id: 't001', title: 'Write the CfP', phaseId: 1, start: '2027-01-04', end: '2027-01-06', kind: 'task' as const }];
	const draft = (o: Partial<Draft>): Draft => ({
		row: 2, id: null, kind: 'task', title: 'Write the CfP', phase: 'Phase A', roles: [], start: '2027-01-04', end: '2027-01-06', done: false,
		notes: null, pcsNote: null, workload: 3, visibility: null, pinned: false, aoe: false, durationLocked: false, ...o
	});
	it('matches by the exported id, even if the row was edited', () => {
		const r = splitDuplicates([draft({ id: 't001', title: 'Renamed in Excel', start: '2027-02-01', end: '2027-02-02' })], existing, phases);
		expect(r.fresh).toEqual([]);
		expect(r.duplicates[0]).toMatchObject({ taskId: 't001', by: 'id' });
	});
	it('without an id, matches on phase, title, dates and kind together (case and spaces ignored)', () => {
		expect(splitDuplicates([draft({ title: ' write the cfp ', phase: 'phase a' })], existing, phases).duplicates[0]).toMatchObject({ taskId: 't001', by: 'content' });
		for (const o of [{ start: '2027-01-05' }, { phase: 'Phase B' }, { kind: 'buffer' as const }, { title: 'Write the CfP (2)' }])
			expect(splitDuplicates([draft(o)], existing, phases).fresh, JSON.stringify(o)).toHaveLength(1);
	});
	it('an id the plan does not have is a new item', () => {
		expect(splitDuplicates([draft({ id: 't999', title: 'Other' })], existing, phases).fresh).toHaveLength(1);
	});
	it('reads the Id column of our own export', () => {
		expect(guessMapping(EXPORT_HEADERS).id).toBe(EXPORT_HEADERS.indexOf('Id'));
	});
});
