import type { LayoutServerLoad } from './$types';
import { currentPlan, listRoles } from '#lib/server/plan.ts';
import { roleColorMap } from '#lib/core/types.ts';

export const load: LayoutServerLoad = ({ locals }) => {
	const plan = locals.user ? currentPlan() : null;
	return { user: locals.user, roleColors: plan ? roleColorMap(listRoles(plan.id)) : {} };
};
