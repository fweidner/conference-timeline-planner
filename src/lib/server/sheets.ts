/** Spreadsheet reading and writing (exceljs). */
import ExcelJS from 'exceljs';
import type { Cell } from '../core/importer.ts';
import type { PlanData, Task } from '../core/types.ts';
import { WORKLOAD_LABEL } from '../core/types.ts';
import { toCSV } from '../core/csv.ts';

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

/** Columns of last year's sheet, then the extra ones. */
export const EXPORT_HEADERS = ['Task', 'Tasks', 'Responsible', 'Start Date', 'End Date', 'Completed', 'Comments', 'PCS', 'APC', 'Roles', 'Visibility', 'Pinned', 'Kind', 'Id', 'Locked'];

export function exportRows(d: PlanData): (string | Date | boolean | null)[][] {
	const phase = new Map(d.phases.map((p) => [p.id, p]));
	const tasks = [...d.tasks].sort(
		(a, b) => (phase.get(a.phaseId)?.sort ?? 0) - (phase.get(b.phaseId)?.sort ?? 0) || (a.start ?? '9').localeCompare(b.start ?? '9') || a.sort - b.sort
	);
	const asDate = (s: string | null) => (s ? new Date(`${s}T00:00:00Z`) : null);
	return tasks.map((t: Task) => [
		phase.get(t.phaseId)?.name ?? '',
		t.kind === 'milestone' ? `Deadline: ${t.title}` : t.title,
		t.roles.join(', '),
		asDate(t.start),
		asDate(t.end),
		t.done,
		t.notes ?? '',
		t.pcsNote ?? '',
		t.workload === 'normal' ? '' : WORKLOAD_LABEL[t.workload],
		t.roles.join(', '),
		t.kind === 'milestone' ? (t.visibility ?? 'internal') : '',
		t.pinned,
		t.kind,
		t.id,
		t.durationLocked
	]);
}

export async function writeXlsx(d: PlanData): Promise<Buffer> {
	const wb = new ExcelJS.Workbook();
	wb.creator = 'Conference Timeline Planner';
	const ws = wb.addWorksheet(`${d.plan.name} - Timeline`.slice(0, 31), { views: [{ state: 'frozen', ySplit: 1 }] });
	ws.addRow(EXPORT_HEADERS);
	for (const r of exportRows(d)) ws.addRow(r);
	ws.getRow(1).font = { bold: true };
	ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F1EE' } };
	const widths = [20, 60, 18, 13, 13, 11, 40, 30, 14, 18, 11, 8, 10, 8, 8];
	widths.forEach((w, i) => (ws.getColumn(i + 1).width = w));
	[4, 5].forEach((c) => (ws.getColumn(c).numFmt = 'dd/mm/yyyy'));
	ws.autoFilter = { from: 'A1', to: { row: 1, column: EXPORT_HEADERS.length } };
	return Buffer.from(await wb.xlsx.writeBuffer());
}

export function writeCSV(d: PlanData): string {
	const iso = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === 'boolean' ? (v ? 'yes' : '') : v);
	return toCSV([EXPORT_HEADERS, ...exportRows(d).map((r) => r.map(iso))]);
}
