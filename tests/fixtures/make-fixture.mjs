// Builds a SYNTHETIC spreadsheet in last year's column layout (no real data).
// Run from the repo root: node tests/fixtures/make-fixture.mjs
import ExcelJS from 'exceljs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const wb = new ExcelJS.Workbook();
const ws = wb.addWorksheet('EXAMPLE 2026 - Timeline');
ws.addRow(['Example Conference 2026 timeline (synthetic test data)']);
ws.addRow(['Task', 'Tasks', 'Responsible', 'Start Date', 'End Date', 'Completed', 'Comments', 'PCS', 'APC']);
/** @param {string} iso */
const serial = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 864e5 + 25569;
const rows = [
	['Call for Papers', 'Release call', 'PCC', '####', serial('2025-12-24'), 'yes', '', '', ''],
	[null, 'Check paper templates', 'PCC', new Date(Date.UTC(2025, 11, 26)), new Date(Date.UTC(2025, 11, 26)), '', '', '', ''],
	['Committee', 'Invite reviewers', 'PCC, APC', serial('2026-01-12'), serial('2026-01-16'), '', 'Use the shared list', '', ''],
	[null, 'Send reminders', 'Publicity Chairs', '19.01.2026', '20.01.2026', '', '', '', ''],
	['Submission', 'Deadline: Abstracts', 'AUT', serial('2026-03-09'), serial('2026-03-09'), '', '', 'Phase: Submission', ''],
	[null, 'Deadline: Papers', 'AUT', '16 Mar 2026', '', '', '', '', ''],
	['Reviewing', 'Assign reviewers', 'IPC/APC', serial('2026-03-17'), serial('2026-03-20'), '', '', 'Phase: RA', 'high workload APC'],
	[null, 'Meeting with all chairs', 'PCC + APC + TVCG', '2026-06-15', '2026-06-18', '', '', '', 'extremly high'],
	[null, 'Some task without dates', 'Gremlins', '', '', '', '', '', ''],
	[null, '', 'PCC', serial('2026-07-01'), '', '', 'orphan comment', '', '']
];
for (const r of rows) ws.addRow(r);
ws.mergeCells('A3:A4');
await wb.xlsx.writeFile(join(here, 'timeline-synthetic.xlsx'));
console.log('tests/fixtures/timeline-synthetic.xlsx written');
