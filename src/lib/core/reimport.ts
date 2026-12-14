/**
 * Re-import with updates: when a sheet holds items the plan already has (by exported id, or by phase, title, dates
 * and kind), the user may apply the sheet's values to them instead of skipping them.
 *
 * Pure, so the review step and the server compute the same result (the server never trusts the preview).
 * Date changes go through the rescheduling engine, one item at a time, as "only this task": nothing else moves.
 * Pinned items and the anchor are never moved by an import; their date changes are listed instead. A sheet without
 * dates never unschedules an item, and a kind change is not applied (the drawer does that, with its checks).
 */
import { dependencyViolations, resolve, type EnginePlan, type Violation } from './engine.ts';
import { WORKLOAD_LABEL, type Dependency, type Phase, type Task, type TaskPatch } from './types.ts';
import type { Duplicate } from './importer.ts';
import type { ISODate } from './dates.ts';

export type FieldChange = { field: string; from: string; to: string };

export type ItemUpdate = {
	taskId: string;
	title: string;
	row: number;
	/** Fields without dates; `phaseId` is set when the phase exists. */
	patch: TaskPatch;
	/** A phase that does not exist yet: the import creates it. */
	newPhase: string | null;
	/** New dates from the engine (only this task moves); null when the dates stay. */
	dates: { start: ISODate; end: ISODate } | null;
	changes: FieldChange[];
	/** What the sheet asked for but the import leaves alone, and why. */
	notApplied: string[];
};

export type UpdatePlan = {
	updates: ItemUpdate[];
	/** Matched rows whose values are the same as the plan's. */
	unchanged: number;
	/** Dependencies the date changes leave broken (they show in Checks). */
	broken: Violation[];
};

type PlanState = { tasks: Task[]; deps: Pick<Dependency, 'from' | 'to' | 'lag'>[]; phases: Pick<Phase, 'id' | 'name'>[]; anchorTaskId: string | null };

const show = (v: unknown): string => (v === null || v === undefined || v === '' ? '—' : Array.isArray(v) ? v.join(', ') || '—' : typeof v === 'boolean' ? (v ? 'yes' : 'no') : String(v));
const range = (s: string | null, e: string | null) => (s ? (s === e ? s : `${s} – ${e}`) : 'no dates');

export function planReimportUpdates(duplicates: Duplicate[], plan: PlanState): UpdatePlan {
	const byId = new Map(plan.tasks.map((t) => [t.id, t]));
	const phaseByName = new Map(plan.phases.map((p) => [p.name.toLowerCase(), p.id]));
	const phaseName = new Map(plan.phases.map((p) => [p.id, p.name]));
	// the engine works on a copy that each applied date change updates, so later changes see earlier ones
	const work: EnginePlan = { tasks: plan.tasks.map((t) => ({ ...t })), deps: plan.deps, anchorTaskId: plan.anchorTaskId };
	const before = new Set(dependencyViolations(work.tasks, plan.deps).map((v) => `${v.from}>${v.to}`));

	const updates: ItemUpdate[] = [];
	let unchanged = 0;
	const seen = new Set<string>();
	for (const { item, taskId } of duplicates) {
		const t = byId.get(taskId);
		if (!t || seen.has(taskId)) continue; // two rows for one item: the first wins
		seen.add(taskId);
		const patch: TaskPatch = {};
		const changes: FieldChange[] = [];
		const notApplied: string[] = [];
		const set = <K extends keyof TaskPatch>(field: K, label: string, to: TaskPatch[K], from: unknown, shown = show(to)) => {
			if (JSON.stringify(from ?? null) === JSON.stringify(to ?? null)) return;
			patch[field] = to;
			changes.push({ field: label, from: show(from), to: shown });
		};

		const ms = t.kind === 'milestone';
		if (item.kind !== t.kind) notApplied.push(`kind ${t.kind} → ${item.kind}: change it in the item's details`);
		set('title', 'Title', item.title, t.title);
		let newPhase: string | null = null;
		if (item.phase.toLowerCase() !== (phaseName.get(t.phaseId) ?? '').toLowerCase()) {
			const pid = phaseByName.get(item.phase.toLowerCase());
			if (pid !== undefined) set('phaseId', 'Phase', pid, t.phaseId, item.phase);
			else {
				newPhase = item.phase;
				changes.push({ field: 'Phase', from: phaseName.get(t.phaseId) ?? '—', to: `${item.phase} (new phase)` });
			}
		}
		set('done', 'Done', item.done, t.done);
		set('notes', 'Notes', item.notes, t.notes);
		set('pcsNote', 'PCS note', item.pcsNote, t.pcsNote);
		if (ms) {
			if (item.kind === 'milestone') {
				set('visibility', 'Visibility', item.visibility, t.visibility);
				set('pinned', 'Pinned', item.pinned, t.pinned);
				set('aoe', 'AoE', item.aoe, t.aoe);
			}
		} else if (item.kind !== 'milestone') {
			set('roles', 'Roles', [...item.roles].sort(), [...t.roles].sort());
			set('workload', 'Workload', item.workload, t.workload, WORKLOAD_LABEL[item.workload]);
			set('durationLocked', 'Length locked', item.durationLocked, t.durationLocked);
		}

		let dates: ItemUpdate['dates'] = null;
		const start = item.start;
		const end = ms ? item.start : item.end; // a milestone has one date
		if (start !== t.start || end !== t.end) {
			const was = range(t.start, t.end);
			if (!start || !end) notApplied.push(`dates ${was} → none: an import never unschedules an item`);
			else if (t.pinned) notApplied.push(`dates ${was} → ${range(start, end)}: pinned, so it is never moved by an import; move it on the timeline`);
			else if (t.id === plan.anchorTaskId) notApplied.push(`dates ${was} → ${range(start, end)}: the anchor; move it on the timeline to shift the plan`);
			else {
				const r = resolve(work, { type: 'set', taskId: t.id, start, end }, { mode: 'only' });
				if (!r.ok) notApplied.push(`dates ${was} → ${range(start, end)}: ${r.errors.map((e) => e.message).join(' ')}`);
				else {
					const c = r.changes.find((x) => x.id === t.id);
					if (c?.to.start && c.to.end) {
						dates = { start: c.to.start, end: c.to.end };
						changes.push({ field: 'Dates', from: was, to: range(c.to.start, c.to.end) });
						const w = work.tasks.find((x) => x.id === t.id)!;
						w.start = c.to.start;
						w.end = c.to.end;
					}
				}
			}
		}

		if (changes.length || notApplied.length) updates.push({ taskId: t.id, title: t.title, row: item.row, patch, newPhase, dates, changes, notApplied });
		else unchanged++;
	}
	const broken = dependencyViolations(work.tasks, plan.deps).filter((v) => !before.has(`${v.from}>${v.to}`));
	return { updates, unchanged, broken };
}
