import type { PageServerLoad } from './$types';
import { planPayload } from '#lib/server/pageplan.ts';

export const load: PageServerLoad = ({ locals }) => ({
	...planPayload(locals.user!.id),
	roles: locals.user!.roles,
	window: locals.user!.prefs.window ?? 14
});
