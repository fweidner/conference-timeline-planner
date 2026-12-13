import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { readXlsx } from '#lib/server/sheets.ts';
import { parseCSV } from '#lib/core/csv.ts';
import { findHeaderRow, guessMapping, type Cell } from '#lib/core/importer.ts';

const MAX = 5 * 1024 * 1024;

/** Reads an uploaded .xlsx or .csv and returns its sheets with a guessed header row and mapping. Nothing is stored. */
export const POST: RequestHandler = async ({ request }) => {
	const fd = await request.formData();
	const f = fd.get('file');
	if (!(f instanceof File)) error(400, 'No file.');
	if (f.size > MAX) error(413, 'The file is larger than 5 MB.');
	const name = f.name.toLowerCase();
	let sheets: { name: string; rows: Cell[][] }[];
	try {
		if (name.endsWith('.csv')) sheets = [{ name: f.name, rows: parseCSV(await f.text()) }];
		else if (name.endsWith('.xlsx')) sheets = await readXlsx(await f.arrayBuffer());
		else error(415, 'Use an .xlsx or .csv file.');
	} catch (e) {
		if (e && typeof e === 'object' && 'status' in e) throw e;
		error(400, "This file couldn't be read as a spreadsheet.");
	}
	// Dates travel as ISO strings (the converter reads those too).
	const norm = (c: Cell) => (c instanceof Date ? c.toISOString().slice(0, 10) : c);
	return json({
		sheets: sheets.map((s) => {
			const rows = s.rows.map((r) => Array.from(r, (c) => norm(c ?? null)));
			const headerRow = findHeaderRow(rows);
			return { name: s.name, rows, headerRow, mapping: guessMapping((rows[headerRow] ?? []).map((c) => String(c ?? ''))) };
		})
	});
};
