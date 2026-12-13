import type { RequestHandler } from './$types';
import { loadPlanData } from '#lib/server/plan.ts';
import { error } from '@sveltejs/kit';

/** Full backup of the plan. Accounts, sessions and the change log are not included. */
export const GET: RequestHandler = () => {
	const d = loadPlanData();
	if (!d) error(404, 'No plan loaded.');
	const body = JSON.stringify({ format: 'conference-timeline-planner', version: 1, exported_at: new Date().toISOString(), ...d }, null, 2);
	return new Response(body, {
		headers: {
			'Content-Type': 'application/json; charset=utf-8',
			'Content-Disposition': `attachment; filename="${d.plan.name.replace(/[^\w.-]+/g, '-')}-backup-${new Date().toISOString().slice(0, 10)}.json"`
		}
	});
};
