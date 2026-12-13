import type { RequestHandler } from './$types';
import { body, handle, userId } from '#lib/server/api.ts';
import { applyReschedule, previewServer, type RescheduleRequest } from '#lib/server/reschedule.ts';
import type { Edit } from '#lib/core/engine.ts';

/** POST { preview: true, edit } → analysis;  POST { edit, resolution, versions } → apply. */
export const POST: RequestHandler = async (event) => {
	const uid = userId(event);
	const b = await body<(RescheduleRequest & { preview?: false }) | { preview: true; edit: Edit; minLength?: Record<string, number> }>(event);
	return handle(event, () => (b.preview ? previewServer(b.edit, b.minLength) : applyReschedule(uid, b)));
};
