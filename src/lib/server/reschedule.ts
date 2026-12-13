/** Applies a rescheduling resolution as one change-log action (brief §4). */
import { analyse, resolve, type Analysis, type Edit, type Resolution } from '../core/engine.ts';
import { fmtDate } from '../core/format.ts';
import { ChangeError, commit, type CommitResult } from './changes.ts';
import { loadPlanData } from './plan.ts';

export type RescheduleRequest = {
	edit: Edit;
	resolution: Resolution;
	/** Versions of the tasks as the client saw them when previewing. */
	versions: Record<string, number>;
	minLength?: Record<string, number>;
};

export type RescheduleOutcome =
	| ({ status: 'applied'; conflicts: { from: string; to: string; days: number }[] } & CommitResult)
	| { status: 'stale'; analysis: Analysis; changed: string[] };

function engineInput() {
	const data = loadPlanData();
	if (!data) throw new ChangeError('No plan loaded.', 'not-found');
	return { data, plan: { tasks: data.tasks, deps: data.deps, anchorTaskId: data.plan.anchorTaskId } };
}

export function previewServer(edit: Edit, minLength?: Record<string, number>): Analysis {
	return analyse(engineInput().plan, edit, { minLength });
}

export function applyReschedule(userId: number, req: RescheduleRequest): RescheduleOutcome {
	const { data, plan } = engineInput();
	const opts = { minLength: req.minLength };
	const r = resolve(plan, req.edit, req.resolution, opts);
	if (!r.ok) throw new ChangeError(r.errors.map((e) => e.message).join(' '), 'invalid', r.errors);

	// The resolution is checked as a whole: if any task it touches changed since the
	// preview, nothing is applied and the client gets a fresh analysis to show again.
	const byId = new Map(data.tasks.map((t) => [t.id, t]));
	const changed = [req.edit.taskId, ...r.changes.map((c) => c.id)].filter(
		(id, i, a) => a.indexOf(id) === i && req.versions[id] !== undefined && byId.get(id)!.version !== req.versions[id]
	);
	const unseen = r.changes.map((c) => c.id).filter((id) => req.versions[id] === undefined);
	if (changed.length || unseen.length) {
		return { status: 'stale', analysis: analyse(plan, req.edit, opts), changed: [...changed, ...unseen] };
	}

	const t = byId.get(req.edit.taskId)!;
	const main = r.changes.find((c) => c.id === t.id);
	const others = r.changes.length - (main ? 1 : 0);
	const what = !main
		? `Changed “${t.title}”`
		: main.to.start === null
			? `Unscheduled “${t.title}”`
			: `Moved “${t.title}” to ${main.to.start === main.to.end ? fmtDate(main.to.start) : `${fmtDate(main.to.start)} – ${fmtDate(main.to.end)}`}`;
	const how =
		req.resolution.mode === 'shiftAll'
			? `; shifted the whole plan (${others} items)`
			: others
				? `; ${req.resolution.mode === 'shift' ? 'shifted' : 'adjusted'} ${others} other item${others === 1 ? '' : 's'}`
				: '';
	const res = commit(
		userId,
		'reschedule',
		what + how,
		r.changes.map((c) => ({ op: 'update' as const, id: c.id, patch: { start: c.to.start, end: c.to.end }, version: req.versions[c.id] }))
	);
	return { status: 'applied', conflicts: r.conflicts, ...res };
}
