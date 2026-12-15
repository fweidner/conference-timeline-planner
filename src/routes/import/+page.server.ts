import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { READ_ONLY_MESSAGE } from '#lib/server/access.ts';
import { planPayload } from '#lib/server/pageplan.ts';

export const load: PageServerLoad = ({ locals }) => {
	if (locals.user!.readOnly) error(403, READ_ONLY_MESSAGE);
	return planPayload(locals.user!.id);
};
