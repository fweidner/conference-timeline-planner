import type { RequestHandler } from './$types';
import { body, handle, userId } from '#lib/server/api.ts';
import { ChangeError, commit, type Op } from '#lib/server/changes.ts';
import { getTask, loadPlanData, nextTaskId } from '#lib/server/plan.ts';
import { moveOccurrence, type OccurrenceScope } from '#lib/core/recurrence.ts';
import { resolve } from '#lib/core/engine.ts';
import { fmtDate } from '#lib/core/format.ts';

type B = { taskId: string; occStart: string; days: number; scope: OccurrenceScope; version: number };

/** Moves one occurrence, the following ones, or the whole series, as one change-log action. */
export const POST: RequestHandler = async (event) => {
	const uid = userId(event);
	const b = await body<B>(event);
	return handle(event, () => {
		const t = getTask(b.taskId);
		if (!t?.recurrence || !t.start || !t.end) throw new ChangeError('Not a recurring task.', 'invalid');
		if (!['one', 'following', 'all'].includes(b.scope) || !Number.isInteger(b.days)) throw new ChangeError('Invalid request.', 'invalid');
		const r = moveOccurrence({ id: t.id, start: t.start, end: t.end, recurrence: t.recurrence }, b.occStart, b.days, b.scope);
		// the series' own dates still go through the engine (checked, nothing clamped)
		const d = loadPlanData()!;
		const check = resolve({ tasks: d.tasks, deps: d.deps, anchorTaskId: d.plan.anchorTaskId }, { type: 'set', taskId: t.id, start: r.series.start, end: r.series.end }, { mode: 'only' });
		if (!check.ok) throw new ChangeError(check.errors.map((e) => e.message).join(' '), 'invalid');
		const ops: Op[] = [{ op: 'update', id: t.id, version: b.version, patch: { start: r.series.start, end: r.series.end, recurrence: r.series.recurrence } }];
		if (r.split) {
			const { version: _v, updatedAt: _a, updatedBy: _u, ...rest } = t;
			ops.push({ op: 'create', task: { ...rest, id: nextTaskId(), start: r.split.start, end: r.split.end, recurrence: r.split.recurrence, done: false, messageTemplate: null, reviewFlags: [], sourceRow: null } });
		}
		const label = { one: 'this occurrence', following: 'this and following occurrences', all: 'the whole series' }[b.scope];
		const res = commit(uid, 'reschedule', `Moved ${label} of “${t.title}” (${fmtDate(b.occStart)}, ${b.days > 0 ? '+' : ''}${b.days} d)`, ops);
		return { ...res, conflicts: check.conflicts };
	});
};
