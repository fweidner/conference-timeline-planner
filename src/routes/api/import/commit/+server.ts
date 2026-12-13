import type { RequestHandler } from './$types';
import { body, handle, userId } from '#lib/server/api.ts';
import { ChangeError, commit, type NewTask } from '#lib/server/changes.ts';
import { currentPlan, listPhases, listRoles, nextTaskId } from '#lib/server/plan.ts';
import { convertRows, TARGETS, type Cell, type Mapping } from '#lib/core/importer.ts';
import { db } from '#lib/server/db.ts';
import { PHASE_COLORS } from '#lib/core/types.ts';

type B = { rows: Cell[][]; headerRow: number; mapping: Mapping; source: string };

/** Converts on the server (never trusting the client's preview) and creates all items as one undoable action. */
export const POST: RequestHandler = async (event) => {
	const uid = userId(event);
	const b = await body<B>(event);
	return handle(event, () => {
		const plan = currentPlan();
		if (!plan) throw new ChangeError('No plan loaded.', 'not-found');
		if (!Array.isArray(b.rows) || b.rows.length > 5000) throw new ChangeError('Too many rows.', 'invalid');
		for (const t of TARGETS) if (b.mapping?.[t] !== null && !Number.isInteger(b.mapping?.[t])) throw new ChangeError('Invalid mapping.', 'invalid');
		if (b.mapping.title === null) throw new ChangeError('Map a column to Title.', 'invalid');
		const roles = listRoles(plan.id).map((r) => r.code);
		const { items, problems } = convertRows(b.rows, b.mapping, { headerRow: b.headerRow, roles, defaultPhase: 'Imported' });
		if (!items.length) throw new ChangeError('Nothing to import.', 'invalid');

		// phases by name; unknown ones are created before the Hand-offs lane
		const phases = listPhases(plan.id);
		const byName = new Map(phases.map((p) => [p.name.toLowerCase(), p.id]));
		let sort = Math.max(0, ...phases.filter((p) => !p.isHandoff).map((p) => p.sort)) + 1;
		const created: string[] = [];
		for (const it of items) {
			const k = it.phase.toLowerCase();
			if (!byName.has(k)) {
				const id = Number(
					db().prepare('INSERT INTO phases (plan_id, name, color, sort) VALUES (?, ?, ?, ?)').run(plan.id, it.phase, (phases.length + created.length) % PHASE_COLORS, sort++).lastInsertRowid
				);
				byName.set(k, id);
				created.push(it.phase);
			}
		}
		let n = Number(nextTaskId().slice(1));
		const source = String(b.source ?? 'spreadsheet').slice(0, 80);
		const ops = items.map((it) => {
			const task: NewTask = {
				id: `t${String(n++).padStart(3, '0')}`,
				kind: it.kind,
				title: it.title,
				phaseId: byName.get(it.phase.toLowerCase())!,
				start: it.start,
				end: it.end,
				notes: it.notes,
				pcsNote: it.pcsNote,
				workload: it.workload,
				track: 'both',
				done: it.done,
				sort: it.row,
				durationLocked: false,
				pinned: false,
				visibility: it.kind === 'milestone' ? 'internal' : null,
				aoe: false,
				roles: it.roles,
				checklist: [],
				links: [],
				recurrence: null,
				messageTemplate: null,
				handoff: null,
				reviewFlags: [`Imported from ${source}, row ${it.row}.`],
				sourceRow: it.row
			};
			return { op: 'create' as const, task };
		});
		const res = commit(uid, 'import', `Imported ${items.length} items from ${source}`, ops);
		return { imported: items.length, problems: problems.length, phasesCreated: created, actionId: res.actionId };
	});
};
