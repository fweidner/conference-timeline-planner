import type { RequestHandler } from './$types';
import { loadPlanData } from '#lib/server/plan.ts';
import { writeXlsx } from '#lib/server/workbook.ts';
import { error } from '@sveltejs/kit';

const stamp = () => new Date().toISOString().slice(0, 10);

export const GET: RequestHandler = async () => {
	const d = loadPlanData();
	if (!d) error(404, 'No plan loaded.');
	const buf = await writeXlsx(d);
	return new Response(new Uint8Array(buf), {
		headers: {
			'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
			'Content-Disposition': `attachment; filename="${d.plan.name.replace(/[^\w.-]+/g, '-')}-timeline-${stamp()}.xlsx"`
		}
	});
};
