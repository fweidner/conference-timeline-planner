import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { body, handle, userId } from '#lib/server/api.ts';
import { deletePhase, movePhase, updatePhase } from '#lib/server/planadmin.ts';

const adminOnly = (event: Parameters<RequestHandler>[0]) => {
	if (!event.locals.user?.isAdmin) error(403, 'Only admins can change phases.');
};

/** Renames, recolours or moves a phase (admins only). Body: { name?, color?, move?: 'up' | 'down', past?: phase id to move past }. */
export const PATCH: RequestHandler = async (event) => {
	const uid = userId(event);
	adminOnly(event);
	const id = Number(event.params.id);
	const b = await body<{ name?: unknown; color?: unknown; move?: unknown; past?: unknown }>(event);
	return handle(event, () => {
		if (b.move === 'up' || b.move === 'down') movePhase(uid, id, b.move === 'up' ? -1 : 1, b.past === undefined ? undefined : Number(b.past));
		if (b.name !== undefined || b.color !== undefined)
			updatePhase(uid, id, {
				name: b.name === undefined ? undefined : String(b.name).slice(0, 80),
				color: b.color === undefined ? undefined : Number(b.color)
			});
		return { ok: true };
	});
};

/** Deletes an empty phase (admins only). The Hand-offs lane stays. */
export const DELETE: RequestHandler = async (event) => {
	const uid = userId(event);
	adminOnly(event);
	return handle(event, () => {
		deletePhase(uid, Number(event.params.id));
		return { ok: true };
	});
};
