import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { body, handle, userId } from '#lib/server/api.ts';
import { addPhase } from '#lib/server/planadmin.ts';

/** Adds a phase (admins only, as on Admin → Plan). Returns its id. */
export const POST: RequestHandler = async (event) => {
	const uid = userId(event);
	if (!event.locals.user?.isAdmin) error(403, 'Only admins can add phases.');
	const b = await body<{ name?: unknown }>(event);
	return handle(event, () => ({ id: addPhase(uid, String(b.name ?? '').slice(0, 80)) }));
};
