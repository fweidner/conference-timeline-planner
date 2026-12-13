/** Admin edits to the plan's structure: phases, layers, plan settings. Logged like other changes. */
import { db, now } from './db.ts';
import { currentPlan } from './plan.ts';
import { isISODate } from '../core/dates.ts';
import { ChangeError } from './changes.ts';
import { publish } from './events.ts';
import { PHASE_COLORS, type ConferenceType } from '../core/types.ts';

function logAdmin(userId: number, summary: string): void {
	const p = currentPlan();
	if (!p) return;
	db().prepare(`INSERT INTO change_actions (plan_id, user_id, at, kind, summary, undone_at) VALUES (?, ?, ?, 'edit', ?, ?)`)
		// settings changes are logged for transparency but are not undoable with Ctrl+Z
		.run(p.id, userId, now(), summary, now());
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
	const id = Number(
		db().prepare('INSERT INTO phases (plan_id, name, color, sort) VALUES (?, ?, ?, ?)').run(p.id, name.trim(), max.n % PHASE_COLORS, max.m + 1).lastInsertRowid
	);
	logAdmin(userId, `Added phase “${name.trim()}”`);
	return id;
}

export function updatePhase(userId: number, id: number, f: { name?: string; color?: number }): void {
	const ph = db().prepare('SELECT is_handoff FROM phases WHERE id = ?').get(id) as { is_handoff: number } | undefined;
	if (!ph) throw new ChangeError('That phase no longer exists.', 'not-found');
	if (f.name !== undefined) {
		need(f.name.trim().length > 0, 'A phase needs a name.');
		need(!ph.is_handoff, 'The Hand-offs lane cannot be renamed.');
		db().prepare('UPDATE phases SET name = ? WHERE id = ?').run(f.name.trim(), id);
	}
	if (f.color !== undefined) {
		need(Number.isInteger(f.color) && f.color >= 0 && f.color < PHASE_COLORS, 'Invalid colour.');
		db().prepare('UPDATE phases SET color = ? WHERE id = ?').run(f.color, id);
	}
	logAdmin(userId, 'Edited a phase');
}

/** Moves a phase up or down. The Hand-offs phase always stays last. */
/**
 * Moves a phase one place up (dir -1) or down (+1). With `past`, it moves just past that phase instead, so the
 * timeline can skip phases its filters hide; the phases in between keep their order.
 */
export function movePhase(userId: number, id: number, dir: -1 | 1, past?: number): void {
	const p = currentPlan()!;
	const list = (db().prepare('SELECT id FROM phases WHERE plan_id = ? AND is_handoff = 0 ORDER BY sort, id').all(p.id) as { id: number }[]).map((x) => x.id);
	const i = list.indexOf(id);
	if (i < 0) throw new ChangeError('That phase no longer exists.', 'not-found');
	const j = past === undefined ? i + dir : list.indexOf(past);
	need(past === undefined || (j >= 0 && Math.sign(j - i) === dir), 'Cannot move the phase past that one.');
	if (j < 0 || j >= list.length) return;
	list.splice(i, 1);
	list.splice(j, 0, id); // after removing it, index j is just before the target when moving up and just after it when moving down
	const upd = db().prepare('UPDATE phases SET sort = ? WHERE id = ?');
	db().transaction(() => list.forEach((x, k) => upd.run(k, x)))();
	logAdmin(userId, 'Reordered phases');
}

export function deletePhase(userId: number, id: number): void {
	const n = (db().prepare('SELECT COUNT(*) n FROM tasks WHERE phase_id = ?').get(id) as { n: number }).n;
	need(n === 0, `Move or delete its ${n} item(s) first.`);
	const ph = db().prepare('SELECT is_handoff FROM phases WHERE id = ?').get(id) as { is_handoff: number } | undefined;
	need(!!ph && !ph.is_handoff, 'The Hand-offs lane cannot be deleted.');
	db().prepare('DELETE FROM phases WHERE id = ?').run(id);
	logAdmin(userId, 'Deleted a phase');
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

export function deleteHoliday(userId: number, id: number): void {
	db().prepare('DELETE FROM holidays WHERE id = ?').run(id);
	logAdmin(userId, 'Removed a holiday');
}
