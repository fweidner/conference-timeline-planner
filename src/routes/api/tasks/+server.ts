import type { RequestHandler } from './$types';
import { body, handle, userId } from '#lib/server/api.ts';
import { commit, type NewTask } from '#lib/server/changes.ts';
import { nextTaskId } from '#lib/server/plan.ts';
import { toWorkload, type TaskPatch } from '#lib/core/types.ts';

/** Creates a task. Dates are optional (no dates: it goes to the unscheduled tray). */
export const POST: RequestHandler = async (event) => {
	const uid = userId(event);
	const b = await body<{ task: TaskPatch & { phaseId: number; title: string } }>(event);
	return handle(event, () => {
		const t: NewTask = {
			id: nextTaskId(),
			kind: b.task.kind ?? 'task',
			title: b.task.title,
			phaseId: b.task.phaseId,
			start: b.task.start ?? null,
			end: b.task.end ?? null,
			notes: b.task.notes ?? null,
			pcsNote: b.task.pcsNote ?? null,
			workload: toWorkload(b.task.workload),
			track: b.task.track ?? 'both',
			done: false,
			sort: b.task.sort ?? 9999,
			durationLocked: b.task.durationLocked ?? false,
			pinned: b.task.pinned ?? false,
			visibility: (b.task.kind ?? 'task') === 'milestone' ? (b.task.visibility ?? 'internal') : null,
			aoe: b.task.aoe ?? false,
			roles: b.task.roles ?? [],
			checklist: [],
			links: [],
			recurrence: null,
			messageTemplate: null,
			handoff: b.task.handoff ?? null,
			reviewFlags: [],
			sourceRow: null
		};
		return commit(uid, 'create', `Added “${t.title}”`, [{ op: 'create', task: t }]);
	});
};
