/**
 * The Excel export: the committee's workbook. Four sheets: How to edit, the timeline, a Gantt, and the phases.
 *
 * The Gantt sheet holds formulas and conditional formats only, so it follows edits made in Excel or Google Sheets.
 * Every formula is written with its result, for viewers that don't calculate (previews, phones).
 */
import ExcelJS from 'exceljs';
import type { Phase, PlanData } from '../core/types.ts';
import { fromDay, toDay } from '../core/dates.ts';
import { EXPORT_HEADERS, exportRows, MAIN_COLUMNS, type Row } from './sheets.ts';

const NAVY = 'FF1F2A44';
const GREY_HEAD = 'FF8A93A3';
const INK = 'FF1F1F1F';
const WHITE = 'FFFFFFFF';
const RED = 'FFC00000';
const SANS = 'Roboto';
const MONO = 'Roboto Mono';

/** Workload 1 to 5: fill and text. */
const LOAD = [
	['FFE3F2E5', 'FF1B5E20'],
	['FFC5E5C9', 'FF1B5E20'],
	['FFFFF1A8', 'FF6D5200'],
	['FFFFC98A', 'FF7A3A00'],
	['FFF4A3A3', 'FF7F0000']
] as const;

/** Bar colours by phase name, as in the committee's workbook. */
const PHASE_COLOUR: Record<string, string> = {
	minicfp: '8E9AAF',
	prepare: '4E79A7',
	'call for papers': '59A14F',
	submission: 'F28E2B',
	'desk reject': 'E15759',
	'early reject': 'B07AA1',
	review: '76B7B2',
	rebuttal: 'EDC948',
	discussion: '9C755F',
	'pc meeting and decisions': 'FF9DA7',
	'camera-ready': '2E8B57',
	'hand-off': '7F7F7F'
};
/** Phases added in the workbook, and any beyond the colours above. */
const SLATE = '5B6B8C';

type PhaseColour = { name: string; bar: string; tint: string };

/** A known phase keeps its colour; any other takes one that no phase of this plan uses. */
function phaseColours(phases: Phase[]): PhaseColour[] {
	const known = (p: Phase) => PHASE_COLOUR[p.name.trim().toLowerCase()];
	const used = new Set(phases.map(known));
	const spare = Object.values(PHASE_COLOUR).filter((c) => !used.has(c));
	return [...phases]
		.sort((a, b) => a.sort - b.sort)
		.map((p) => {
			const c = known(p) ?? spare.shift() ?? SLATE;
			// 40 % of the bar colour on white
			const tint = [0, 2, 4].map((i) => Math.floor(parseInt(c.slice(i, i + 2), 16) * 0.4 + 153).toString(16).padStart(2, '0')).join('');
			return { name: p.name, bar: `FF${c}`, tint: `FF${tint.toUpperCase()}` };
		});
}

const solid = (argb: string): ExcelJS.Fill => ({ type: 'pattern', pattern: 'solid', fgColor: { argb }, bgColor: { argb } });
const sans = (o: Partial<ExcelJS.Font> = {}): Partial<ExcelJS.Font> => ({ name: SANS, size: 10, color: { argb: INK }, ...o });
const mono = (o: Partial<ExcelJS.Font> = {}): Partial<ExcelJS.Font> => sans({ name: MONO, ...o });
const LINE: Partial<ExcelJS.Borders> = { bottom: { style: 'thin', color: { argb: 'FFE3E6EB' } } };
const HAIR: Partial<ExcelJS.Border> = { style: 'hair', color: { argb: 'FFE7E7E7' } };
const MIDDLE: Partial<ExcelJS.Alignment> = { vertical: 'middle' };
const CENTRE: Partial<ExcelJS.Alignment> = { vertical: 'middle', horizontal: 'center' };

function headCell(c: ExcelJS.Cell, fill = NAVY) {
	c.font = sans({ bold: true, italic: fill === GREY_HEAD, color: { argb: WHITE } });
	c.fill = solid(fill);
	c.alignment = { ...CENTRE, wrapText: true };
}

/** Adds conditional formats to a sheet; the first one added wins where two apply. */
function formats(ws: ExcelJS.Worksheet) {
	let priority = 0;
	return (ref: string, formula: string, style: Partial<ExcelJS.Style>) =>
		ws.addConditionalFormatting({ ref, rules: [{ type: 'expression', priority: ++priority, formulae: [formula], style }] });
}

