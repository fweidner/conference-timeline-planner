import type { PageServerLoad } from './$types';
import { planPayload } from '#lib/server/pageplan.ts';
import { getSnapshot } from '#lib/server/snapshots.ts';

export const load: PageServerLoad = ({ locals, url }) => {
	const id = Number(url.searchParams.get('compare'));
	const s = id ? getSnapshot(id) : null;
	return {
	...planPayload(locals.user!.id),
	compare: s ? { id: s.id, name: s.name, createdAt: s.createdAt, tasks: s.data.tasks.map((t) => ({ id: t.id, title: t.title, start: t.start, end: t.end })) } : null,
	prefs: locals.user!.prefs,
	roles: locals.user!.roles
	};
};
