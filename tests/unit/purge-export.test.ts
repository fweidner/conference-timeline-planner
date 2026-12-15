import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { freshDb } from './helpers.ts';
import { db } from '../../src/lib/server/db.ts';
import { seedPlan, type HolidayFile, type SeedFile } from '../../src/lib/server/seed.ts';
import { createUser } from '../../src/lib/server/users.ts';
import { commit, lastUndoable, listLog, undoLast } from '../../src/lib/server/changes.ts';
import { loadPlanData } from '../../src/lib/server/plan.ts';
import { createSnapshot, listSnapshots, purgeBefore } from '../../src/lib/server/snapshots.ts';
import { purgeHistory } from '../../src/lib/server/planadmin.ts';
import { EXPORT_HEADERS, MAIN_COLUMNS, readXlsx, writeCSV } from '../../src/lib/server/sheets.ts';
import { writeXlsx } from '../../src/lib/server/workbook.ts';
import ExcelJS from 'exceljs';
import { convertRows, guessMapping } from '../../src/lib/core/importer.ts';
import { parseCSV } from '../../src/lib/core/csv.ts';
import type { Task } from '../../src/lib/core/types.ts';

const seed = JSON.parse(readFileSync('seed/ismar2027.json', 'utf8')) as SeedFile;
const holidays = JSON.parse(readFileSync('seed/holidays.json', 'utf8')) as HolidayFile;
const visible = (tasks: Task[]) => tasks.map(({ version: _v, updatedAt: _a, updatedBy: _b, ...t }) => t);
const OLD = '2026-01-01T00:00:00.000Z';
const CUT = '2026-06-01'; // between OLD and today

let u: number;
beforeEach(async () => {
	freshDb();
	seedPlan(seed, holidays);
	u = await createUser({ username: 'alice', password: 'longenough1', isAdmin: true });
});

describe('purge', () => {
	/** Two old actions and an old snapshot, then a newer action and snapshot. */
	function history() {
		const a1 = commit(u, 'edit', 'old 1', [{ op: 'update', id: 't005', patch: { title: 'Old 1' } }]).actionId;
		const a2 = commit(u, 'edit', 'old 2', [{ op: 'update', id: 't008', patch: { title: 'Old 2' } }]).actionId;
		createSnapshot(u, 'old snapshot');
		db().prepare(`UPDATE change_actions SET at = ? WHERE id IN (?, ?) OR kind = 'seed'`).run(OLD, a1, a2);
		db().prepare(`UPDATE snapshots SET created_at = ?`).run(OLD);
		const a3 = commit(u, 'edit', 'new', [{ op: 'update', id: 't011', patch: { title: 'New' } }]).actionId;
		createSnapshot(u, 'new snapshot');
		return { a1, a2, a3 };
	}

	it('removes only the older log entries and snapshots, with their field changes', () => {
		const { a1, a2, a3 } = history();
		const r = purgeBefore(CUT);
		expect(r).toEqual({ actions: 3, snapshots: 1 }); // the seed action and the two old edits
		expect(listLog({ limit: 200 }).map((a) => a.id)).toEqual([a3]);
		expect(listSnapshots().map((s) => s.name)).toEqual(['new snapshot']);
		const orphans = db().prepare('SELECT COUNT(*) FROM change_entries WHERE action_id IN (?, ?)').pluck().get(a1, a2);
		expect(orphans, 'entries go with their action').toBe(0);
	});

	it('leaves the plan itself exactly as it was: items, dates, dependencies, phases, roles, holidays', () => {
		history();
		const before = loadPlanData()!;
		purgeBefore(CUT);
		const after = loadPlanData()!;
		expect(visible(after.tasks)).toEqual(visible(before.tasks));
		expect(after.deps).toEqual(before.deps);
		expect(after.phases).toEqual(before.phases);
		expect(after.roles).toEqual(before.roles);
		expect(after.holidays).toEqual(before.holidays);
		expect(after.plan).toEqual(before.plan);
	});

	it('Undo never offers a purged action', () => {
		const { a3 } = history();
		purgeBefore(CUT);
		expect(lastUndoable(u)!.id).toBe(a3);
		undoLast(u); // the newer edit can still be undone
		expect(lastUndoable(u)).toBeNull();
		expect(() => undoLast(u)).toThrow(/Nothing to undo/);
	});

	it('an undo whose original was purged stays in the log', () => {
		const a = commit(u, 'edit', 'old', [{ op: 'update', id: 't005', patch: { title: 'Old' } }]).actionId;
		const undo = undoLast(u).actionId;
		db().prepare('UPDATE change_actions SET at = ? WHERE id = ?').run(OLD, a);
		purgeBefore(CUT);
		expect(listLog({ limit: 200 }).find((x) => x.id === undo)).toMatchObject({ kind: 'undo', undoOf: null });
	});

	it('the admin purge logs itself (who, how much, before when), and Undo does not offer it', () => {
		history();
		const r = purgeHistory(u, CUT);
		const log = listLog({ limit: 200 });
		expect(log[0]).toMatchObject({ kind: 'settings', user: 'alice', summary: `Purged ${r.actions} change-log entries and ${r.snapshots} snapshot from before ${CUT}`, undone: false });
		expect(lastUndoable(u)!.summary, 'Undo still offers the newer edit, not the purge').toBe('new');
		expect(() => purgeHistory(u, 'not a date')).toThrow(/Choose a date/);
	});

	it('a date before everything removes nothing', () => {
		history();
		const n = listLog({ limit: 200 }).length;
		expect(purgeBefore('2000-01-01')).toEqual({ actions: 0, snapshots: 0 });
		expect(listLog({ limit: 200 })).toHaveLength(n);
	});
});