/** A text as a literal inside a formula. */
const literal = (s: string) => `"${s.replace(/"/g, '""')}"`;
const letter = (ws: ExcelJS.Worksheet, n: number) => ws.getColumn(n).letter;

function print(ws: ExcelJS.Worksheet, titleRows?: string) {
	ws.pageSetup = {
		orientation: 'landscape',
		paperSize: 9,
		fitToPage: true,
		fitToWidth: 1,
		fitToHeight: 0,
		margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 },
		...(titleRows ? { printTitlesRow: titleRows } : {})
	};
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const TOP = 4; // header row of the Gantt sheet
const GRID = 10; // its first week column (J)
const MIN_WEEKS = 40;
/** Three years. A mistyped year must not give a sheet with thousands of columns. */
const MAX_WEEKS = 156;

/** Monday of the earliest start, and the number of weeks up to the last end. */
function weekRange(rows: Row[], today: number): { monday: number; weeks: number } {
	const days = (col: number) => rows.map((r) => r[col]).filter((v) => v instanceof Date).map((v) => toDay(v.toISOString().slice(0, 10)));
	const starts = days(2);
	const first = starts.length ? starts.reduce((a, b) => Math.min(a, b)) : today;
	const monday = first - ((first + 3) % 7); // day 0 (1 Jan 1970) was a Thursday
	const last = days(3).reduce((a, b) => Math.max(a, b), monday);
	return { monday, weeks: Math.min(MAX_WEEKS, Math.max(MIN_WEEKS, Math.floor((last - monday) / 7) + 1)) };
}

export async function writeXlsx(d: PlanData, today = new Date().toISOString().slice(0, 10)): Promise<Buffer> {
	const wb = new ExcelJS.Workbook();
	wb.creator = 'Conference Timeline Planner';
	wb.created = new Date();
	wb.calcProperties.fullCalcOnLoad = true;

	const rows = exportRows(d);
	const phases = phaseColours(d.phases);
	/** Last pre-wired row of the timeline sheet: room for new tasks below the plan. */
	const last = Math.max(101, rows.length + 31);
	const phaseEnd = Math.max(40, phases.length + 11);
	const name = `${d.plan.name.replace(/[\\/?*[\]:]/g, ' ').replace(/^'+/, '').trim().slice(0, 20)} - Timeline`;
	const { monday, weeks } = weekRange(rows, toDay(today));

	howTo(wb, { name, last, weeks, today });
	timeline(wb, name, rows, phases, last, phaseEnd);
	gantt(wb, { title: d.plan.name, source: `'${name.replace(/'/g, "''")}'!`, rows, phases, last, monday, weeks });
	phaseList(wb, phases);
	return Buffer.from(await wb.xlsx.writeBuffer());
}

function howTo(wb: ExcelJS.Workbook, o: { name: string; last: number; weeks: number; today: string }) {
	const ws = wb.addWorksheet('How to edit', { views: [{ showGridLines: false }] });
	ws.getColumn(1).width = 60;
	ws.getColumn(2).width = 118;
	ws.getCell('A1').value = 'How to maintain this workbook';
	ws.getCell('A1').font = sans({ bold: true, size: 16, color: { argb: NAVY } });
	const lines: [string, string][] = [
		[`Edit only the '${o.name}' sheet.`, 'The Gantt rebuilds itself from it.'],
		['Navy column headers', 'Your input. Type freely.'],
		['Grey italic column headers', 'Do not type there: Duration is a formula, columns K to P belong to the planner.'],
		['Add a task', `Fill the next empty row (rows 2 to ${o.last} are pre-wired). Pick Phase from the dropdown.`],
		['Add a deadline / milestone', "Start the task name with 'Deadline:'. It appears as ◆ in the Gantt."],
		['Workload', '1 (light) to 5 (heavy), picked from the dropdown. Colours: green → yellow → red.'],
		['Mark done', 'Completed = TRUE. The row greys out everywhere.'],
		['Add a phase', "Append it on the 'Phases' sheet. It shows in the dropdown, bar is slate blue."],
		['Sorting / filtering', 'Fine on the Timeline sheet. Do not insert rows above row 2.'],
		['Deleting or moving columns', 'Avoid on the Timeline sheet: the Gantt reads columns by position and breaks.'],
		['Gantt range', `Starts Monday of the earliest Start date, ${o.weeks} weeks wide.`],
		['Columns K to P (folded, open with the + above them)', 'Id, kind, visibility, pinned, AoE and locked. Keep them: the planner needs them to import this file again.'],
		['Back to the planner', `Exported on ${o.today}. Edits made here reach the planner only when the file is imported there (Import, then tick Update).`]
	];
	lines.forEach(([a, b], i) => {
		const row = ws.getRow(i + 3);
		row.height = 19.5;
		row.getCell(1).value = a;
		row.getCell(2).value = b;
		row.getCell(1).font = sans({ bold: true, size: i === 0 ? 13 : 10 });
		row.getCell(2).font = sans();
		for (const c of [1, 2]) {
			row.getCell(c).border = LINE;
			row.getCell(c).alignment = MIDDLE;
		}
	});
	headCell(ws.getCell('A4'));
	headCell(ws.getCell('A5'), GREY_HEAD);
	for (const a of ['A4', 'A5']) ws.getCell(a).alignment = MIDDLE;
	print(ws);
}

