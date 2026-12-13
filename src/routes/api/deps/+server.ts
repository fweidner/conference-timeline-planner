import type { RequestHandler } from './$types';
import { body, handle, userId } from '#lib/server/api.ts';
import { commit } from '#lib/server/changes.ts';
import { getTask, loadPlanData } from '#lib/server/plan.ts';
import { dependencyViolations } from '#lib/core/engine.ts';

type B = { action: 'add' | 'remove' | 'lag'; from: string; to: string; lag?: number };

/**
 * Adds or removes a dependency, or changes its lag. Dates never move here; `conflicts` says whether the
 * dependency is now broken (its successor starts before the predecessor's end + lag), so the editor can say so.
 */
export const POST: RequestHandler = async (event) => {
	const uid = userId(event);
	const b = await body<B>(event);
	return handle(event, () => {
		const a = getTask(b.from)?.title ?? b.from;
		const z = getTask(b.to)?.title ?? b.to;
		if (b.action === 'remove') return { ...commit(uid, 'deps', `Unlinked “${a}” → “${z}”`, [{ op: 'removeDep', from: b.from, to: b.to }]), conflicts: [] };
		const res =
			b.action === 'add'
				? commit(uid, 'deps', `Linked “${a}” → “${z}”`, [{ op: 'addDep', from: b.from, to: b.to, lag: b.lag ?? 0 }])
				: commit(uid, 'deps', `Changed lag “${a}” → “${z}” to ${b.lag} d`, [{ op: 'setLag', from: b.from, to: b.to, lag: b.lag ?? 0 }]);
		const d = loadPlanData()!;
		return { ...res, conflicts: dependencyViolations(d.tasks, d.deps.filter((x) => x.from === b.from && x.to === b.to)) };
	});
};
