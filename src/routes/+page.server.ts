import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { currentPlan } from '#lib/server/plan.ts';

// Until the "Next 14 days" view exists (milestone 5), the landing page is the task list.
export const load: PageServerLoad = () => {
	if (currentPlan()) redirect(307, '/tasks');
	return {};
};
