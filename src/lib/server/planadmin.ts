/** Admin edits to the plan's structure: phases, layers, plan settings. Logged like other changes; phase changes can be undone. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { db, now } from './db.ts';
import { currentPlan } from './plan.ts';
import { isISODate } from '../core/dates.ts';
import { ChangeError, commit, nextPhaseId, phaseRow, type Op, type PhasePatch } from './changes.ts';
import { publish } from './events.ts';
import { purgeBefore } from './snapshots.ts';
import { getSettings, setSetting } from './settings.ts';
import { PHASE_COLORS, ROLE_PALETTE, WORKLOAD_LABEL, WORKLOADS, type ConferenceType, type WorkloadHours } from '../core/types.ts';

function logAdmin(userId: number, summary: string): void {
	const p = currentPlan();
	if (!p) return;
	// settings changes are logged for transparency but are not on the undo stack (Ctrl+Z skips them)
	db().prepare(`INSERT INTO change_actions (plan_id, user_id, at, kind, summary) VALUES (?, ?, ?, 'settings', ?)`).run(p.id, userId, now(), summary);
	publish({ type: 'plan', by: userId });
}

const need = (b: boolean, m: string) => {
	if (!b) throw new ChangeError(m, 'invalid');
};

export function savePlanSettings(userId: number, s: { name: string; anchorTaskId: string; confStart: string | null; confEnd: string | null }): void {
	const p = currentPlan();
	if (!p) throw new ChangeError('No plan loaded.', 'not-found');
	need(s.name.trim().length > 0, 'The plan needs a name.');
	need(!s.confStart || isISODate(s.confStart), 'Invalid conference start.');
	need(!s.confEnd || isISODate(s.confEnd), 'Invalid conference end.');
	need(!s.confStart === !s.confEnd, 'Set both conference dates or neither.');
	if (s.confStart && s.confEnd) need(s.confStart <= s.confEnd, 'The conference must end after it starts.');
	const anchor = db().prepare(`SELECT kind FROM tasks WHERE id = ?`).get(s.anchorTaskId) as { kind: string } | undefined;
	need(!!anchor && anchor.kind === 'milestone', 'The anchor must be a milestone.');
	db()
		.prepare('UPDATE plans SET name = ?, anchor_task_id = ?, conf_start = ?, conf_end = ? WHERE id = ?')
		.run(s.name.trim(), s.anchorTaskId, s.confStart || null, s.confEnd || null, p.id);
	logAdmin(userId, 'Changed plan settings');
}

export function addPhase(userId: number, name: string): number {
	const p = currentPlan()!;
	need(name.trim().length > 0, 'A phase needs a name.');
	const max = db().prepare('SELECT COALESCE(MAX(sort), 0) m, COUNT(*) n FROM phases WHERE plan_id = ? AND is_handoff = 0').get(p.id) as { m: number; n: number };
	const id = nextPhaseId();
	commit(userId, 'phase', `Added phase “${name.trim()}”`, [
		{ op: 'addPhase', phase: { id, name: name.trim(), color: max.n % PHASE_COLORS, sort: max.m + 1, isHandoff: false } }
	]);
	return id;
}

export function updatePhase(userId: number, id: number, f: { name?: string; color?: number }): void {
	const ph = phaseRow(id);
	if (!ph) throw new ChangeError('That phase no longer exists.', 'not-found');
	const patch: PhasePatch = {};
	const what: string[] = [];
	if (f.name !== undefined) {
		need(f.name.trim().length > 0, 'A phase needs a name.');
		need(!ph.isHandoff, 'The Hand-offs lane cannot be renamed.');
		if (f.name.trim() !== ph.name) {
			patch.name = f.name.trim();
			what.push(`Renamed phase “${ph.name}” to “${patch.name}”`);
		}
	}
	if (f.color !== undefined) {
		need(Number.isInteger(f.color) && f.color >= 0 && f.color < PHASE_COLORS, 'Invalid colour.');
		if (f.color !== ph.color) {
			patch.color = f.color;
			what.push(what.length ? 'changed its colour' : `Changed the colour of phase “${ph.name}”`);
		}
	}
	if (what.length) commit(userId, 'phase', what.join(', '), [{ op: 'updatePhase', id, patch }]);
}

/**
 * Moves a phase one place up (dir -1) or down (+1). With `past`, it moves just past that phase instead, so the
 * timeline can skip phases its filters hide; the phases in between keep their order. The Hand-offs phase always stays last.
 */