function timeline(wb: ExcelJS.Workbook, name: string, rows: Row[], phases: PhaseColour[], last: number, phaseEnd: number) {
	const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', xSplit: 2, ySplit: 1 }] });
	const longest = (col: number) => rows.reduce((n, r) => Math.max(n, String(r[col] ?? '').length), 0);
	const widths = [Math.max(18, longest(0) + 3), Math.min(110, Math.max(44, longest(1) + 4)), 18, 18, 18, 38, 28, 10, 18, 10, 8, 10, 11, 9, 8, 9];
	widths.forEach((w, i) => (ws.getColumn(i + 1).width = w));
	for (let c = MAIN_COLUMNS + 1; c <= EXPORT_HEADERS.length; c++) {
		ws.getColumn(c).outlineLevel = 1;
		ws.getColumn(c).hidden = true;
	}

	const head = ws.getRow(1);
	head.height = 31.5;
	EXPORT_HEADERS.forEach((h, i) => {
		head.getCell(i + 1).value = h;
		headCell(head.getCell(i + 1), i >= MAIN_COLUMNS - 1 ? GREY_HEAD : NAVY);
	});

	for (let n = 2; n <= last; n++) {
		const row = ws.getRow(n);
		const r = rows[n - 2];
		row.height = 18;
		for (let c = 1; c <= EXPORT_HEADERS.length; c++) {
			const cell = row.getCell(c);
			if (c === MAIN_COLUMNS) cell.value = { formula: `IF(OR(C${n}="",D${n}=""),"",D${n}-C${n}+1)`, result: (r?.[c - 1] as number | null) ?? '' };
			else cell.value = r?.[c - 1] ?? null;
			const data = c === 3 || c === 4 || c === 8 || c === MAIN_COLUMNS;
			cell.font = data ? mono(c === MAIN_COLUMNS ? { color: { argb: 'FF6B7280' } } : {}) : sans();
			cell.alignment = data || c === 5 || c > MAIN_COLUMNS ? CENTRE : MIDDLE;
			cell.border = LINE;
		}
		row.getCell(3).numFmt = row.getCell(4).numFmt = 'ddd yyyy-mm-dd';
		row.getCell(MAIN_COLUMNS).numFmt = '0';
		row.getCell(1).dataValidation = { type: 'list', allowBlank: true, formulae: [`Phases!$A$2:$A$${phaseEnd}`] };
		row.getCell(5).dataValidation = { type: 'list', allowBlank: true, formulae: ['"TRUE,FALSE"'] };
		row.getCell(8).dataValidation = {
			type: 'list',
			allowBlank: true,
			formulae: ['"1,2,3,4,5"'],
			showErrorMessage: true,
			errorTitle: 'Workload',
			error: 'A whole number from 1 (light) to 5 (heavy), or empty.'
		};
	}

	const format = formats(ws);
	LOAD.forEach(([fill, ink], i) => format(`H2:H${last}`, `$H2=${i + 1}`, { fill: solid(fill), font: { bold: true, color: { argb: ink } } }));
	format(`B2:J${last}`, '$E2=TRUE', { fill: solid('FFF4F4F4'), font: { strike: true, color: { argb: 'FF9E9E9E' } } });
	format(`B2:J${last}`, 'LEFT($B2,9)="Deadline:"', { fill: solid('FFFBE9E9'), font: { bold: true, color: { argb: 'FF9B1C1C' } } });
	for (const p of phases) format(`A2:A${last}`, `$A2=${literal(p.name)}`, { fill: solid(p.tint), font: { bold: true } });

	// up to the last column, the folded ones included: sorting must keep each id with its row
	ws.autoFilter = `A1:${letter(ws, EXPORT_HEADERS.length)}${last}`;
	print(ws, '1:1');
}

