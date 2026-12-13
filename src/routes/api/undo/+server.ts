import type { RequestHandler } from './$types';
import { handle, userId } from '#lib/server/api.ts';
import { undoLast } from '#lib/server/changes.ts';

export const POST: RequestHandler = (event) => {
	const uid = userId(event);
	return handle(event, () => undoLast(uid));
};
