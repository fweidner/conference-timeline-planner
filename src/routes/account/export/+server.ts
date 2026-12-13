import type { RequestHandler } from './$types';
import { exportUserData } from '#lib/server/userdata.ts';

export const GET: RequestHandler = ({ locals }) => {
	const body = JSON.stringify(exportUserData(locals.user!.id), null, 2);
	return new Response(body, {
		headers: {
			'Content-Type': 'application/json; charset=utf-8',
			'Content-Disposition': `attachment; filename="my-data-${new Date().toISOString().slice(0, 10)}.json"`,
			'Cache-Control': 'no-store'
		}
	});
};
