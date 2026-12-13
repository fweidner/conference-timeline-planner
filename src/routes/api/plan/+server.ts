import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { loadPlanData } from '#lib/server/plan.ts';
import { lastUndoable } from '#lib/server/changes.ts';

export const GET: RequestHandler = ({ locals }) =>
	json({ data: loadPlanData(), undo: lastUndoable(locals.user!.id) });
