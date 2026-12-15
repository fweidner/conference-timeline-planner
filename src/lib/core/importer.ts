/**
 * Import from last year's spreadsheet layout (brief §5). Pure: rows in, drafts + problems out.
 * Nothing that can't be parsed is dropped silently: it is listed as a problem.
 */
import { fromDay, isISODate, type ISODate } from './dates.ts';
import { toWorkload, WORKLOAD_DEFAULT, type Kind, type Task, type Workload } from './types.ts';

export type Cell = string | number | boolean | Date | null;

export const TARGETS = ['phase', 'title', 'roles', 'start', 'end', 'done', 'notes', 'pcsNote', 'workload', 'kind', 'visibility', 'pinned', 'aoe', 'locked', 'id'] as const;
export type Target = (typeof TARGETS)[number];
export const TARGET_LABEL: Record<Target, string> = {
	phase: 'Phase',
	title: 'Title',
	roles: 'Roles',
	start: 'Start date',
	end: 'End date',
	done: 'Done',
	notes: 'Notes',
	pcsNote: 'PCS note',
	workload: 'Workload (APC column)',
	kind: 'Kind (task, milestone, buffer)',
	visibility: 'Visibility (milestones)',
	pinned: 'Pinned (milestones)',
	aoe: 'AoE (milestones)',
	locked: 'Length locked (tasks)',
	id: 'Id (from this tool’s own export)'
};
/** column index for each target, or null */
export type Mapping = Record<Target, number | null>;

/** Last year's column names (and a few variants). */
const KNOWN: Record<Target, RegExp> = {
	phase: /^(task|phase|category|stage)$/i,
	title: /^(tasks|title|activity|description|what)$/i,
	roles: /^(responsible|role|roles|owner|who)$/i,
	start: /^start(\s*date)?$/i,
	end: /^(end|due)(\s*date)?$/i,
	done: /^(completed|done|status)$/i,
	notes: /^(comments?|notes?)$/i,
	pcsNote: /^pcs(\s*note)?$/i,
	workload: /^(apc|apc workload|workload)(\s*\(1.5\))?$/i,
	kind: /^(kind|type)$/i,
	visibility: /^visibility$/i,
	pinned: /^pinned$/i,
	aoe: /^(aoe|anywhere on earth)$/i,
	locked: /^(locked|length locked)$/i,
	id: /^id$/i
};

export function guessMapping(headers: string[]): Mapping {
	const m = Object.fromEntries(TARGETS.map((t) => [t, null])) as Mapping;
	headers.forEach((h, i) => {
		const name = String(h ?? '').trim();
		for (const t of TARGETS) if (m[t] === null && KNOWN[t].test(name)) m[t] = i;
	});
	// "Phase | Task" (this tool's export): Task is the title. In "Task | Tasks" (last year's) it is the phase.
	const names = headers.map((h) => String(h ?? '').trim().toLowerCase());
	const phase = names.indexOf('phase');
	const task = names.indexOf('task');
	if (phase !== -1 && task !== -1 && m.title === null) {
		m.phase = phase;
		m.title = task;
	}
	return m;
}

