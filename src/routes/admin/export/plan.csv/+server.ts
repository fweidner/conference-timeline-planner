import type { RequestHandler } from './$types';
import { loadPlanData } from '#lib/server/plan.ts';
import { writeCSV } from '#lib/server/sheets.ts';
import { error } from '@sveltejs/kit';

export const GET: RequestHandler = () => {
	const d = loadPlanData();
	if (!d) error(404, 'No plan loaded.');
	return new Response(writeCSV(d), {
		headers: {
			'Content-Type': 'text/csv; charset=utf-8',
			'Content-Disposition': `attachment; filename="${d.plan.name.replace(/[^\w.-]+/g, '-')}-timeline-${new Date().toISOString().slice(0, 10)}.csv"`
		}
	});
};
