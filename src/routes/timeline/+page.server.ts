import type { PageServerLoad } from './$types';
import { planPayload } from '#lib/server/pageplan.ts';

export const load: PageServerLoad = ({ locals }) => ({
	...planPayload(locals.user!.id),
	prefs: locals.user!.prefs,
	roles: locals.user!.roles
});