export function movePhase(userId: number, id: number, dir: -1 | 1, past?: number): void {
	const p = currentPlan()!;
	const rows = db().prepare('SELECT id, sort FROM phases WHERE plan_id = ? AND is_handoff = 0 ORDER BY sort, id').all(p.id) as { id: number; sort: number }[];
	const list = rows.map((x) => x.id);
	const i = list.indexOf(id);
	if (i < 0) throw new ChangeError('That phase no longer exists.', 'not-found');
	const j = past === undefined ? i + dir : list.indexOf(past);
	need(past === undefined || (j >= 0 && Math.sign(j - i) === dir), 'Cannot move the phase past that one.');
	if (j < 0 || j >= list.length) return;
	list.splice(i, 1);
	list.splice(j, 0, id); // after removing it, index j is just before the target when moving up and just after it when moving down
	// renumber 0, 1, 2 …; one log entry per phase whose place changed, so one undo restores the old order
	const sortOf = new Map(rows.map((x) => [x.id, x.sort]));
	const ops: Op[] = list.flatMap((x, k) => (sortOf.get(x) === k ? [] : [{ op: 'updatePhase', id: x, patch: { sort: k } } as Op]));
	commit(userId, 'phase', `Moved phase “${phaseRow(id)!.name}” ${dir < 0 ? 'up' : 'down'}`, ops);
}

export function deletePhase(userId: number, id: number): void {
	const ph = phaseRow(id);
	if (!ph) throw new ChangeError('That phase no longer exists.', 'not-found');
	need(!ph.isHandoff, 'The Hand-offs lane cannot be deleted.');
	const n = (db().prepare('SELECT COUNT(*) n FROM tasks WHERE phase_id = ?').get(id) as { n: number }).n;
	need(n === 0, `Move or delete its ${n} item(s) first.`);
	commit(userId, 'phase', `Deleted phase “${ph.name}”`, [{ op: 'deletePhase', id }]);
}