function gantt(wb: ExcelJS.Workbook, o: { title: string; source: string; rows: Row[]; phases: PhaseColour[]; last: number; monday: number; weeks: number }) {
	const ws = wb.addWorksheet('Gantt', { views: [{ state: 'frozen', xSplit: 2, ySplit: TOP, showGridLines: false }] });
	const date = (day: number) => new Date(`${fromDay(day)}T00:00:00Z`);
	const end = TOP + o.last - 1;
	const lastCol = letter(ws, GRID + o.weeks - 1);

	ws.getCell('A1').value = `${o.title} · Timeline`;
	ws.getCell('A1').font = sans({ bold: true, size: 16, color: { argb: NAVY } });
	ws.getCell('A2').value =
		'Read-only view of the Timeline sheet. Bars = tasks per week, ◆ = deadline, red header + yellow column = this week, grey bands = alternate months.';
	ws.getCell('A2').font = sans({ italic: true, size: 9, color: { argb: 'FF595959' } });

	const phaseWidth = Math.max(16, ...o.phases.map((p) => p.name.length + 1));
	[phaseWidth, 44, 12, 8, 8, 6, 6, 4, 4].forEach((w, i) => (ws.getColumn(i + 1).width = w));
	for (const c of [8, 9]) ws.getColumn(c).hidden = true;

	const head = ws.getRow(TOP);
	head.height = 19.5;
	['Phase', 'Task', 'Roles', 'Start', 'End', 'Days', 'Load', 'MS', 'Done'].forEach((h, i) => {
		head.getCell(i + 1).value = h;
		headCell(head.getCell(i + 1));
	});

	const starts = `${o.source}$C$2:$C$${o.last}`;
	const first = `IF(COUNT(${starts})=0,TODAY(),MIN(${starts}))`;
	const month = (day: number) => MONTHS[date(day).getUTCMonth()];
	for (let w = 0; w < o.weeks; w++) {
		const c = letter(ws, GRID + w);
		const prev = letter(ws, GRID + w - 1);
		const day = o.monday + 7 * w;
		ws.getColumn(GRID + w).width = 4.14;
		const week = ws.getCell(`${c}${TOP}`);
		week.value = { formula: w ? `${prev}${TOP}+7` : `${first}-WEEKDAY(${first},3)`, result: date(day) };
		week.numFmt = 'dd';
		week.font = mono({ bold: true, size: 8, color: { argb: WHITE } });
		week.fill = solid(NAVY);
		week.alignment = CENTRE;
		const label = ws.getCell(`${c}${TOP - 1}`);
		// not TEXT(…,"mmm"): its codes follow the reader's regional settings (in a German Excel that is minutes)
		const text = `CHOOSE(MONTH(${c}${TOP}),${MONTHS.map(literal).join(',')})`;
		label.value = {
			formula: w ? `IF(MONTH(${c}${TOP})<>MONTH(${prev}${TOP}),${text},"")` : text,
			result: w && month(day) === month(day - 7) ? '' : month(day)
		};
		label.font = sans({ bold: true, size: 9, color: { argb: NAVY } });
	}

	/** Gantt columns A to G and I, and the timeline column each one shows. */
	const shown: [number, number][] = [[1, 1], [2, 2], [3, 9], [4, 3], [5, 4], [6, 10], [7, 8], [9, 5]];
	for (let n = 2; n <= o.last; n++) {
		const row = ws.getRow(TOP + n - 1);
		const r = o.rows[n - 2];
		const y = row.number;
		row.height = 16.5;
		for (const [to, from] of shown) {
			const ref = `${o.source}${letter(ws, from)}${n}`;
			const cell = row.getCell(to);
			cell.value = { formula: `IF(${ref}="","",${ref})`, result: r?.[from - 1] ?? '' } as ExcelJS.CellFormulaValue;
			if (to > 7) continue;
			cell.font = to === 1 ? sans({ size: 9, color: { argb: 'FF404040' } }) : to <= 3 ? sans() : mono();
			cell.alignment = to <= 3 ? MIDDLE : CENTRE;
			cell.border = LINE;
		}
		row.getCell(4).numFmt = row.getCell(5).numFmt = 'mm-dd';
		row.getCell(6).numFmt = '0';
		const deadline = /^deadline:/i.test(String(r?.[1] ?? ''));
		row.getCell(8).value = { formula: `LEFT(${o.source}B${n},9)="Deadline:"`, result: deadline };
		const at = deadline && r[2] instanceof Date ? Math.floor((toDay(r[2].toISOString().slice(0, 10)) - o.monday) / 7) : -1;
		for (let w = 0; w < o.weeks; w++) {
			const c = letter(ws, GRID + w);
			const cell = row.getCell(GRID + w);
			cell.value = { formula: `IF(AND($H${y}=TRUE,$D${y}>=${c}$${TOP},$D${y}<=${c}$${TOP}+6),"◆","")`, result: w === at ? '◆' : '' };
			cell.font = sans({ bold: true, size: 9, color: { argb: WHITE } });
			cell.alignment = CENTRE;
			cell.border = { left: HAIR, bottom: HAIR };
		}
	}

	const format = formats(ws);
	const y = TOP + 1;
	const grid = `J${y}:${lastCol}${end}`;
	const inWeek = `ISNUMBER($D${y}),$D${y}<=J$${TOP}+6,$E${y}>=J$${TOP}`;
	const thisWeek = `AND(TODAY()>=J$${TOP},TODAY()<J$${TOP}+7)`;
	format(grid, `AND($H${y}=TRUE,${inWeek})`, { fill: solid(RED) });
	format(grid, `AND($I${y}=TRUE,${inWeek})`, { fill: solid('FFC9C9C9') });
	for (const p of o.phases) format(grid, `AND($A${y}=${literal(p.name)},${inWeek})`, { fill: solid(p.bar) });
	format(grid, `AND(${inWeek})`, { fill: solid(`FF${SLATE}`) });
	format(grid, thisWeek, { fill: solid('FFFFF2B3') });
	format(grid, `ISEVEN(MONTH(J$${TOP}))`, { fill: solid('FFF5F6F8') });
	format(`J${TOP - 1}:${lastCol}${TOP}`, thisWeek, { fill: solid(RED), font: { bold: true, color: { argb: WHITE } } });
	LOAD.forEach(([fill, ink], i) => format(`G${y}:G${end}`, `$G${y}=${i + 1}`, { fill: solid(fill), font: { bold: true, color: { argb: ink } } }));
	format(`B${y}:F${end}`, `$I${y}=TRUE`, { font: { strike: true, color: { argb: 'FF9E9E9E' } } });
	format(`B${y}:F${end}`, `$H${y}=TRUE`, { font: { bold: true, color: { argb: 'FF9B1C1C' } } });
	for (const p of o.phases) format(`A${y}:A${end}`, `$A${y}=${literal(p.name)}`, { fill: solid(p.tint) });
	print(ws, `1:${TOP}`);
}