/** Finds the header row: the first row in the first 10 that matches at least 3 known columns. */
export function findHeaderRow(rows: Cell[][]): number {
	for (let i = 0; i < Math.min(rows.length, 10); i++) {
		const hits = Object.values(guessMapping(rows[i].map((c) => String(c ?? '')))).filter((v) => v !== null).length;
		if (hits >= 3) return i;
	}
	return 0;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const iso = (y: number, m: number, d: number): ISODate | null => {
	const s = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
	return isISODate(s) ? s : null;
};

/**
 * Parses a date cell: Excel serial numbers (1900 system), Date objects, ISO, d/m/y, d.m.y,
 * "16 Mar 2026", "Mar 16, 2026". Returns null for empty, an error for anything else (e.g. "####").
 */
export function parseDate(c: Cell): { date: ISODate | null } | { error: string } {
	if (c === null || c === undefined || (typeof c === 'string' && c.trim() === '')) return { date: null };
	if (c instanceof Date) {
		if (isNaN(c.getTime())) return { error: 'invalid date' };
		return { date: iso(c.getUTCFullYear(), c.getUTCMonth() + 1, c.getUTCDate()) ?? '' };
	}
	if (typeof c === 'number') {
		if (c < 1 || c > 2958465) return { error: `not a date: ${c}` };
		// Excel serial: day 25569 = 1970-01-01 (the 1900 leap-year bug is before 1 Mar 1900)
		return { date: fromDay(Math.floor(c) - 25569) };
	}
	const s = String(c).trim();
	if (/^#+$/.test(s)) return { error: 'cell shows #### (column too narrow or corrupt)' };
	let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
	if (m) return wrap(iso(+m[1], +m[2], +m[3]), s);
	m = /^(\d{1,2})[./](\d{1,2})[./](\d{2,4})$/.exec(s);
	if (m) return wrap(iso(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]), s);
	m = /^(\d{1,2})\s+([a-z]{3})[a-z]*\.?\s+(\d{4})$/i.exec(s);
	if (m && MONTHS.includes(m[2].toLowerCase())) return wrap(iso(+m[3], MONTHS.indexOf(m[2].toLowerCase()) + 1, +m[1]), s);
	m = /^(?:[a-z]+,?\s+)?([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})$/i.exec(s);
	if (m && MONTHS.includes(m[1].toLowerCase())) return wrap(iso(+m[3], MONTHS.indexOf(m[1].toLowerCase()) + 1, +m[2]), s);
	if (/^\d+(\.\d+)?$/.test(s)) return parseDate(Number(s));
	return { error: `can't read "${s}" as a date` };
}
const wrap = (d: ISODate | null, s: string) => (d ? { date: d } : { error: `"${s}" is not a valid date` });

/** Last year's "Responsible" values → role codes. */
const ROLE_ALIASES: Record<string, string | null> = {
	pcc: 'TPC',
	pccs: 'TPC',
	tpc: 'TPC',
	'program chairs': 'TPC',
	'publicity chairs': 'TPC',
	publicity: 'TPC',
	apc: 'APC',
	apcs: 'APC',
	ipc: 'PC',
	pc: 'PC',
	'1ac': 'PC',
	'2ac': 'PC',
	tvcg: 'TVCG',
	'tvcg liaison': 'TVCG',
	// "SC" in older sheets (2026) is the steering committee
	sc: 'STC',
	stc: 'STC',
	'steering committee': 'STC',
	spc: 'SPC',
	supercommittee: 'SPC',
	'super committee': 'SPC',
	aut: 'AUT',
	author: 'AUT',
	authors: 'AUT',
	rev: null,
	reviewers: null
};

export function parseRoles(v: Cell, known: string[]): { roles: string[]; unknown: string[] } {
	const s = String(v ?? '').trim();
	if (!s) return { roles: [], unknown: [] };
	const roles = new Set<string>();
	const unknown: string[] = [];
	for (const part of s.split(/\s*(?:,|;|\/|&|\+|\band\b)\s*/i).map((x) => x.trim()).filter(Boolean)) {
		const k = part.toLowerCase();
		const direct = known.find((r) => r.toLowerCase() === k);
		if (direct) roles.add(direct);
		else if (k in ROLE_ALIASES) {
			const r = ROLE_ALIASES[k];
			if (r && known.includes(r)) roles.add(r);
		} else unknown.push(part);
	}
	return { roles: [...roles], unknown };
}

const truthy = (v: Cell) => (typeof v === 'boolean' ? v : /^(y|yes|true|x|1|done|✓|✔|completed)$/i.test(String(v ?? '').trim()));

export type Draft = {
	row: number; // 1-based sheet row
	/** The item's id, when the sheet is this tool's own export. */
	id: string | null;
	kind: Kind;
	title: string;
	phase: string;
	roles: string[];
	start: ISODate | null;
	end: ISODate | null;
	done: boolean;
	notes: string | null;
	pcsNote: string | null;
	workload: Workload;
	visibility: 'public' | 'internal' | null;
	pinned: boolean;
	aoe: boolean;
	durationLocked: boolean;
};
/** An imported row that is already in the plan. */
export type Duplicate = { item: Draft; taskId: string; by: 'id' | 'content' };

/**
 * Splits the converted rows into new items and items the plan already has, so importing the tool's own export
 * (or the same sheet twice) adds nothing twice. A row matches an existing item by its exported id, or, without an
 * id, by phase, title, dates and kind together.
 */
export function splitDuplicates(
	items: Draft[],
	existing: Pick<Task, 'id' | 'title' | 'phaseId' | 'start' | 'end' | 'kind'>[],
	phases: { id: number; name: string }[]
): { fresh: Draft[]; duplicates: Duplicate[] } {
	const ids = new Set(existing.map((t) => t.id));
	const phaseName = new Map(phases.map((p) => [p.id, p.name.toLowerCase()]));
	const key = (phase: string, title: string, start: string | null, end: string | null, kind: string) =>
		[phase.toLowerCase(), title.trim().toLowerCase(), start ?? '', end ?? '', kind].join('\u0000');
	const byContent = new Map(existing.map((t) => [key(phaseName.get(t.phaseId) ?? '', t.title, t.start, t.end, t.kind), t.id]));
	const fresh: Draft[] = [];
	const duplicates: Duplicate[] = [];
	for (const it of items) {
		if (it.id && ids.has(it.id)) duplicates.push({ item: it, taskId: it.id, by: 'id' });
		else {
			const match = byContent.get(key(it.phase, it.title, it.start, it.end, it.kind));
			if (match) duplicates.push({ item: it, taskId: match, by: 'content' });
			else fresh.push(it);
		}
	}
	return { fresh, duplicates };
}

export type Problem = { row: number; field: Target | 'row'; value: string; message: string };

export function convertRows(rows: Cell[][], mapping: Mapping, opts: { headerRow: number; roles: string[]; defaultPhase: string }): { items: Draft[]; problems: Problem[] } {
	const items: Draft[] = [];
	const problems: Problem[] = [];
	const get = (r: Cell[], t: Target): Cell => (mapping[t] === null ? null : (r[mapping[t]!] ?? null));
	let lastPhase = opts.defaultPhase;
	for (let i = opts.headerRow + 1; i < rows.length; i++) {
		const r = rows[i];
		const rowNo = i + 1;
		if (!r || r.every((c) => c === null || String(c).trim() === '')) continue;
		const rawTitle = String(get(r, 'title') ?? '').trim();
		const phaseCell = String(get(r, 'phase') ?? '').trim();
		if (phaseCell) lastPhase = phaseCell; // merged cells: the phase is only on the first row of a group
		if (!rawTitle) {
			problems.push({ row: rowNo, field: 'title', value: r.map((c) => String(c ?? '')).join(' | ').slice(0, 80), message: 'No title: row not imported' });
			continue;
		}
		const deadline = /^deadline\s*:\s*/i.test(rawTitle);
		const title = rawTitle.replace(/^deadline\s*:\s*/i, '').trim() || rawTitle;
		const s = parseDate(get(r, 'start'));
		const e = parseDate(get(r, 'end'));
		let start: ISODate | null = 'date' in s ? s.date : null;
		let end: ISODate | null = 'date' in e ? e.date : null;
		if ('error' in s) problems.push({ row: rowNo, field: 'start', value: String(get(r, 'start')), message: s.error + (end ? '; used the end date' : '') });
		if ('error' in e) problems.push({ row: rowNo, field: 'end', value: String(get(r, 'end')), message: e.error + (start ? '; used the start date' : '') });
		if (start && !end) end = start;
		if (end && !start) start = end;
		if (start && end && start > end) {
			problems.push({ row: rowNo, field: 'start', value: `${start} > ${end}`, message: 'Start after end: dates swapped' });
			[start, end] = [end, start];
		}
		// a Kind column (our own export) wins; otherwise last year's "Deadline:" prefix
		const kindCell = String(get(r, 'kind') ?? '').trim().toLowerCase();
		const kind: Kind = kindCell === 'milestone' || kindCell === 'buffer' || kindCell === 'task' ? kindCell : deadline ? 'milestone' : 'task';
		if (kindCell && kindCell !== kind) problems.push({ row: rowNo, field: 'kind', value: kindCell, message: `Unknown kind: imported as ${kind}` });
		if (kind === 'milestone' && start && end && start !== end) {
			problems.push({ row: rowNo, field: 'end', value: `${start} – ${end}`, message: 'A deadline has one date: the end date was used' });
			start = end;
		}
		if (!start) problems.push({ row: rowNo, field: 'start', value: '', message: 'No dates: imported as unscheduled' });
		const roles = parseRoles(get(r, 'roles'), opts.roles);
		if (roles.unknown.length) problems.push({ row: rowNo, field: 'roles', value: roles.unknown.join(', '), message: 'Unknown role, left out' });
		if (kind === 'milestone' && roles.roles.length) {
			problems.push({ row: rowNo, field: 'roles', value: roles.roles.join(', '), message: 'A deadline has no roles: left out' });
			roles.roles = [];
		}
		const apc = String(get(r, 'workload') ?? '').trim();
		const level = /^[1-5]$/.test(apc);
		// a level 1-5, or last year's free text ("high", "very high", "extreme"); milestones carry none
		const workload: Workload =
			kind === 'milestone' ? WORKLOAD_DEFAULT : level ? toWorkload(apc) : /extrem|very\s*high/i.test(apc) ? 5 : /high/i.test(apc) ? 4 : WORKLOAD_DEFAULT;
		// last year's free text is kept in the notes; a plain level is not
		const notes = [String(get(r, 'notes') ?? '').trim(), apc && !level ? `APC: ${apc}` : ''].filter(Boolean).join(' | ') || null;
		items.push({
			row: rowNo,
			id: String(get(r, 'id') ?? '').trim() || null,
			kind,
			title: title.slice(0, 300),
			phase: lastPhase,
			roles: roles.roles,
			start,
			end,
			done: truthy(get(r, 'done')),
			notes,
			pcsNote: String(get(r, 'pcsNote') ?? '').trim() || null,
			workload,
			visibility: kind === 'milestone' ? (/^public$/i.test(String(get(r, 'visibility') ?? '').trim()) ? 'public' : 'internal') : null,
			pinned: kind === 'milestone' && truthy(get(r, 'pinned')),
			aoe: kind === 'milestone' && truthy(get(r, 'aoe')),
			durationLocked: kind !== 'milestone' && truthy(get(r, 'locked'))
		});
	}
	return { items, problems };
}
