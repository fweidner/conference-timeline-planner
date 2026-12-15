/** Spreadsheet reading (exceljs), and the rows the Excel and CSV exports share. The workbook itself: workbook.ts. */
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
		// a formula that gave nothing (an empty pre-wired row) is an empty cell
		if (('formula' in v || 'sharedFormula' in v) && !('result' in v)) return null;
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

/**
 * Columns of the Timeline sheet (A to J as the committee's workbook has them), then the planner's own details,
 * which the importer reads back. New columns go at the end: the workbook's Gantt sheet reads A to J by position.
 */
export const EXPORT_HEADERS = [
	'Phase',
	'Task',
	'Start',
	'End',
	'Completed',
	'Comments',
	'PCS',
	'Workload (1-5)',
	'Roles',
	'Duration (days)',
	'Id',
	'Kind',
	'Visibility',
	'Pinned',
	'AoE',
	'Locked'
];
/** How many of them are the committee's own columns; the rest are folded away in the workbook. */
export const MAIN_COLUMNS = 10;

export type Row = (string | number | Date | boolean | null)[];

function ordered(d: PlanData): Task[] {
	const phase = new Map(d.phases.map((p) => [p.id, p]));
	return [...d.tasks].sort(
		(a, b) => (phase.get(a.phaseId)?.sort ?? 0) - (phase.get(b.phaseId)?.sort ?? 0) || (a.start ?? '9').localeCompare(b.start ?? '9') || a.sort - b.sort
	);
}
const asDate = (s: string | null) => (s ? new Date(`${s}T00:00:00Z`) : null);

/** The Kind cell: only where the "Deadline:" prefix alone would be read back as the wrong kind. */
const kindCell = (t: Task) => (t.kind === 'buffer' || (t.kind === 'task' && /^deadline\s*:/i.test(t.title)) ? t.kind : null);

export function exportRows(d: PlanData): Row[] {
	const phase = new Map(d.phases.map((p) => [p.id, p.name]));
	return ordered(d).map((t) => {
		const ms = t.kind === 'milestone';
		return [
			phase.get(t.phaseId) ?? null,
			ms ? `Deadline: ${t.title}` : t.title,
			asDate(t.start),
			asDate(t.end),
			t.done,
			t.notes || null,
			t.pcsNote || null,
			ms ? null : t.workload,
			t.roles.join(', ') || null,
			t.start && t.end ? spanDays(t.start, t.end) : null,
			t.id,
			kindCell(t),
			ms ? (t.visibility ?? 'internal') : null,
			ms ? t.pinned : null,
			ms ? t.aoe : null,
			ms ? null : t.durationLocked
		];
	});
}

export function writeCSV(d: PlanData): string {
	const iso = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === 'boolean' ? (v ? 'yes' : '') : v);
	return toCSV([EXPORT_HEADERS, ...exportRows(d).map((r) => r.map(iso))]);
}