/** Changes a role's colour: any #RRGGBB value (the admin page offers ROLE_PALETTE first). */
export function setRoleColor(userId: number, code: string, color: string): void {
	const p = currentPlan();
	if (!p) throw new ChangeError('No plan loaded.', 'not-found');
	// the value ends up in a style attribute on every page, so nothing but a plain hex colour gets in
	need(/^#[0-9a-f]{6}$/i.test(color), 'Invalid colour.');
	const r = db().prepare('SELECT color FROM roles WHERE plan_id = ? AND code = ?').get(p.id, code) as { color: string } | undefined;
	if (!r) throw new ChangeError('That role no longer exists.', 'not-found');
	const old = r.color.toUpperCase();
	const next = color.toUpperCase();
	if (old === next) return;
	db().prepare('UPDATE roles SET color = ? WHERE plan_id = ? AND code = ?').run(next, p.id, code);
	const label = (c: string) => ROLE_PALETTE.find((x) => x.color === c)?.name ?? c;
	logAdmin(userId, `Changed the colour of role ${code} from ${label(old)} to ${label(next)}`);
}

/** Sets the workload key: the hours per day each workload level stands for. Half hours, 0 to 24. */
export function setWorkloadHours(userId: number, hours: WorkloadHours): void {
	for (const w of WORKLOADS) {
		const h = hours[w];
		need(Number.isFinite(h) && h >= 0 && h <= 24 && Number.isInteger(h * 2), `${WORKLOAD_LABEL[w]}: enter hours from 0 to 24, in steps of 0.5.`);
	}
	const old = getSettings().workloadHours;
	const changed = WORKLOADS.filter((w) => hours[w] !== old[w]);
	if (!changed.length) return;
	setSetting('workloadHours', { 1: hours[1], 2: hours[2], 3: hours[3], 4: hours[4], 5: hours[5] });
	logAdmin(userId, `Changed the workload key: ${changed.map((w) => `${WORKLOAD_LABEL[w]} from ${old[w]} to ${hours[w]} h per day`).join(', ')}`);
}

const TYPES: ConferenceType[] = ['submission', 'notification', 'conference'];

export function saveConference(
	userId: number,
	c: { id?: number; name: string; type: ConferenceType; start: string; end: string; url: string | null; note: string | null }
): void {
	const p = currentPlan()!;
	need(c.name.trim().length > 0, 'A name is required.');
	need(TYPES.includes(c.type), 'Invalid type.');
	need(isISODate(c.start) && isISODate(c.end || c.start), 'Valid dates are required.');
	const end = c.end || c.start;
	need(c.start <= end, 'The end must not be before the start.');
	need(!c.url || /^https?:\/\//i.test(c.url), 'The URL must start with http:// or https://');
	if (c.id) {
		db()
			.prepare('UPDATE conferences SET name = ?, type = ?, start = ?, end = ?, url = ?, note = ? WHERE id = ?')
			.run(c.name.trim(), c.type, c.start, end, c.url || null, c.note || null, c.id);
	} else {
		db()
			.prepare('INSERT INTO conferences (plan_id, name, type, start, end, url, note) VALUES (?, ?, ?, ?, ?, ?, ?)')
			.run(p.id, c.name.trim(), c.type, c.start, end, c.url || null, c.note || null);
	}
	logAdmin(userId, `${c.id ? 'Edited' : 'Added'} other conference “${c.name.trim()}”`);
}

export function deleteConference(userId: number, id: number): void {
	db().prepare('DELETE FROM conferences WHERE id = ?').run(id);
	logAdmin(userId, 'Removed an other-conference date');
}

export function saveHoliday(
	userId: number,
	h: { id?: number; name: string; tradition: string; start: string; end: string; approximate: boolean; kind: 'holiday' | 'observance'; note: string | null }
): void {
	const p = currentPlan()!;
	need(h.name.trim().length > 0 && h.tradition.trim().length > 0, 'Name and tradition are required.');
	need(isISODate(h.start) && isISODate(h.end || h.start), 'Valid dates are required.');
	const end = h.end || h.start;
	need(h.start <= end, 'The end must not be before the start.');
	const args = [h.name.trim(), h.tradition.trim(), h.start, end, h.approximate ? 1 : 0, h.kind === 'observance' ? 'observance' : 'holiday', h.note || null];
	if (h.id) db().prepare('UPDATE holidays SET name=?, tradition=?, start=?, end=?, approximate=?, kind=?, note=? WHERE id = ?').run(...args, h.id);
	else db().prepare('INSERT INTO holidays (plan_id, name, tradition, start, end, approximate, kind, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(p.id, ...args);
	logAdmin(userId, `${h.id ? 'Edited' : 'Added'} holiday “${h.name.trim()}”`);
}

/** Adds back the holidays of the starting list (seed/holidays.json) that are missing, matched by name and start date. */
export function restoreDefaultHolidays(userId: number): number {
	const p = currentPlan();
	if (!p) throw new ChangeError('No plan loaded.', 'not-found');
	let file: { holidays: { name: string; tradition: string; start: string; end: string; approximate: boolean; kind: 'holiday' | 'observance'; note?: string }[] };
	try {
		file = JSON.parse(readFileSync(join(process.env.SEED_DIR ?? join(process.cwd(), 'seed'), 'holidays.json'), 'utf8'));
	} catch {
		throw new ChangeError('The starting list of holidays is not available on this server.', 'not-found');
	}
	const has = db().prepare('SELECT 1 FROM holidays WHERE plan_id = ? AND name = ? AND start = ?');
	const add = db().prepare('INSERT INTO holidays (plan_id, name, tradition, start, end, approximate, kind, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
	let n = 0;
	db().transaction(() => {
		for (const h of file.holidays) {
			if (has.get(p.id, h.name, h.start)) continue;
			add.run(p.id, h.name, h.tradition, h.start, h.end, h.approximate ? 1 : 0, h.kind, h.note ?? null);
			n++;
		}
	})();
	if (n) logAdmin(userId, `Restored ${n} default holiday${n === 1 ? '' : 's'}`);
	return n;
}

/**
 * Purge (brief §8, "archive and purge"): removes change-log entries and snapshots from before a date. It keeps no
 * copy, so it is called Purge; download a JSON backup first. The purge itself is logged afterwards, so the log
 * says who removed what and when.
 */
export function purgeHistory(userId: number, before: string): { actions: number; snapshots: number } {
	need(isISODate(before), 'Choose a date.');
	const r = purgeBefore(before);
	logAdmin(userId, `Purged ${r.actions} change-log entr${r.actions === 1 ? 'y' : 'ies'} and ${r.snapshots} snapshot${r.snapshots === 1 ? '' : 's'} from before ${before}`);
	return r;
}

export function deleteHoliday(userId: number, id: number): void {
	db().prepare('DELETE FROM holidays WHERE id = ?').run(id);
	logAdmin(userId, 'Removed a holiday');
}
