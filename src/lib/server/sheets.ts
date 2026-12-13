/** Spreadsheet reading and writing (exceljs). */
import ExcelJS from 'exceljs';
import type { Cell } from '../core/importer.ts';
import type { PlanData, Task } from '../core/types.ts';
import { toCSV } from '../core/csv.ts';
import { spanDays } from '../core/dates.ts';

export type Sheet = { name: string; rows: Cell[][] };

function cellValue(v: ExcelJS.CellValue): Cell {
	if (v === null || v === undefined) return null;
	if (v instanceof Date) return v;
	if (typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') return v;
	if (typeof v === 'object') {
		if ('result' in v) return cellValue((v as ExcelJS.CellFormulaValue).result as ExcelJS.CellValue);
		if ('richText' in v) return (v as ExcelJS.CellRichTextValue).richText.map((r) => r.text).join('');
		if ('text' in v) return String((v as ExcelJS.CellHyperlinkValue).text);
		if ('error' in v) return String((v as ExcelJS.CellErrorValue).error);
	}
	return String(v);
}

export async function readXlsx(buf: ArrayBuffer): Promise<Sheet[]> {
	const wb = new ExcelJS.Workbook();
	await wb.xlsx.load(buf);
	return wb.worksheets.map((ws) => {
		const rows: Cell[][] = [];
		ws.eachRow({ includeEmpty: true }, (row, n) => {
			const out: Cell[] = [];
			row.eachCell({ includeEmpty: true }, (c, col) => {
				// merged cells: only the master holds the value
				out[col - 1] = c.isMerged && c.master !== c ? null : cellValue(c.value);
			});
			rows[n - 1] = out;
		});
		for (let i = 0; i < rows.length; i++) rows[i] ??= [];
		return { name: ws.name, rows };
	});
}

/** Columns of last year's sheet, then the extra ones (the importer reads them back). */
export const EXPORT_HEADERS = [
	'Task',
	'Tasks',
	'Responsible',
	'Start Date',
	'End Date',
	'Completed',
	'Comments',
	'PCS',
	'Workload',
	'Roles',
	'Visibility',
	'Pinned',
	'Kind',
	'Id',
	'Locked',
	'AoE',
	'Days'
];

type Row = (string | number | Date | boolean | null)[];

function ordered(d: PlanData): Task[] {
	const phase = new Map(d.phases.map((p) => [p.id, p]));
	return [...d.tasks].sort(
		(a, b) => (phase.get(a.phaseId)?.sort ?? 0) - (phase.get(b.phaseId)?.sort ?? 0) || (a.start ?? '9').localeCompare(b.start ?? '9') || a.sort - b.sort
	);
}
const asDate = (s: string | null) => (s ? new Date(`${s}T00:00:00Z`) : null);

export function exportRows(d: PlanData): Row[] {
	const phase = new Map(d.phases.map((p) => [p.id, p]));
	return ordered(d).map((t: Task) => {
		const ms = t.kind === 'milestone';
		return [
			phase.get(t.phaseId)?.name ?? '',
			ms ? `Deadline: ${t.title}` : t.title,
			t.roles.join(', '),
			asDate(t.start),
			asDate(t.end),
			t.done,
			t.notes ?? '',
			t.pcsNote ?? '',
			ms ? null : t.workload,
			t.roles.join(', '),
			ms ? (t.visibility ?? 'internal') : '',
			ms ? t.pinned : '',
			t.kind,
			t.id,
			ms ? '' : t.durationLocked,
			ms ? t.aoe : '',
			t.start && t.end ? spanDays(t.start, t.end) : null
		];
	});
}

const HEAD_FILL: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEDEDE8' } };
const BAND_FILL: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF7F7F4' } };
const THIN: Partial<ExcelJS.Border> = { style: 'thin', color: { argb: 'FFDDDDD6' } };

function header(ws: ExcelJS.Worksheet, n: number) {
	const h = ws.getRow(1);
	h.font = { bold: true };
	h.height = 20;
	h.alignment = { vertical: 'middle' };
	for (let c = 1; c <= n; c++) {
		h.getCell(c).fill = HEAD_FILL;
		h.getCell(c).border = { bottom: { style: 'thin', color: { argb: 'FF9A9A92' } } };
	}
}

function landscape(ws: ExcelJS.Worksheet) {
	ws.pageSetup = { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '1:1', margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 } };
}

