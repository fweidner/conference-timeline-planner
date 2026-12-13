import type { PageServerLoad } from './$types';
import { itemTitle, listLog, lastUndoable } from '#lib/server/changes.ts';
import { loadPlanData } from '#lib/server/plan.ts';

export const load: PageServerLoad = ({ locals, url }) => {
	// ?task=t087: the history of one item (its own changes and its dependencies)
	const raw = url.searchParams.get('task')?.trim() ?? '';
	const task = /^[\w-]{1,40}$/.test(raw) ? raw : null;
	return {
		actions: listLog({ limit: 100, before: Number(url.searchParams.get('before')) || undefined, taskId: task ?? undefined }),
		item: task ? { id: task, title: itemTitle(task) } : null,
		undo: lastUndoable(locals.user!.id),
		phases: loadPlanData()?.phases ?? [],
		me: locals.user!.id
	};
};