describe('export of the full seeded plan', () => {
	const scheduled = () => loadPlanData()!.tasks.filter((t) => t.start);

	it('Excel: every item comes back with its phase, dates, roles and flags, without problems', async () => {
		const d = loadPlanData()!;
		const buf = await writeXlsx(d);
		const sheets = await readXlsx(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer);
		expect(sheets.map((s) => s.name)).toEqual(['How to edit', 'ISMAR 2027 - Timeline', 'Gantt', 'Phases']);
		const sheet = sheets[1];
		const { items, problems } = convertRows(sheet.rows, guessMapping(sheet.rows[0].map(String)), { headerRow: 0, roles: d.roles.map((r) => r.code), defaultPhase: 'x' });
		expect(problems.filter((p) => !/No dates/.test(p.message)), 'the empty pre-wired rows are not problems').toEqual([]);
		expect(items).toHaveLength(d.tasks.length);
		expect(items.map((i) => i.id).sort()).toEqual(d.tasks.map((t) => t.id).sort());
		const phase = (id: number) => d.phases.find((p) => p.id === id)!.name;
		for (const t of d.tasks) {
			const back = items.find((i) => i.title === t.title && i.phase === phase(t.phaseId));
			expect(back, `${t.id} ${t.title}`).toBeDefined();
			expect({ start: back!.start, end: back!.end, kind: back!.kind, roles: [...back!.roles].sort(), pinned: back!.pinned }, t.id).toEqual({
				start: t.start,
				end: t.kind === 'milestone' ? (back!.end ?? t.end) : t.end,
				kind: t.kind,
				roles: [...t.roles].sort(),
				pinned: t.pinned
			});
			if (t.kind === 'milestone') expect(back!.visibility, t.id).toBe(t.visibility);
		}
		expect(items.filter((i) => i.start).length).toBe(scheduled().length);
	});

	const open = async (buf: Buffer) => {
		const wb = new ExcelJS.Workbook();
		await wb.xlsx.load(buf as unknown as ArrayBuffer);
		return wb;
	};

	it('Excel without the planner’s own columns (the committee’s file) imports too: Task is the title, not the phase', async () => {
		const d = loadPlanData()!;
		const wb = await open(await writeXlsx(d));
		const ws = wb.getWorksheet('ISMAR 2027 - Timeline')!;
		ws.autoFilter = undefined;
		ws.spliceColumns(MAIN_COLUMNS + 1, EXPORT_HEADERS.length - MAIN_COLUMNS);
		const buf = Buffer.from(await wb.xlsx.writeBuffer());
		const sheet = (await readXlsx(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer))[1];
		const mapping = guessMapping(sheet.rows[0].map((c) => String(c ?? '')));
		expect(mapping).toMatchObject({ phase: 0, title: 1, start: 2, end: 3, done: 4, notes: 5, pcsNote: 6, workload: 7, roles: 8, id: null });
		const { items, problems } = convertRows(sheet.rows, mapping, { headerRow: 0, roles: d.roles.map((r) => r.code), defaultPhase: 'x' });
		expect(problems.filter((p) => !/No dates/.test(p.message))).toEqual([]);
		expect(items.filter((i) => i.kind === 'milestone')).toHaveLength(d.tasks.filter((t) => t.kind === 'milestone').length);
	});

	it('the Gantt sheet follows the timeline sheet, marks every deadline in its week, and reaches the last date', async () => {
		const d = loadPlanData()!;
		const ws = (await open(await writeXlsx(d))).getWorksheet('Gantt')!;
		expect(ws.getCell('B5').formula).toBe(`IF('ISMAR 2027 - Timeline'!B2="","",'ISMAR 2027 - Timeline'!B2)`);
		const week = (c: number) => (ws.getCell(4, c).result as Date).toISOString().slice(0, 10);
		const first = d.tasks.flatMap((t) => t.start ?? []).sort()[0];
		expect(new Date(week(10)).getUTCDay(), 'weeks start on Monday').toBe(1);
		expect(week(10) <= first && first < week(11)).toBe(true);
		expect(week(ws.columnCount) >= d.tasks.flatMap((t) => t.end ?? []).sort().at(-1)!.slice(0, 8)).toBe(true);
		let marks = 0;
		for (let r = 5; r <= ws.rowCount; r++)
			for (let c = 10; c <= ws.columnCount; c++)
				if (ws.getCell(r, c).result === '◆') {
					marks++;
					const at = (ws.getCell(r, 4).result as Date).toISOString().slice(0, 10);
					expect(at >= week(c) && (c === ws.columnCount || at < week(c + 1)), `row ${r}`).toBe(true);
				}
		expect(marks).toBe(d.tasks.filter((t) => t.kind === 'milestone' && t.start).length);
	});

	it('a plan with awkward names, many items or no dates still gives a workbook', async () => {
		const d = loadPlanData()!;
		d.plan.name = "O'Brien: a conference with a long name";
		d.phases[0].name = 'The "first" phase';
		d.tasks = Array.from({ length: 120 }, (_, i) => ({ ...d.tasks[0], id: `x${i}`, title: `Item ${i}`, kind: i ? 'task' : 'buffer', start: null, end: null }));
		const wb = await open(await writeXlsx(d, '2027-01-06'));
		const [, ws, g] = wb.worksheets;
		expect(ws.name.length).toBeLessThanOrEqual(31);
		expect(ws.rowCount, 'empty rows are left below the plan').toBeGreaterThan(141);
		expect(g.getCell('A5').formula).toContain("'O''Brien  a conferenc - Timeline'!A2");
		expect((g.getCell('J4').result as Date).toISOString().slice(0, 10)).toBe('2027-01-04');
		const sheet = (await readXlsx((await wb.xlsx.writeBuffer()) as ArrayBuffer))[1];
		const { items } = convertRows(sheet.rows, guessMapping(sheet.rows[0].map(String)), { headerRow: 0, roles: [], defaultPhase: 'x' });
		expect(items).toHaveLength(120);
		expect(items[0]).toMatchObject({ kind: 'buffer', phase: 'The "first" phase' });
	});

	it('CSV: one row per item, and it parses back', () => {
		const d = loadPlanData()!;
		const rows = parseCSV(writeCSV(d));
		expect(rows.length - 1).toBe(d.tasks.length);
		const { items, problems } = convertRows(rows, guessMapping(rows[0].map(String)), { headerRow: 0, roles: d.roles.map((r) => r.code), defaultPhase: 'x' });
		expect(problems.filter((p) => !/No dates/.test(p.message))).toEqual([]);
		expect(items.map((i) => i.title).sort()).toEqual(d.tasks.map((t) => t.title).sort());
	});

	it('JSON backup: the whole plan, and no accounts, sessions, change log or feed tokens', async () => {
		commit(u, 'edit', 'x', [{ op: 'update', id: 't005', patch: { notes: 'n' } }]);
		const { GET } = await import('../../src/routes/admin/export/plan.json/+server.ts');
		const res = (await GET({} as never)) as Response;
		expect(res.headers.get('content-disposition')).toMatch(/attachment; filename=".+-backup-\d{4}-\d{2}-\d{2}\.json"/);
		const text = await res.text();
		const j = JSON.parse(text);
		const d = loadPlanData()!;
		expect(j.format).toBe('conference-timeline-planner');
		expect(j.tasks).toHaveLength(d.tasks.length);
		expect(j.deps).toHaveLength(d.deps.length);
		expect(j.phases).toEqual(d.phases);
		expect(j.roles).toEqual(d.roles);
		for (const k of ['users', 'sessions', 'actions', 'change_actions', 'feeds', 'snapshots']) expect(j).not.toHaveProperty(k);
		expect(text).not.toMatch(/alice|password|token_hash/);
	});

	it('Message templates (.md): one section per template, with its dates filled in', async () => {
		const t = loadPlanData()!.tasks.find((x) => x.id === 't011')!;
		commit(u, 'edit', 'tpl', [
			{ op: 'update', id: 't011', patch: { messageTemplate: { subject: 'Invitation to the IPC', body: 'Please reply by {{date:m900}}.' } } }
		]);
		const { GET } = await import('../../src/routes/admin/export/templates.md/+server.ts');
		const md = await ((await GET({} as never)) as Response).text();
		expect(md).toContain(`## ${t.title}`);
		expect(md).toContain('**Subject:** Invitation to the IPC');
		expect(md).not.toContain('{{date:m900}}'); // filled in
		expect(md).toMatch(/Please reply by .*2027/);
		expect(md.match(/^## /gm)).toHaveLength(1);
	});
});
