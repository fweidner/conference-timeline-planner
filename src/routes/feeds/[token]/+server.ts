import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { feedByToken } from '#lib/server/feeds.ts';
import { loadPlanData } from '#lib/server/plan.ts';
import { generateICS } from '#lib/core/ics.ts';

/** The calendar feed. The token is in the path, never in a query string, and is never logged. */
export const GET: RequestHandler = ({ params }) => {
	const token = params.token.replace(/\.ics$/i, '');
	const feed = feedByToken(token);
	if (!feed) error(404, 'Not found.');
	const d = loadPlanData();
	if (!d) error(404, 'Not found.');
	const phases = new Map(d.phases.map((p) => [p.id, p.name]));
	const ics = generateICS(d.tasks, {
		planId: d.plan.id,
		planName: d.plan.name,
		calName: feed.isPublic ? `${d.plan.name}: important dates` : `${d.plan.name}: ${feed.name}`,
		isPublic: feed.isPublic,
		filter: feed.filter,
		phaseName: (id) => phases.get(id)
	});
	return new Response(ics, {
		headers: {
			'Content-Type': 'text/calendar; charset=utf-8',
			'Content-Disposition': `inline; filename="${d.plan.name.replace(/[^\w.-]+/g, '-')}.ics"`,
			'Cache-Control': feed.isPublic ? 'public, max-age=900' : 'private, max-age=300'
		}
	});
};