function phaseList(wb: ExcelJS.Workbook, phases: PhaseColour[]) {
	const ws = wb.addWorksheet('Phases');
	[Math.max(28, ...phases.map((p) => p.name.length + 3)), 12, 9, 10].forEach((w, i) => (ws.getColumn(i + 1).width = w));
	for (const [a, h] of [['A1', 'Phase'], ['B1', 'Bar colour'], ['D1', 'Workload']]) {
		ws.getCell(a).value = h;
		headCell(ws.getCell(a));
	}
	phases.forEach((p, i) => {
		const [a, b] = [ws.getCell(i + 2, 1), ws.getCell(i + 2, 2)];
		a.value = p.name;
		a.font = sans({ bold: true });
		a.fill = solid(p.tint);
		b.fill = solid(p.bar);
		a.border = b.border = LINE;
	});
	LOAD.forEach(([fill, ink], i) => {
		const c = ws.getCell(i + 2, 4);
		c.value = i + 1;
		c.font = mono({ bold: true, color: { argb: ink } });
		c.fill = solid(fill);
		c.alignment = CENTRE;
	});
	// beside the list, not below it: everything below the last phase is in the dropdown
	const note = ws.getCell('F2');
	note.value = 'Add a new phase name below the list to make it available in the Phase dropdown. New phases are drawn in slate blue until a colour rule is added.';
	note.font = sans({ italic: true, size: 9, color: { argb: 'FF595959' } });
	print(ws);
}
