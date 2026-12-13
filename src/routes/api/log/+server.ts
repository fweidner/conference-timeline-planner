import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { listLog } from '#lib/server/changes.ts';

export const GET: RequestHandler = ({ url }) =>
	json({
		actions: listLog({
			limit: Number(url.searchParams.get('limit')) || 50,
			before: Number(url.searchParams.get('before')) || undefined,
			taskId: url.searchParams.get('task') ?? undefined
		})
	});
