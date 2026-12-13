import type { PageServerLoad } from './$types';
import { listLog, lastUndoable } from '#lib/server/changes.ts';
import { loadPlanData } from '#lib/server/plan.ts';

export const load: PageServerLoad = ({ locals, url }) => ({
	actions: listLog({ limit: 100, before: Number(url.searchParams.get('before')) || undefined }),
	undo: lastUndoable(locals.user!.id),
	phases: loadPlanData()?.phases ?? [],
	me: locals.user!.id
});
