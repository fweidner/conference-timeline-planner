import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { body, userId } from '#lib/server/api.ts';
import { setPresence } from '#lib/server/events.ts';

/** { taskId } while a drawer is open (sent again every 30 s), { taskId: null } when it closes. */
export const POST: RequestHandler = async (event) => {
	const uid = userId(event);
	const b = await body<{ taskId: string | null }>(event);
	const u = event.locals.user!;
	setPresence(uid, u.displayName || u.username, typeof b.taskId === 'string' ? b.taskId.slice(0, 40) : null);
	return json({ ok: true });
};
