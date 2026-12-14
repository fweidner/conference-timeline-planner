import type { RequestHandler } from './$types';
import { body, handle, userId } from '#lib/server/api.ts';
import { ChangeError, commit, nextPhaseId, type NewTask, type Op } from '#lib/server/changes.ts';
import { currentPlan, listDeps, listPhases, listRoles, listTasks, nextTaskId } from '#lib/server/plan.ts';
import { planReimportUpdates } from '#lib/core/reimport.ts';
import { convertRows, splitDuplicates, TARGETS, type Cell, type Mapping } from '#lib/core/importer.ts';
import { PHASE_COLORS } from '#lib/core/types.ts';

/** update: apply the sheet's values to the items the plan already has, instead of skipping them. */
type B = { rows: Cell[][]; headerRow: number; mapping: Mapping; source: string; update?: boolean };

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
		const converted = convertRows(b.rows, b.mapping, { headerRow: b.headerRow, roles, defaultPhase: 'Imported' });
		const problems = converted.problems;
		// rows the plan already has (e.g. re-importing our own export) are skipped, never added twice
		const existing = listTasks(plan.id);
		const { fresh: items, duplicates } = splitDuplicates(converted.items, existing, listPhases(plan.id));
		// ...or, if asked, updated with the sheet's values (dates through the engine, only that item moving)
		const upd = b.update ? planReimportUpdates(duplicates, { tasks: existing, deps: listDeps(plan.id), phases: listPhases(plan.id), anchorTaskId: plan.anchorTaskId }) : null;
		const updates = (upd?.updates ?? []).filter((u) => Object.keys(u.patch).length || u.dates || u.newPhase);
		if (!items.length && !updates.length) throw new ChangeError(duplicates.length ? 'Every row is already in the plan: nothing to import.' : 'Nothing to import.', 'invalid');

		// phases by name; unknown ones are created before the Hand-offs lane, in the same undoable action
		const phases = listPhases(plan.id);
		const byName = new Map(phases.map((p) => [p.name.toLowerCase(), p.id]));
		let sort = Math.max(0, ...phases.filter((p) => !p.isHandoff).map((p) => p.sort)) + 1;
		let phaseId = nextPhaseId();
		const created: string[] = [];
		const phaseOps: Op[] = [];
		for (const it of [...items, ...updates.filter((u) => u.newPhase).map((u) => ({ phase: u.newPhase! }))]) {
			const k = it.phase.toLowerCase();
			if (!byName.has(k)) {
				const id = phaseId++;
				phaseOps.push({ op: 'addPhase', phase: { id, name: it.phase, color: (phases.length + created.length) % PHASE_COLORS, sort: sort++, isHandoff: false } });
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
				durationLocked: it.durationLocked,
				pinned: it.pinned,
				visibility: it.visibility,
				aoe: it.aoe,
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
		const byIdNow = new Map(existing.map((t) => [t.id, t]));
		const updateOps: Op[] = updates.map((u) => ({
			op: 'update',
			id: u.taskId,
			version: byIdNow.get(u.taskId)!.version,
			patch: { ...u.patch, ...(u.newPhase ? { phaseId: byName.get(u.newPhase.toLowerCase())! } : {}), ...(u.dates ?? {}) }
		}));
		const what = [items.length ? `Imported ${items.length} item${items.length === 1 ? '' : 's'}` : '', updates.length ? `updated ${updates.length} item${updates.length === 1 ? '' : 's'}` : ''].filter(Boolean).join(', ');
		const res = commit(uid, 'import', `${what[0].toUpperCase()}${what.slice(1)} from ${source}`, [...phaseOps, ...ops, ...updateOps]);
		return {
			imported: items.length,
			updated: updates.length,
			skipped: duplicates.length - updates.length,
			broken: upd?.broken.length ?? 0,
			problems: problems.length,
			phasesCreated: created,
			actionId: res.actionId
		};
	});
};