export async function writeXlsx(d: PlanData): Promise<Buffer> {
	const wb = new ExcelJS.Workbook();
	wb.creator = 'Conference Timeline Planner';
	wb.created = new Date();

	// Sheet 1: the plan, in last year's layout plus the extra columns
	const ws = wb.addWorksheet(`${d.plan.name} - Timeline`.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31), { views: [{ state: 'frozen', ySplit: 1, xSplit: 2 }] });
	ws.addRow(EXPORT_HEADERS);
	header(ws, EXPORT_HEADERS.length);
	const widths = [20, 58, 16, 14, 14, 11, 44, 26, 10, 14, 11, 8, 10, 7, 8, 6, 6];
	widths.forEach((w, i) => (ws.getColumn(i + 1).width = w));
	[4, 5].forEach((c) => (ws.getColumn(c).numFmt = 'ddd dd mmm yyyy'));
	[9, 17].forEach((c) => (ws.getColumn(c).alignment = { horizontal: 'center', vertical: 'top' }));
	const tasks = ordered(d);
	let band = false;
	let last: number | null = null;
	exportRows(d).forEach((r, i) => {
		const t = tasks[i];
		if (t.phaseId !== last) {
			band = !band;
			last = t.phaseId;
		}
		const row = ws.addRow(r);
		row.alignment = { vertical: 'top' };
		row.getCell(7).alignment = { vertical: 'top', wrapText: true };
		if (t.kind === 'milestone') row.font = { bold: true };
		if (t.done) row.font = { ...(row.font ?? {}), color: { argb: 'FF8A8A84' } };
		for (let c = 1; c <= EXPORT_HEADERS.length; c++) {
			const cell = row.getCell(c);
			if (band) cell.fill = BAND_FILL;
			cell.border = { bottom: THIN };
		}
	});
	ws.autoFilter = { from: 'A1', to: { row: 1, column: EXPORT_HEADERS.length } };
	landscape(ws);

	// Sheet 2: the deadlines on their own, in date order, ready to share
	const dl = wb.addWorksheet('Deadlines', { views: [{ state: 'frozen', ySplit: 1 }] });
	const DL = ['Date', 'Deadline', 'Phase', 'Public', 'AoE', 'Pinned', 'Done'];
	dl.addRow(DL);
	header(dl, DL.length);
	[16, 60, 20, 8, 6, 8, 7].forEach((w, i) => (dl.getColumn(i + 1).width = w));
	dl.getColumn(1).numFmt = 'ddd dd mmm yyyy';
	const phase = new Map(d.phases.map((p) => [p.id, p.name]));
	for (const t of d.tasks.filter((x) => x.kind === 'milestone').sort((a, b) => (a.start ?? '9').localeCompare(b.start ?? '9'))) {
		const row = dl.addRow([asDate(t.start), t.title + (t.aoe ? ' (AoE)' : ''), phase.get(t.phaseId) ?? '', t.visibility === 'public', t.aoe, t.pinned, t.done]);
		if (t.visibility === 'public') row.font = { bold: true };
	}
	dl.autoFilter = { from: 'A1', to: { row: 1, column: DL.length } };
	landscape(dl);

	return Buffer.from(await wb.xlsx.writeBuffer());
}

export function writeCSV(d: PlanData): string {
	const iso = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === 'boolean' ? (v ? 'yes' : '') : v);
	return toCSV([EXPORT_HEADERS, ...exportRows(d).map((r) => r.map(iso))]);
}
